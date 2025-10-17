import winston from 'winston';
import { config } from '../../config/index.js';
import * as path from 'path';

const logFormat = winston.format.combine(
  winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
  winston.format.errors({ stack: true }),
  winston.format.printf(({ timestamp, level, message, stack }) => {
    if (stack) {
      return `${timestamp} [${level.toUpperCase()}]: ${message}\n${stack}`;
    }
    return `${timestamp} [${level.toUpperCase()}]: ${message}`;
  })
);

const logger = winston.createLogger({
  level: config.logLevel.toLowerCase(),
  format: logFormat,
  transports: [
    // Console transport
    new winston.transports.Console({
      format: winston.format.combine(
        winston.format.colorize(),
        logFormat
      ),
    }),
    // File transport
    new winston.transports.File({
      filename: path.join(config.logsDir, 'gong_qa_extractor.log'),
      maxsize: 10485760, // 10MB
      maxFiles: 5,
    }),
    // Error-specific file
    new winston.transports.File({
      filename: path.join(config.logsDir, 'errors.log'),
      level: 'error',
      maxsize: 10485760,
      maxFiles: 5,
    }),
  ],
});

export default logger;
