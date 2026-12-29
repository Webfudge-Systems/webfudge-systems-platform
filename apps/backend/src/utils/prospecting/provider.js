'use strict';

/**
 * Find leads: the only file that knows the data supplier (Treg, https://treg.to). Everything returns
 * { rows | output, treg, cursor, costMicro }. Every call carries a price ceiling and an idempotency key.
 * Mock mode answers from made-up companies and never touches the network.
 */

const { MAX_COST, PAGE_SIZE, providerMode, ProspectingError } = require('./config');

const BASE = 'https://treg.to/call/';
const TIMEOUT_MS = 60000;
const TITLES = ['Founder', 'Co-Founder', 'Owner', 'CEO', 'Managing Director', 'Director', 'Partner', 'Head'];

const unavailable = (costMicro) => Object.assign(new ProspectingError('The lead data service did not answer. Try again in a few minutes.', 'PROVIDER_UNAVAILABLE', 502), { costMicro });

async function treg(id, body, { orgId, maxMicro, key, headers = {} }, deps = {}) {
  const doFetch = deps.fetch || fetch;
  let res;
  let json;
  try {
    res = await doFetch(BASE + id, {
      method: 'POST',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        'Content-Type': 'application/json',
        'X-Treg-Token': process.env.TREG_TOKEN,
        'X-Treg-Meta': `customer=org_${orgId}, feature=find-leads`, // internal number only, never a name
        'X-Treg-Route-Max-Cost': String(maxMicro / 1e6),
        'Idempotency-Key': key,
        ...headers,
      },
      body: JSON.stringify(body),
    });
    json = await res.json();
  } catch {
    throw unavailable(maxMicro); // the call may have been paid for: count the ceiling
  }
  const header = res.headers.get('x-treg-cost-micro');
  const charged = header != null && header !== '' ? Number(header) : json?._treg?.charged_micro ?? json?.detail?.charged_micro;
  if (res.status === 202) throw unavailable(maxMicro); // still running at the provider, may charge later
  if (!res.ok) {
    strapi.log.warn(`[prospecting] ${id} answered ${res.status}: ${JSON.stringify(json?.detail?.error || json?.error || '').slice(0, 200)}`);
    // 4xx from Treg is a refusal before spending unless it says otherwise.
    throw unavailable(Number.isFinite(charged) ? charged : res.status < 500 ? 0 : maxMicro);
  }
  return { output: json?.output || {}, treg: json?._treg || {}, costMicro: Number.isFinite(charged) ? Math.max(0, Math.ceil(charged)) : maxMicro };
}

const live = {
  async searchCompanies({ what, city, state, employeesMin, employeesMax, cursor }, ctx, deps) {
    const body = { keywords: [what], country: 'IN', state, city, employees_min: employeesMin, employees_max: employeesMax, limit: PAGE_SIZE, cursor };
    const r = await treg('treg.companies.search', body, { ...ctx, maxMicro: MAX_COST.companies, headers: { 'X-Treg-Route-Prefer': 'leadocean', 'X-Treg-Route-Strict-Filters': '1' } }, deps);
    return { ...r, rows: r.output.companies || [], cursor: r.output.next_cursor || null };
  },
  async searchPlaces({ what, city, state }, ctx, deps) {
    const q = `${what} in ${[city, state, 'India'].filter(Boolean).join(', ')}`;
    const r = await treg('treg.google.serp.maps', { q, country: 'in', language: 'en' }, { ...ctx, maxMicro: MAX_COST.places }, deps);
    return { ...r, rows: r.output.places || [], cursor: null };
  },
  async findPerson({ domain }, ctx, deps) {
    const r = await treg('treg.people.search', { company_domain: domain, title: TITLES, limit: 3 }, { ...ctx, maxMicro: MAX_COST.person, headers: { 'X-Treg-Route-Prefer': 'leadocean', 'X-Treg-Route-Strict-Filters': '1' } }, deps);
    return { ...r, rows: r.output.people || [] };
  },
  async findEmail({ domain, person }, ctx, deps) {
    const body = { full_name: person.name, domain, linkedin_url: person.linkedIn || undefined };
    return treg('treg.people.email.find', body, { ...ctx, maxMicro: MAX_COST.email, headers: { 'X-Treg-Route-Domain-Match': 'strict', 'X-Treg-Route-Verify': 'strict' } }, deps);
  },
};

// ---------- mock: invented companies on reserved .example domains ----------
const NAMES = ['Asterline', 'Bluepeak', 'Corvanta', 'Deltabrook', 'Evermark', 'Fernhill', 'Greystone', 'Harbourline'];
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '');
const title = (s) => String(s).replace(/\b[a-z]/g, (c) => c.toUpperCase());
const mock = {
  async searchCompanies({ what, city, state, cursor }) {
    const n = cursor ? 4 : 0;
    const rows = NAMES.slice(n, n + 4).map((name, i) => ({
      company_data: {
        company_name: `${name} ${title(what)}`,
        company_domain: `${slug(name + what)}.example`,
        company_employees: { number_of_employees_code: ['11-50', '51-200'][i % 2] },
        company_industries: [{ name3: title(what) }],
        company_primary_address: { city: city || 'Pune', state: state || 'Maharashtra', country_code: 'IN' },
      },
    }));
    return { rows, treg: {}, cursor: cursor ? null : 'more', costMicro: 4000 };
  },
  async searchPlaces({ what, city, state }) {
    const rows = NAMES.slice(0, 6).map((name, i) => ({
      name: `${name} ${title(what)}`, phone: `+91 90000 ${String(10001 + i)}`, city: city || 'Pune', region: state || 'Maharashtra', country: 'IN',
      category: title(what), place_id: `mock-${slug(name + what + city)}`, website: i % 2 ? `https://${slug(name + what)}shop.example` : 'https://www.facebook.com/mock',
    }));
    return { rows, treg: {}, cursor: null, costMicro: 2000 };
  },
  // Every third company has nobody, every fourth has a name but no confirmed email: the page must show all outcomes.
  async findPerson({ domain }) {
    const n = domain.length % 6;
    return { rows: n === 0 ? [] : [{ name: 'Asha Example', title: 'Founder', company_domain: domain, profile_url: 'https://www.linkedin.com/in/asha-example' }], treg: {}, costMicro: 2000 };
  },
  async findEmail({ domain }) {
    const hit = domain.length % 6 !== 1;
    return { output: { email: hit ? `asha@${domain}` : null }, treg: hit ? { domain_match: true, verification: { verdict: 'valid' } } : {}, costMicro: hit ? 5000 : 0 };
  },
};

function getProvider() {
  const mode = providerMode();
  if (mode === 'off') throw new ProspectingError('Find leads is not switched on yet.', 'PROSPECTING_OFF', 503);
  return mode === 'treg' ? live : mock;
}

module.exports = { getProvider, TITLES };
