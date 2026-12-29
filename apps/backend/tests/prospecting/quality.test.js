'use strict';

/** Find leads: the rules that accept or refuse provider rows, and the outreach blocks. Pure, no database. */

const { test } = require('node:test');
const assert = require('node:assert/strict');
const Q = require('../../src/utils/prospecting/quality');
const { matchesTrigger } = require('../../src/utils/workflows/events');

const co = { name: 'Acme Interiors Pvt Ltd', domain: 'acme.in' };
const row = (over = {}) => ({ company_data: { company_name: 'Acme Interiors', company_domain: 'www.acme.in', company_employees: { number_of_employees_code: '11-50' }, company_industries: [{ name3: 'Interior Design' }], company_primary_address: { city: 'Pune', state: 'Maharashtra', country_code: 'IN' }, ...over } });

test('company rows: fields are mapped, other countries and states are dropped, repeats removed', () => {
  const abroad = row({ company_name: 'Abroad', company_domain: 'abroad.com', company_primary_address: { country_code: 'US' } });
  const elsewhere = row({ company_name: 'South', company_domain: 'south.in', company_primary_address: { state: 'Karnataka', country_code: 'IN' } });
  const out = Q.cleanResults([row(), row(), abroad, elsewhere, {}, null].filter(Boolean), { mode: 'companies', state: 'Maharashtra' });
  assert.equal(out.length, 1);
  assert.deepEqual([out[0].name, out[0].domain, out[0].employees, out[0].industry, out[0].city], ['Acme Interiors', 'acme.in', '11-50', 'Interior Design', 'Pune']);
});

test('a page on a shared site is not the company domain', () => {
  for (const u of ['https://www.facebook.com/acme', 'acme.wixsite.com', 'https://www.justdial.com/x', '', 'nonsense']) assert.equal(Q.companyDomain(u), null, u);
  assert.equal(Q.companyDomain('https://www.acme.in/contact'), 'acme.in');
});

test('places: closed, foreign and unreachable rows are dropped; the Google link is not a website', () => {
  const p = { name: 'Move It', phone: '+91 98765 43210', city: 'Pune', region: 'Maharashtra', category: 'Movers', place_id: 'x1', url: 'https://www.google.com/maps/x' };
  const ok = Q.normalizePlace(p);
  assert.equal(ok.phone, '+919876543210');
  assert.equal(ok.website, null);
  assert.equal(Q.normalizePlace({ ...p, business_status: 'CLOSED_PERMANENTLY' }), null);
  assert.equal(Q.normalizePlace({ ...p, country: 'US' }), null);
  assert.equal(Q.normalizePlace({ ...p, phone: null }), null);
});

test('places: the DataForSEO row format is read, and listings sharing one phone are merged', () => {
  const p = (n, o) => ({ title: `Movers ${n}`, url: `https://movers${n}.in/`, domain: `movers${n}.in`, phone: '+919876543210', category: 'Moving service', place_id: `p${n}`, address: 'Hadapsar, Pune', address_info: { city: 'Pune', region: 'Maharashtra', country_code: 'IN' }, ...o });
  const out = Q.cleanResults([p(1), p(2), p(3, { phone: '+919876543211' })], { mode: 'places', state: 'Maharashtra' });
  assert.deepEqual(out.map((x) => [x.name, x.website, x.city, x.state]), [['Movers 1', 'movers1.in', 'Pune', 'Maharashtra'], ['Movers 3', 'movers3.in', 'Pune', 'Maharashtra']]);
});

test('person: only a decision maker tied to this company is accepted, best title first', () => {
  const p = (o) => ({ name: 'Asha Rao', title: 'Founder', company_domain: 'acme.in', profile_url: 'https://www.linkedin.com/in/asha', ...o });
  assert.equal(Q.pickPerson([p({ name: 'Ravi Shah', title: 'Head of Design' }), p()], co).name, 'Asha Rao');
  assert.equal(Q.pickPerson([p({ company_domain: 'other.com' })], co), null, 'another company');
  assert.equal(Q.pickPerson([p({ company_domain: null })], co), null, 'no link to the company');
  assert.ok(Q.pickPerson([p({ company_domain: null, company: 'Acme Interiors' })], co), 'same company name');
  assert.equal(Q.pickPerson([p()], co, { ignored_filters: ['company_domain'] }), null, 'provider ignored the filter');
  assert.equal(Q.pickPerson([p({ name: 'Acme Interiors' })], co), null, 'company listed as a person');
  for (const title of ['Intern', 'Assistant Director', 'Former CEO', 'Designer', '']) assert.equal(Q.pickPerson([p({ title })], co), null, title);
  assert.equal(Q.pickPerson([p({ profile_url: 'javascript:alert(1)' })], co).linkedIn, null);
});

test('email: must be confirmed and on the company domain', () => {
  const valid = { verification: { verdict: 'valid' } };
  assert.equal(Q.acceptEmail({ email: 'Asha@acme.in' }, co, valid), 'asha@acme.in');
  assert.equal(Q.acceptEmail({ email: 'asha@umd.edu' }, co, valid), null);
  assert.equal(Q.acceptEmail({ email: 'asha@notacme.in' }, co, valid), null);
  for (const verdict of ['catch_all', 'unknown', 'invalid', undefined]) assert.equal(Q.acceptEmail({ email: 'asha@acme.in' }, co, { verification: { verdict } }), null, String(verdict));
  assert.equal(Q.acceptEmail({ email: 'asha@acme.in', verified: true }, co, {}), null, 'the provider saying so is not enough');
});

test('workflows for "any new lead" do not run for found leads; one that names the source does', () => {
  const payload = { lead: { source: 'PROSPECTING' } };
  assert.equal(matchesTrigger('lead.created', {}, payload), false);
  assert.equal(matchesTrigger('lead.created', { source: 'PROSPECTING' }, payload), true);
  assert.equal(matchesTrigger('lead.created', {}, { lead: { source: 'WEBSITE' } }), true);
});
