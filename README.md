# Prismatic Implementation Q&A Extraction System

An automated system that extracts **Prismatic-specific** implementation Q&A pairs from Gong sales demo transcripts and categorizes them using AI.

## Overview

This Node.js/TypeScript system processes Gong call transcripts to:
- Extract questions and answers **about implementing Prismatic** using context-aware AI
- Intelligently identify implementation Q&As even without explicit "Prismatic" mentions
- Filter out non-implementation questions (pricing, logistics, etc.)
- Automatically categorize Q&As using semantic similarity
- Create new categories when existing ones don't fit
- Store everything in a local SQLite database
- Export results in multiple formats (JSON, Markdown, CSV)

**Key Feature: Context-Aware Extraction** - The system uses Claude AI to understand conversational context, extracting implementation questions like "How do we configure OAuth?" or "Can customers customize the UI?" without requiring "Prismatic" to be mentioned every time. See [CONTEXT_AWARE_EXTRACTION.md](CONTEXT_AWARE_EXTRACTION.md) for details.

## Features

- **Context-Aware Extraction**: Claude AI understands conversational context - no keyword spam needed!
- **Smart Filtering**: Filters out pricing/logistics, keeps implementation questions
- **Auto-Categorization**: Semantic similarity matching with Transformers.js
- **Smart Category Creation**: Automatically creates new implementation-specific categories
- **Rate Limiting**: Respects Gong API limits (3 req/sec)
- **Retry Logic**: Handles failures gracefully with exponential backoff
- **Progress Tracking**: Visual progress bars for batch operations
- **Multiple Export Formats**: JSON, Markdown, and CSV exports
- **CLI-First**: Easy to use command-line interface

## Technical Stack

- **Runtime**: Node.js 18+
- **Language**: TypeScript
- **Database**: SQLite (better-sqlite3)
- **AI Models**:
  - Claude Sonnet 4.5 (extraction & categorization)
  - all-MiniLM-L6-v2 (embeddings)
- **APIs**: Gong API, Anthropic API

## Documentation

- [QUICKSTART.md](QUICKSTART.md) - 5-minute getting started guide
- [CONTEXT_AWARE_EXTRACTION.md](CONTEXT_AWARE_EXTRACTION.md) - How context-aware extraction works
- [CATEGORIZATION_LOGGING_GUIDE.md](CATEGORIZATION_LOGGING_GUIDE.md) - **Debug categorization with enhanced logging** (NEW!)
- [TESTING_THE_FIXES.md](TESTING_THE_FIXES.md) - Test recent Claude response handling fixes
- [TROUBLESHOOTING.md](TROUBLESHOOTING.md) - Common issues and solutions
- [PRISMATIC_FOCUS.md](PRISMATIC_FOCUS.md) - How Prismatic filtering works
- [CLAUDE_RESPONSE_HANDLING.md](CLAUDE_RESPONSE_HANDLING.md) - Response format handling
- [PERFORMANCE_OPTIMIZATIONS.md](PERFORMANCE_OPTIMIZATIONS.md) - Performance improvements
- [TITLE_FILTER_FEATURE.md](TITLE_FILTER_FEATURE.md) - Using title filters
- [GONG_API_FIXES.md](GONG_API_FIXES.md) - Gong API implementation details

## Prerequisites

- Node.js 18 or higher
- Gong API credentials (Access Key & Secret)
- Anthropic API key
- ~2GB free disk space (for embedding models)

## Installation

1. **Clone the repository**
   ```bash
   cd Implementation-Analyzer
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Build TypeScript**
   ```bash
   npm run build
   ```

4. **Run setup**
   ```bash
   npm run setup
   ```

   This will:
   - Create `.env` file from `.env.example`
   - Initialize the SQLite database
   - Download the embedding model (may take a few minutes)

5. **Configure API keys**

   Edit `.env` file and add your credentials:
   ```env
   GONG_ACCESS_KEY=your_gong_access_key
   GONG_ACCESS_KEY_SECRET=your_gong_secret
   ANTHROPIC_API_KEY=your_anthropic_key
   LOG_LEVEL=INFO
   ```

6. **Test connections**
   ```bash
   npm run test-connection
   ```

## Usage

### Process a Single Transcript

```bash
npm run process:single -- --call-id <gong-call-id>
```

Example:
```bash
npm run process:single -- --call-id 8234567890123456789
```

### Batch Process Historical Transcripts

```bash
npm run process:batch -- --days 30 --limit 50
```

Options:
- `--days <number>`: Look back this many days (default: 30)
- `--limit <number>`: Maximum transcripts to process (default: 50)
- `--title <string>`: Filter calls by title (case-insensitive substring match)
- `--workspace <id>`: Filter calls by workspace ID

Examples:
```bash
# Process last 7 days, limit 10 transcripts
npm run process:batch -- --days 7 --limit 10

# Process only calls with "Demo" in the title
npm run process:batch -- --days 30 --title "Demo"

# Process only "Discovery Call" transcripts
npm run process:batch -- --days 30 --title "Discovery Call" --limit 20

# Combine filters
npm run process:batch -- --days 7 --title "Demo" --limit 5
```

### Daily Sync (for Cron)

```bash
npm run sync:daily
```

This fetches and processes new transcripts from the last 7 days. Perfect for cron jobs:

```bash
# Run daily at 9 AM
0 9 * * * cd /path/to/gong-qa-extractor && npm run sync:daily

# With title filter (only process "Demo" calls)
0 9 * * * cd /path/to/gong-qa-extractor && GONG_TITLE_FILTER="Demo" npm run sync:daily
```

**Optional Environment Variables for Daily Sync:**
- `GONG_TITLE_FILTER`: Filter transcripts by title substring
- `GONG_WORKSPACE_ID`: Filter by workspace ID

### Query the Database

**Show summary statistics:**
```bash
npm run query -- --stats
```

**List all categories:**
```bash
npm run query -- --list-categories
```

**Show Q&As for a specific category:**
```bash
npm run query -- --category OAUTH_MIGRATION
```

**Show Q&As for a transcript:**
```bash
npm run query -- --transcript <call-id>
```

### Export Data

**Export to JSON:**
```bash
npm run export -- --format json --output results.json
```

**Export to Markdown:**
```bash
npm run export -- --format markdown --output results.md
```

**Export to CSV:**
```bash
npm run export -- --format csv --output results.csv
```

**Export specific category:**
```bash
npm run export -- --format json --category OAUTH_MIGRATION --output oauth.json
```

### Manage Database

**Delete a specific transcript by ID:**
```bash
npm run db:manage -- --delete-transcript <call-id>
```

**Delete a specific category by ID:**
```bash
npm run db:manage -- --delete-category <category-id>
```

**Delete a specific Q&A pair by ID:**
```bash
npm run db:manage -- --delete-qa <qa-id>
```

**Delete all transcripts (requires confirmation):**
```bash
npm run db:manage -- --delete-all-transcripts --confirm
```

**Delete all categories (requires confirmation):**
```bash
npm run db:manage -- --delete-all-categories --confirm
```

**Delete all Q&A pairs (requires confirmation):**
```bash
npm run db:manage -- --delete-all-qa --confirm
```

**Reset entire database (requires confirmation):**
```bash
npm run db:manage -- --reset-database --confirm
```

**Examples:**
```bash
# Delete a transcript that was processed incorrectly
npm run db:manage -- --delete-transcript 6117572379015405443

# Delete a duplicate category
npm run db:manage -- --delete-category 5

# Remove a bad Q&A extraction
npm run db:manage -- --delete-qa 123

# Start fresh (deletes everything!)
npm run db:manage -- --reset-database --confirm
```

**⚠️ Warning:** Deletion operations are permanent! Bulk operations require `--confirm` flag for safety.

## Project Structure

```
gong-qa-extractor/
├── config/
│   ├── index.ts              # Configuration management
│   ├── prompts.ts            # AI prompt templates
│   └── database.sql          # Database schema
│
├── src/
│   ├── types/
│   │   └── index.ts          # TypeScript interfaces
│   │
│   ├── clients/
│   │   ├── gong.client.ts    # Gong API wrapper
│   │   └── claude.client.ts  # Claude API wrapper
│   │
│   ├── services/
│   │   ├── extractor.service.ts    # Q&A extraction
│   │   ├── categorizer.service.ts  # Categorization logic
│   │   ├── embeddings.service.ts   # Semantic similarity
│   │   └── database.service.ts     # SQLite operations
│   │
│   ├── utils/
│   │   ├── logger.ts         # Winston logger
│   │   ├── retry.ts          # Retry & rate limiting
│   │   └── validators.ts     # Data validation
│   │
│   └── pipeline.ts           # Main orchestration
│
├── scripts/
│   ├── setup.ts              # Initial setup
│   ├── test-connection.ts    # Test API connections
│   ├── process-single.ts     # Process one transcript
│   ├── batch-process.ts      # Batch processing
│   ├── daily-sync.ts         # Daily sync for cron
│   ├── export.ts             # Export to files
│   └── query.ts              # Query database
│
└── data/
    ├── raw/                  # Raw Gong transcripts
    ├── processed/            # Processed results
    ├── exports/              # Exported files
    └── implementation_qa.db  # SQLite database
```

## How It Works

### 1. Extraction Phase

The system uses Claude AI to analyze call transcripts and extract **Prismatic-specific** implementation Q&As. It looks for questions about:
- Prismatic embedded marketplace setup
- Prismatic integration builder and custom components
- Prismatic OAuth, authentication, and connections
- Prismatic webhooks, triggers, and data flows
- Prismatic error handling and monitoring
- Prismatic configuration wizards and deployment
- Prismatic API and SDK usage
- Migrating to Prismatic, onboarding timelines

**What gets filtered out:**
- ❌ Questions about customer's own product
- ❌ Questions about third-party APIs (Salesforce, HubSpot, etc.)
- ❌ Pricing and licensing questions
- ❌ General demos without implementation details

### 2. Categorization Phase

For each extracted Q&A:
1. Generate semantic embedding of the question
2. Compare with existing category embeddings (cosine similarity)
3. If similarity >= 0.75: Assign to that category
4. If similarity < 0.75: Ask Claude to create a new category

### 3. Smart Category Creation

When creating new categories, Claude:
- Suggests an enum name (e.g., `OAUTH_MIGRATION`)
- Provides a display name (e.g., "OAuth Migration")
- Writes a description
- Explains why it's distinct from existing categories

### 4. Quality Controls

- Confidence threshold: 0.6 (filters low-quality extractions)
- Similarity threshold: 0.75 (prevents duplicate categories)
- Validation: All Q&As validated before saving
- Error handling: Failures logged, processing continues

## Database Schema

### Tables

1. **transcripts**: Stores Gong call metadata
2. **categories**: Implementation question categories
3. **qa_pairs**: Extracted Q&A pairs
4. **category_creation_log**: Audit trail for new categories
5. **processing_stats**: Performance metrics

## Configuration

Edit `config/index.ts` to customize:

```typescript
export const config = {
  similarityThreshold: 0.75,      // Category matching threshold
  confidenceThreshold: 0.6,        // Minimum confidence for Q&As
  maxRetries: 3,                   // API retry attempts
  retryDelaySeconds: 5,            // Delay between retries
  daysToLookBack: 7,               // For daily sync
  claudeModel: 'claude-sonnet-4-5-20250929',
  embeddingModel: 'Xenova/all-MiniLM-L6-v2',
};
```

## API Rate Limits

### Gong API
- 3 requests per second
- 10,000 requests per day

The system automatically rate-limits to stay within these bounds.

### Anthropic API
- Standard usage limits apply
- Each transcript requires 1+ API calls (extraction + categorization per Q&A)
- Estimate: ~5-10 API calls per transcript

## Troubleshooting

### Issue: "Missing required configuration"
**Solution**: Check that `.env` file exists and contains all required keys.

### Issue: Embedding model download fails
**Solution**: Ensure you have stable internet and ~2GB free disk space. The model downloads to `~/.cache/huggingface/`.

### Issue: Gong API 429 errors
**Solution**: The rate limiter should prevent this, but if it happens, increase retry delays in `config/index.ts`.

### Issue: Low extraction quality
**Solution**: Adjust `confidenceThreshold` in config, or modify prompts in `config/prompts.ts`.

### Issue: Too many duplicate categories
**Solution**: Increase `similarityThreshold` to 0.80 or higher.

## Performance

**Typical processing time per transcript:**
- Fetching: 2-5 seconds
- Extraction: 5-10 seconds
- Categorization: 2-5 seconds per Q&A
- **Total**: 15-60 seconds (depends on Q&A count)

**For 50 transcripts:**
- Expected time: 15-45 minutes
- API calls: 250-500
- Cost: ~$5-15 (Anthropic API)

## Logging

Logs are written to:
- Console (colored output)
- `logs/gong_qa_extractor.log` (all logs)
- `logs/errors.log` (errors only)

Log levels: DEBUG, INFO, WARN, ERROR

Change level in `.env`:
```env
LOG_LEVEL=DEBUG
```

## Development

### Run in watch mode
```bash
npm run dev
```

### Run tests
```bash
npm test
```

### Lint code
```bash
npm run lint
```

## Export Examples

### JSON Export Structure
```json
[
  {
    "category": {
      "enum_name": "OAUTH_MIGRATION",
      "display_name": "OAuth Migration",
      "description": "Questions about OAuth setup and migration",
      "usage_count": 12
    },
    "qa_pairs": [
      {
        "question": "How do we migrate from API keys to OAuth?",
        "answer": "You'll need to...",
        "customer_speaker": "John Doe",
        "se_speaker": "Jane Smith",
        "confidence_score": 0.95,
        "transcript_id": "abc123"
      }
    ]
  }
]
```

## Roadmap

Future enhancements:
- [ ] Web UI for browsing Q&As
- [ ] Slack/email notifications
- [ ] Integration with Notion/Confluence
- [ ] Multi-language support
- [ ] Advanced analytics dashboard
- [ ] Category merging tools

## Support

For issues or questions:
1. Check logs in `logs/` directory
2. Review configuration in `.env` and `config/index.ts`
3. Run `npm run test-connection` to verify API access
4. Open an issue on GitHub

## License

MIT License - See LICENSE file for details

## Contributing

Contributions welcome! Please:
1. Fork the repository
2. Create a feature branch
3. Add tests for new functionality
4. Submit a pull request

## Acknowledgments

- Gong.io for their comprehensive API
- Anthropic for Claude AI
- Hugging Face for Transformers.js
- The open-source community

---

**Built with Node.js, TypeScript, and AI** ✨
