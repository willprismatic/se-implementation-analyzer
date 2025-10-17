import { QAPair, ExtractionResponse, CategorizationResponse } from '../types/index.js';
import logger from './logger.js';

export function validateQAPair(qa: Partial<QAPair>): qa is QAPair {
  if (!qa.question || typeof qa.question !== 'string' || qa.question.trim().length === 0) {
    logger.warn('Invalid Q&A: missing or empty question');
    return false;
  }

  if (!qa.answer || typeof qa.answer !== 'string' || qa.answer.trim().length === 0) {
    logger.warn('Invalid Q&A: missing or empty answer');
    return false;
  }

  if (!qa.customer_speaker || typeof qa.customer_speaker !== 'string') {
    logger.warn('Invalid Q&A: missing customer speaker');
    return false;
  }

  if (!qa.se_speaker || typeof qa.se_speaker !== 'string') {
    logger.warn('Invalid Q&A: missing SE speaker');
    return false;
  }

  if (
    typeof qa.confidence_score !== 'number' ||
    qa.confidence_score < 0 ||
    qa.confidence_score > 1
  ) {
    logger.warn('Invalid Q&A: invalid confidence score');
    return false;
  }

  // Additional validation: Basic sanity check only
  // Trust Claude's extraction but filter out obvious non-implementation questions
  if (!isImplementationRelated(qa.question, qa.answer)) {
    logger.warn(`Filtered out non-implementation Q&A: "${qa.question.slice(0, 80)}..."`);
    return false;
  }

  return true;
}

/**
 * Validates that a Q&A pair is about implementation (not pricing, logistics, etc.).
 * Uses minimal keyword matching to filter out obviously irrelevant questions.
 * Trusts Claude's extraction for context-aware Prismatic identification.
 */
export function isImplementationRelated(question: string, answer: string): boolean {
  const combinedText = `${question} ${answer}`.toLowerCase();

  // Filter out obvious non-implementation questions
  const nonImplementationPatterns = [
    /\b(pricing|price|cost|how much|budget|quote)\b/i,
    /\b(schedule|calendar|meeting|call|follow.?up)\b/i,
    /\b(contract|agreement|legal|terms|sla)\b/i,
    /\b(can you show me|demo|walk.?through)\b/i, // Only generic demo requests
  ];

  const isNonImplementation = nonImplementationPatterns.some((pattern) =>
    pattern.test(combinedText)
  );

  if (isNonImplementation) {
    logger.debug('Q&A is about pricing/logistics, not implementation');
    return false;
  }

  // If it passes the non-implementation filter, trust Claude's extraction
  // Claude has been instructed to extract only implementation Q&As with context awareness
  return true;
}

/**
 * Legacy function - kept for backward compatibility but no longer used in validation.
 * Use isImplementationRelated instead, which trusts Claude's context-aware extraction.
 */
export function isPrismaticRelated(question: string, answer: string): boolean {
  return isImplementationRelated(question, answer);
}

export function validateExtractionResponse(
  response: any
): response is ExtractionResponse[] {
  if (!Array.isArray(response)) {
    logger.warn('Extraction response is not an array');
    return false;
  }

  return response.every((item) => {
    return (
      typeof item.question === 'string' &&
      typeof item.answer === 'string' &&
      typeof item.customer_speaker === 'string' &&
      typeof item.se_speaker === 'string' &&
      typeof item.confidence === 'number'
    );
  });
}

export function validateCategorizationResponse(
  response: any
): response is CategorizationResponse {
  if (!response || typeof response !== 'object') {
    logger.warn('Categorization response is not an object');
    return false;
  }

  if (response.action !== 'match' && response.action !== 'create') {
    logger.warn('Categorization response has invalid action');
    return false;
  }

  if (response.action === 'match') {
    return typeof response.category_enum_name === 'string';
  }

  if (response.action === 'create') {
    return (
      typeof response.enum_name === 'string' &&
      typeof response.display_name === 'string' &&
      typeof response.description === 'string' &&
      typeof response.why_distinct === 'string'
    );
  }

  return false;
}

export function sanitizeEnumName(name: string): string {
  return name
    .toUpperCase()
    .replace(/[^A-Z0-9_]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '');
}

export function parseJsonSafely<T>(jsonString: string, context: string): T | null {
  try {
    // Try to extract JSON from markdown code blocks
    let cleanedJson = jsonString;

    const jsonMatch = jsonString.match(/```json\s*([\s\S]*?)\s*```/);
    if (jsonMatch) {
      cleanedJson = jsonMatch[1];
    }

    // Remove any leading/trailing non-JSON content
    const trimmed = cleanedJson.trim();

    // Find JSON array or object boundaries
    // Prefer array over object (use Math.min to get whichever comes first)
    const firstArrayBracket = trimmed.indexOf('[');
    const firstObjectBrace = trimmed.indexOf('{');

    let firstBrace: number;
    if (firstArrayBracket !== -1 && firstObjectBrace !== -1) {
      // Both found - use whichever comes first
      firstBrace = Math.min(firstArrayBracket, firstObjectBrace);
    } else if (firstArrayBracket !== -1) {
      // Only array found
      firstBrace = firstArrayBracket;
    } else if (firstObjectBrace !== -1) {
      // Only object found
      firstBrace = firstObjectBrace;
    } else {
      // Neither found
      firstBrace = -1;
    }

    if (firstBrace === -1) {
      throw new Error('No JSON structure found');
    }

    // Find the matching closing brace/bracket
    let lastBrace = -1;
    const isArray = trimmed[firstBrace] === '[';
    const openChar = isArray ? '[' : '{';
    const closeChar = isArray ? ']' : '}';
    let depth = 0;
    let inString = false;
    let escapeNext = false;

    for (let i = firstBrace; i < trimmed.length; i++) {
      const char = trimmed[i];

      if (escapeNext) {
        escapeNext = false;
        continue;
      }

      if (char === '\\') {
        escapeNext = true;
        continue;
      }

      if (char === '"') {
        inString = !inString;
        continue;
      }

      if (inString) continue;

      if (char === openChar) depth++;
      if (char === closeChar) {
        depth--;
        if (depth === 0) {
          lastBrace = i;
          break;
        }
      }
    }

    if (lastBrace === -1) {
      // Fallback to simple lastIndexOf if parsing fails
      lastBrace = Math.max(trimmed.lastIndexOf('}'), trimmed.lastIndexOf(']'));
    }

    if (firstBrace !== -1 && lastBrace !== -1) {
      cleanedJson = trimmed.slice(firstBrace, lastBrace + 1);
    }

    return JSON.parse(cleanedJson);
  } catch (error) {
    logger.error(`Failed to parse JSON in ${context}: ${error instanceof Error ? error.message : 'Unknown error'}`);
    logger.debug(`Raw response (first 500 chars): ${jsonString.slice(0, 500)}`);
    logger.debug(`Raw response (last 200 chars): ...${jsonString.slice(-200)}`);
    return null;
  }
}

export function isValidCallId(callId: string): boolean {
  return /^[a-zA-Z0-9_-]+$/.test(callId);
}

export function isValidDate(dateString: string): boolean {
  const date = new Date(dateString);
  return !isNaN(date.getTime());
}
