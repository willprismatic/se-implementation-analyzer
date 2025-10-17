import logger from './logger.js';
import { config } from '../../config/index.js';

export interface RetryOptions {
  maxRetries?: number;
  delaySeconds?: number;
  exponentialBackoff?: boolean;
  onRetry?: (error: Error, attempt: number) => void;
}

export async function withRetry<T>(
  fn: () => Promise<T>,
  options: RetryOptions = {}
): Promise<T> {
  const {
    maxRetries = config.maxRetries,
    delaySeconds = config.retryDelaySeconds,
    exponentialBackoff = true,
    onRetry,
  } = options;

  let lastError: Error;

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error as Error;

      if (attempt === maxRetries) {
        logger.error(`Failed after ${maxRetries} attempts: ${lastError.message}`);
        throw lastError;
      }

      const delay = exponentialBackoff
        ? delaySeconds * Math.pow(2, attempt - 1)
        : delaySeconds;

      logger.warn(
        `Attempt ${attempt}/${maxRetries} failed: ${lastError.message}. Retrying in ${delay}s...`
      );

      if (onRetry) {
        onRetry(lastError, attempt);
      }

      await sleep(delay * 1000);
    }
  }

  throw lastError!;
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class RateLimiter {
  private queue: Array<() => void> = [];
  private running = 0;
  private lastRequestTime = 0;

  constructor(
    private maxRequestsPerSecond: number,
    private maxConcurrent: number = 1
  ) {}

  async execute<T>(fn: () => Promise<T>): Promise<T> {
    await this.waitForSlot();

    this.running++;
    try {
      const now = Date.now();
      const timeSinceLastRequest = now - this.lastRequestTime;
      const minInterval = 1000 / this.maxRequestsPerSecond;

      if (timeSinceLastRequest < minInterval) {
        await sleep(minInterval - timeSinceLastRequest);
      }

      this.lastRequestTime = Date.now();
      return await fn();
    } finally {
      this.running--;
      this.processQueue();
    }
  }

  private waitForSlot(): Promise<void> {
    if (this.running < this.maxConcurrent) {
      return Promise.resolve();
    }

    return new Promise((resolve) => {
      this.queue.push(resolve);
    });
  }

  private processQueue(): void {
    if (this.queue.length > 0 && this.running < this.maxConcurrent) {
      const resolve = this.queue.shift()!;
      resolve();
    }
  }
}
