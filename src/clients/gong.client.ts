import axios, { AxiosInstance } from 'axios';
import * as fs from 'fs';
import * as path from 'path';
import { config } from '../../config/index.js';
import { GongCall, GongCallsResponse, GongTranscript, GongTranscriptResponse, Participant } from '../types/index.js';
import logger from '../utils/logger.js';
import { RateLimiter, withRetry } from '../utils/retry.js';

export class GongClient {
  private client: AxiosInstance;
  private rateLimiter: RateLimiter;

  constructor() {
    this.client = axios.create({
      baseURL: config.gongApiBaseUrl,
      headers: {
        Authorization: this.createAuthHeader(),
        'Content-Type': 'application/json',
      },
    });

    this.rateLimiter = new RateLimiter(config.gongRateLimitPerSecond, 1);
  }

  private createAuthHeader(): string {
    const credentials = Buffer.from(
      `${config.gongAccessKey}:${config.gongAccessKeySecret}`
    ).toString('base64');
    return `Basic ${credentials}`;
  }

  async getRecentCalls(
    fromDate: string,
    toDate: string,
    options?: {
      maxResults?: number;
      titleFilter?: string;
      workspaceId?: string;
    }
  ): Promise<GongCall[]> {
    const { maxResults, titleFilter, workspaceId } = options || {};

    logger.info(`Fetching calls from ${fromDate} to ${toDate}${titleFilter ? ` with title filter: "${titleFilter}"` : ''}`);

    const allCalls: GongCall[] = [];
    let cursor: string | undefined = undefined;

    return this.rateLimiter.execute(async () => {
      return withRetry(async () => {
        do {
          const response = await this.client.get<GongCallsResponse>('/calls', {
            params: {
              fromDateTime: fromDate,
              toDateTime: toDate,
              ...(cursor && { cursor }),
              ...(workspaceId && { workspaceId }),
            },
          });

          const responseData = response.data;

          if (responseData.calls && responseData.calls.length > 0) {
            // Apply title filter if specified (case-insensitive)
            let filteredCalls = responseData.calls;
            if (titleFilter) {
              const filterLower = titleFilter.toLowerCase();
              filteredCalls = responseData.calls.filter((call) =>
                call.title.toLowerCase().includes(filterLower)
              );
              logger.debug(
                `Filtered ${responseData.calls.length} calls to ${filteredCalls.length} matching title filter`
              );
            }

            allCalls.push(...filteredCalls);
            logger.debug(`Fetched ${filteredCalls.length} calls (total: ${allCalls.length})`);
          }

          // Check if we have more pages and haven't hit the limit
          cursor = responseData.records.cursor;

          // Stop if we've reached the max results limit
          if (maxResults && allCalls.length >= maxResults) {
            logger.info(`Reached max results limit of ${maxResults}`);
            break;
          }

        } while (cursor);

        logger.info(`Found ${allCalls.length} total calls${titleFilter ? ` matching "${titleFilter}"` : ''}`);

        // Trim to max results if specified
        if (maxResults && allCalls.length > maxResults) {
          return allCalls.slice(0, maxResults);
        }

        return allCalls;
      });
    });
  }

  /**
   * Get call metadata by searching the calls list.
   * Note: This is expensive as it fetches many calls. Only use when metadata is truly needed.
   * For basic transcript processing, use getCallTranscript() directly.
   */
  async getCallMetadata(callId: string, daysToLookBack: number = 90): Promise<GongCall> {
    logger.info(`Fetching metadata for call ${callId} (searching last ${daysToLookBack} days)...`);

    return this.rateLimiter.execute(async () => {
      return withRetry(async () => {
        // Note: Gong API doesn't have a dedicated single-call endpoint
        // We need to fetch from the calls list and find the specific call
        const lookbackDate = new Date();
        lookbackDate.setDate(lookbackDate.getDate() - daysToLookBack);
        const now = new Date();

        const calls = await this.getRecentCalls(lookbackDate.toISOString(), now.toISOString(), {});
        const call = calls.find((c) => c.id === callId);

        if (!call) {
          throw new Error(
            `Call ${callId} not found in last ${daysToLookBack} days. ` +
            `Try increasing the lookback period or verify the call ID is correct.`
          );
        }

        logger.info(`Found metadata for call: ${call.title}`);
        return call;
      });
    });
  }

  async getCallTranscript(callId: string): Promise<GongTranscript> {
    logger.info(`Fetching transcript for call ${callId}`);

    return this.rateLimiter.execute(async () => {
      return withRetry(async () => {
        // Use POST with filter to get transcript for specific call
        const response = await this.client.post<GongTranscriptResponse>('/calls/transcript', {
          filter: {
            callIds: [callId],
          },
        });

        // Save raw transcript
        this.saveRawTranscript(callId, response.data);

        // Extract the transcript for the requested call
        if (!response.data.callTranscripts || response.data.callTranscripts.length === 0) {
          throw new Error(`No transcript found for call ${callId}`);
        }

        const callTranscript = response.data.callTranscripts.find((ct) => ct.callId === callId);
        if (!callTranscript) {
          throw new Error(`Transcript for call ${callId} not found in response`);
        }

        return callTranscript;
      });
    });
  }

  saveRawTranscript(callId: string, data: any): void {
    try {
      const filePath = path.join(config.rawDir, `${callId}.json`);
      fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
      logger.debug(`Saved raw transcript to ${filePath}`);
    } catch (error) {
      logger.error(`Failed to save raw transcript: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  parseTranscriptToText(transcriptData: GongTranscript): string {
    const lines: string[] = [];

    if (!transcriptData.transcript || transcriptData.transcript.length === 0) {
      logger.warn('No transcript segments found in data');
      return '';
    }

    for (const segment of transcriptData.transcript) {
      const speaker = segment.speakerId || 'Unknown';
      const topic = segment.topic ? `[${segment.topic}]` : '';

      if (segment.sentences) {
        for (const sentence of segment.sentences) {
          const timestamp = this.formatTimestamp(sentence.start);
          lines.push(`[${timestamp}] ${speaker}${topic}: ${sentence.text}`);
        }
      }
    }

    return lines.join('\n');
  }

  private formatTimestamp(seconds: number): string {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }

  extractParticipants(callData: GongCall): Participant[] {
    if (!callData.parties || callData.parties.length === 0) {
      // If no parties info, return empty array
      // Note: parties info might require a separate API call or might not be in /v2/calls response
      logger.debug(`No parties information available for call ${callData.id}`);
      return [];
    }

    return callData.parties.map((party) => ({
      name: party.name,
      email: party.emailAddress,
      role: undefined, // Role is not provided by Gong API
      is_customer: this.isCustomerEmail(party.emailAddress),
    }));
  }

  private isCustomerEmail(email?: string): boolean {
    if (!email) return false;
    // Assume internal domains are not customers
    const internalDomains = ['@your-company.com', '@example.com'];
    return !internalDomains.some((domain) => email.includes(domain));
  }

  async testConnection(): Promise<boolean> {
    try {
      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      const yesterdayStr = yesterday.toISOString();
      const todayStr = new Date().toISOString();

      await this.getRecentCalls(yesterdayStr, todayStr, {});
      logger.info('Gong API connection successful');
      return true;
    } catch (error) {
      logger.error(`Gong API connection failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
      return false;
    }
  }
}
