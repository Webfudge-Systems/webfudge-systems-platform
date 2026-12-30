'use strict';

/**
 * Find leads: turns the search form into checked filters. Pure, no I/O.
 * Funding, keywords and founding year need the detailed company source (provider.js); `detailed` marks those searches.
 */

const { ProspectingError } = require('./config');
const { STATES } = require('../enrichment/gstin');
const { SIZE_BANDS } = require('../enrichment/linkedin');

const STATE_NAMES = [...new Set(Object.values(STATES))].sort();
const SIZES = ['1-10', '11-50', '11-500', ...SIZE_BANDS.slice(2)];
/** Total raised so far, in US dollars, as the source reports it. */
const FUNDING = [
  { value: 'any', label: 'Any amount raised', min: 1 },
  { value: 'under_1m', label: 'Under $1M', min: 1, max: 999999 },
  { value: '1m_10m', label: '$1M to $10M', min: 1000000, max: 10000000 },
  { value: '10m_50m', label: '$10M to $50M', min: 10000000, max: 50000000 },
  { value: 'over_50m', label: 'Over $50M', min: 50000000 },
];
const MAX_WORDS = 5;
const FIRST_YEAR = 1800;

const text = (v, max) => String(v ?? '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);

/** The source knows a city under one name only: "Bangalore" alone finds nothing. */
const CITY_NAMES = [
  ['Bengaluru', 'Bangalore'], ['Gurugram', 'Gurgaon'], ['Mumbai', 'Bombay'], ['Chennai', 'Madras'], ['Kolkata', 'Calcutta'],
  ['New Delhi', 'Delhi'], ['Mysuru', 'Mysore'], ['Mangaluru', 'Mangalore'], ['Thiruvananthapuram', 'Trivandrum'], ['Kochi', 'Cochin'],
  ['Vadodara', 'Baroda'], ['Puducherry', 'Pondicherry'], ['Prayagraj', 'Allahabad'], ['Visakhapatnam', 'Vizag'],
  ['Kozhikode', 'Calicut'], ['Nashik', 'Nasik'], ['Chhatrapati Sambhajinagar', 'Aurangabad'],
];
const cityNames = (city) => (city ? CITY_NAMES.find((names) => names.some((n) => n.toLowerCase() === city.toLowerCase())) || [city] : []);

const FORMS = [[/\bdesigners?$/, 'design'], [/\bmanufacturers?$/, 'manufacturing'], [/\bdevelopers?$/, 'development'], [/\bconsultants?$/, 'consulting']];
/** The source matches exact tags, so "interior designers" also has to ask for "interior design". */
function wordForms(phrase) {
  const p = phrase.toLowerCase();
  const base = p.replace(/\s+(companies|company|firms?|businesses|business|startups?|agency|agencies)$/, '');
  const out = new Set([p, base]);
  if (/[^s]s$/.test(base)) out.add(base.slice(0, -1));
  for (const [re, to] of FORMS) if (re.test(base)) out.add(base.replace(re, to));
  for (const w of [...out]) if (/\bevs?\b/.test(w)) out.add(w.replace(/\bevs?\b/, 'electric vehicle'));
  return [...out];
}

function wordList(input) {
  const list = Array.isArray(input) ? input : String(input ?? '').split(',');
  return [...new Set(list.map((w) => text(w, 40).toLowerCase()).filter((w) => w.length > 1))].slice(0, MAX_WORDS);
}

function year(v, now) {
  if (v == null || v === '') return undefined;
  const n = Number(v);
  if (!Number.isInteger(n) || n < FIRST_YEAR || n > now.getFullYear()) throw new ProspectingError(`Enter a founding year between ${FIRST_YEAR} and ${now.getFullYear()}.`, 'BAD_FILTERS');
  return n;
}

function cleanFilters(input = {}, now = new Date()) {
  const mode = input.mode === 'places' ? 'places' : 'companies';
  const what = text(input.what, 80);
  const city = text(input.city, 60);
  const state = STATE_NAMES.find((s) => s.toLowerCase() === text(input.state, 60).toLowerCase()) || '';
  const filters = { mode, what, city: city || undefined, state: state || undefined };
  if (mode === 'companies') {
    const size = SIZES.includes(input.size) ? input.size : '';
    const [employeesMin, employeesMax] = size ? size.split('-').map((n) => parseInt(n, 10)) : [];
    const funding = FUNDING.find((f) => f.value === input.funding)?.value;
    const include = wordList(input.include);
    const exclude = wordList(input.exclude);
    const foundedFrom = year(input.foundedFrom, now);
    const foundedTo = year(input.foundedTo, now);
    if (foundedFrom && foundedTo && foundedFrom > foundedTo) throw new ProspectingError('The first founding year must be before the last one.', 'BAD_FILTERS');
    Object.assign(filters, { size: size || undefined, employeesMin, employeesMax });
    if (funding || include.length || exclude.length || foundedFrom || foundedTo) Object.assign(filters, { detailed: true, funding, include, exclude, foundedFrom, foundedTo });
  }
  // "Every funded company in Pune" is a fair search; "every company in Pune" is not.
  if (what.length < 2 && !(filters.funding || filters.include?.length)) throw new ProspectingError('Say what kind of company to look for.', 'BAD_FILTERS');
  if (!city && !state) throw new ProspectingError('Pick a state or enter a city.', 'BAD_FILTERS');
  return filters;
}

const fundingRange = (value) => FUNDING.find((f) => f.value === value);

module.exports = { STATE_NAMES, SIZES, FUNDING, cityNames, wordForms, cleanFilters, fundingRange };
