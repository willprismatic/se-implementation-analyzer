#!/usr/bin/env node

import { Command } from 'commander';
import * as fs from 'fs';
import * as path from 'path';
import { DatabaseService } from '../src/services/database.service.js';
import { config } from '../config/index.js';
import logger from '../src/utils/logger.js';

const program = new Command();

program
  .name('export')
  .description('Export Q&A data to various formats')
  .option('-f, --format <type>', 'Export format: json, markdown, csv', 'json')
  .option('-o, --output <file>', 'Output file path (optional)')
  .option('-c, --category <name>', 'Export only specific category')
  .parse(process.argv);

const options = program.opts();

function exportToJSON(data: any, outputPath: string): void {
  fs.writeFileSync(outputPath, JSON.stringify(data, null, 2));
  console.log(`✅ Exported to ${outputPath}`);
}

function exportToMarkdown(data: any, outputPath: string): void {
  let markdown = '# Implementation Q&A Categories\n\n';
  markdown += `Generated: ${new Date().toISOString()}\n\n`;
  markdown += `Total Categories: ${data.length}\n\n`;
  markdown += '---\n\n';

  for (const item of data) {
    const category = item.category;
    const qas = item.qa_pairs;

    markdown += `## ${category.display_name}\n\n`;
    markdown += `**Enum:** \`${category.enum_name}\`\n\n`;
    markdown += `**Description:** ${category.description}\n\n`;
    markdown += `**Usage Count:** ${category.usage_count}\n\n`;

    if (qas.length > 0) {
      markdown += `### Q&A Pairs (${qas.length})\n\n`;

      for (let i = 0; i < qas.length; i++) {
        const qa = qas[i];
        markdown += `#### ${i + 1}. ${qa.question}\n\n`;
        markdown += `**Customer:** ${qa.customer_speaker}\n\n`;
        markdown += `**Answer by ${qa.se_speaker}:**\n\n`;
        markdown += `${qa.answer}\n\n`;
        markdown += `*Confidence: ${qa.confidence_score.toFixed(2)} | Transcript: ${qa.transcript_id}*\n\n`;
        markdown += '---\n\n';
      }
    } else {
      markdown += '*No Q&A pairs yet*\n\n';
    }

    markdown += '\n\n';
  }

  fs.writeFileSync(outputPath, markdown);
  console.log(`✅ Exported to ${outputPath}`);
}

function exportToCSV(data: any, outputPath: string): void {
  let csv = 'Category,Category Display Name,Question,Answer,Customer Speaker,SE Speaker,Confidence,Transcript ID\n';

  for (const item of data) {
    const category = item.category;
    const qas = item.qa_pairs;

    for (const qa of qas) {
      const row = [
        escapeCsv(category.enum_name),
        escapeCsv(category.display_name),
        escapeCsv(qa.question),
        escapeCsv(qa.answer),
        escapeCsv(qa.customer_speaker),
        escapeCsv(qa.se_speaker),
        qa.confidence_score.toFixed(2),
        qa.transcript_id,
      ].join(',');

      csv += row + '\n';
    }
  }

  fs.writeFileSync(outputPath, csv);
  console.log(`✅ Exported to ${outputPath}`);
}

function escapeCsv(value: string): string {
  if (value.includes(',') || value.includes('"') || value.includes('\n')) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

function getDefaultOutputPath(format: string): string {
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, -5);
  const filename = `gong_qa_export_${timestamp}.${format}`;
  return path.join(config.exportsDir, filename);
}

async function main() {
  try {
    console.log('\n='.repeat(60));
    console.log('Exporting Q&A Data');
    console.log('='.repeat(60) + '\n');

    const format = options.format.toLowerCase();
    const outputPath = options.output || getDefaultOutputPath(format);

    if (!['json', 'markdown', 'csv'].includes(format)) {
      console.error('Invalid format. Supported formats: json, markdown, csv');
      process.exit(1);
    }

    // Get data from database
    const dbService = DatabaseService.getInstance();

    let data: any;

    if (options.category) {
      console.log(`Filtering by category: ${options.category}`);
      const category = dbService.getCategoryByEnum(options.category);

      if (!category) {
        console.error(`Category ${options.category} not found`);
        process.exit(1);
      }

      const qas = dbService.getQAPairsByCategory(category.id!);

      data = [
        {
          category: {
            enum_name: category.enum_name,
            display_name: category.display_name,
            description: category.description,
            usage_count: category.usage_count,
            created_at: category.created_at,
          },
          qa_pairs: qas.map((qa) => ({
            question: qa.question,
            answer: qa.answer,
            customer_speaker: qa.customer_speaker,
            se_speaker: qa.se_speaker,
            confidence_score: qa.confidence_score,
            transcript_id: qa.transcript_id,
          })),
        },
      ];
    } else {
      console.log('Exporting all categories...');
      data = dbService.exportCategoriesWithQAs();
    }

    console.log(`Found ${data.length} categories\n`);

    // Export based on format
    switch (format) {
      case 'json':
        exportToJSON(data, outputPath);
        break;
      case 'markdown':
        exportToMarkdown(data, outputPath);
        break;
      case 'csv':
        exportToCSV(data, outputPath);
        break;
    }

    console.log('\n' + '='.repeat(60));
    console.log('Export Complete');
    console.log('='.repeat(60) + '\n');
  } catch (error) {
    logger.error(`Export failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    console.error('\n❌ Export failed. Check logs for details.\n');
    process.exit(1);
  }
}

main();
