import { pipeline, FeatureExtractionPipeline } from '@xenova/transformers';
import { config } from '../../config/index.js';
import { Category } from '../types/index.js';
import logger from '../utils/logger.js';

export class EmbeddingsService {
  private static instance: EmbeddingsService | null = null;
  private model: FeatureExtractionPipeline | null = null;
  private modelLoaded = false;

  private constructor() {}

  static async getInstance(): Promise<EmbeddingsService> {
    if (!EmbeddingsService.instance) {
      EmbeddingsService.instance = new EmbeddingsService();
      await EmbeddingsService.instance.loadModel();
    }
    return EmbeddingsService.instance;
  }

  private async loadModel(): Promise<void> {
    if (this.modelLoaded) return;

    try {
      logger.info(`Loading embedding model: ${config.embeddingModel}`);
      this.model = await pipeline('feature-extraction', config.embeddingModel);
      this.modelLoaded = true;
      logger.info('Embedding model loaded successfully');
    } catch (error) {
      logger.error(`Failed to load embedding model: ${error instanceof Error ? error.message : 'Unknown error'}`);
      throw error;
    }
  }

  async generateEmbedding(text: string): Promise<Float32Array> {
    if (!this.model) {
      throw new Error('Embedding model not loaded');
    }

    try {
      // Clean and truncate text
      const cleanText = text.trim().slice(0, 512); // Most models have token limits

      const output = await this.model(cleanText, {
        pooling: 'mean',
        normalize: true,
      });

      // Extract the embedding data
      const embeddingData = output.data;

      // Convert to Float32Array if not already
      if (embeddingData instanceof Float32Array) {
        return embeddingData;
      }

      // Handle array-like data
      if (Array.isArray(embeddingData)) {
        return new Float32Array(embeddingData);
      }

      // Handle typed arrays
      if (ArrayBuffer.isView(embeddingData)) {
        return new Float32Array(embeddingData.buffer, embeddingData.byteOffset, embeddingData.byteLength / Float32Array.BYTES_PER_ELEMENT);
      }

      // Fallback for unknown types - convert to array first
      return new Float32Array(Array.from(embeddingData as any));
    } catch (error) {
      logger.error(`Failed to generate embedding: ${error instanceof Error ? error.message : 'Unknown error'}`);
      throw error;
    }
  }

  embeddingToBuffer(embedding: Float32Array): Buffer {
    return Buffer.from(embedding.buffer);
  }

  bufferToEmbedding(buffer: Buffer): Float32Array {
    return new Float32Array(buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength));
  }

  cosineSimilarity(emb1: Float32Array, emb2: Float32Array): number {
    if (emb1.length !== emb2.length) {
      throw new Error('Embeddings must have the same length');
    }

    let dotProduct = 0;
    let norm1 = 0;
    let norm2 = 0;

    for (let i = 0; i < emb1.length; i++) {
      dotProduct += emb1[i] * emb2[i];
      norm1 += emb1[i] * emb1[i];
      norm2 += emb2[i] * emb2[i];
    }

    if (norm1 === 0 || norm2 === 0) {
      return 0;
    }

    return dotProduct / (Math.sqrt(norm1) * Math.sqrt(norm2));
  }

  async findMostSimilarCategory(
    qaEmbedding: Float32Array,
    categories: Category[]
  ): Promise<{ category: Category; score: number } | null> {
    if (categories.length === 0) {
      return null;
    }

    let bestMatch: { category: Category; score: number } | null = null;
    let highestScore = -1;

    for (const category of categories) {
      if (!category.embedding) {
        logger.warn(`Category ${category.enum_name} has no embedding, skipping`);
        continue;
      }

      const categoryEmbedding = this.bufferToEmbedding(category.embedding);
      const similarity = this.cosineSimilarity(qaEmbedding, categoryEmbedding);

      if (similarity > highestScore) {
        highestScore = similarity;
        bestMatch = { category, score: similarity };
      }
    }

    if (bestMatch) {
      logger.debug(
        `Best category match: ${bestMatch.category.enum_name} (score: ${bestMatch.score.toFixed(3)})`
      );
    }

    return bestMatch;
  }

  async generateCategorySimilarityScores(
    qaEmbedding: Float32Array,
    categories: Category[]
  ): Promise<Record<string, number>> {
    const scores: Record<string, number> = {};

    for (const category of categories) {
      if (!category.embedding) continue;

      const categoryEmbedding = this.bufferToEmbedding(category.embedding);
      const similarity = this.cosineSimilarity(qaEmbedding, categoryEmbedding);
      scores[category.enum_name] = similarity;
    }

    return scores;
  }

  isModelLoaded(): boolean {
    return this.modelLoaded;
  }
}
