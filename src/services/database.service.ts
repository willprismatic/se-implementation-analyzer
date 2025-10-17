import Database from 'better-sqlite3';
import * as fs from 'fs';
import * as path from 'path';
import { config } from '../../config/index.js';
import { Transcript, QAPair, Category, ProcessingStats } from '../types/index.js';
import logger from '../utils/logger.js';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export class DatabaseService {
  private static instance: DatabaseService | null = null;
  private db: Database.Database;

  private constructor() {
    this.db = new Database(config.dbPath);
    this.db.pragma('journal_mode = WAL');
  }

  static getInstance(): DatabaseService {
    if (!DatabaseService.instance) {
      DatabaseService.instance = new DatabaseService();
    }
    return DatabaseService.instance;
  }

  initDatabase(): void {
    logger.info('Initializing database');

    const schemaPath = path.resolve(__dirname, '../../config/database.sql');
    const schema = fs.readFileSync(schemaPath, 'utf-8');

    // Execute schema
    this.db.exec(schema);

    logger.info('Database initialized successfully');
  }

  // Transcript operations
  saveTranscript(transcript: Transcript): void {
    const stmt = this.db.prepare(`
      INSERT OR REPLACE INTO transcripts (
        id, title, customer_name, call_date, duration_seconds,
        participants, raw_content, status, processed_at, error_message
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    stmt.run(
      transcript.id,
      transcript.title,
      transcript.customer_name || null,
      transcript.call_date,
      transcript.duration_seconds,
      JSON.stringify(transcript.participants),
      transcript.raw_content,
      transcript.status,
      transcript.processed_at || null,
      transcript.error_message || null
    );

    logger.debug(`Saved transcript ${transcript.id}`);
  }

  getTranscript(callId: string): Transcript | null {
    const stmt = this.db.prepare('SELECT * FROM transcripts WHERE id = ?');
    const row = stmt.get(callId) as any;

    if (!row) return null;

    return {
      id: row.id,
      title: row.title,
      customer_name: row.customer_name,
      call_date: row.call_date,
      duration_seconds: row.duration_seconds,
      participants: JSON.parse(row.participants || '[]'),
      raw_content: row.raw_content,
      status: row.status,
      processed_at: row.processed_at,
      error_message: row.error_message,
      created_at: row.created_at,
    };
  }

  updateTranscriptStatus(callId: string, status: string, error?: string): void {
    const stmt = this.db.prepare(`
      UPDATE transcripts
      SET status = ?, error_message = ?, processed_at = datetime('now')
      WHERE id = ?
    `);

    stmt.run(status, error || null, callId);
    logger.debug(`Updated transcript ${callId} status to ${status}`);
  }

  getPendingTranscripts(): Transcript[] {
    const stmt = this.db.prepare("SELECT * FROM transcripts WHERE status = 'pending'");
    const rows = stmt.all() as any[];

    return rows.map((row) => ({
      id: row.id,
      title: row.title,
      customer_name: row.customer_name,
      call_date: row.call_date,
      duration_seconds: row.duration_seconds,
      participants: JSON.parse(row.participants || '[]'),
      raw_content: row.raw_content,
      status: row.status,
      processed_at: row.processed_at,
      error_message: row.error_message,
      created_at: row.created_at,
    }));
  }

  // Category operations
  saveCategory(category: Category): number {
    const stmt = this.db.prepare(`
      INSERT INTO categories (
        enum_name, display_name, description, example_questions,
        embedding, created_by_qa_id, usage_count
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    const result = stmt.run(
      category.enum_name,
      category.display_name,
      category.description,
      JSON.stringify(category.example_questions),
      category.embedding || null,
      category.created_by_qa_id || null,
      category.usage_count
    );

    logger.info(`Created category: ${category.enum_name} (ID: ${result.lastInsertRowid})`);
    return result.lastInsertRowid as number;
  }

  getAllCategories(): Category[] {
    const stmt = this.db.prepare('SELECT * FROM categories ORDER BY usage_count DESC');
    const rows = stmt.all() as any[];

    return rows.map((row) => ({
      id: row.id,
      enum_name: row.enum_name,
      display_name: row.display_name,
      description: row.description,
      example_questions: JSON.parse(row.example_questions || '[]'),
      embedding: row.embedding,
      created_at: row.created_at,
      created_by_qa_id: row.created_by_qa_id,
      usage_count: row.usage_count,
    }));
  }

  getCategoryByEnum(enumName: string): Category | null {
    const stmt = this.db.prepare('SELECT * FROM categories WHERE enum_name = ?');
    const row = stmt.get(enumName) as any;

    if (!row) return null;

    return {
      id: row.id,
      enum_name: row.enum_name,
      display_name: row.display_name,
      description: row.description,
      example_questions: JSON.parse(row.example_questions || '[]'),
      embedding: row.embedding,
      created_at: row.created_at,
      created_by_qa_id: row.created_by_qa_id,
      usage_count: row.usage_count,
    };
  }

  incrementCategoryUsage(categoryId: number): void {
    const stmt = this.db.prepare('UPDATE categories SET usage_count = usage_count + 1 WHERE id = ?');
    stmt.run(categoryId);
  }

  // QA Pair operations
  saveQAPair(qa: QAPair): number {
    const stmt = this.db.prepare(`
      INSERT INTO qa_pairs (
        transcript_id, question, answer, customer_speaker, se_speaker,
        category_id, confidence_score, similarity_score, timestamp_in_call
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const result = stmt.run(
      qa.transcript_id,
      qa.question,
      qa.answer,
      qa.customer_speaker,
      qa.se_speaker,
      qa.category_id || null,
      qa.confidence_score,
      qa.similarity_score || null,
      qa.timestamp_in_call || null
    );

    logger.debug(`Saved Q&A pair (ID: ${result.lastInsertRowid})`);
    return result.lastInsertRowid as number;
  }

  getQAPairsByCategory(categoryId: number): QAPair[] {
    const stmt = this.db.prepare('SELECT * FROM qa_pairs WHERE category_id = ? ORDER BY extracted_at DESC');
    const rows = stmt.all(categoryId) as any[];

    return rows.map((row) => ({
      id: row.id,
      transcript_id: row.transcript_id,
      question: row.question,
      answer: row.answer,
      customer_speaker: row.customer_speaker,
      se_speaker: row.se_speaker,
      category_id: row.category_id,
      confidence_score: row.confidence_score,
      similarity_score: row.similarity_score,
      timestamp_in_call: row.timestamp_in_call,
      extracted_at: row.extracted_at,
    }));
  }

  getQAPairsByTranscript(transcriptId: string): QAPair[] {
    const stmt = this.db.prepare('SELECT * FROM qa_pairs WHERE transcript_id = ? ORDER BY extracted_at');
    const rows = stmt.all(transcriptId) as any[];

    return rows.map((row) => ({
      id: row.id,
      transcript_id: row.transcript_id,
      question: row.question,
      answer: row.answer,
      customer_speaker: row.customer_speaker,
      se_speaker: row.se_speaker,
      category_id: row.category_id,
      confidence_score: row.confidence_score,
      similarity_score: row.similarity_score,
      timestamp_in_call: row.timestamp_in_call,
      extracted_at: row.extracted_at,
    }));
  }

  // Category creation log
  logCategoryCreation(
    categoryId: number,
    qaId: number | null,
    reasoning: string,
    scores: Record<string, number>
  ): void {
    const stmt = this.db.prepare(`
      INSERT INTO category_creation_log (
        category_id, qa_pair_id, reasoning, similarity_scores, threshold_used
      ) VALUES (?, ?, ?, ?, ?)
    `);

    stmt.run(categoryId, qaId, reasoning, JSON.stringify(scores), config.similarityThreshold);
  }

  // Processing stats
  saveProcessingStats(stats: ProcessingStats): void {
    const stmt = this.db.prepare(`
      INSERT INTO processing_stats (
        transcript_id, qa_pairs_extracted, new_categories_created,
        processing_time_seconds, api_calls_made
      ) VALUES (?, ?, ?, ?, ?)
    `);

    stmt.run(
      stats.transcript_id,
      stats.qa_pairs_extracted,
      stats.new_categories_created,
      stats.processing_time_seconds,
      stats.api_calls_made
    );
  }

  getProcessingStats(): ProcessingStats[] {
    const stmt = this.db.prepare('SELECT * FROM processing_stats ORDER BY timestamp DESC');
    const rows = stmt.all() as any[];

    return rows.map((row) => ({
      transcript_id: row.transcript_id,
      qa_pairs_extracted: row.qa_pairs_extracted,
      new_categories_created: row.new_categories_created,
      processing_time_seconds: row.processing_time_seconds,
      api_calls_made: row.api_calls_made,
    }));
  }

  // Export functionality
  exportCategoriesWithQAs(): any {
    const categories = this.getAllCategories();

    return categories.map((category) => {
      const qas = this.getQAPairsByCategory(category.id!);

      return {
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
      };
    });
  }

  getSummaryStats(): any {
    const totalTranscripts = this.db.prepare('SELECT COUNT(*) as count FROM transcripts').get() as any;
    const completedTranscripts = this.db
      .prepare("SELECT COUNT(*) as count FROM transcripts WHERE status = 'completed'")
      .get() as any;
    const totalQAs = this.db.prepare('SELECT COUNT(*) as count FROM qa_pairs').get() as any;
    const totalCategories = this.db.prepare('SELECT COUNT(*) as count FROM categories').get() as any;

    return {
      total_transcripts: totalTranscripts.count,
      completed_transcripts: completedTranscripts.count,
      total_qa_pairs: totalQAs.count,
      total_categories: totalCategories.count,
    };
  }

  close(): void {
    this.db.close();
  }
}
