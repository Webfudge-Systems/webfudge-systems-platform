import { generateWorkflowFromPrompt as generate } from '../services/automationService';

/**
 * AI Workflow Generator: plain-language prompt → canvas draft (nodes + edges) from the backend (Fudge Nexa).
 * The draft is only loaded into the canvas for review; it is never saved or activated automatically.
 * @returns {Promise<{ name: string, graph: { nodes: Array, edges: Array } }>}
 */
export async function generateWorkflowFromPrompt(prompt) {
  return generate(prompt);
}

export default { generateWorkflowFromPrompt };
