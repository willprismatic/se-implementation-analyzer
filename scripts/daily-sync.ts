#!/usr/bin/env node

import { Pipeline } from '../src/pipeline.js';
import { GongClient } from '../src/clients/gong.client.js';
import { DatabaseService } from '../src/services/database.service.js';
import { config, validateConfig } from '../config/index.js';
import logger from '../src/utils/logger.js';

async function dailySync() {
  try {
    validateConfig();

    logger.info('Starting daily sync');

    // Calculate date range
    const toDate = new Date();
    const fromDate = new Date();
    fromDate.setDate(fromDate.getDate() - config.daysToLookBack);

    logger.info(`Fetching calls from ${fromDate.toISOString()} to ${toDate.toISOString()}`);

    // Fetch recent calls
    // Optional: Set title filter via environment variable GONG_TITLE_FILTER
    const titleFilter = process.env.GONG_TITLE_FILTER;
    const workspaceId = process.env.GONG_WORKSPACE_ID;

    if (titleFilter) {
      logger.info(`Using title filter: "${titleFilter}"`);
    }

    const gongClient = new GongClient();
    const calls = await gongClient.getRecentCalls(fromDate.toISOString(), toDate.toISOString(), {
      titleFilter,
      workspaceId,
    });

    logger.info(`Found ${calls.length} calls`);

    if (calls.length === 0) {
      logger.info('No new calls to process');
      process.exit(0);
    }

    // Filter out already processed calls
    const dbService = DatabaseService.getInstance();
    const unprocessedIds: string[] = [];

    for (const call of calls) {
      const transcript = dbService.getTranscript(call.id);
      if (!transcript || transcript.status === 'pending' || transcript.status === 'error') {
        unprocessedIds.push(call.id);
      }
    }

    logger.info(`${unprocessedIds.length} new transcripts to process`);

    if (unprocessedIds.length === 0) {
      logger.info('All transcripts already processed');
      process.exit(0);
    }

    // Process new transcripts
    const pipeline = await Pipeline.create();
    const results = await pipeline.processTranscriptBatch(unprocessedIds);

    // Log summary
    const successCount = results.length;
    const totalQAs = results.reduce((sum, r) => sum + r.qa_pairs_extracted, 0);
    const totalCategories = results.reduce((sum, r) => sum + r.new_categories_created, 0);

    logger.info('Daily sync complete');
    logger.info(`Processed: ${successCount}/${unprocessedIds.length} transcripts`);
    logger.info(`Q&A pairs extracted: ${totalQAs}`);
    logger.info(`New categories created: ${totalCategories}`);

    process.exit(0);
  } catch (error) {
    logger.error(`Daily sync failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    process.exit(1);
  }
}

dailySync();
