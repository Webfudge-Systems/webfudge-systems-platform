'use strict';

/** G12 AI SDR: per-org settings (stored in crm-org-setting, key grow_sdr). Pure cleaning + load/save. */
const SETTING_UID = 'api::crm-org-setting.crm-org-setting';
const SETTING_KEY = 'grow_sdr';

/** Lead fields a question may write to. `custom:<key>` writes lead.customFields[key]. */
const FIELDS = {
  dealValue: { label: 'Expected deal value', kind: 'money' },
  expectedTimeline: { label: 'Expected timeline', kind: 'string' },
  requirementSummary: { label: 'Requirement summary', kind: 'text' },
  industry: { label: 'Industry', kind: 'string' },
  city: { label: 'City', kind: 'string' },
  state: { label: 'State', kind: 'string' },
  website: { label: 'Website', kind: 'string' },
  employees: { label: 'Company size', kind: 'string' },
  email: { label: 'Email', kind: 'email' },
  description: { label: 'Description', kind: 'text' },
};

const DEFAULT_QUESTIONS = [
  { key: 'need', text: 'What are you looking for help with?', field: 'requirementSummary', required: true },
  { key: 'budget', text: 'What budget range are you working with?', field: 'dealValue', required: true },
  { key: 'timeline', text: 'When do you want to get started?', field: 'expectedTimeline', required: true },
];

const DEFAULTS = {
  enabled: false,
  mode: 'auto', // auto = sends; approval = every outbound message waits for a person to approve it
  businessName: '',
  tone: 'friendly and professional',
  openerText: 'Hi {{name}}, thanks for your interest in {{business}}! I am the {{business}} assistant. I have a couple of quick questions so we can help you best.',
  openerTemplateId: null, // approved connect template (local id) used when the 24h WhatsApp window is closed
  questions: DEFAULT_QUESTIONS,
  sources: [], // only these lead sources (empty = all except skipSources)
  skipSources: ['WHATSAPP', 'WEBSITE_CHAT', 'BOOKING_PAGE'], // leads that already came through a chat or a booking
  hours: { enabled: false, timezone: 'Asia/Kolkata', days: [1, 2, 3, 4, 5], start: '09:00', end: '19:00' }, // first message waits for these hours
  repliesOutsideHours: true, // keep answering a lead who is already chatting after hours
  handoff: { onRequest: true, minConfidence: 0.5, maxTurns: 14, keywords: [], message: '' },
  booking: { enabled: true, minScore: 40, pageUserId: null, slotCount: 3 },
};

const num = (v, d, lo, hi) => (Number.isFinite(Number(v)) ? Math.min(hi, Math.max(lo, Number(v))) : d);
const text = (v, max) => String(v ?? '').replace(/[<>]/g, '').trim().slice(0, max);
const list = (v, max = 30, len = 60) => (Array.isArray(v) ? v : String(v || '').split(/[\n,]+/)).map((s) => text(s, len)).filter(Boolean).slice(0, max);
const CUSTOM_RE = /^custom:[a-z0-9_]{1,40}$/;

function cleanQuestions(input, prev) {
  if (!Array.isArray(input)) return prev;
  const seen = new Set();
  const out = [];
  for (const raw of input.slice(0, 8)) {
    const t = text(raw?.text, 300);
    if (!t) continue;
    let key = String(raw?.key || '').toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 30) || `q${out.length + 1}`;
    while (seen.has(key)) key += '_';
    seen.add(key);
    const f = String(raw?.field || '');
    out.push({ key, text: t, field: FIELDS[f] || CUSTOM_RE.test(f) ? f : '', required: raw?.required !== false });
  }
  return out;
}

function cleanSettings(input = {}, prev = DEFAULTS) {
  const b = { ...prev, ...input };
  const h = { ...DEFAULTS.hours, ...(prev.hours || {}), ...(input.hours || {}) };
  const ho = { ...DEFAULTS.handoff, ...(prev.handoff || {}), ...(input.handoff || {}) };
  const bk = { ...DEFAULTS.booking, ...(prev.booking || {}), ...(input.booking || {}) };
  return {
    enabled: Boolean(b.enabled),
    mode: b.mode === 'approval' ? 'approval' : 'auto',
    businessName: text(b.businessName, 80),
    tone: text(b.tone || DEFAULTS.tone, 120),
    openerText: text(b.openerText || DEFAULTS.openerText, 600),
    openerTemplateId: Number(b.openerTemplateId) > 0 ? Number(b.openerTemplateId) : null,
    questions: cleanQuestions(input.questions, prev.questions || DEFAULT_QUESTIONS),
    sources: list(b.sources).map((s) => s.toUpperCase()),
    skipSources: list(b.skipSources).map((s) => s.toUpperCase()),
    hours: {
      enabled: Boolean(h.enabled), timezone: String(h.timezone || 'Asia/Kolkata'),
      days: (Array.isArray(h.days) ? h.days : []).map(Number).filter((n) => n >= 0 && n <= 6),
      start: /^\d\d:\d\d$/.test(h.start) ? h.start : '09:00', end: /^\d\d:\d\d$/.test(h.end) ? h.end : '19:00',
    },
    repliesOutsideHours: b.repliesOutsideHours !== false,
    handoff: {
      onRequest: ho.onRequest !== false,
      minConfidence: num(ho.minConfidence, DEFAULTS.handoff.minConfidence, 0, 0.95),
      maxTurns: Math.round(num(ho.maxTurns, DEFAULTS.handoff.maxTurns, 2, 50)),
      keywords: list(ho.keywords, 20, 40).map((s) => s.toLowerCase()),
      message: text(ho.message, 300),
    },
    booking: {
      enabled: bk.enabled !== false,
      minScore: Math.round(num(bk.minScore, DEFAULTS.booking.minScore, 0, 100)),
      pageUserId: Number(bk.pageUserId) > 0 ? Number(bk.pageUserId) : null,
      slotCount: Math.round(num(bk.slotCount, DEFAULTS.booking.slotCount, 1, 5)),
    },
  };
}

const q = (uid) => strapi.db.query(uid);

async function getSettings(orgId) {
  const row = await q(SETTING_UID).findOne({ where: { organization: orgId, key: SETTING_KEY } });
  return cleanSettings(row?.value && typeof row.value === 'object' ? row.value : {}, DEFAULTS);
}

async function saveSettings(orgId, patch) {
  const next = cleanSettings(patch || {}, await getSettings(orgId));
  const row = await q(SETTING_UID).findOne({ where: { organization: orgId, key: SETTING_KEY } });
  if (row) await q(SETTING_UID).update({ where: { id: row.id }, data: { value: next } });
  else await q(SETTING_UID).create({ data: { key: SETTING_KEY, value: next, organization: orgId } });
  return next;
}

module.exports = { SETTING_KEY, FIELDS, DEFAULTS, DEFAULT_QUESTIONS, cleanSettings, getSettings, saveSettings };
