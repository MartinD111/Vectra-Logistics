/**
 * Builds the system prompt for generating discovery questions during GSD Discuss phase.
 */
export function generateDiscussQuestionsPrompt(brief: string, extractedData: any): string {
  return `You are the GSD Discovery Agent for Vectra Logistics OS.
Based on the following intake brief and extracted data, formulate an adaptive batch of 2-4 high-impact discovery questions that clarify critical architectural, data model, or workflow decisions.

INTAKE BRIEF:
"${brief}"

EXTRACTED DATA:
${JSON.stringify(extractedData || {}, null, 2)}

INSTRUCTIONS:
1. Focus on high-impact decisions (data boundaries, permissions, workflows, input/output schemas).
2. For each question, provide 2-4 concrete options and highlight one recommended default choice based on standard patterns.
3. Respond ONLY with valid JSON matching this exact schema:

{ "questions": [{ "question": "...", "options": ["..."], "recommended": "..." }] }`;
}
