import { ClaudeClient } from '../clients/claude.client.js';
import { DatabaseService } from './database.service.js';
import { Transcript, QAPair } from '../types/index.js';
import logger from '../utils/logger.js';
import { validateQAPair } from '../utils/validators.js';
import { config } from '../../config/index.js';

export class ExtractorService {
  constructor(
    private claudeClient: ClaudeClient,
    private dbService: DatabaseService
  ) {}

  async extractQAFromTranscript(transcript: Transcript): Promise<QAPair[]> {
    logger.info(`Extracting Q&A pairs from transcript ${transcript.id}`);

    try {
      // Call Claude to extract Q&As
      // Note: Claude will use context to infer this is a Prismatic call even if not explicitly mentioned
      const extractedQAs = await this.claudeClient.extractQAPairs(transcript.raw_content);

      // Filter by confidence threshold
      const validQAs = extractedQAs.filter((qa) => {
        if (!validateQAPair(qa)) {
          logger.warn('Invalid Q&A pair, skipping');
          return false;
        }

        if (qa.confidence_score < config.confidenceThreshold) {
          logger.debug(
            `Skipping low-confidence Q&A (${qa.confidence_score.toFixed(2)}): "${qa.question.slice(0, 50)}..."`
          );
          return false;
        }

        return true;
      });

      logger.info(`Extracted ${validQAs.length} valid Q&A pairs (${extractedQAs.length - validQAs.length} filtered out)`);

      return validQAs;
    } catch (error) {
      logger.error(`Failed to extract Q&A pairs: ${error instanceof Error ? error.message : 'Unknown error'}`);
      throw error;
    }
  }

  validateQAPair(qa: QAPair): boolean {
    return validateQAPair(qa);
  }

  saveExtractedQAs(transcriptId: string, qas: QAPair[]): number {
    logger.info(`Saving ${qas.length} Q&A pairs for transcript ${transcriptId}`);

    let savedCount = 0;

    for (const qa of qas) {
      try {
        qa.transcript_id = transcriptId;
        this.dbService.saveQAPair(qa);
        savedCount++;
      } catch (error) {
        logger.error(`Failed to save Q&A pair: ${error instanceof Error ? error.message : 'Unknown error'}`);
      }
    }

    logger.info(`Successfully saved ${savedCount}/${qas.length} Q&A pairs`);
    return savedCount;
  }

  async extractAndSave(transcript: Transcript): Promise<QAPair[]> {
    const qas = await this.extractQAFromTranscript(transcript);

    // Save Q&As without categories (categorization happens separately)
    for (const qa of qas) {
      qa.transcript_id = transcript.id;
      const qaId = this.dbService.saveQAPair(qa);
      qa.id = qaId;
    }

    return qas;
  }
}
