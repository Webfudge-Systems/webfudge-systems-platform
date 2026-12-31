'use client';

/**
 * Automation service: talks to the workflow engine in the backend (P6).
 * Workflows, versions, run history and test runs all live server-side per organization.
 */

import strapiClient from '../../../lib/strapiClient';

const unwrap = (res) => res?.data ?? res;
const body = (w) => ({ name: w.name, description: w.description || '', nodes: w.nodes || [], edges: w.edges || [] });

export async function getWorkflows() {
  return unwrap(await strapiClient.get('/workflows')) || [];
}

export async function getWorkflow(id) {
  return unwrap(await strapiClient.get(`/workflows/${id}`));
}

/** Create or update; every save of the canvas writes a new immutable version server-side. */
export async function saveWorkflow(workflow) {
  const res = workflow.id
    ? await strapiClient.put(`/workflows/${workflow.id}`, body(workflow))
    : await strapiClient.post('/workflows', body(workflow));
  return unwrap(res);
}

export async function deleteWorkflow(id) {
  await strapiClient.delete(`/workflows/${id}`);
}

export async function publishWorkflow(id) {
  return unwrap(await strapiClient.post(`/workflows/${id}/activate`, {}));
}

export async function pauseWorkflow(id) {
  return unwrap(await strapiClient.post(`/workflows/${id}/deactivate`, {}));
}

/** Dry run on the server: conditions are evaluated, actions only report what they would do. */
export async function runTestWorkflow(workflow) {
  return unwrap(await strapiClient.post('/workflows/test', { id: workflow.id || undefined, ...body(workflow) }));
}

export async function getWorkflowMeta() {
  return unwrap(await strapiClient.get('/workflows/meta'));
}

export async function getRuns(workflowId, params = {}) {
  return unwrap(await strapiClient.get('/workflows/runs', { workflowId, ...params })) || [];
}

export async function getRun(runId) {
  return unwrap(await strapiClient.get(`/workflows/runs/${runId}`));
}

export async function retryRun(runId) {
  return unwrap(await strapiClient.post(`/workflows/runs/${runId}/retry`, {}));
}

/**
 * AI draft (Fudge Nexa credits): returns { name, graph: { nodes, edges } } for the user to review. Nothing is saved.
 * Pass the current graph to have Nexa change it instead of starting over.
 */
export async function generateWorkflowFromPrompt(prompt, graph) {
  return unwrap(await strapiClient.post('/workflows/generate', { prompt, ...(graph?.nodes?.length ? { nodes: graph.nodes, edges: graph.edges } : {}) }));
}

const automationService = {
  getWorkflows, getWorkflow, saveWorkflow, deleteWorkflow, runTestWorkflow, publishWorkflow, pauseWorkflow,
  getWorkflowMeta, getRuns, getRun, retryRun, generateWorkflowFromPrompt,
};

export default automationService;
