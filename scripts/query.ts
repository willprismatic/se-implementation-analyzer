#!/usr/bin/env node

import { Command } from 'commander';
import chalk from 'chalk';
import { DatabaseService } from '../src/services/database.service.js';
import logger from '../src/utils/logger.js';

const program = new Command();

program
  .name('query')
  .description('Query the Q&A database')
  .option('-s, --stats', 'Show summary statistics')
  .option('-c, --category <name>', 'Show Q&As for specific category')
  .option('-l, --list-categories', 'List all categories')
  .option('-t, --transcript <id>', 'Show Q&As for specific transcript')
  .parse(process.argv);

const options = program.opts();

function displayStats(dbService: DatabaseService): void {
  console.log('\n' + chalk.bold.cyan('='.repeat(60)));
  console.log(chalk.bold.cyan('Database Statistics'));
  console.log(chalk.bold.cyan('='.repeat(60)) + '\n');

  const stats = dbService.getSummaryStats();

  console.log(chalk.bold('Transcripts:'));
  console.log(`  Total: ${stats.total_transcripts}`);
  console.log(`  Completed: ${stats.completed_transcripts}`);

  console.log(chalk.bold('\nCategories:'));
  console.log(`  Total: ${stats.total_categories}`);

  console.log(chalk.bold('\nQ&A Pairs:'));
  console.log(`  Total: ${stats.total_qa_pairs}`);

  const avgQAsPerTranscript =
    stats.completed_transcripts > 0 ? (stats.total_qa_pairs / stats.completed_transcripts).toFixed(2) : 0;
  console.log(`  Average per transcript: ${avgQAsPerTranscript}`);

  const avgQAsPerCategory = stats.total_categories > 0 ? (stats.total_qa_pairs / stats.total_categories).toFixed(2) : 0;
  console.log(`  Average per category: ${avgQAsPerCategory}`);

  // Processing stats
  const processingStats = dbService.getProcessingStats();
  if (processingStats.length > 0) {
    const totalTime = processingStats.reduce((sum, s) => sum + s.processing_time_seconds, 0);
    const avgTime = (totalTime / processingStats.length).toFixed(2);

    console.log(chalk.bold('\nProcessing:'));
    console.log(`  Average time per transcript: ${avgTime}s`);
  }

  console.log('\n' + chalk.bold.cyan('='.repeat(60)) + '\n');
}

function listCategories(dbService: DatabaseService): void {
  console.log('\n' + chalk.bold.cyan('='.repeat(60)));
  console.log(chalk.bold.cyan('Categories'));
  console.log(chalk.bold.cyan('='.repeat(60)) + '\n');

  const categories = dbService.getAllCategories();

  if (categories.length === 0) {
    console.log('No categories found.');
    return;
  }

  console.log(`Total: ${categories.length}\n`);

  for (const category of categories) {
    console.log(chalk.bold.green(category.display_name));
    console.log(`  Enum: ${chalk.gray(category.enum_name)}`);
    console.log(`  Description: ${category.description}`);
    console.log(`  Usage Count: ${category.usage_count}`);
    console.log(`  Created: ${category.created_at}`);
    console.log();
  }

  console.log(chalk.bold.cyan('='.repeat(60)) + '\n');
}

function displayCategoryQAs(dbService: DatabaseService, categoryName: string): void {
  const category = dbService.getCategoryByEnum(categoryName);

  if (!category) {
    console.error(chalk.red(`\nCategory "${categoryName}" not found.\n`));
    process.exit(1);
  }

  console.log('\n' + chalk.bold.cyan('='.repeat(60)));
  console.log(chalk.bold.cyan(`Category: ${category.display_name}`));
  console.log(chalk.bold.cyan('='.repeat(60)) + '\n');

  console.log(chalk.bold('Enum:'), category.enum_name);
  console.log(chalk.bold('Description:'), category.description);
  console.log(chalk.bold('Usage Count:'), category.usage_count);
  console.log();

  const qas = dbService.getQAPairsByCategory(category.id!);

  if (qas.length === 0) {
    console.log('No Q&A pairs found for this category.');
    console.log('\n' + chalk.bold.cyan('='.repeat(60)) + '\n');
    return;
  }

  console.log(chalk.bold(`Q&A Pairs (${qas.length}):\n`));

  for (let i = 0; i < qas.length; i++) {
    const qa = qas[i];

    console.log(chalk.bold.yellow(`${i + 1}. ${qa.question}`));
    console.log(chalk.gray(`   Customer: ${qa.customer_speaker}`));
    console.log(chalk.gray(`   SE: ${qa.se_speaker}`));
    console.log(chalk.gray(`   Confidence: ${qa.confidence_score.toFixed(2)}`));
    console.log(chalk.gray(`   Transcript: ${qa.transcript_id}`));
    console.log();
    console.log(chalk.bold('   Answer:'));
    console.log(`   ${qa.answer.slice(0, 200)}${qa.answer.length > 200 ? '...' : ''}`);
    console.log();
    console.log(chalk.gray('-'.repeat(60)));
    console.log();
  }

  console.log(chalk.bold.cyan('='.repeat(60)) + '\n');
}

function displayTranscriptQAs(dbService: DatabaseService, transcriptId: string): void {
  const transcript = dbService.getTranscript(transcriptId);

  if (!transcript) {
    console.error(chalk.red(`\nTranscript "${transcriptId}" not found.\n`));
    process.exit(1);
  }

  console.log('\n' + chalk.bold.cyan('='.repeat(60)));
  console.log(chalk.bold.cyan(`Transcript: ${transcript.title}`));
  console.log(chalk.bold.cyan('='.repeat(60)) + '\n');

  console.log(chalk.bold('ID:'), transcript.id);
  console.log(chalk.bold('Customer:'), transcript.customer_name || 'N/A');
  console.log(chalk.bold('Date:'), transcript.call_date);
  console.log(chalk.bold('Status:'), transcript.status);
  console.log();

  const qas = dbService.getQAPairsByTranscript(transcriptId);

  if (qas.length === 0) {
    console.log('No Q&A pairs found for this transcript.');
    console.log('\n' + chalk.bold.cyan('='.repeat(60)) + '\n');
    return;
  }

  console.log(chalk.bold(`Q&A Pairs (${qas.length}):\n`));

  for (let i = 0; i < qas.length; i++) {
    const qa = qas[i];

    // Get category name
    const category = qa.category_id ? dbService.getAllCategories().find((c) => c.id === qa.category_id) : null;

    console.log(chalk.bold.yellow(`${i + 1}. ${qa.question}`));
    console.log(chalk.gray(`   Category: ${category ? category.display_name : 'Uncategorized'}`));
    console.log(chalk.gray(`   Customer: ${qa.customer_speaker}`));
    console.log(chalk.gray(`   SE: ${qa.se_speaker}`));
    console.log(chalk.gray(`   Confidence: ${qa.confidence_score.toFixed(2)}`));
    console.log();
    console.log(chalk.bold('   Answer:'));
    console.log(`   ${qa.answer.slice(0, 200)}${qa.answer.length > 200 ? '...' : ''}`);
    console.log();
    console.log(chalk.gray('-'.repeat(60)));
    console.log();
  }

  console.log(chalk.bold.cyan('='.repeat(60)) + '\n');
}

async function main() {
  try {
    const dbService = DatabaseService.getInstance();

    // Determine which query to run
    if (options.stats) {
      displayStats(dbService);
    } else if (options.listCategories) {
      listCategories(dbService);
    } else if (options.category) {
      displayCategoryQAs(dbService, options.category);
    } else if (options.transcript) {
      displayTranscriptQAs(dbService, options.transcript);
    } else {
      // Default: show stats
      displayStats(dbService);
    }
  } catch (error) {
    logger.error(`Query failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    console.error(chalk.red('\n❌ Query failed. Check logs for details.\n'));
    process.exit(1);
  }
}

main();
