'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { MoreHorizontal } from 'lucide-react';
import {
  Badge, Button, Card, Checkbox, EmptyState, FormSkeleton, InlineNotice, Input, Modal, Pagination, PlanGate, SegmentedControl,
  Select, Skeleton, Spinner, Table, TableCellTitleSubtitle, TableRowActionMenuPortal, TableSkeleton, refreshSaasAccess, usePlanFeature,
} from '@webfudge/ui';
import CRMPageHeader from '../../../components/CRMPageHeader';
import BuyCreditsModal from '../../../components/BuyCreditsModal';
import prospectingService from '../../../lib/api/prospectingService';
import { canWriteCRM } from '../../../lib/rbac';

const BREADCRUMB = [{ label: 'Sales', href: '/sales' }, { label: 'Find leads', href: '/sales/find-leads' }];
const MODES = [{ value: 'companies', label: 'Companies' }, { value: 'places', label: 'Local businesses' }];
const EMPTY = { what: '', city: '', state: '', size: '' };
const PLURAL = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const day = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'long' });
const host = (url) => String(url || '').replace(/^https?:\/\/(www\.)?/i, '').replace(/\/.*$/, '');
const safeUrl = (url) => (/^https?:\/\//i.test(url) ? url : `https://${url}`);
const failText = (e) => e?.message || 'Something went wrong. Try again.';

function addedText(results) {
  const n = (...s) => results.filter((r) => s.includes(r.status)).length;
  const parts = [];
  if (n('created')) parts.push(`${PLURAL(n('created'), 'lead')} added`);
  if (n('merged', 'already_added')) parts.push(`${n('merged', 'already_added')} already in your CRM`);
  const failed = results.filter((r) => ['skipped', 'failed'].includes(r.status));
  if (failed.length) parts.push(`${failed.length} not added: ${failed[0].message}`);
  return parts.length ? `${parts.join('. ').replace(/\.$/, '')}.` : 'Nothing was added.';
}

function Contact({ row, busy, canWrite, onFind }) {
  if (busy || row.status === 'looking') {
    return <span className="inline-flex items-center gap-2 text-sm text-ink-2"><Spinner className="h-4 w-4 text-accent" /> Looking</span>;
  }
  if (row.personName) {
    return <TableCellTitleSubtitle title={row.personTitle ? `${row.personName}, ${row.personTitle}` : row.personName} subtitle={row.email || 'No confirmed email'} />;
  }
  if (row.canFindContact && canWrite) return <Button size="sm" variant="secondary" onClick={() => onFind(row)}>Find contact</Button>;
  if (row.status === 'no_contact') return <span className="text-sm text-ink-2">No contact found</span>;
  if (!row.website && row.status === 'found') return <span className="text-sm text-ink-2">No website</span>;
  return <span className="text-sm text-ink-3">—</span>;
}

function FindLeads() {
  const canWrite = canWriteCRM('leads');
  const [mode, setMode] = useState('companies');
  const [form, setForm] = useState(EMPTY);
  const [options, setOptions] = useState({ states: [], sizes: [] });
  const [credits, setCredits] = useState(null);
  const [rows, setRows] = useState(null);
  const [paging, setPaging] = useState({ page: 1, total: 0, pageSize: 25 });
  const [result, setResult] = useState(null); // { label, searchId, hasMore } while showing one search
  const [picked, setPicked] = useState([]);
  const [busy, setBusy] = useState(null); // 'search' | 'more' | 'saved'
  const [adding, setAdding] = useState(false);
  const [looking, setLooking] = useState([]);
  const [notice, setNotice] = useState(null);
  const [menu, setMenu] = useState(null);
  const [removing, setRemoving] = useState(null);
  const [shop, setShop] = useState({ packs: [], testPayments: false });
  const [buying, setBuying] = useState(false);

  const fail = (e) => setNotice({ tone: 'error', text: failText(e) });

  const loadSaved = useCallback(async (page = 1) => {
    const data = await prospectingService.list(page);
    setRows(data.prospects);
    setPaging({ page: data.page, total: data.total, pageSize: data.pageSize });
    setResult(null);
    setPicked([]);
  }, []);

  const loadStatus = useCallback(async () => {
    const s = await prospectingService.status();
    setOptions({ states: s.states || [], sizes: s.sizes || [] });
    setCredits(s.credits);
    setShop({ packs: s.packs || [], testPayments: Boolean(s.testPayments) });
  }, []);

  useEffect(() => {
    Promise.all([loadStatus(), loadSaved()])
      .catch((e) => {
        setRows([]);
        fail(e);
      });
  }, [loadStatus, loadSaved]);

  async function bought(pack, invoiceNumber) {
    setBuying(false);
    setNotice({ tone: 'success', text: `${pack.credits} lead credits added. Invoice ${invoiceNumber}.` });
    await loadStatus().catch(fail);
  }

  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));

  async function runSearch(event) {
    event.preventDefault();
    setNotice(null);
    if (form.what.trim().length < 2) return setNotice({ tone: 'error', text: 'Say what kind of company to look for.' });
    if (!form.city.trim() && !form.state) return setNotice({ tone: 'error', text: 'Pick a state or enter a city.' });
    setBusy('search');
    try {
      const data = await prospectingService.search({ mode, ...form, size: mode === 'companies' ? form.size : '' });
      setRows(data.prospects);
      setCredits(data.credits);
      setPicked([]);
      setResult({ label: `${form.what.trim()} in ${[form.city.trim(), form.state].filter(Boolean).join(', ')}`, searchId: data.searchId, hasMore: data.hasMore });
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
    return undefined;
  }

  async function showSaved(page) {
    setBusy('saved');
    await loadSaved(page).catch(fail);
    setBusy(null);
  }

  async function loadMore() {
    setBusy('more');
    try {
      const data = await prospectingService.search({ searchId: result.searchId });
      setRows((old) => [...old, ...data.prospects.filter((p) => !old.some((o) => o.id === p.id))]);
      setCredits(data.credits);
      setResult((r) => ({ ...r, searchId: data.searchId, hasMore: data.hasMore }));
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  }

  const replace = (row) => setRows((old) => old.map((r) => (r.id === row.id ? row : r)));

  async function findContact(row) {
    setNotice(null);
    setLooking((l) => [...l, row.id]);
    try {
      const data = await prospectingService.findContact(row.id);
      replace(data.prospect);
      setCredits(data.credits);
    } catch (e) {
      fail(e);
    } finally {
      setLooking((l) => l.filter((id) => id !== row.id));
    }
  }

  async function addPicked() {
    setAdding(true);
    setNotice(null);
    try {
      const { results } = await prospectingService.add(picked);
      const done = new Map(results.filter((r) => r.leadCompanyId).map((r) => [r.id, r.leadCompanyId]));
      setRows((old) => old.map((r) => (done.has(r.id) ? { ...r, status: 'added', canAdd: false, canFindContact: false, leadCompanyId: done.get(r.id) } : r)));
      setPicked([]);
      setNotice({ tone: results.some((r) => ['skipped', 'failed'].includes(r.status)) ? 'warning' : 'success', text: addedText(results) });
      refreshSaasAccess();
    } catch (e) {
      fail(e);
    } finally {
      setAdding(false);
    }
  }

  async function dismiss(row) {
    setMenu(null);
    try {
      await prospectingService.dismiss(row.id);
      setRows((old) => old.filter((r) => r.id !== row.id));
      setPicked((p) => p.filter((id) => id !== row.id));
    } catch (e) {
      fail(e);
    }
  }

  async function removePerson(reason) {
    const row = removing;
    setRemoving(null);
    try {
      const { prospect } = await prospectingService.removePerson(row.id, reason);
      replace(prospect);
      if (!prospect.canAdd) setPicked((p) => p.filter((id) => id !== row.id));
      setNotice({ tone: 'success', text: `${row.personName} was removed.` });
    } catch (e) {
      fail(e);
    }
  }

  const list = rows || [];
  const waiting = !rows || busy === 'search' || busy === 'saved';
  const addable = list.filter((r) => r.canAdd).slice(0, 25);
  const allPicked = addable.length > 0 && addable.every((r) => picked.includes(r.id));
  const toggle = (id, on) => setPicked((p) => (on ? [...p, id] : p.filter((x) => x !== id)));
  const hasSizes = list.some((r) => r.employees);

  const columns = [
    ...(canWrite
      ? [{
          key: 'pick',
          label: addable.length ? <Checkbox aria-label="Select all" checked={allPicked} indeterminate={picked.length > 0} onChange={(on) => setPicked(on ? addable.map((r) => r.id) : [])} /> : '',
          width: '48px',
          // Only companies with a phone number or a confirmed email can be added.
          render: (_, r) =>
            r.canAdd ? <Checkbox aria-label={`Select ${r.name}`} checked={picked.includes(r.id)} disabled={picked.length >= 25 && !picked.includes(r.id)} onChange={(on) => toggle(r.id, on)} /> : null,
        }]
      : []),
    {
      key: 'name',
      label: 'Company',
      render: (_, r) => (
        <TableCellTitleSubtitle
          className="max-w-[280px]"
          title={r.website ? <a href={safeUrl(r.website)} target="_blank" rel="noopener noreferrer nofollow" title="Open the website" className="underline-offset-2 hover:underline">{r.name}</a> : r.name}
          subtitle={r.website ? host(r.website) : r.industry}
        />
      ),
    },
    ...(list.some((r) => r.phone) ? [{ key: 'phone', label: 'Phone', render: (_, r) => <span className="whitespace-nowrap text-sm">{r.phone || '—'}</span> }] : []),
    { key: 'city', label: 'Location', render: (_, r) => <span className="text-sm">{[r.city, r.state].filter(Boolean).join(', ') || '—'}</span> },
    ...(hasSizes ? [{ key: 'employees', label: 'Employees', render: (_, r) => <span className="whitespace-nowrap text-sm">{r.employees || '—'}</span> }] : []),
    { key: 'contact', label: 'Contact', render: (_, r) => <Contact row={r} busy={looking.includes(r.id)} canWrite={canWrite} onFind={findContact} /> },
    {
      key: 'actions',
      label: '',
      width: '150px',
      render: (_, r) => (
        <div className="flex items-center justify-end gap-2">
          {r.leadCompanyId ? <Link href={`/sales/lead-companies/${r.leadCompanyId}`} title="Open the lead"><Badge variant="success" className="whitespace-nowrap">In your CRM</Badge></Link> : null}
          {canWrite ? (
            <Button
              size="sm"
              variant="ghost"
              className="!px-2"
              aria-label={`More actions for ${r.name}`}
              onClick={(e) => {
                const el = e.currentTarget;
                const box = el.getBoundingClientRect();
                setMenu(menu?.row.id === r.id ? null : { row: r, top: box.bottom + 4, left: box.right - 200, triggerEl: el });
              }}
            >
              <MoreHorizontal className="h-4 w-4" />
            </Button>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <>
      {canWrite ? (
        <Card>
          <form onSubmit={runSearch} className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <SegmentedControl aria-label="What to search" options={MODES} value={mode} onChange={setMode} />
              {!credits && !rows ? <Skeleton className="h-3 w-64 max-w-full" /> : null}
              {credits ? (
                <div className="flex flex-wrap items-center gap-3">
                  <p className="text-sm text-ink-2">
                    <span className="font-semibold tabular-nums text-ink">{credits.remaining}</span> of {credits.allowance} lead credits left. They reset on {day(credits.resetsOn)}.
                    {credits.bought ? <> Plus <span className="font-semibold tabular-nums text-ink">{credits.bought}</span> bought.</> : null}
                  </p>
                  {shop.packs.length ? <Button type="button" size="sm" variant="secondary" onClick={() => setBuying(true)}>Buy credits</Button> : null}
                </div>
              ) : null}
            </div>
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-[2fr_1fr_1fr_1fr_auto] xl:items-end">
              <Input label="Type of business" placeholder={mode === 'places' ? 'packers and movers' : 'interior design'} value={form.what} maxLength={80} onChange={(e) => set('what')(e.target.value)} />
              <Input label="City" placeholder="Pune" value={form.city} maxLength={60} onChange={(e) => set('city')(e.target.value)} />
              <Select label="State" placeholder="Any state" allowEmpty options={options.states.map((s) => ({ value: s, label: s }))} value={form.state} onChange={set('state')} />
              {mode === 'companies' ? (
                <Select label="Employees" placeholder="Any size" allowEmpty options={options.sizes.map((s) => ({ value: s, label: s }))} value={form.size} onChange={set('size')} />
              ) : <span className="hidden xl:block" />}
              <Button type="submit" loading={busy === 'search'} disabled={Boolean(busy)}>Search</Button>
            </div>
            <p className="text-xs text-ink-2">Searching does not use credits{credits ? ` (${PLURAL(credits.searchesRemaining, 'search', 'searches')} left)` : ''}. One lead credit is used only when we find a named person with a confirmed email.</p>
          </form>
        </Card>
      ) : null}

      {notice ? <InlineNotice tone={notice.tone}>{notice.text}</InlineNotice> : null}

      <Card padding={false} className="overflow-hidden">
        <div className="flex min-h-[64px] flex-wrap items-center justify-between gap-3 px-6 py-3">
          <h2 className="text-base font-semibold text-ink">{busy === 'search' ? 'Searching companies' : result ? `${PLURAL(list.length, 'company', 'companies')}: ${result.label}` : 'Saved companies'}</h2>
          <div className="flex items-center gap-2">
            {result ? <Button size="sm" variant="ghost" loading={busy === 'saved'} disabled={Boolean(busy)} onClick={() => showSaved()}>Show saved companies</Button> : null}
            {picked.length ? <Button size="sm" variant="secondary" loading={adding} disabled={waiting} onClick={addPicked}>{`Add ${picked.length} to CRM`}</Button> : null}
          </div>
        </div>
        {waiting ? (
          <TableSkeleton label={busy === 'search' ? 'Searching companies' : 'Loading companies'} />
        ) : list.length ? (
          <Table columns={columns} data={list} keyField="id" />
        ) : (
          <EmptyState title={result ? 'No companies matched. Try a wider area or a simpler business type.' : 'Companies you find are saved here for 90 days.'} />
        )}
        {result?.hasMore && !waiting ? (
          <div className="flex justify-center border-t border-line px-6 py-4">
            <Button variant="secondary" size="sm" loading={busy === 'more'} onClick={loadMore}>Find more companies</Button>
          </div>
        ) : null}
        {!result && paging.total > paging.pageSize ? (
          <Pagination className="!my-0" currentPage={paging.page} totalPages={Math.ceil(paging.total / paging.pageSize)} totalItems={paging.total} itemsPerPage={paging.pageSize} onPageChange={showSaved} />
        ) : null}
      </Card>

      {menu ? (
        <TableRowActionMenuPortal open anchor={menu} onClose={() => setMenu(null)} menuClassName="w-[200px]" menuWidthPx={200}>
          {menu.row.personName ? (
            <Button variant="ghost" size="sm" className="w-full !justify-start" onClick={() => { setRemoving(menu.row); setMenu(null); }}>Remove contact</Button>
          ) : null}
          <Button variant="ghost" size="sm" className="w-full !justify-start" onClick={() => dismiss(menu.row)}>Hide company</Button>
        </TableRowActionMenuPortal>
      ) : null}

      <BuyCreditsModal open={buying} onClose={() => setBuying(false)} packs={shop.packs} testPayments={shop.testPayments} onBought={bought} />

      <Modal isOpen={Boolean(removing)} onClose={() => setRemoving(null)} title={`Remove ${removing?.personName || ''}?`} size="sm">
        <p className="text-sm text-ink-2">
          If they asked to be removed, we also stop finding them for anyone else. {removing?.leadCompanyId ? 'Their details stay on the lead in your CRM until you delete them there.' : ''}
        </p>
        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <Button variant="secondary" onClick={() => removePerson('wrong_person')}>Wrong person</Button>
          <Button onClick={() => removePerson('opt_out')}>They asked to be removed</Button>
        </div>
      </Modal>
    </>
  );
}

/** Find leads: search Indian companies, find a decision maker, add them to the CRM. SaaS only, for organizations it is switched on for. */
export default function FindLeadsPage() {
  const feature = usePlanFeature('crm.prospecting');
  return (
    <div className="space-y-6 p-4 md:p-6">
      <CRMPageHeader title="Find leads" subtitle="Search companies in India and add the right ones to your CRM." breadcrumb={BREADCRUMB} />
      {!feature.ready ? (
        <>
          <FormSkeleton card fields={4} />
          <TableSkeleton card label="Loading companies" />
        </>
      ) : !feature.known ? (
        <Card><EmptyState title="Find leads is not available yet." action={<Button as={Link} href="/sales/lead-companies" variant="secondary">Open lead companies</Button>} /></Card>
      ) : (
        <PlanGate feature="crm.prospecting"><FindLeads /></PlanGate>
      )}
    </div>
  );
}
