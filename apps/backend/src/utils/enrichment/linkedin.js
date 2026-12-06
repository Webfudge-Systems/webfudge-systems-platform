'use strict';

/**
 * LinkedIn enrichment adapter (G25).
 *
 * We do NOT scrape LinkedIn, and we never fetch linkedin.com pages. Two sources only:
 *   1. Manual paste: the rep pastes the company's LinkedIn URL and (optionally) the size and
 *      industry they see on the page. Nothing is fetched.
 *   2. A licensed data provider: LINKEDIN_PROVIDER=http + LINKEDIN_API_URL (with {slug}) and
 *      LINKEDIN_API_KEY. The provider host passes the SSRF guard. Mock provider for dev and tests.
 */

const { safeGet } = require('./safe-fetch');

const SIZE_BANDS = ['1-10', '11-50', '51-200', '201-500', '501-1000', '1001-5000', '5001-10000', '10001+'];

/** https://www.linkedin.com/company/acme-corp/ → { url, slug } or null. Anything else is refused. */
function parseLinkedInUrl(raw) {
  const s = String(raw || '').trim();
  if (!s) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
    if (!/^([a-z]{2,3}\.|www\.)?linkedin\.com$/i.test(u.hostname)) return null;
    const m = u.pathname.match(/^\/company\/([A-Za-z0-9._%-]{1,100})\/?/);
    return m ? { slug: m[1].toLowerCase(), url: `https://www.linkedin.com/company/${m[1]}` } : null;
  } catch {
    return null;
  }
}

/** "120", "50-200", "201-500 employees" → a size band label, or null. */
function sizeBand(v) {
  const n = String(v || '').replace(/,/g, '');
  const hit = SIZE_BANDS.find((b) => b === n.trim());
  if (hit) return hit;
  const nums = n.match(/\d+/g);
  if (!nums) return null;
  const x = Number(nums[0]);
  if (!Number.isFinite(x) || x <= 0) return null;
  if (x > 10000) return '10001+';
  return SIZE_BANDS.find((b) => { const [lo, hi] = b.split('-').map((t) => parseInt(t, 10)); return x >= lo && (!hi || x <= hi); }) || null;
}

const MODE = () => String(process.env.LINKEDIN_PROVIDER || (process.env.NODE_ENV === 'production' ? 'off' : 'mock')).toLowerCase();

/**
 * @param {{url?:string, size?:string, industry?:string}} input  `manual` paste from the rep
 * Returns { source, url, size, industry, name } with nulls for anything unknown, or null when nothing is available.
 */
async function lookupLinkedIn(input = {}, deps = {}) {
  const parsed = parseLinkedInUrl(input.url);
  const manual = input.size || input.industry;
  if (parsed && manual) {
    return { source: 'manual', url: parsed.url, name: null, size: sizeBand(input.size), industry: String(input.industry || '').trim().slice(0, 120) || null };
  }
  if (!parsed) return manual ? { source: 'manual', url: null, name: null, size: sizeBand(input.size), industry: String(input.industry || '').trim().slice(0, 120) || null } : null;
  const mode = MODE();
  if (mode === 'mock') return { source: 'mock', url: parsed.url, name: parsed.slug.replace(/[-_]+/g, ' ').replace(/\b[a-z]/g, (c) => c.toUpperCase()), size: '51-200', industry: 'Information Technology and Services' };
  if (mode === 'http' && process.env.LINKEDIN_API_URL?.includes('{slug}')) {
    const res = await safeGet(process.env.LINKEDIN_API_URL.replace('{slug}', encodeURIComponent(parsed.slug)), {
      ...deps,
      headers: process.env.LINKEDIN_API_KEY ? { Authorization: `Bearer ${process.env.LINKEDIN_API_KEY}` } : {},
    });
    if (res.status !== 200) return { source: 'provider', url: parsed.url, name: null, size: null, industry: null };
    try {
      const b = JSON.parse(res.text);
      return { source: 'provider', url: parsed.url, name: b.name || null, size: sizeBand(b.staffCount ?? b.size ?? b.employeeRange), industry: b.industry || null };
    } catch {
      return { source: 'provider', url: parsed.url, name: null, size: null, industry: null };
    }
  }
  return { source: 'link-only', url: parsed.url, name: null, size: null, industry: null };
}

module.exports = { SIZE_BANDS, parseLinkedInUrl, sizeBand, lookupLinkedIn };
