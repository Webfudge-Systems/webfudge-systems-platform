import { request } from './api'

// Connect AI features (C15): campaign writer, best send time, summaries, sentiment. Model calls need the Business plan and AI credits.
const data = async (p) => (await p).data

export const aiFeaturesApi = {
  writer: (body) => data(request('POST', '/connect-ai/writer/generate', body)),
  sendTime: (body) => data(request('POST', '/connect-ai/send-time', body)),
  alerts: () => data(request('GET', '/connect-ai/alerts')),
  getSummary: (id) => data(request('GET', `/connect-ai/conversations/${id}/summary`)),
  makeSummary: (id) => data(request('POST', `/connect-ai/conversations/${id}/summary`)),
  getSentiment: (id) => data(request('GET', `/connect-ai/conversations/${id}/sentiment`)),
  analyzeSentiment: (id) => data(request('POST', `/connect-ai/conversations/${id}/sentiment`)),
}
