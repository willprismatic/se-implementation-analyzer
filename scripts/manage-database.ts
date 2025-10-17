#!/usr/bin/env node

import { Command } from 'commander';
import chalk from 'chalk';
import { DatabaseService } from '../src/services/database.service.js';
import logger from '../src/utils/logger.js';

const program = new Command();

program
  .name('manage-database')
  .description('Manage database records (delete, view, clean)')
  .option('--delete-transcript <id>', 'Delete a transcript by ID')
  .option('--delete-category <id>', 'Delete a category by ID')
  .option('--delete-qa <id>', 'Delete a Q&A pair by ID')
  .option('--delete-all-transcripts', 'Delete ALL transcripts (use with caution!)')
  .option('--delete-all-categories', 'Delete ALL categories (use with caution!)')
  .option('--delete-all-qa', 'Delete ALL Q&A pairs (use with caution!)')
  .option('--reset-database', 'Reset entire database (use with extreme caution!)')
  .option('--confirm', 'Confirm dangerous operations')
  .parse(process.argv);

const options = program.opts();

async function main() {
  try {
    const dbService = DatabaseService.getInstance();

    // Single record deletions
    if (options.deleteTranscript) {
      await deleteTranscript(dbService, options.deleteTranscript);
    } else if (options.deleteCategory) {
      await deleteCategory(dbService, parseInt(options.deleteCategory));
    } else if (options.deleteQa) {
      await deleteQAPair(dbService, parseInt(options.deleteQa));
    }
    // Bulk deletions
    else if (options.deleteAllTranscripts) {
      await deleteAllTranscripts(dbService, options.confirm);
    } else if (options.deleteAllCategories) {
      await deleteAllCategories(dbService, options.confirm);
    } else if (options.deleteAllQa) {
      await deleteAllQA(dbService, options.confirm);
    } else if (options.resetDatabase) {
      await resetDatabase(dbService, options.confirm);
    } else {
      console.log(chalk.yellow('No operation specified. Use --help to see available commands.'));
      process.exit(1);
    }
  } catch (error) {
    logger.error(`Database operation failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    console.error(chalk.red(`\n❌ Operation failed: ${error instanceof Error ? error.message : 'Unknown error'}\n`));
    process.exit(1);
  }
}

async function deleteTranscript(dbService: DatabaseService, transcriptId: string): Promise<void> {
  console.log(chalk.cyan(`\nDeleting transcript: ${transcriptId}`));

  const transcript = dbService.getTranscript(transcriptId);
  if (!transcript) {
    console.log(chalk.red(`❌ Transcript ${transcriptId} not found`));
    process.exit(1);
  }

  console.log(chalk.gray(`Title: ${transcript.title}`));
  console.log(chalk.gray(`Status: ${transcript.status}`));

  // Get associated Q&As
  const qas = dbService.getQAPairsByTranscript(transcriptId);
  console.log(chalk.yellow(`⚠️  This will also delete ${qas.length} associated Q&A pairs`));

  const db = (dbService as any).db;
  db.prepare('DELETE FROM transcripts WHERE id = ?').run(transcriptId);

  console.log(chalk.green(`✅ Deleted transcript ${transcriptId} and ${qas.length} Q&A pairs\n`));
}

async function deleteCategory(dbService: DatabaseService, categoryId: number): Promise<void> {
  console.log(chalk.cyan(`\nDeleting category ID: ${categoryId}`));

  const categories = dbService.getAllCategories();
  const category = categories.find((c) => c.id === categoryId);

  if (!category) {
    console.log(chalk.red(`❌ Category ${categoryId} not found`));
    process.exit(1);
  }

  console.log(chalk.gray(`Name: ${category.display_name} (${category.enum_name})`));
  console.log(chalk.gray(`Description: ${category.description}`));

  // Get associated Q&As
  const qas = dbService.getQAPairsByCategory(categoryId);
  console.log(chalk.yellow(`⚠️  This will unlink ${qas.length} Q&A pairs (they won't be deleted)`));

  const db = (dbService as any).db;

  // Update Q&As to have no category
  db.prepare('UPDATE qa_pairs SET category_id = NULL WHERE category_id = ?').run(categoryId);

  // Delete category
  db.prepare('DELETE FROM categories WHERE id = ?').run(categoryId);

  console.log(chalk.green(`✅ Deleted category ${categoryId} and unlinked ${qas.length} Q&A pairs\n`));
}

async function deleteQAPair(dbService: DatabaseService, qaId: number): Promise<void> {
  console.log(chalk.cyan(`\nDeleting Q&A pair ID: ${qaId}`));

  const db = (dbService as any).db;
  const qa = db.prepare('SELECT * FROM qa_pairs WHERE id = ?').get(qaId);

  if (!qa) {
    console.log(chalk.red(`❌ Q&A pair ${qaId} not found`));
    process.exit(1);
  }

  console.log(chalk.gray(`Question: ${qa.question.slice(0, 100)}...`));
  console.log(chalk.gray(`Transcript: ${qa.transcript_id}`));

  db.prepare('DELETE FROM qa_pairs WHERE id = ?').run(qaId);

  console.log(chalk.green(`✅ Deleted Q&A pair ${qaId}\n`));
}

async function deleteAllTranscripts(dbService: DatabaseService, confirm: boolean): Promise<void> {
  if (!confirm) {
    console.log(chalk.red('\n⚠️  DANGEROUS OPERATION: This will delete ALL transcripts and associated Q&A pairs!'));
    console.log(chalk.yellow('Add --confirm flag to proceed.\n'));
    process.exit(1);
  }

  const stats = dbService.getSummaryStats();
  console.log(chalk.red(`\n⚠️  Deleting ${stats.total_transcripts} transcripts and ${stats.total_qa_pairs} Q&A pairs...`));

  const db = (dbService as any).db;
  db.prepare('DELETE FROM transcripts').run();

  console.log(chalk.green('✅ All transcripts deleted\n'));
}

async function deleteAllCategories(dbService: DatabaseService, confirm: boolean): Promise<void> {
  if (!confirm) {
    console.log(chalk.red('\n⚠️  DANGEROUS OPERATION: This will delete ALL categories!'));
    console.log(chalk.yellow('Q&A pairs will remain but will be uncategorized.'));
    console.log(chalk.yellow('Add --confirm flag to proceed.\n'));
    process.exit(1);
  }

  const stats = dbService.getSummaryStats();
  console.log(chalk.red(`\n⚠️  Deleting ${stats.total_categories} categories...`));

  const db = (dbService as any).db;
  db.prepare('UPDATE qa_pairs SET category_id = NULL').run();
  db.prepare('DELETE FROM categories').run();

  console.log(chalk.green('✅ All categories deleted\n'));
}

async function deleteAllQA(dbService: DatabaseService, confirm: boolean): Promise<void> {
  if (!confirm) {
    console.log(chalk.red('\n⚠️  DANGEROUS OPERATION: This will delete ALL Q&A pairs!'));
    console.log(chalk.yellow('Transcripts and categories will remain.'));
    console.log(chalk.yellow('Add --confirm flag to proceed.\n'));
    process.exit(1);
  }

  const stats = dbService.getSummaryStats();
  console.log(chalk.red(`\n⚠️  Deleting ${stats.total_qa_pairs} Q&A pairs...`));

  const db = (dbService as any).db;
  db.prepare('DELETE FROM qa_pairs').run();

  console.log(chalk.green('✅ All Q&A pairs deleted\n'));
}

async function resetDatabase(dbService: DatabaseService, confirm: boolean): Promise<void> {
  if (!confirm) {
    console.log(chalk.red('\n⚠️  EXTREME DANGER: This will DELETE EVERYTHING in the database!'));
    console.log(chalk.yellow('All transcripts, categories, Q&A pairs, and stats will be permanently deleted.'));
    console.log(chalk.yellow('Add --confirm flag to proceed.\n'));
    process.exit(1);
  }

  const stats = dbService.getSummaryStats();
  console.log(chalk.red('\n⚠️  RESETTING DATABASE...'));
  console.log(chalk.red(`   - ${stats.total_transcripts} transcripts`));
  console.log(chalk.red(`   - ${stats.total_categories} categories`));
  console.log(chalk.red(`   - ${stats.total_qa_pairs} Q&A pairs`));

  const db = (dbService as any).db;
  db.prepare('DELETE FROM processing_stats').run();
  db.prepare('DELETE FROM category_creation_log').run();
  db.prepare('DELETE FROM qa_pairs').run();
  db.prepare('DELETE FROM categories').run();
  db.prepare('DELETE FROM transcripts').run();

  // Reset auto-increment counters
  db.prepare('DELETE FROM sqlite_sequence').run();

  console.log(chalk.green('\n✅ Database reset complete\n'));
}

main();
