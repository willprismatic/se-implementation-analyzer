import Anthropic from '@anthropic-ai/sdk';
import { config } from '../../config/index.js';
import {
  EXTRACTION_SYSTEM_PROMPT,
  extractionUserPrompt,
  CATEGORIZATION_SYSTEM_PROMPT,
  categorizationUserPrompt,
} from '../../config/prompts.js';
import { QAPair, Category, CategorizationResponse, ExtractionResponse } from '../types/index.js';
import logger from '../utils/logger.js';
import {
  parseJsonSafely,
  validateExtractionResponse,
  validateCategorizationResponse,
} from '../utils/validators.js';
import { withRetry } from '../utils/retry.js';

export class ClaudeClient {
  private client: Anthropic;
  private apiCallCount = 0;

  constructor() {
    this.client = new Anthropic({
      apiKey: config.anthropicApiKey,
    });
  }

  async extractQAPairs(transcript: string): Promise<QAPair[]> {
    logger.info('Extracting Q&A pairs from transcript');

    return withRetry(async () => {
      this.apiCallCount++;

      const response = await this.client.messages.create({
        model: config.claudeModel,
        max_tokens: config.claudeMaxTokens,
        temperature: config.claudeTemperature,
        system: EXTRACTION_SYSTEM_PROMPT,
        messages: [
          {
            role: 'user',
            content: extractionUserPrompt(transcript),
          },
        ],
      });

      logger.debug(`Claude API response received (${response.content.length} content blocks)`);
      logger.debug(`Stop reason: ${response.stop_reason}`);

      const responseText = response.content[0].type === 'text' ? response.content[0].text : '';

      logger.debug(`Claude response length: ${responseText.length} characters`);

      // Console log for debugging - show raw Claude response
      console.log('\n' + '='.repeat(80));
      console.log('📤 CLAUDE EXTRACTION RAW RESPONSE:');
      console.log('='.repeat(80));
      console.log(responseText);
      console.log('='.repeat(80) + '\n');

      let parsed = parseJsonSafely<ExtractionResponse[]>(responseText, 'extraction');

      if (!parsed) {
        logger.error('Failed to parse JSON from Claude response');
        logger.debug('This might indicate Claude returned explanation text instead of pure JSON');
        console.log('❌ PARSING FAILED - Could not extract JSON from response');
        return [];
      }

      console.log('✅ JSON PARSED SUCCESSFULLY');
      console.log('Parsed type:', Array.isArray(parsed) ? `Array (${parsed.length} items)` : typeof parsed);
      console.log('Parsed data:', JSON.stringify(parsed, null, 2));

      // Handle case where Claude returns an object instead of an array
      if (!Array.isArray(parsed)) {
        logger.warn('Claude returned an object instead of an array');
        logger.debug(`Response type: ${typeof parsed}, keys: ${Object.keys(parsed).join(', ')}`);
        console.log('⚠️  Response is an object, not an array. Looking for array inside...');

        // Check if it's an object with a results/items/qa_pairs array property
        if (typeof parsed === 'object' && parsed !== null) {
          const possibleArrayKeys = ['results', 'items', 'qa_pairs', 'qas', 'data', 'extractions'];
          for (const key of possibleArrayKeys) {
            if (key in parsed && Array.isArray((parsed as any)[key])) {
              logger.info(`Found array under key '${key}', using that instead`);
              console.log(`✅ Found array under key '${key}'`);
              parsed = (parsed as any)[key];
              break;
            }
          }
        }

        // If still not an array, wrap it or return empty
        if (!Array.isArray(parsed)) {
          logger.error('Could not find array in response, returning empty array');
          console.log('❌ Could not find array in object, returning empty');
          return [];
        }
      }

      if (!validateExtractionResponse(parsed)) {
        logger.error('Invalid extraction response format');

        // Use type assertion to help TypeScript with narrowing
        const parsedData: any = parsed;
        logger.debug(`Parsed data type: ${Array.isArray(parsedData) ? 'array' : typeof parsedData}`);

        if (Array.isArray(parsedData)) {
          logger.debug(`Array length: ${parsedData.length}`);
          if (parsedData.length > 0) {
            const firstItem = parsedData[0];
            logger.debug(`First item keys: ${Object.keys(firstItem).join(', ')}`);
            logger.debug(`First item structure: ${JSON.stringify(firstItem, null, 2)}`);

            // Check what fields are missing
            const requiredFields = ['question', 'answer', 'customer_speaker', 'se_speaker', 'confidence'];
            const missingFields = requiredFields.filter(field => !(field in firstItem));
            if (missingFields.length > 0) {
              logger.error(`Missing required fields: ${missingFields.join(', ')}`);
            }
          } else {
            logger.debug('Array is empty - Claude found no Prismatic implementation Q&As');
          }
        }

        return [];
      }

      // Convert ExtractionResponse to QAPair format
      const qaPairs: QAPair[] = parsed.map((item) => ({
        question: item.question,
        answer: item.answer,
        customer_speaker: item.customer_speaker,
        se_speaker: item.se_speaker,
        confidence_score: item.confidence,
      }));

      logger.info(`Extracted ${qaPairs.length} Q&A pairs`);
      return qaPairs;
    });
  }

  async categorizeQAPair(
    qa: QAPair,
    categories: Category[],
    closestCategory: Category | null,
    similarityScore: number,
    threshold: number
  ): Promise<CategorizationResponse> {
    logger.debug(`Categorizing Q&A: "${qa.question.slice(0, 50)}..."`);

    const isAboveThreshold = closestCategory !== null && similarityScore >= threshold;

    const existingCategoriesText =
      categories.length > 0
        ? categories
            .map(
              (cat) =>
                `- ${cat.enum_name}: ${cat.display_name}\n  ${cat.description}\n  Examples: ${cat.example_questions.join('; ')}`
            )
            .join('\n\n')
        : 'No existing categories yet.';

    const closestCategoryName = closestCategory?.enum_name || 'None';

    return withRetry(async () => {
      this.apiCallCount++;

      const response = await this.client.messages.create({
        model: config.claudeModel,
        max_tokens: config.claudeMaxTokens,
        temperature: config.claudeTemperature,
        system: CATEGORIZATION_SYSTEM_PROMPT,
        messages: [
          {
            role: 'user',
            content: categorizationUserPrompt(
              qa.question,
              qa.answer,
              existingCategoriesText,
              closestCategoryName,
              similarityScore,
              threshold,
              isAboveThreshold
            ),
          },
        ],
      });

      const responseText = response.content[0].type === 'text' ? response.content[0].text : '';

      // Console log for debugging - show raw Claude response
      console.log('\n' + '='.repeat(80));
      console.log('📤 CLAUDE CATEGORIZATION RAW RESPONSE:');
      console.log('='.repeat(80));
      console.log(responseText);
      console.log('='.repeat(80));

      const parsed = parseJsonSafely<CategorizationResponse>(responseText, 'categorization');

      if (!parsed || !validateCategorizationResponse(parsed)) {
        logger.error('Invalid categorization response format');
        console.log('❌ CATEGORIZATION PARSING FAILED');
        console.log('Parsed data:', JSON.stringify(parsed, null, 2));

        // Fallback: if we have a close match, use it
        if (isAboveThreshold && closestCategory) {
          console.log('⚠️  Using fallback - matching to closest category');
          return {
            action: 'match',
            category_enum_name: closestCategory.enum_name,
            reasoning: 'Fallback to closest match due to invalid AI response',
          };
        }
        throw new Error('Invalid categorization response and no fallback available');
      }

      console.log('✅ CATEGORIZATION PARSED SUCCESSFULLY');
      console.log('Action:', parsed.action);
      console.log('Full response:', JSON.stringify(parsed, null, 2));
      console.log('='.repeat(80) + '\n');

      logger.debug(`Categorization result: ${parsed.action}`);
      return parsed;
    });
  }

  getApiCallCount(): number {
    return this.apiCallCount;
  }

  resetApiCallCount(): void {
    this.apiCallCount = 0;
  }

  async testConnection(): Promise<boolean> {
    try {
      const response = await this.client.messages.create({
        model: config.claudeModel,
        max_tokens: 100,
        messages: [
          {
            role: 'user',
            content: 'Respond with "OK"',
          },
        ],
      });

      const responseText = response.content[0].type === 'text' ? response.content[0].text : '';
      logger.info('Claude API connection successful');
      return responseText.includes('OK');
    } catch (error) {
      logger.error(`Claude API connection failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
      return false;
    }
  }
}
