import { GongClient } from './clients/gong.client.js';
import { ClaudeClient } from './clients/claude.client.js';
import { ExtractorService } from './services/extractor.service.js';
import { CategorizerService } from './services/categorizer.service.js';
import { EmbeddingsService } from './services/embeddings.service.js';
import { DatabaseService } from './services/database.service.js';
import { Transcript, ProcessingStats } from './types/index.js';
import logger from './utils/logger.js';

export class Pipeline {
  constructor(
    private gongClient: GongClient,
    private claudeClient: ClaudeClient,
    private extractorService: ExtractorService,
    private categorizerService: CategorizerService,
    private dbService: DatabaseService
  ) {}

  async processTranscript(callId: string): Promise<ProcessingStats> {
    const startTime = Date.now();
    const initialApiCalls = this.claudeClient.getApiCallCount();
    let newCategoriesCount = 0;

    logger.info(`\n${'='.repeat(60)}`);
    logger.info(`Processing transcript: ${callId}`);
    logger.info('='.repeat(60));

    try {
      // Step 1: Fetch transcript from Gong
      logger.info('Step 1: Fetching transcript from Gong...');
      const transcriptData = await this.gongClient.getCallTranscript(callId);
      const transcriptText = this.gongClient.parseTranscriptToText(transcriptData);

      if (!transcriptText || transcriptText.trim().length === 0) {
        throw new Error('Transcript is empty');
      }

      // Step 2: Save to database (with minimal metadata)
      logger.info('Step 2: Saving transcript to database...');
      const transcript: Transcript = {
        id: callId,
        title: `Call ${callId}`, // Minimal title - can be updated later if needed
        call_date: new Date().toISOString(), // Use current date as fallback
        duration_seconds: 0, // Unknown duration
        participants: [], // No participant info without metadata call
        raw_content: transcriptText,
        status: 'processing',
      };

      this.dbService.saveTranscript(transcript);

      // Step 3: Extract Q&As
      logger.info('Step 3: Extracting Q&A pairs...');
      const qas = await this.extractorService.extractAndSave(transcript);

      if (qas.length === 0) {
        logger.warn('No Q&A pairs extracted from transcript');
        this.dbService.updateTranscriptStatus(callId, 'completed');

        const stats: ProcessingStats = {
          transcript_id: callId,
          qa_pairs_extracted: 0,
          new_categories_created: 0,
          processing_time_seconds: (Date.now() - startTime) / 1000,
          api_calls_made: this.claudeClient.getApiCallCount() - initialApiCalls,
        };

        this.dbService.saveProcessingStats(stats);
        return stats;
      }

      logger.info(`Extracted ${qas.length} Q&A pairs`);

      // Step 4: Categorize each Q&A
      logger.info('Step 4: Categorizing Q&A pairs...');
      const categoriesBeforeCount = this.dbService.getAllCategories().length;

      for (let i = 0; i < qas.length; i++) {
        const qa = qas[i];
        logger.info(`[${i + 1}/${qas.length}] Categorizing: "${qa.question.slice(0, 60)}..."`);

        try {
          await this.categorizerService.categorizeQAPair(qa);
        } catch (error) {
          logger.error(
            `Failed to categorize Q&A #${qa.id}: ${error instanceof Error ? error.message : 'Unknown error'}`
          );
        }
      }

      const categoriesAfterCount = this.dbService.getAllCategories().length;
      newCategoriesCount = categoriesAfterCount - categoriesBeforeCount;

      logger.info(`Created ${newCategoriesCount} new categories`);

      // Step 5: Update status
      this.dbService.updateTranscriptStatus(callId, 'completed');

      const processingTime = (Date.now() - startTime) / 1000;
      const apiCalls = this.claudeClient.getApiCallCount() - initialApiCalls;

      const stats: ProcessingStats = {
        transcript_id: callId,
        qa_pairs_extracted: qas.length,
        new_categories_created: newCategoriesCount,
        processing_time_seconds: processingTime,
        api_calls_made: apiCalls,
      };

      this.dbService.saveProcessingStats(stats);

      logger.info(`\n${'='.repeat(60)}`);
      logger.info('Processing complete!');
      logger.info(`Q&A Pairs: ${qas.length}`);
      logger.info(`New Categories: ${newCategoriesCount}`);
      logger.info(`Processing Time: ${processingTime.toFixed(2)}s`);
      logger.info(`API Calls: ${apiCalls}`);
      logger.info('='.repeat(60) + '\n');

      return stats;
    } catch (error) {
      logger.error(`Failed to process transcript ${callId}: ${error instanceof Error ? error.message : 'Unknown error'}`);

      this.dbService.updateTranscriptStatus(
        callId,
        'error',
        error instanceof Error ? error.message : 'Unknown error'
      );

      throw error;
    }
  }

  async processTranscriptBatch(callIds: string[]): Promise<ProcessingStats[]> {
    logger.info(`Processing batch of ${callIds.length} transcripts`);

    const results: ProcessingStats[] = [];

    for (let i = 0; i < callIds.length; i++) {
      const callId = callIds[i];
      logger.info(`\n[${i + 1}/${callIds.length}] Processing ${callId}`);

      try {
        const stats = await this.processTranscript(callId);
        results.push(stats);
      } catch (error) {
        logger.error(`Failed to process ${callId}, continuing with next transcript`);
      }
    }

    logger.info(`\nBatch processing complete: ${results.length}/${callIds.length} succeeded`);
    return results;
  }

  static async create(): Promise<Pipeline> {
    logger.info('Initializing pipeline...');

    const gongClient = new GongClient();
    const claudeClient = new ClaudeClient();
    const dbService = DatabaseService.getInstance();
    const embeddingsService = await EmbeddingsService.getInstance();

    const extractorService = new ExtractorService(claudeClient, dbService);
    const categorizerService = new CategorizerService(claudeClient, embeddingsService, dbService);

    logger.info('Pipeline initialized successfully');

    return new Pipeline(gongClient, claudeClient, extractorService, categorizerService, dbService);
  }
}
