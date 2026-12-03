'use strict';

/**
 * DEV ONLY (Connect C6): seeds a test WhatsApp channel, contacts, conversations, notes and canned replies
 * through C2's ingestion so the inbox can be exercised locally. NEVER runs automatically.
 *
 *   npm run seed:connect-inbox-dev -- --org <organizationId>
 *
 * Refuses to run unless PLATFORM_MODE=saas, NODE_ENV is not production, and the database is SQLite or on
 * localhost / 127.0.0.1. Safe to re-run: it only adds missing rows (idempotent by provider message id).
 */
const arg = (name) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : null;
};

function assertLocalDev(env = process.env) {
  const problems = [];
  if (String(env.PLATFORM_MODE || '').toLowerCase() !== 'saas') problems.push('PLATFORM_MODE must be saas');
  if (String(env.NODE_ENV || '').toLowerCase() === 'production') problems.push('NODE_ENV is production');
  const client = env.DATABASE_CLIENT || 'sqlite';
  if (client !== 'sqlite') {
    const url = env.DATABASE_URL || '';
    const host = env.DATABASE_HOST || (url ? new URL(url).hostname : 'localhost');
    if (!['localhost', '127.0.0.1', '::1'].includes(host)) problems.push(`database host "${host}" is not local`);
  }
  return problems;
}

async function main() {
  const problems = assertLocalDev();
  if (problems.length) {
    console.error(`Refusing to seed: ${problems.join('; ')}.`);
    process.exit(1);
  }
  const orgId = parseInt(arg('org'), 10);
  if (!orgId) {
    console.error('Usage: npm run seed:connect-inbox-dev -- --org <organizationId>');
    process.exit(1);
  }
  const { createStrapi, compileStrapi } = require('@strapi/strapi');
  const app = await createStrapi(await compileStrapi()).load();
  try {
    const org = await app.db.query('api::organization.organization').findOne({ where: { id: orgId } });
    if (!org) throw new Error(`Organization ${orgId} not found`);
    const I = require('../src/utils/connect-inbox');
    const X = require('../src/utils/connect-inbox-ext');
    const q = (uid) => app.db.query(uid);

    let channel = await q('api::connect.channel').findOne({ where: { organization: orgId, externalId: 'dev-seed-wa' } });
    if (!channel) channel = await q('api::connect.channel').create({ data: { name: 'Dev WhatsApp (seed)', type: 'whatsapp', provider: 'none', externalId: 'dev-seed-wa', status: 'active', organization: orgId } });

    const people = [
      ['919800000001', 'Priya Shah', ['Hi, is the premium plan available in Pune?', 'Also what is the price per month?']],
      ['919800000002', 'Rahul Verma', ['My invoice shows the wrong GST number']],
      ['919800000003', 'Anita Desai', ['Can I get a demo this week?', 'Mornings work best for me']],
      ['919800000004', 'Karan Mehta', ['Order #4521 has not arrived yet']],
      ['919800000005', 'Sneha Iyer', ['Thanks, that solved it!']],
      ['919800000006', 'Imran Qureshi', ['Do you offer bulk pricing?', 'We would need about 50 seats']],
    ];
    const made = [];
    for (const [phone, name, texts] of people) {
      for (let i = 0; i < texts.length; i++) {
        const r = await I.ingestInboundMessage({ org: orgId, channel: { id: channel.id }, externalContactId: phone, message: { body: texts[i], providerMessageId: `dev-seed-${phone}-${i}`, profileName: name } });
        if (i === texts.length - 1) made.push(r.conversation);
      }
    }
    // Spread the demo across states: assign a few to org members, backdate one SLA into a breach, resolve one.
    const members = await X.activeMemberIds(orgId);
    if (members[0]) await q('api::connect.conversation').update({ where: { id: made[0].id }, data: { assignee: members[0] } });
    if (members[1] || members[0]) await q('api::connect.conversation').update({ where: { id: made[2].id }, data: { assignee: members[1] || members[0] } });
    await q('api::connect.conversation').update({ where: { id: made[1].id }, data: { firstResponseDueAt: new Date(Date.now() - 20 * 60000), tags: ['billing'] } });
    await q('api::connect.conversation').update({ where: { id: made[5].id }, data: { tags: ['sales', 'vip'], firstResponseDueAt: new Date(Date.now() + 3 * 60000) } });
    await q('api::connect.conversation').update({ where: { id: made[4].id }, data: { status: 'resolved', resolvedAt: new Date() } });
    if (members[0] && !(await q('api::connect.note').count({ where: { organization: orgId, conversation: made[0].id } }))) {
      await q('api::connect.note').create({ data: { body: 'Customer is on the Pune trial. Check stock before promising.', mentions: [], conversation: made[0].id, author: members[0], organization: orgId } });
    }
    for (const [shortcut, title, body] of [
      ['hello', 'Greeting', 'Hi {{contact.firstName}}, this is {{agent.firstName}} from the team. How can I help?'],
      ['price', 'Pricing', 'Our plans start at ₹999/month. I can share the full list, {{contact.firstName}}.'],
      ['thanks', 'Thank you', 'Thanks for reaching out, {{contact.name}}! Anything else I can do?'],
    ]) {
      if (!(await q('api::connect.canned-reply').findOne({ where: { organization: orgId, shortcut } }))) await q('api::connect.canned-reply').create({ data: { shortcut, title, body, organization: orgId } });
    }
    // Grow data for the side panel: one lead + deal for Priya
    const priya = made[0].contact;
    const contact = await q('api::contact.contact').findOne({ where: { id: priya.id }, populate: { leadCompany: true } });
    if (contact && !contact.leadCompany) {
      const lead = await q('api::lead-company.lead-company').create({ data: { companyName: 'Shah Textiles (seed)', score: 64, aiScore: 78, aiScoreLabel: 'WARM', organization: orgId } });
      await q('api::contact.contact').update({ where: { id: contact.id }, data: { leadCompany: lead.id } });
      await q('api::deal.deal').create({ data: { name: 'Premium plan, 20 seats (seed)', value: 24000, stage: 'proposal', contact: contact.id, organization: orgId } });
    }
    console.log(`Seeded ${made.length} conversations on channel ${channel.id} for organization ${orgId}.`);
  } finally {
    await app.destroy();
  }
}

if (require.main === module) main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
module.exports = { assertLocalDev };
