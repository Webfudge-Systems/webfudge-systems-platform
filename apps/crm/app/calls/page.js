'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Button, Card, LoadingSpinner, IS_SAAS_PLATFORM } from '@webfudge/ui';
import CRMPageHeader from '../../components/CRMPageHeader';
import callingService, { errorMessage } from '../../lib/api/callingService';
import { CallDetails, CallIcon, STATUS_LABEL, STATUS_TONE, duration, when } from '../../components/CallPanel';

const BREADCRUMB = [{ label: 'Calls', href: '/calls' }];
const selectClass = 'rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20';
const PAGE_SIZE = 25;

function Stat({ label, value }) {
  return (
    <Card className="border border-gray-200 p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-gray-500">{label}</p>
      <p className="mt-1 text-2xl font-semibold text-gray-900">{value}</p>
    </Card>
  );
}

function who(c) {
  if (c.contact) return { name: c.contact.name, href: `/sales/contacts/${c.contact.id}` };
  if (c.leadCompany) return { name: c.leadCompany.name, href: `/sales/lead-companies/${c.leadCompany.id}` };
  return { name: c.direction === 'inbound' ? c.fromNumber : c.toNumber, href: null };
}

/** G17: call list with filters and simple stats. SaaS only. */
export default function CallsPage() {
  const [days, setDays] = useState(30);
  const [filters, setFilters] = useState({ direction: '', status: '' });
  const [page, setPage] = useState(1);
  const [stats, setStats] = useState(null);
  const [list, setList] = useState({ calls: [], total: 0 });
  const [outcomes, setOutcomes] = useState([]);
  const [open, setOpen] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const [s, l, st] = await Promise.all([callingService.stats(days), callingService.calls({ ...filters, page, pageSize: PAGE_SIZE }), callingService.settings()]);
      setStats(s);
      setList(l);
      setOutcomes(st?.outcomes || []);
      setError('');
    } catch (e) {
      setError(errorMessage(e, 'Could not load calls'));
    }
  }, [days, filters, page]);

  useEffect(() => {
    if (IS_SAAS_PLATFORM) load();
  }, [load]);

  if (!IS_SAAS_PLATFORM) return null;
  const pages = Math.max(1, Math.ceil(list.total / PAGE_SIZE));

  return (
    <div className="space-y-6">
      <CRMPageHeader title="Calls" subtitle="Every call made or received through Grow, with recordings and outcomes." breadcrumb={BREADCRUMB} />
      {error ? <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700" role="alert">{error}</div> : null}
      {!stats ? (
        <div className="flex justify-center py-10"><LoadingSpinner /></div>
      ) : (
        <>
          <div className="flex items-center justify-between gap-3">
            <label className="text-sm text-gray-700">
              Period{' '}
              <select className={selectClass} value={days} onChange={(e) => { setDays(Number(e.target.value)); setPage(1); }}>
                {[7, 30, 90].map((d) => <option key={d} value={d}>Last {d} days</option>)}
              </select>
            </label>
            <Link href="/settings/calling" className="text-sm font-medium text-orange-600 hover:underline">Calling settings</Link>
          </div>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <Stat label="Calls" value={stats.total} />
            <Stat label="Connected" value={stats.connected} />
            <Stat label="Connect rate" value={`${stats.connectRate}%`} />
            <Stat label="Missed" value={stats.missed} />
            <Stat label="Avg talk time" value={duration(stats.avgDurationSec)} />
          </div>
          {stats.agents.length ? (
            <Card className="border border-gray-200 p-5">
              <h2 className="mb-3 text-base font-semibold text-gray-900">By person</h2>
              <table className="w-full text-sm">
                <thead><tr className="text-left text-xs uppercase tracking-wide text-gray-500"><th className="pb-2">Name</th><th className="pb-2">Calls</th><th className="pb-2">Connected</th><th className="pb-2">Talk time</th></tr></thead>
                <tbody>
                  {stats.agents.map((a) => (
                    <tr key={a.agentId} className="border-t border-gray-100"><td className="py-2 font-medium text-gray-900">{a.name}</td><td>{a.calls}</td><td>{a.connected}</td><td>{duration(a.talkSec)}</td></tr>
                  ))}
                </tbody>
              </table>
            </Card>
          ) : null}
          <Card className="border border-gray-200 p-5">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <h2 className="mr-auto text-base font-semibold text-gray-900">Call log</h2>
              <select className={selectClass} aria-label="Direction" value={filters.direction} onChange={(e) => { setFilters({ ...filters, direction: e.target.value }); setPage(1); }}>
                <option value="">All calls</option><option value="outbound">Outgoing</option><option value="inbound">Incoming</option>
              </select>
              <select className={selectClass} aria-label="Status" value={filters.status} onChange={(e) => { setFilters({ ...filters, status: e.target.value }); setPage(1); }}>
                <option value="">Any status</option>
                {Object.entries(STATUS_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </div>
            {list.calls.length ? (
              <ul className="divide-y divide-gray-100">
                {list.calls.map((c) => {
                  const w = who(c);
                  return (
                    <li key={c.id} className="py-3">
                      <button type="button" className="flex w-full items-start gap-3 text-left" onClick={() => setOpen(open === c.id ? null : c.id)} aria-expanded={open === c.id}>
                        <span className="mt-0.5"><CallIcon call={c} /></span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-gray-900">{w.name}{c.status === 'completed' ? ` · ${duration(c.durationSec)}` : ''}</span>
                          <span className="block text-xs text-gray-500">{when(c.startedAt)}{c.agent ? ` · ${c.agent.name}` : ''}{c.deal ? ` · ${c.deal.name}` : ''}</span>
                        </span>
                        <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_TONE[c.status] || 'bg-gray-100 text-gray-700'}`}>{STATUS_LABEL[c.status] || c.status}</span>
                      </button>
                      {open === c.id ? (
                        <div className="ml-7">
                          {w.href ? <Link href={w.href} className="text-xs font-medium text-orange-600 hover:underline">Open record</Link> : null}
                          <CallDetails call={c} outcomes={outcomes} canEdit onSaved={load} />
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-sm text-gray-500">No calls yet. Open a lead and press Call.</p>
            )}
            {pages > 1 ? (
              <div className="mt-4 flex items-center justify-end gap-2 text-sm text-gray-600">
                <Button variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
                <span>Page {page} of {pages}</span>
                <Button variant="outline" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</Button>
              </div>
            ) : null}
          </Card>
        </>
      )}
    </div>
  );
}
