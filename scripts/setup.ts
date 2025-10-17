#!/usr/bin/env node

import { DatabaseService } from '../src/services/database.service.js';
import { EmbeddingsService } from '../src/services/embeddings.service.js';
import { validateConfig } from '../config/index.js';
import logger from '../src/utils/logger.js';
import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function setup() {
  console.log('\n='.repeat(60));
  console.log('Gong Q&A Extractor - Setup');
  console.log('='.repeat(60) + '\n');

  try {
    // Step 1: Check .env file
    console.log('Step 1: Checking environment configuration...');
    const envPath = path.resolve(__dirname, '../.env');

    if (!fs.existsSync(envPath)) {
      console.log('⚠️  .env file not found');
      console.log('Creating .env from .env.example...');

      const examplePath = path.resolve(__dirname, '../.env.example');
      fs.copyFileSync(examplePath, envPath);

      console.log('✅ Created .env file');
      console.log('\n⚠️  IMPORTANT: Please edit .env and add your API keys before continuing!\n');
      process.exit(0);
    }

    // Step 2: Validate configuration
    console.log('Step 2: Validating configuration...');
    try {
      validateConfig();
      console.log('✅ Configuration valid');
    } catch (error) {
      console.error('❌ Configuration error:', error instanceof Error ? error.message : 'Unknown error');
      console.log('\nPlease check your .env file and ensure all required keys are set.');
      process.exit(1);
    }

    // Step 3: Initialize database
    console.log('\nStep 3: Initializing database...');
    const dbService = DatabaseService.getInstance();
    dbService.initDatabase();
    console.log('✅ Database initialized');

    // Step 4: Download and cache embedding model
    console.log('\nStep 4: Loading embedding model (this may take a few minutes on first run)...');
    const embeddingsService = await EmbeddingsService.getInstance();

    if (embeddingsService.isModelLoaded()) {
      console.log('✅ Embedding model loaded successfully');

      // Test embedding generation
      const testEmbedding = await embeddingsService.generateEmbedding('test');
      console.log(`✅ Test embedding generated (dimension: ${testEmbedding.length})`);
    } else {
      console.error('❌ Failed to load embedding model');
      process.exit(1);
    }

    // Step 5: Display summary
    console.log('\n' + '='.repeat(60));
    console.log('Setup Complete!');
    console.log('='.repeat(60));
    console.log('\nNext steps:');
    console.log('1. Test your API connections: npm run test-connection');
    console.log('2. Process a single transcript: npm run process:single -- --call-id <id>');
    console.log('3. Process historical transcripts: npm run process:batch -- --days 30');
    console.log('\nFor more information, see README.md\n');
  } catch (error) {
    logger.error(`Setup failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    console.error('\n❌ Setup failed. Check logs for details.\n');
    process.exit(1);
  }
}

setup();
