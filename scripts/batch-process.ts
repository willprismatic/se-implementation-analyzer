#!/usr/bin/env node

import { Command } from 'commander';
import cliProgress from 'cli-progress';
import { Pipeline } from '../src/pipeline.js';
import { GongClient } from '../src/clients/gong.client.js';
import { DatabaseService } from '../src/services/database.service.js';
import { validateConfig } from '../config/index.js';
import logger from '../src/utils/logger.js';

const program = new Command();

program
  .name('batch-process')
  .description('Process multiple historical transcripts')
  .option('-d, --days <number>', 'Look back this many days', '30')
  .option('-l, --limit <number>', 'Maximum number of transcripts to process', '50')
  .option('-t, --title <string>', 'Filter calls by title (case-insensitive substring match)')
  .option('-w, --workspace <id>', 'Filter calls by workspace ID')
  .parse(process.argv);

const options = program.opts();

async function main() {
  try {
    // Validate configuration
    validateConfig();

    const days = parseInt(options.days);
    const limit = parseInt(options.limit);
    const titleFilter = options.title;
    const workspaceId = options.workspace;

    console.log('\n='.repeat(60));
    console.log('Batch Processing Transcripts');
    console.log('='.repeat(60));
    console.log(`Looking back: ${days} days`);
    console.log(`Limit: ${limit} transcripts`);
    if (titleFilter) {
      console.log(`Title filter: "${titleFilter}"`);
    }
    if (workspaceId) {
      console.log(`Workspace ID: ${workspaceId}`);
    }
    console.log();

    // Calculate date range
    const toDate = new Date();
    const fromDate = new Date();
    fromDate.setDate(fromDate.getDate() - days);

    console.log(`From: ${fromDate.toISOString()}`);
    console.log(`To: ${toDate.toISOString()}\n`);

    // Fetch calls from Gong
    console.log('Fetching calls from Gong...');
    const gongClient = new GongClient();
    const calls = await gongClient.getRecentCalls(fromDate.toISOString(), toDate.toISOString(), {
      titleFilter,
      workspaceId,
    });

    console.log(`Found ${calls.length} calls\n`);

    if (calls.length === 0) {
      console.log('No calls found in the specified date range.');
      process.exit(0);
    }

    // Limit to specified number
    const callsToProcess = calls.slice(0, limit);
    const callIds = callsToProcess.map((call) => call.id);

    console.log(`Processing ${callIds.length} calls...\n`);

    // Check which calls are already processed
    const dbService = DatabaseService.getInstance();
    const unprocessedIds: string[] = [];

    for (const callId of callIds) {
      const transcript = dbService.getTranscript(callId);
      if (!transcript || transcript.status === 'error' || transcript.status === 'pending') {
        unprocessedIds.push(callId);
      } else if (transcript.status === 'completed') {
        console.log(`Skipping ${callId} (already processed)`);
      }
    }

    console.log(`\n${unprocessedIds.length} new transcripts to process\n`);

    if (unprocessedIds.length === 0) {
      console.log('All transcripts already processed.');
      process.exit(0);
    }

    // Create pipeline
    const pipeline = await Pipeline.create();

    // Create progress bar
    const progressBar = new cliProgress.SingleBar({
      format: 'Progress |{bar}| {percentage}% | {value}/{total} | Current: {current}',
      barCompleteChar: '\u2588',
      barIncompleteChar: '\u2591',
      hideCursor: true,
    });

    progressBar.start(unprocessedIds.length, 0, { current: 'Starting...' });

    // Process each transcript
    const results = [];
    let successCount = 0;
    let failCount = 0;

    for (let i = 0; i < unprocessedIds.length; i++) {
      const callId = unprocessedIds[i];

      progressBar.update(i, { current: callId });

      try {
        const stats = await pipeline.processTranscript(callId);
        results.push(stats);
        successCount++;
      } catch (error) {
        logger.error(`Failed to process ${callId}: ${error instanceof Error ? error.message : 'Unknown error'}`);
        failCount++;
      }
    }

    progressBar.update(unprocessedIds.length, { current: 'Complete' });
    progressBar.stop();

    // Display summary
    console.log('\n' + '='.repeat(60));
    console.log('Batch Processing Summary');
    console.log('='.repeat(60));
    console.log(`Total Processed: ${successCount + failCount}`);
    console.log(`Successful: ${successCount}`);
    console.log(`Failed: ${failCount}`);

    if (results.length > 0) {
      const totalQAs = results.reduce((sum, r) => sum + r.qa_pairs_extracted, 0);
      const totalCategories = results.reduce((sum, r) => sum + r.new_categories_created, 0);
      const totalTime = results.reduce((sum, r) => sum + r.processing_time_seconds, 0);
      const totalApiCalls = results.reduce((sum, r) => sum + r.api_calls_made, 0);

      console.log(`Total Q&A Pairs: ${totalQAs}`);
      console.log(`Total New Categories: ${totalCategories}`);
      console.log(`Total Processing Time: ${totalTime.toFixed(2)}s`);
      console.log(`Total API Calls: ${totalApiCalls}`);
    }

    console.log('='.repeat(60) + '\n');

    process.exit(failCount > 0 ? 1 : 0);
  } catch (error) {
    logger.error(`Batch processing failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    console.error('\n❌ Batch processing failed. Check logs for details.\n');
    process.exit(1);
  }
}

main();
