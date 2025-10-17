#!/usr/bin/env node

import { Command } from 'commander';
import { Pipeline } from '../src/pipeline.js';
import { validateConfig } from '../config/index.js';
import logger from '../src/utils/logger.js';

const program = new Command();

program
  .name('process-single')
  .description('Process a single Gong transcript by call ID')
  .requiredOption('-c, --call-id <id>', 'Gong call ID to process')
  .parse(process.argv);

const options = program.opts();

async function main() {
  try {
    // Validate configuration
    validateConfig();

    console.log('\n='.repeat(60));
    console.log(`Processing Call ID: ${options.callId}`);
    console.log('='.repeat(60) + '\n');

    // Create pipeline
    const pipeline = await Pipeline.create();

    // Process transcript
    const stats = await pipeline.processTranscript(options.callId);

    console.log('\n='.repeat(60));
    console.log('Processing Summary');
    console.log('='.repeat(60));
    console.log(`Call ID: ${stats.transcript_id}`);
    console.log(`Q&A Pairs Extracted: ${stats.qa_pairs_extracted}`);
    console.log(`New Categories Created: ${stats.new_categories_created}`);
    console.log(`Processing Time: ${stats.processing_time_seconds.toFixed(2)}s`);
    console.log(`API Calls Made: ${stats.api_calls_made}`);
    console.log('='.repeat(60) + '\n');

    process.exit(0);
  } catch (error) {
    logger.error(`Failed to process transcript: ${error instanceof Error ? error.message : 'Unknown error'}`);
    console.error('\n❌ Processing failed. Check logs for details.\n');
    process.exit(1);
  }
}

main();
