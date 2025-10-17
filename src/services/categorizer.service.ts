import { ClaudeClient } from '../clients/claude.client.js';
import { EmbeddingsService } from './embeddings.service.js';
import { DatabaseService } from './database.service.js';
import { QAPair, Category, CategorySuggestion } from '../types/index.js';
import logger from '../utils/logger.js';
import { sanitizeEnumName } from '../utils/validators.js';
import { config } from '../../config/index.js';

export class CategorizerService {
  constructor(
    private claudeClient: ClaudeClient,
    private embeddingsService: EmbeddingsService,
    private dbService: DatabaseService
  ) {}

  async categorizeQAPair(qa: QAPair): Promise<number> {
    logger.info(`\n${'='.repeat(80)}`);
    logger.info(`📋 Categorizing Q&A #${qa.id || 'unknown'}`);
    logger.info(`Question: "${qa.question.slice(0, 80)}..."`);
    logger.info(`${'='.repeat(80)}`);

    try {
      // Get all existing categories
      const categories = this.dbService.getAllCategories();
      logger.info(`📚 Found ${categories.length} existing categories in database`);
      if (categories.length > 0) {
        logger.debug(`Existing categories: ${categories.map(c => c.enum_name).join(', ')}`);
      }

      // Generate embedding for the Q&A question
      logger.debug(`🔢 Generating embedding for question...`);
      const qaEmbedding = await this.embeddingsService.generateEmbedding(qa.question);
      logger.debug(`✓ Embedding generated (${qaEmbedding.length} dimensions)`);

      // Find best matching category
      logger.debug(`🔍 Searching for best matching category...`);
      const bestMatch = await this.findBestCategoryMatch(qaEmbedding, categories);

      const threshold = config.similarityThreshold;
      const isAboveThreshold = bestMatch !== null && bestMatch.score >= threshold;

      if (bestMatch) {
        logger.info(`🎯 Best match: "${bestMatch.category.enum_name}" (similarity: ${bestMatch.score.toFixed(3)})`);
        logger.info(`📊 Threshold: ${threshold.toFixed(3)} | Above threshold: ${isAboveThreshold ? '✅ YES' : '❌ NO'}`);
      } else {
        logger.info(`🎯 No existing categories to match against (database empty)`);
      }

      // Call Claude for categorization decision
      logger.debug(`🤖 Calling Claude for categorization decision...`);
      const response = await this.claudeClient.categorizeQAPair(
        qa,
        categories,
        bestMatch?.category || null,
        bestMatch?.score || 0,
        threshold
      );

      logger.info(`🤖 Claude decision: action="${response.action}"`);
      if (response.action === 'match') {
        logger.info(`   → Match to: ${response.category_enum_name}`);
        logger.debug(`   → Reasoning: ${response.reasoning}`);
      } else if (response.action === 'create') {
        logger.info(`   → Create new: ${response.enum_name}`);
        logger.debug(`   → Display name: ${response.display_name}`);
        logger.debug(`   → Description: ${response.description}`);
        logger.debug(`   → Why distinct: ${response.why_distinct}`);
      }

      let categoryId: number;

      if (response.action === 'match' && response.category_enum_name) {
        // Match to existing category
        logger.debug(`🔍 Looking up category: ${response.category_enum_name}`);
        const category = this.dbService.getCategoryByEnum(response.category_enum_name);

        if (!category) {
          logger.error(`❌ Category ${response.category_enum_name} not found in database!`);
          logger.warn(`🔧 Fallback: Creating new category instead`);
          // Fallback: create new category
          categoryId = await this.createNewCategory(
            {
              enum_name: response.category_enum_name,
              display_name: response.category_enum_name.replace(/_/g, ' '),
              description: response.reasoning || 'Auto-created category',
              why_distinct: 'Fallback creation',
            },
            qa,
            qaEmbedding
          );
        } else {
          categoryId = category.id!;
          logger.debug(`✓ Found category ID: ${categoryId}`);
          logger.debug(`📈 Incrementing usage count...`);
          this.dbService.incrementCategoryUsage(categoryId);
          logger.info(`✅ Matched Q&A to existing category: ${category.enum_name} (ID: ${categoryId})`);
        }
      } else if (response.action === 'create') {
        logger.info(`🆕 Creating new category...`);
        // Create new category
        const suggestion: CategorySuggestion = {
          enum_name: sanitizeEnumName(response.enum_name || 'UNKNOWN'),
          display_name: response.display_name || 'Unknown',
          description: response.description || 'No description',
          why_distinct: response.why_distinct || 'No reason provided',
        };

        logger.debug(`   Sanitized enum: ${suggestion.enum_name}`);
        categoryId = await this.createNewCategory(suggestion, qa, qaEmbedding);
      } else {
        logger.error(`❌ Invalid categorization action: ${response.action}`);
        throw new Error('Invalid categorization response');
      }

      // Update Q&A with category assignment
      const similarity_score = bestMatch?.score || 0;
      logger.debug(`💾 Updating Q&A #${qa.id} with category_id=${categoryId}, similarity=${similarity_score.toFixed(3)}`);
      const stmt = this.dbService['db'].prepare(
        'UPDATE qa_pairs SET category_id = ?, similarity_score = ? WHERE id = ?'
      );
      stmt.run(categoryId, similarity_score, qa.id);
      logger.info(`✅ Successfully categorized Q&A #${qa.id} → Category ID ${categoryId}`);
      logger.info(`${'='.repeat(80)}\n`);

      return categoryId;
    } catch (error) {
      logger.error(`❌ Failed to categorize Q&A: ${error instanceof Error ? error.message : 'Unknown error'}`);
      logger.error(`Stack trace: ${error instanceof Error ? error.stack : 'N/A'}`);
      throw error;
    }
  }

  async findBestCategoryMatch(
    qaEmbedding: Float32Array,
    categories: Category[]
  ): Promise<{ category: Category; score: number } | null> {
    return this.embeddingsService.findMostSimilarCategory(qaEmbedding, categories);
  }

  async createNewCategory(
    suggestion: CategorySuggestion,
    qa: QAPair,
    qaEmbedding?: Float32Array
  ): Promise<number> {
    logger.info(`🆕 Creating new category: ${suggestion.enum_name}`);
    logger.debug(`   Display name: ${suggestion.display_name}`);
    logger.debug(`   Description: ${suggestion.description}`);

    // Check for duplicate
    logger.debug(`🔍 Checking for duplicate category...`);
    const duplicate = this.checkForDuplicateCategory(suggestion);
    if (duplicate) {
      logger.warn(`⚠️  Category ${suggestion.enum_name} already exists (ID: ${duplicate.id})`);
      logger.warn(`   Using existing category instead of creating duplicate`);
      return duplicate.id!;
    }
    logger.debug(`✓ No duplicate found, proceeding with creation`);

    // Generate embedding for the category description
    if (qaEmbedding) {
      logger.debug(`🔢 Using provided embedding for category`);
    } else {
      logger.debug(`🔢 Generating new embedding for category description...`);
    }
    const embedding = qaEmbedding || (await this.embeddingsService.generateEmbedding(suggestion.description));
    const embeddingBuffer = this.embeddingsService.embeddingToBuffer(embedding);
    logger.debug(`✓ Embedding prepared (${embedding.length} dimensions)`);

    // Create category
    const category: Category = {
      enum_name: suggestion.enum_name,
      display_name: suggestion.display_name,
      description: suggestion.description,
      example_questions: [qa.question],
      embedding: embeddingBuffer,
      created_by_qa_id: qa.id,
      usage_count: 1,
    };

    logger.debug(`💾 Saving category to database...`);
    const categoryId = this.dbService.saveCategory(category);
    logger.info(`✅ Category created successfully with ID: ${categoryId}`);

    // Log category creation
    logger.debug(`📊 Calculating similarity scores with other categories...`);
    const allCategories = this.dbService.getAllCategories();
    const scores = await this.embeddingsService.generateCategorySimilarityScores(
      embedding,
      allCategories.filter((c) => c.id !== categoryId)
    );
    logger.debug(`   Similarity scores: ${JSON.stringify(scores)}`);

    logger.debug(`📝 Logging category creation metadata...`);
    this.dbService.logCategoryCreation(categoryId, qa.id || null, suggestion.why_distinct, scores);
    logger.info(`✅ Category ${suggestion.enum_name} fully initialized`);

    return categoryId;
  }

  checkForDuplicateCategory(newCategory: CategorySuggestion): Category | null {
    const existing = this.dbService.getCategoryByEnum(newCategory.enum_name);
    return existing;
  }

  async categorizeBatch(qas: QAPair[]): Promise<void> {
    logger.info(`Categorizing ${qas.length} Q&A pairs`);

    for (let i = 0; i < qas.length; i++) {
      const qa = qas[i];

      try {
        logger.info(`[${i + 1}/${qas.length}] Categorizing Q&A #${qa.id}`);
        await this.categorizeQAPair(qa);
      } catch (error) {
        logger.error(
          `Failed to categorize Q&A #${qa.id}: ${error instanceof Error ? error.message : 'Unknown error'}`
        );
      }
    }

    logger.info('Batch categorization complete');
  }
}
