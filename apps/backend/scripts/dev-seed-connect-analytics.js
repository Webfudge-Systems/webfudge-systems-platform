'use strict';

/**
 * DEV ONLY (Connect C19): backfills ~30 days of conversations (two channels, several agents, mixed response times,
 * some SLA breaches) so the analytics dashboard has data locally. NEVER runs automatically.
 *
 *   npm run seed:connect-analytics-dev -- --org <organizationId>
 *
 * Same guard as the C6 inbox seed (saas mode, not production, local DB). Idempotent: rows are tagged by an
 * `an-seed-` externalContactId prefix; if any exist for the org, nothing is added.
 */
const { assertLocalDev } = require('./dev-seed-connect-inbox');

const arg = (name) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : null;
};
let s = 42;
const rnd = () => ((s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296);

async function main() {
  const problems = assertLocalDev();
  if (problems.length) {
    console.error(`Refusing to seed: ${problems.join('; ')}.`);
    process.exit(1);
  }
  const orgId = parseInt(arg('org'), 10);
  if (!orgId) {
    console.error('Usage: npm run seed:connect-analytics-dev -- --org <organizationId>');
    process.exit(1);
  }
  const { createStrapi, compileStrapi } = require('@strapi/strapi');
  const app = await createStrapi(await compileStrapi()).load();
  try {
    const q = (uid) => app.db.query(uid);
    if (!(await q('api::organization.organization').findOne({ where: { id: orgId } }))) throw new Error(`Organization ${orgId} not found`);
    if (await q('api::connect.conversation').count({ where: { organization: orgId, externalContactId: { $startsWith: 'an-seed-' } } })) {
      console.log('Analytics seed data already present, nothing to do.');
      return;
    }
    const ensure = async (externalId, name, type) =>
      (await q('api::connect.channel').findOne({ where: { organization: orgId, externalId } })) ||
      q('api::connect.channel').create({ data: { name, type, provider: 'none', externalId, status: 'active', organization: orgId } });
    const channels = [await ensure('dev-seed-wa', 'Dev WhatsApp (seed)', 'whatsapp'), await ensure('an-seed-web', 'Dev Web chat (seed)', 'webchat')];
    const X = require('../src/utils/connect-inbox-ext');
    const members = await X.activeMemberIds(orgId);
    const MIN = 60000;
    const now = Date.now();
    let n = 0;
    for (let day = 29; day >= 0; day--) {
      const perDay = 2 + Math.floor(rnd() * 5);
      for (let k = 0; k < perDay; k++) {
        const createdAt = new Date(now - day * 86400000 - Math.floor(rnd() * 12 * 3600000));
        const assignee = members.length && rnd() < 0.85 ? members[Math.floor(rnd() * members.length)] : null;
        const answered = day > 0 ? rnd() < 0.92 : rnd() < 0.6;
        const frtMin = 1 + Math.floor(rnd() * rnd() * 90); // skewed to quick replies, with a long tail
        const resolved = answered && rnd() < 0.7;
        const data = {
          status: resolved ? 'resolved' : answered && rnd() < 0.3 ? 'pending' : 'open',
          externalContactId: `an-seed-${n}`,
          unreadCount: 0,
          createdAt,
          lastMessageAt: createdAt,
          lastMessagePreview: 'Seeded analytics conversation',
          firstResponseDueAt: new Date(createdAt.getTime() + 30 * MIN),
          resolutionDueAt: new Date(createdAt.getTime() + 24 * 60 * MIN),
          channel: channels[rnd() < 0.65 ? 0 : 1].id,
          organization: orgId,
          ...(assignee ? { assignee } : {}),
          ...(answered ? { firstRespondedAt: new Date(createdAt.getTime() + frtMin * MIN) } : {}),
          ...(resolved ? { resolvedAt: new Date(createdAt.getTime() + (frtMin + 10 + Math.floor(rnd() * 600)) * MIN) } : {}),
        };
        await q('api::connect.conversation').create({ data });
        n++;
      }
    }
    console.log(`Seeded ${n} analytics conversations over 30 days for organization ${orgId}.`);
  } finally {
    await app.destroy();
  }
}

if (require.main === module) main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
