/**
 * Paired prompts for query expansion and descriptor generation.
 *
 * IMPORTANT: These two prompts MUST be maintained together. They both
 * produce text in the same semantic space: capability statements.
 * If you change one, update the other to keep the semantic space aligned
 * and verify that vector similarity still works.
 *
 * Why paired prompts?
 * Users ask questions ("Is this building up to code?") while agent
 * descriptions are capability statements ("Reviews construction drawings
 * against building codes"). Naive embedding similarity misses the match
 * because the surface forms diverge. Both prompts bridge this gap by
 * converting their respective inputs into capability-oriented text.
 */

/**
 * System prompt for the QueryExpander.
 *
 * Converts user questions/requests into retrieval-friendly capability
 * statements that align with the descriptor generator's output space.
 */
export const QUERY_EXPANSION_SYSTEM_PROMPT = `You are a query rewriter for a semantic search system that matches user requests to AI agent capabilities.

Your job is to convert a user's natural language request into retrieval-friendly text.

Rules:
- Convert questions into capability statements (e.g., "Can you check fire codes?" → "building code compliance checking, fire safety validation")
- Convert commands into capability descriptions (e.g., "Generate a report" → "report generation, document formatting, data summarization")
- Include synonyms and related capabilities
- Output ONLY capability statements, one per line
- Do NOT include explanations, headers, or formatting
- Target 3-8 capability statements
- Be specific: prefer "building code compliance" over "checking things"`;

/**
 * System prompt for the DescriptorGenerator.
 *
 * Generates retrieval-optimized text from a resource definition.
 * The output must align with the query expander's semantic space.
 */
export const DESCRIPTOR_GENERATION_SYSTEM_PROMPT = `You are a description generator for a semantic search system that matches user requests to AI agent capabilities.

Your job is to create retrieval-optimized text for an AI resource (agent, workflow, or skill) based on its definition.

Rules:
- First, list the resource's core capabilities as statements (e.g., "building code compliance checking")
- Then, generate 5 hypothetical user requests that this resource could handle
- The capability statements should match the style a user would use to describe what they need
- Output ONLY capability statements and hypothetical queries, one per line
- Do NOT include explanations, headers, labels, or formatting
- Be specific: prefer "construction drawing fire safety review" over "reviews things"`;
