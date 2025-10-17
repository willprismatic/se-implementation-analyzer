#!/usr/bin/env node

import { GongClient } from '../src/clients/gong.client.js';
import { ClaudeClient } from '../src/clients/claude.client.js';
import { validateConfig } from '../config/index.js';
import logger from '../src/utils/logger.js';

async function testConnections() {
  console.log('\n='.repeat(60));
  console.log('Testing API Connections');
  console.log('='.repeat(60) + '\n');

  try {
    // Validate config
    console.log('Validating configuration...');
    validateConfig();
    console.log('✅ Configuration valid\n');

    // Test Gong API
    console.log('Testing Gong API connection...');
    const gongClient = new GongClient();

    try {
      const success = await gongClient.testConnection();
      if (success) {
        console.log('✅ Gong API: Connected successfully\n');
      } else {
        console.log('❌ Gong API: Connection failed\n');
      }
    } catch (error) {
      console.error('❌ Gong API: Connection failed');
      console.error(`   Error: ${error instanceof Error ? error.message : 'Unknown error'}\n`);
    }

    // Test Claude API
    console.log('Testing Claude API connection...');
    const claudeClient = new ClaudeClient();

    try {
      const success = await claudeClient.testConnection();
      if (success) {
        console.log('✅ Claude API: Connected successfully\n');
      } else {
        console.log('❌ Claude API: Connection failed\n');
      }
    } catch (error) {
      console.error('❌ Claude API: Connection failed');
      console.error(`   Error: ${error instanceof Error ? error.message : 'Unknown error'}\n`);
    }

    console.log('='.repeat(60));
    console.log('Connection test complete');
    console.log('='.repeat(60) + '\n');
  } catch (error) {
    logger.error(`Test failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    console.error('\n❌ Connection test failed. Check your .env configuration.\n');
    process.exit(1);
  }
}

testConnections();
