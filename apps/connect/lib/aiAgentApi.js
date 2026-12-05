import { request } from './api'

// Connect AI agent API (C14). Settings/sources/sandbox are Admin/Owner + Business plan on the server too.
const data = async (p) => (await p).data

export const aiAgentApi = {
  status: () => data(request('GET', '/connect-ai/status')),
  getSettings: () => data(request('GET', '/connect-ai/settings')),
  saveSettings: (body) => data(request('PUT', '/connect-ai/settings', body)),
  usage: () => data(request('GET', '/connect-ai/usage')),
  listSources: () => data(request('GET', '/connect-ai/sources')),
  addSource: (body) => data(request('POST', '/connect-ai/sources', body)),
  updateSource: (id, body) => data(request('PUT', `/connect-ai/sources/${id}`, body)),
  resyncSource: (id) => data(request('POST', `/connect-ai/sources/${id}/resync`)),
  removeSource: (id) => data(request('DELETE', `/connect-ai/sources/${id}`)),
  test: (message, history, settings) => data(request('POST', '/connect-ai/test', { message, history, settings })),
  conversation: (id) => data(request('GET', `/connect-ai/conversations/${id}`)),
  setHandler: (id, handler) => data(request('POST', `/connect-ai/conversations/${id}/handler`, { handler })),
}
