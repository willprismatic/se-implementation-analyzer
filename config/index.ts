import * as dotenv from 'dotenv';
import * as path from 'path';
import * as fs from 'fs';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config();

export const config = {
  // Base paths
  baseDir: path.resolve(__dirname, '..'),
  dataDir: path.resolve(__dirname, '../data'),
  rawDir: path.resolve(__dirname, '../data/raw'),
  processedDir: path.resolve(__dirname, '../data/processed'),
  exportsDir: path.resolve(__dirname, '../data/exports'),
  dbPath: path.resolve(__dirname, '../data/implementation_qa.db'),
  logsDir: path.resolve(__dirname, '../logs'),

  // API Keys
  gongAccessKey: process.env.GONG_ACCESS_KEY || '',
  gongAccessKeySecret: process.env.GONG_ACCESS_KEY_SECRET || '',
  anthropicApiKey: process.env.ANTHROPIC_API_KEY || '',

  // Gong API Settings
  gongApiBaseUrl: 'https://api.gong.io/v2',
  gongRateLimitPerSecond: 3,
  gongRateLimitPerDay: 10000,

  // Processing Settings
  similarityThreshold: 0.75,
  confidenceThreshold: 0.6,
  maxRetries: 3,
  retryDelaySeconds: 5,

  // Embedding Model
  embeddingModel: 'Xenova/all-MiniLM-L6-v2',

  // Claude API Settings
  claudeModel: 'claude-sonnet-4-5-20250929',
  claudeMaxTokens: 4096,
  claudeTemperature: 0.0,

  // Daily Sync Settings
  daysToLookBack: 7,
  batchSize: 10,

  // Logging
  logLevel: (process.env.LOG_LEVEL || 'INFO') as 'DEBUG' | 'INFO' | 'WARN' | 'ERROR',
};

// Ensure directories exist
[config.dataDir, config.rawDir, config.processedDir, config.exportsDir, config.logsDir].forEach(
  (dir) => {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }
);

export function validateConfig(): void {
  const required = [
    'gongAccessKey',
    'gongAccessKeySecret',
    'anthropicApiKey',
  ];

  const missing = required.filter((key) => !config[key as keyof typeof config]);

  if (missing.length > 0) {
    throw new Error(`Missing required configuration: ${missing.join(', ')}`);
  }
}
