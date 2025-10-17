-- Table 1: Transcripts
CREATE TABLE IF NOT EXISTS transcripts (
    id TEXT PRIMARY KEY,
    title TEXT,
    customer_name TEXT,
    call_date TEXT,
    duration_seconds INTEGER,
    participants TEXT,
    raw_content TEXT,
    processed_at TEXT,
    status TEXT CHECK(status IN ('pending', 'processing', 'completed', 'error')),
    error_message TEXT,
    created_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_transcripts_status ON transcripts(status);
CREATE INDEX IF NOT EXISTS idx_transcripts_call_date ON transcripts(call_date);

-- Table 2: Categories
CREATE TABLE IF NOT EXISTS categories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    enum_name TEXT UNIQUE NOT NULL,
    display_name TEXT NOT NULL,
    description TEXT NOT NULL,
    example_questions TEXT,
    embedding BLOB,
    created_at TEXT DEFAULT (datetime('now')),
    created_by_qa_id INTEGER,
    usage_count INTEGER DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_categories_enum_name ON categories(enum_name);
CREATE INDEX IF NOT EXISTS idx_categories_usage ON categories(usage_count DESC);

-- Table 3: QA Pairs
CREATE TABLE IF NOT EXISTS qa_pairs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    transcript_id TEXT NOT NULL,
    question TEXT NOT NULL,
    answer TEXT NOT NULL,
    customer_speaker TEXT,
    se_speaker TEXT,
    category_id INTEGER,
    confidence_score REAL,
    similarity_score REAL,
    timestamp_in_call TEXT,
    extracted_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (transcript_id) REFERENCES transcripts(id) ON DELETE CASCADE,
    FOREIGN KEY (category_id) REFERENCES categories(id)
);

CREATE INDEX IF NOT EXISTS idx_qa_transcript ON qa_pairs(transcript_id);
CREATE INDEX IF NOT EXISTS idx_qa_category ON qa_pairs(category_id);
CREATE INDEX IF NOT EXISTS idx_qa_confidence ON qa_pairs(confidence_score);

-- Table 4: Category Creation Log
CREATE TABLE IF NOT EXISTS category_creation_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    category_id INTEGER NOT NULL,
    qa_pair_id INTEGER,
    reasoning TEXT,
    similarity_scores TEXT,
    threshold_used REAL,
    created_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (category_id) REFERENCES categories(id),
    FOREIGN KEY (qa_pair_id) REFERENCES qa_pairs(id)
);

-- Table 5: Processing Stats
CREATE TABLE IF NOT EXISTS processing_stats (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    transcript_id TEXT NOT NULL,
    qa_pairs_extracted INTEGER,
    new_categories_created INTEGER,
    processing_time_seconds REAL,
    api_calls_made INTEGER,
    timestamp TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (transcript_id) REFERENCES transcripts(id)
);
