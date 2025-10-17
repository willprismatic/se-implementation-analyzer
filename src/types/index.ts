export interface Participant {
  name: string;
  email?: string;
  role?: string;
  is_customer: boolean;
}

export interface Transcript {
  id: string;
  title: string;
  customer_name?: string;
  call_date: string;
  duration_seconds: number;
  participants: Participant[];
  raw_content: string;
  status: 'pending' | 'processing' | 'completed' | 'error';
  processed_at?: string;
  error_message?: string;
  created_at?: string;
}

export interface QAPair {
  id?: number;
  transcript_id?: string;
  question: string;
  answer: string;
  customer_speaker: string;
  se_speaker: string;
  confidence_score: number;
  category_id?: number;
  similarity_score?: number;
  timestamp_in_call?: string;
  extracted_at?: string;
}

export interface Category {
  id?: number;
  enum_name: string;
  display_name: string;
  description: string;
  example_questions: string[];
  embedding?: Buffer;
  created_at?: string;
  created_by_qa_id?: number;
  usage_count: number;
}

export interface CategorySuggestion {
  enum_name: string;
  display_name: string;
  description: string;
  why_distinct: string;
  qa_pair_id?: number;
  similarity_scores?: Record<string, number>;
}

export interface ProcessingStats {
  transcript_id: string;
  qa_pairs_extracted: number;
  new_categories_created: number;
  processing_time_seconds: number;
  api_calls_made: number;
}

export interface GongCall {
  id: string;
  url: string;
  title: string;
  scheduled?: string;
  started: string;
  duration: number;
  primaryUserId?: string;
  direction?: 'Inbound' | 'Outbound' | 'Conference' | 'Unknown';
  system?: string;
  scope?: 'Internal' | 'External' | 'Unknown';
  media?: 'Video' | 'Audio';
  language?: string;
  workspaceId?: string;
  sdrDisposition?: string;
  clientUniqueId?: string;
  customData?: string;
  purpose?: string;
  meetingUrl?: string;
  isPrivate?: boolean;
  calendarEventId?: string;
  parties?: Array<{
    name: string;
    emailAddress?: string;
  }>;
}

export interface GongCallsResponse {
  requestId: string;
  records: {
    totalRecords: number;
    currentPageSize: number;
    currentPageNumber: number;
    cursor?: string;
  };
  calls: GongCall[];
}

export interface GongTranscriptResponse {
  requestId: string;
  records: {
    totalRecords: number;
    currentPageSize: number;
    currentPageNumber: number;
    cursor?: string;
  };
  callTranscripts: Array<{
    callId: string;
    transcript: Array<{
      speakerId: string;
      topic?: string;
      sentences: Array<{
        start: number;
        end: number;
        text: string;
      }>;
    }>;
  }>;
}

export interface GongTranscript {
  callId: string;
  transcript: Array<{
    speakerId: string;
    topic?: string;
    sentences: Array<{
      start: number;
      end: number;
      text: string;
    }>;
  }>;
}

export interface ExtractionResponse {
  question: string;
  answer: string;
  customer_speaker: string;
  se_speaker: string;
  confidence: number;
}

export interface CategorizationResponse {
  action: 'match' | 'create';
  category_enum_name?: string;
  reasoning?: string;
  enum_name?: string;
  display_name?: string;
  description?: string;
  why_distinct?: string;
}
