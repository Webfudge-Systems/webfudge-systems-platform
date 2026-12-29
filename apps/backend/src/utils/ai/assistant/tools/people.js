'use strict';

/** Fudge People reads. Same visibility as the app: own balances, names and dates for who is away, published policies. Pay and IDs are never exposed here. */

const { clampLimit } = require('./common');
const T = require('../../../people/time');

const viewerOf = (tc) => require('../../../people/access').resolveViewer(tc.strapi, tc.ctx);
const anyone = (ctx) => Boolean(ctx.state.user && ctx.state.orgId);
const isHrRole = (ctx) => ['hr', 'admin'].includes(require('../../../people/access').peopleRoleFor(ctx.state.orgRoleDetails || { name: ctx.state.orgRole, code: ctx.state.orgRoleCode }));

module.exports = [
  {
    key: 'people.my_leave',
    app: 'people',
    allowed: anyone,
    description: "The user's own leave: days left per leave type (with the leave type id) and their upcoming requests. Call it before preparing a leave request.",
    input: { type: 'object', properties: {}, additionalProperties: false },
    async run(tc) {
      const v = await viewerOf(tc);
      if (!v.employeeId) return { balances: [], note: 'This user has no employee record in Fudge People.' };
      const A = require('../../../people/attendance');
      const [balances, requests] = await Promise.all([A.balances(v.orgId, v.employeeId), A.leaveList(v, { scope: 'mine' })]);
      const today = T.localDay();
      return {
        balances: balances.map((b) => ({ leaveTypeId: b.id, name: b.name, available: b.available, used: b.used, pending: b.pending })),
        upcoming: requests.filter((r) => r.toDate >= today && ['pending', 'approved'].includes(r.status)).slice(0, 10).map((r) => ({ type: r.leaveType?.name, from: r.fromDate, to: r.toDate, days: Number(r.days), status: r.status })),
      };
    },
  },
  {
    key: 'people.who_is_away',
    app: 'people',
    allowed: anyone,
    description: 'Who is on approved leave between two dates (default: the next 7 days). Names and dates only, never the reason.',
    input: { type: 'object', properties: { from: { type: 'string', maxLength: 10, description: 'YYYY-MM-DD, default today' }, to: { type: 'string', maxLength: 10, description: 'YYYY-MM-DD, default 6 days after from' } }, additionalProperties: false },
    async run(tc, input) {
      const from = T.isDay(input.from) ? input.from : T.localDay();
      let to = T.isDay(input.to) ? input.to : T.addDays(from, 6);
      if (to < from) to = from;
      if (to > T.addDays(from, 92)) to = T.addDays(from, 92);
      const rows = await require('../../../people/attendance').away(tc.orgId, from, to);
      return { from, to, count: rows.length, away: rows.slice(0, 50).map((r) => ({ name: r.employee.name, from: r.fromDate, to: r.toDate, halfDay: r.halfDay })) };
    },
  },
  {
    key: 'people.policy_search',
    app: 'people',
    allowed: anyone,
    description: 'Search the published company policies (leave, travel, notice period and so on). Answer from the excerpt only.',
    input: { type: 'object', properties: { query: { type: 'string', maxLength: 100 }, limit: { type: 'integer', minimum: 1, maximum: 5 } }, required: ['query'], additionalProperties: false },
    async run(tc, input) {
      const words = String(input.query || '').toLowerCase().split(/\W+/).filter((w) => w.length > 2);
      const rows = await tc.strapi.entityService.findMany('api::people.people-policy', { filters: { organization: tc.orgId, status: 'published' }, fields: ['title', 'body', 'category'], limit: 200 });
      const scored = rows.map((p) => {
        const title = `${p.title} ${p.category || ''}`.toLowerCase();
        const body = String(p.body || '');
        const low = body.toLowerCase();
        const score = words.reduce((s, w) => s + (title.includes(w) ? 3 : 0) + (low.includes(w) ? 1 : 0), 0);
        const at = Math.max(0, Math.min(...words.map((w) => (low.indexOf(w) < 0 ? Infinity : low.indexOf(w))), body.length) - 200);
        return { title: p.title, score, excerpt: body.slice(at >= body.length ? 0 : at, at + 1500) };
      }).filter((p) => p.score > 0).sort((a, b) => b.score - a.score).slice(0, clampLimit(input.limit, 2, 5));
      return { count: scored.length, policies: scored.map(({ title, excerpt }) => ({ title, excerpt })) };
    },
  },
  {
    key: 'people.headcount',
    app: 'people',
    allowed: isHrRole,
    description: 'Number of employees by department, employment type and status. For HR and admins.',
    input: { type: 'object', properties: {}, additionalProperties: false },
    async run(tc) {
      const rows = await tc.strapi.entityService.findMany('api::people.people-employee', { filters: { organization: tc.orgId, status: { $ne: 'exited' } }, fields: ['status', 'employmentType'], populate: { department: { fields: ['name'] } }, limit: 5000 });
      const by = (f) => rows.reduce((o, r) => { const k = f(r) || 'Not set'; o[k] = (o[k] || 0) + 1; return o; }, {});
      return { total: rows.length, count: rows.length, byDepartment: by((r) => r.department?.name), byType: by((r) => r.employmentType), byStatus: by((r) => r.status) };
    },
  },
];
