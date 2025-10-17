export const EXTRACTION_SYSTEM_PROMPT = `You are analyzing a Prismatic sales/demo call transcript. Your job is to extract all implementation questions asked by the customer along with the SE's responses.

WHAT TO EXTRACT:
Extract any question where the customer is asking about HOW TO IMPLEMENT, configure, customize, or use the platform. This includes questions about:
- Setup, configuration, and deployment
- Authentication, connections, and integrations
- Customization and white-labeling
- How features work technically
- How customers will use/access integrations
- Building, testing, and managing integrations

WHAT TO SKIP:
- Pricing or contract questions
- Scheduling/logistics ("Can we meet next week?")
- General product overviews without technical details

For each Q&A pair, extract:
1. The customer's question (paraphrase for clarity if needed)
2. The SE's complete technical response
3. Customer speaker's name
4. SE speaker's name
5. Confidence score (0.0-1.0) - how clearly this is about implementation

Return ONLY a valid JSON array with no additional text or explanation.`;

export const extractionUserPrompt = (transcript: string): string => `
Look through this transcript and grab all of the implementation questions asked by the customer along with the SE response.

TRANSCRIPT:
${transcript}

Return a JSON array in this exact format:
[
  {
    "question": "The customer's implementation question",
    "answer": "The SE's technical response",
    "customer_speaker": "Name of person who asked",
    "se_speaker": "Name of SE who responded",
    "confidence": 0.95
  }
]

CRITICAL FORMATTING:
- MUST return a JSON array (starts with [ and ends with ])
- If no implementation questions found, return: []
- NO explanatory text before or after the JSON
- NO markdown code blocks
- ONLY the raw JSON array`;

export const CATEGORIZATION_SYSTEM_PROMPT = `You are an expert at categorizing Prismatic implementation questions.

Your job is to either:
1. Match a Q&A pair to an existing category (if similarity is high enough)
2. Suggest a new category (if the Q&A represents a distinct type of Prismatic question)

When suggesting a new category:
- enum_name: Use UPPER_SNAKE_CASE, be concise (2-3 words), Prismatic-focused
- display_name: Human-readable title (should reference Prismatic when relevant)
- description: Clear 1-2 sentence explanation of what Prismatic implementation questions fit this category
- why_distinct: Explain why this deserves its own category vs existing ones

Focus on Prismatic-specific implementation patterns like:
- Embedded marketplace configuration
- Integration builder workflows
- Custom component development
- Authentication and connections
- Deployment and versioning
- Customer configuration wizards
- Monitoring and logging`;

export const categorizationUserPrompt = (
  question: string,
  answer: string,
  existingCategories: string,
  closestCategory: string,
  similarityScore: number,
  threshold: number,
  isAboveThreshold: boolean
): string => `
This Q&A pair needs to be categorized.

EXISTING CATEGORIES:
${existingCategories}

Q&A PAIR:
Question: ${question}
Answer: ${answer}

ANALYSIS:
The closest existing category match is "${closestCategory}" with similarity score ${similarityScore.toFixed(2)}.
The threshold for auto-assignment is ${threshold}.

TASK:
${
  isAboveThreshold
    ? `Since the similarity score is >= threshold, confirm this is the right category or suggest a different existing category if more appropriate.

Return format:
{
  "action": "match",
  "category_enum_name": "CLOSEST_MATCH_OR_BETTER_MATCH",
  "reasoning": "Brief explanation of why this category fits"
}`
    : `Since the similarity score is < threshold, create a new category for this type of question.

Return format:
{
  "action": "create",
  "enum_name": "NEW_CATEGORY_NAME",
  "display_name": "Human Readable Name",
  "description": "What types of questions fit this category",
  "why_distinct": "Why this is different from existing categories"
}`
}

Return ONLY a valid JSON object with no additional text.`;
