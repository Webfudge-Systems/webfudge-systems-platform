'use client';

import { useCallback, useEffect, useState } from 'react';
import { Pencil, Plus, Repeat, Trash2 } from 'lucide-react';
import { Button, Card, DashboardKpiRow, LoadingSpinner, Input, Select, Checkbox, InlineNotice, EmptyState } from '@webfudge/ui';
import { ratioPercent } from '@webfudge/utils';
import PMPageHeader from '../../components/PMPageHeader';
import strapiClient from '../../lib/strapiClient';

const monthNow = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};
const monthLabel = (k) => {
  const [y, m] = String(k).slice(0, 7).split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
};
const STATE = {
  ok: { bar: 'bg-accent', chip: 'bg-sage text-sage-ink', label: 'On track' },
  warning: { bar: 'bg-sand-ink', chip: 'bg-sand-soft text-sand-ink', label: '80%+ used' },
  over: { bar: 'bg-rose-ink', chip: 'bg-rose-soft text-rose-ink', label: 'Used up' },
};
const EMPTY = { name: '', clientAccount: '', project: '', unit: 'hours', monthlyAllowance: '', rollover: 'none', rolloverCap: '', startMonth: monthNow(), endMonth: '', accountManager: '', active: true };
const userName = (u) => [u?.firstName, u?.lastName].filter(Boolean).join(' ') || u?.username || u?.email;

function RetainerForm({ initial, clients, projects, users, busy, onSave, onCancel }) {
  const [d, setD] = useState(() => ({
    ...EMPTY,
    ...(initial
      ? {
          name: initial.name,
          clientAccount: initial.client?.id || '',
          project: initial.project?.id || '',
          unit: initial.unit,
          monthlyAllowance: String(initial.monthlyAllowance),
          rollover: initial.rollover,
          rolloverCap: initial.rolloverCap == null ? '' : String(initial.rolloverCap),
          startMonth: String(initial.startMonth || '').slice(0, 7),
          endMonth: initial.endMonth ? String(initial.endMonth).slice(0, 7) : '',
          accountManager: initial.accountManager?.id || '',
          active: initial.active,
        }
      : {}),
  }));
  const set = (k, v) => setD((x) => ({ ...x, [k]: v }));
  const clientProjects = projects.filter((p) => !d.clientAccount || String(p.clientAccount?.id ?? p.clientAccount) === String(d.clientAccount));
  return (
    <form
      className="grid gap-3 md:grid-cols-4"
      onSubmit={(e) => {
        e.preventDefault();
        onSave({
          ...d,
          clientAccount: d.clientAccount || null,
          project: d.project || null,
          accountManager: d.accountManager || null,
          monthlyAllowance: Number(d.monthlyAllowance),
          rolloverCap: d.rolloverCap === '' ? null : Number(d.rolloverCap),
          endMonth: d.endMonth || null,
        });
      }}
    >
      <Input containerClassName="md:col-span-2" label="Name" value={d.name} onChange={(e) => set('name', e.target.value)} required placeholder="Acme social media retainer" />
      <Select
        label="Client"
        value={String(d.clientAccount || '')}
        placeholder="Pick a client"
        onChange={(v) => setD((x) => ({ ...x, clientAccount: v, project: '' }))}
        options={clients.map((c) => ({ value: String(c.id), label: c.companyName }))}
      />
      <Select
        label="Project (optional)"
        value={String(d.project || '')}
        placeholder="All the client's projects"
        onChange={(v) => set('project', v)}
        options={clientProjects.map((p) => ({ value: String(p.id), label: p.name }))}
      />
      <Select
        label="Measured in"
        value={d.unit}
        allowEmpty={false}
        onChange={(v) => set('unit', v)}
        options={[
          { value: 'hours', label: 'Hours (from timesheets)' },
          { value: 'deliverables', label: 'Deliverables (completed tasks)' },
        ]}
      />
      <Input label="Per month" value={d.monthlyAllowance} onChange={(e) => set('monthlyAllowance', e.target.value)} inputMode="decimal" required placeholder={d.unit === 'hours' ? '40' : '12'} />
      <Select
        label="Unused balance"
        value={d.rollover}
        allowEmpty={false}
        onChange={(v) => set('rollover', v)}
        options={[
          { value: 'none', label: 'Expires each month' },
          { value: 'carry_forward', label: 'Rolls over to next month' },
        ]}
      />
      <Input label="Max rollover" value={d.rolloverCap} onChange={(e) => set('rolloverCap', e.target.value)} inputMode="decimal" placeholder="One month" disabled={d.rollover !== 'carry_forward'} />
      <Input label="Starts" type="month" value={d.startMonth} onChange={(e) => set('startMonth', e.target.value)} required />
      <Input label="Ends (optional)" type="month" value={d.endMonth} onChange={(e) => set('endMonth', e.target.value)} />
      <Select
        label="Account manager (gets alerts)"
        value={String(d.accountManager || '')}
        placeholder="Nobody"
        onChange={(v) => set('accountManager', v)}
        options={users.map((u) => ({ value: String(u.id), label: userName(u) }))}
      />
      <div className="flex items-end pb-2">
        <Checkbox label="Active" checked={d.active} onChange={(e) => set('active', e.target.checked)} />
      </div>
      <div className="flex items-end justify-end gap-2 md:col-span-4">
        {onCancel ? (
          <Button type="button" variant="outline" onClick={onCancel} disabled={busy}>
            Cancel
          </Button>
        ) : null}
        <Button type="submit" disabled={busy || !d.name.trim() || (!d.clientAccount && !d.project)}>
          {initial ? 'Save' : 'Add retainer'}
        </Button>
      </div>
    </form>
  );
}

export default function RetainersPage() {
  const [month, setMonth] = useState(monthNow());
  const [rows, setRows] = useState(null);
  const [manager, setManager] = useState(false);
  const [clients, setClients] = useState([]);
  const [projects, setProjects] = useState([]);
  const [users, setUsers] = useState([]);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState(null);
  const [history, setHistory] = useState({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);

  const load = useCallback(async () => {
    try {
      const res = await strapiClient.get('/retainers', { month });
      setRows(Array.isArray(res?.data) ? res.data : []);
      setManager(Boolean(res?.meta?.manager));
    } catch (e) {
      setRows([]);
      setMessage({ tone: 'error', text: e?.message || 'Could not load retainers' });
    }
  }, [month]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!manager) return;
    Promise.all([
      strapiClient.get('/client-accounts', { 'pagination[pageSize]': 200 }).catch(() => ({ data: [] })),
      strapiClient.get('/projects', { 'pagination[pageSize]': 200, 'populate[clientAccount][fields][0]': 'id' }).catch(() => ({ data: [] })),
      strapiClient.getOrganizationUsers({ pageSize: 200 }).catch(() => ({ data: [] })),
    ]).then(([c, p, u]) => {
      setClients(Array.isArray(c?.data) ? c.data : []);
      setProjects(Array.isArray(p?.data) ? p.data : []);
      setUsers(Array.isArray(u?.data) ? u.data : []);
    });
  }, [manager]);

  const run = async (fn, okText) => {
    setBusy(true);
    setMessage(null);
    try {
      await fn();
      if (okText) setMessage({ tone: 'ok', text: okText });
      await load();
      return true;
    } catch (e) {
      setMessage({ tone: 'error', text: e?.message || 'Could not save' });
      return false;
    } finally {
      setBusy(false);
    }
  };

  const counts = (() => {
    const c = { ok: 0, warning: 0, over: 0, total: 0 };
    for (const r of rows || []) {
      const st = r.status?.state;
      if (!st || !(st in c)) continue;
      c[st] += 1;
      c.total += 1;
    }
    return c;
  })();

  const toggleHistory = async (id) => {
    if (history[id]) return setHistory((h) => ({ ...h, [id]: null }));
    const res = await strapiClient.get(`/retainers/${id}/history`, { months: 6 }).catch(() => null);
    setHistory((h) => ({ ...h, [id]: res?.data?.months || [] }));
  };

  return (
    <div className="p-4 md:p-6 space-y-6">
      <PMPageHeader
        title="Retainers"
        subtitle="Monthly client retainers: hours or deliverables used vs contracted. Account managers are alerted at 80% and 100%."
        breadcrumb={[
          { label: 'Dashboard', href: '/' },
          { label: 'Retainers', href: '/retainers' },
        ]}
      />
      {rows && rows.length ? (
        <DashboardKpiRow
          stats={[
            { title: 'Retainers', value: String(rows.length), subtitle: `${rows.filter((r) => r.active).length} active` },
            { title: 'On track', value: String(counts.ok), progress: ratioPercent(counts.ok, counts.total) },
            { title: '80%+ used', value: String(counts.warning), progress: ratioPercent(counts.warning, counts.total) },
            { title: 'Used up', value: String(counts.over), progress: ratioPercent(counts.over, counts.total) },
          ]}
        />
      ) : null}

      <div className="flex flex-wrap items-end gap-3">
        <Input label="Month" type="month" containerClassName="w-48" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} />
        {manager && !adding ? (
          <Button className="ml-auto" onClick={() => setAdding(true)}>
            <Plus className="mr-1 h-4 w-4" aria-hidden />
            New retainer
          </Button>
        ) : null}
      </div>
      {message ? <InlineNotice tone={message.tone === 'error' ? 'error' : 'success'}>{message.text}</InlineNotice> : null}
      {adding ? (
        <Card className="p-5">
          <RetainerForm
            clients={clients}
            projects={projects}
            users={users}
            busy={busy}
            onCancel={() => setAdding(false)}
            onSave={async (d) => {
              if (await run(() => strapiClient.post('/retainers', { data: d }), `Retainer "${d.name}" added.`)) setAdding(false);
            }}
          />
        </Card>
      ) : null}

      {rows === null ? (
        <div className="flex justify-center py-12">
          <LoadingSpinner />
        </div>
      ) : !rows.length ? (
        <Card>
          <EmptyState
            icon={Repeat}
            title="No retainers yet"
            description={manager ? 'Add one to track a client’s monthly hours or deliverables.' : 'No retainers are assigned to you.'}
            className="py-10"
          />
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {rows.map((r) => {
            const s = r.status;
            const st = s ? STATE[s.state] : null;
            const unit = r.unit === 'hours' ? 'h' : r.unit === 'deliverables' ? ' deliverables' : '';
            return (
              <Card key={r.id} className={`space-y-3 p-5 ${r.active ? '' : 'opacity-70'}`}>
                {editing === r.id ? (
                  <RetainerForm
                    initial={r}
                    clients={clients}
                    projects={projects}
                    users={users}
                    busy={busy}
                    onCancel={() => setEditing(null)}
                    onSave={async (d) => {
                      if (await run(() => strapiClient.put(`/retainers/${r.id}`, { data: d }), 'Saved.')) setEditing(null);
                    }}
                  />
                ) : (
                  <>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h2 className="truncate text-base font-semibold text-ink">{r.name}</h2>
                        <p className="text-xs text-ink-2">
                          {[r.client?.name, r.project?.name].filter(Boolean).join(' · ')} · {r.monthlyAllowance}
                          {unit}/month{r.rollover === 'carry_forward' ? ' · rolls over' : ''}
                          {r.accountManager ? ` · AM: ${r.accountManager.name}` : ''}
                        </p>
                      </div>
                      {st ? <span className={`shrink-0 rounded-pill px-2.5 py-1 text-[11px] font-semibold ${st.chip}`}>{st.label}</span> : <span className="text-xs text-ink-3">Not active this month</span>}
                    </div>
                    {s ? (
                      <>
                        <div className="flex items-baseline justify-between text-sm">
                          <span className="font-semibold tabular-nums text-ink">
                            {s.used}
                            {unit} of {s.available}
                            {unit}
                          </span>
                          <span className="text-ink-2">{s.pct}%</span>
                        </div>
                        <div className="relative h-1.5 rounded-pill bg-canvas-2">
                          <div className={`h-1.5 rounded-pill ${st.bar}`} style={{ width: `${Math.min(100, s.pct)}%` }} />
                          <div className="absolute -top-1 h-3.5 w-px bg-ink-3" style={{ left: '80%' }} title="80% alert" />
                        </div>
                        <p className="text-xs text-ink-2">
                          {s.remaining >= 0 ? `${s.remaining}${unit} left` : `${Math.abs(s.remaining)}${unit} over`}
                          {s.carried ? ` · includes ${s.carried}${unit} rolled over` : ''}
                          {r.unit === 'hours' ? ` · ${s.approved}h approved in timesheets` : ''}
                        </p>
                      </>
                    ) : null}
                    <div className="flex flex-wrap items-center gap-2">
                      <button type="button" className="text-sm font-medium text-accent hover:text-accent" onClick={() => toggleHistory(r.id)}>
                        {history[r.id] ? 'Hide history' : 'Last 6 months'}
                      </button>
                      {manager ? (
                        <div className="ml-auto flex gap-1">
                          <button type="button" className="rounded-ctl p-1.5 text-ink-2 hover:bg-canvas" onClick={() => setEditing(r.id)} aria-label={`Edit ${r.name}`}>
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            className="rounded-ctl p-1.5 text-rose-ink hover:bg-rose-soft"
                            onClick={() => window.confirm(`Delete the retainer "${r.name}"?`) && run(() => strapiClient.delete(`/retainers/${r.id}`), 'Retainer deleted.')}
                            aria-label={`Delete ${r.name}`}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      ) : null}
                    </div>
                    {history[r.id] ? (
                      <ul className="divide-y divide-line rounded-ctl bg-canvas text-sm">
                        {history[r.id].map((m) => (
                          <li key={m.month} className="flex items-center justify-between px-3 py-1.5">
                            <span className="text-ink-2">{monthLabel(m.month)}</span>
                            <span className={`tabular-nums ${m.state === 'over' ? 'text-rose-ink' : m.state === 'warning' ? 'text-sand-ink' : 'text-ink-2'}`}>
                              {m.used}/{m.available}
                              {unit} ({m.pct}%)
                            </span>
                          </li>
                        ))}
                        {!history[r.id].length ? <li className="px-3 py-2 text-ink-2">No months yet.</li> : null}
                      </ul>
                    ) : null}
                  </>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
