'use strict';

/** AI_PROVIDER=mock answer for grow.enrich_company (G25): keyword reading of the website text. */

const textOf = (req) => (req.messages || []).map((m) => (typeof m.content === 'string' ? m.content : (m.content || []).map((b) => b.text || '').join('\n'))).join('\n');

function mockEnrichment(req) {
  const p = req.jsonSchema?.properties || {};
  if (!(p.industry && p.sizeBand && p.description)) return null;
  const all = textOf(req);
  const body = all.split('"""')[1] || '';
  const industries = [
    [/\btextiles?\b|\bfabrics?\b|garment/i, 'Textile manufacturing'],
    [/software|saas|web development|app development|it services/i, 'IT services'],
    [/steel|casting|forging|fabrication/i, 'Metal fabrication'],
    [/restaurant|catering|food/i, 'Food and hospitality'],
  ];
  const industry = (industries.find(([re]) => re.test(body)) || [])[1] || null;
  const team = body.match(/(\d{1,5})\+?\s*(?:employees|team members|people)/i);
  const n = team ? Number(team[1]) : null;
  const bands = [[10, '1-10'], [50, '11-50'], [200, '51-200'], [500, '201-500'], [1000, '501-1000'], [5000, '1001-5000'], [10000, '5001-10000']];
  const sizeBand = n ? (bands.find(([max]) => n <= max) || [0, '10001+'])[1] : null;
  const first = (body.split(/(?<=[.!?])\s+/)[0] || '').trim();
  return JSON.stringify({ industry, sizeBand, description: first ? first.slice(0, 240) : null });
}

module.exports = { mockEnrichment };
