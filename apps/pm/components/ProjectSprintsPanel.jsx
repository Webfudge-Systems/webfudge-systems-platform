'use client';

/** Project → Sprints tab (W7): plan from the backlog, start / complete sprints, live burndown, velocity. */

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Bar, BarChart, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Play, Plus, Flag, CheckCircle2 } from 'lucide-react';
import { Button, Card, LoadingSpinner, CHART, CHART_AXIS } from '@webfudge/ui';
import strapiClient from '../lib/strapiClient';

const inputClass =
 'w-full rounded-lg border border-line bg-white px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20';
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const plusDays = (day, n) => {
  const [y, m, d] = day.split('-').map(Number);
  return ymd(new Date(y, m - 1, d + n));
};
const fmt = (d) => (d ? new Date(`${String(d).slice(0, 10)}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '—');
const STATUS_CLS = { planned: 'bg-canvas text-ink-2', active: 'bg-sky-soft text-sky-ink', completed: 'bg-sage text-sage-ink' };

function TaskRow({ t, right }) {
  return (
    <li className="flex items-center gap-2 px-3 py-2 text-sm">
      <Link href={`/tasks/${t.id}`} className={`min-w-0 flex-1 truncate ${t.status === 'COMPLETED' ? 'text-ink-3 line-through' : 'text-ink'} hover:text-accent`}>
        {t.name}
      </Link>
      <span className="hidden w-28 truncate text-xs text-ink-2 sm:block">{t.assignee?.name || 'Unassigned'}</span>
      <span className={`w-12 text-right text-xs tabular-nums ${t.points ? 'text-ink-2' : 'text-sand-ink'}`} title={t.points ? 'Story points' : 'No story points'}>
        {t.points || '?'} pt
      </span>
      {right}
    </li>
  );
}

export default function ProjectSprintsPanel({ projectId }) {
  const [data, setData] = useState(null);
  const [canPlan, setCanPlan] = useState(false);
  const [selectedId, setSelectedId] = useState(null);
  const [sprint, setSprint] = useState(null);
  const [pick, setPick] = useState(() => new Set());
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState(() => {
    const s = ymd(new Date());
    return { name: '', goal: '', startDate: s, endDate: plusDays(s, 13) };
  });
  const [carryTo, setCarryTo] = useState('backlog');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await strapiClient.get('/sprints', { projectId });
      setData(res?.data || null);
      setCanPlan(Boolean(res?.meta?.canPlan));
      const list = res?.data?.sprints || [];
      setSelectedId((cur) => (cur && list.some((s) => s.id === cur) ? cur : (list.find((s) => s.status === 'active') || list.find((s) => s.status === 'planned') || list[list.length - 1])?.id || null));
    } catch (e) {
      setError(e?.message || 'Could not load sprints');
      setData({ sprints: [], backlog: [], velocity: [] });
    }
  }, [projectId]);

  const loadSprint = useCallback(async (id) => {
    if (!id) return setSprint(null);
    const res = await strapiClient.get(`/sprints/${id}`).catch(() => null);
    setSprint(res?.data || null);
  }, []);

  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    loadSprint(selectedId);
  }, [selectedId, loadSprint]);

  const run = async (fn) => {
    setBusy(true);
    setError('');
    try {
      await fn();
      await load();
      await loadSprint(selectedId);
      return true;
    } catch (e) {
      setError(e?.message || 'Could not save');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const planned = useMemo(() => (data?.sprints || []).filter((s) => s.status === 'planned' && s.id !== selectedId), [data, selectedId]);
  const pickedPoints = (data?.backlog || []).filter((t) => pick.has(t.id)).reduce((a, t) => a + (t.points || 0), 0);

  if (!data) {
    return (
      <div className="flex justify-center py-12">
        <LoadingSpinner />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {error ? (
        <p className="rounded-lg border border-rose-soft bg-rose-soft px-4 py-2.5 text-sm text-rose-ink" role="alert">
          {error}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        {data.sprints.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => setSelectedId(s.id)}
            className={`rounded-full border px-3 py-1 text-sm ${selectedId === s.id ? 'border-accent bg-accent-soft text-accent' : 'border-line text-ink-2 hover:border-line'}`}
          >
            {s.name}
            <span className={`ml-2 rounded-full px-1.5 py-0.5 text-[10px] font-medium uppercase ${STATUS_CLS[s.status]}`}>{s.status}</span>
          </button>
        ))}
        {canPlan && !creating ? (
          <Button variant="outline" size="sm" onClick={() => setCreating(true)}>
            <Plus className="mr-1 h-4 w-4" aria-hidden />
            New sprint
          </Button>
        ) : null}
        {data.averageVelocity != null ? <span className="ml-auto text-sm text-ink-2">Avg velocity (last 3): <strong>{data.averageVelocity} pt</strong></span> : null}
      </div>

      {creating ? (
        <Card className="bg-accent-soft/40 p-4">
          <form
            className="grid gap-3 md:grid-cols-4"
            onSubmit={async (e) => {
              e.preventDefault();
              const ok = await run(() => strapiClient.post('/sprints', { data: { ...form, projectId } }));
              if (ok) {
                setCreating(false);
                setForm((f) => ({ name: '', goal: '', startDate: plusDays(f.endDate, 1), endDate: plusDays(f.endDate, 14) }));
              }
            }}
          >
            <label className="text-sm">
              <span className="mb-1 block font-medium text-ink-2">Name</span>
              <input className={inputClass} value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder={`Sprint ${data.sprints.length + 1}`} required />
            </label>
            <label className="text-sm">
              <span className="mb-1 block font-medium text-ink-2">Starts</span>
              <input type="date" className={inputClass} value={form.startDate} onChange={(e) => setForm((f) => ({ ...f, startDate: e.target.value, endDate: plusDays(e.target.value, 13) }))} required />
            </label>
            <label className="text-sm">
              <span className="mb-1 block font-medium text-ink-2">Ends</span>
              <input type="date" className={inputClass} value={form.endDate} min={form.startDate} onChange={(e) => setForm((f) => ({ ...f, endDate: e.target.value }))} required />
            </label>
            <label className="text-sm">
              <span className="mb-1 block font-medium text-ink-2">Goal (optional)</span>
              <input className={inputClass} value={form.goal} onChange={(e) => setForm((f) => ({ ...f, goal: e.target.value }))} />
            </label>
            <div className="flex justify-end gap-2 md:col-span-4">
              <Button type="button" variant="outline" onClick={() => setCreating(false)} disabled={busy}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                Create sprint
              </Button>
            </div>
          </form>
        </Card>
      ) : null}

      {!data.sprints.length && !creating ? (
        <p className="rounded-lg border border-dashed border-line p-8 text-center text-sm text-ink-2">
          No sprints yet. {canPlan ? 'Create a 2-week sprint, pull tasks in from the backlog and start it.' : 'The project manager can plan sprints here.'}
        </p>
      ) : null}

      {sprint ? (
        <div className="grid gap-4 xl:grid-cols-3">
          <Card className="space-y-4 border border-line p-5 xl:col-span-2">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-ink">{sprint.name}</h3>
                <p className="text-sm text-ink-2">
                  {fmt(sprint.startDate)} – {fmt(sprint.endDate)}
                  {sprint.goal ? ` · ${sprint.goal}` : ''}
                </p>
              </div>
              {canPlan && sprint.status === 'planned' ? (
                <Button onClick={() => run(() => strapiClient.post(`/sprints/${sprint.id}/start`, {}))} disabled={busy || !sprint.taskCount}>
                  <Play className="mr-1 h-4 w-4" aria-hidden />
                  Start sprint
                </Button>
              ) : null}
              {canPlan && sprint.status === 'active' ? (
                <div className="flex flex-wrap items-center gap-2">
                  <select className={`${inputClass} w-auto`} value={carryTo} onChange={(e) => setCarryTo(e.target.value)} aria-label="Move unfinished tasks to">
                    <option value="backlog">Unfinished → backlog</option>
                    {planned.map((s) => (
                      <option key={s.id} value={s.id}>
                        Unfinished → {s.name}
                      </option>
                    ))}
                  </select>
                  <Button onClick={() => run(() => strapiClient.post(`/sprints/${sprint.id}/complete`, { data: { carryTo } }))} disabled={busy}>
                    <CheckCircle2 className="mr-1 h-4 w-4" aria-hidden />
                    Complete sprint
                  </Button>
                </div>
              ) : null}
            </div>

            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {[
                ['Points', `${sprint.pointsDone}/${sprint.points}`],
                ['Tasks done', `${sprint.doneCount}/${sprint.taskCount}`],
                ['Committed', sprint.committedPoints == null ? '—' : `${sprint.committedPoints} pt`],
                ['Without points', sprint.unpointed],
              ].map(([l, v]) => (
                <div key={l} className="rounded-lg border border-line p-3">
                  <p className="text-lg font-semibold text-ink">{v}</p>
                  <p className="text-xs text-ink-2">{l}</p>
                </div>
              ))}
            </div>

            {sprint.burndown?.total ? (
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={sprint.burndown.days} margin={{ left: 0, right: 16, top: 8, bottom: 0 }}>
                    <XAxis dataKey="date" tickFormatter={fmt} {...CHART_AXIS} />
                    <YAxis {...CHART_AXIS} allowDecimals={false} />
                    <Tooltip labelFormatter={fmt} contentStyle={{ border: 'none', borderRadius: 12, background: CHART.ink, color: '#fff', fontSize: 12 }} itemStyle={{ color: '#fff' }} labelStyle={{ color: '#fff' }} />
                    <Legend iconType="circle" wrapperStyle={{ fontSize: 12, color: CHART.ink2 }} />
                    <Line type="linear" dataKey="ideal" name="Ideal" stroke={CHART.ink3} strokeDasharray="4 4" dot={false} />
                    <Line type="stepAfter" dataKey="actual" name="Remaining" stroke={CHART.accent} strokeWidth={1.6} dot={false} connectNulls={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <p className="text-sm text-ink-2">Burndown appears once sprint tasks have story points.</p>
            )}

            <ul className="divide-y divide-line rounded-lg border border-line">
              {sprint.tasks.map((t) => (
                <TaskRow
                  key={t.id}
                  t={t}
                  right={
                    canPlan && sprint.status !== 'completed' ? (
                      <button type="button" className="text-xs text-ink-3 hover:text-rose-ink" onClick={() => run(() => strapiClient.put(`/sprints/${sprint.id}/tasks`, { data: { remove: [t.id] } }))} aria-label={`Move ${t.name} back to backlog`}>
                        Remove
                      </button>
                    ) : null
                  }
                />
              ))}
              {!sprint.tasks.length ? <li className="px-3 py-6 text-center text-sm text-ink-2">No tasks in this sprint yet.</li> : null}
            </ul>
          </Card>

          <div className="space-y-4">
            {canPlan && sprint.status !== 'completed' ? (
              <Card className="space-y-3 border border-line p-5">
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-semibold text-ink">Backlog</h3>
                  <span className="text-xs text-ink-2">{data.backlog.length} open</span>
                </div>
                <ul className="max-h-80 divide-y divide-line overflow-y-auto rounded-lg border border-line">
                  {data.backlog.map((t) => (
                    <TaskRow
                      key={t.id}
                      t={t}
                      right={
                        <input
                          type="checkbox"
                          checked={pick.has(t.id)}
                          onChange={(e) =>
                            setPick((s) => {
                              const n = new Set(s);
                              if (e.target.checked) n.add(t.id);
                              else n.delete(t.id);
                              return n;
                            })
                          }
                          aria-label={`Select ${t.name}`}
                        />
                      }
                    />
                  ))}
                  {!data.backlog.length ? <li className="px-3 py-6 text-center text-sm text-ink-2">Backlog is empty.</li> : null}
                </ul>
                <Button
                  className="w-full"
                  disabled={!pick.size || busy}
                  onClick={async () => {
                    if (await run(() => strapiClient.put(`/sprints/${sprint.id}/tasks`, { data: { add: [...pick] } }))) setPick(new Set());
                  }}
                >
                  Add {pick.size || ''} to {sprint.name}
                  {pickedPoints ? ` (${pickedPoints} pt)` : ''}
                </Button>
                {data.averageVelocity != null ? (
                  <p className="text-xs text-ink-2">
                    Team usually completes ~{data.averageVelocity} pt per sprint; this sprint has {sprint.points} pt.
                  </p>
                ) : null}
              </Card>
            ) : null}

            {data.velocity.length ? (
              <Card className="space-y-2 border border-line p-5">
                <h3 className="flex items-center gap-2 text-base font-semibold text-ink">
                  <Flag className="h-4 w-4 text-accent" aria-hidden />
                  Velocity
                </h3>
                <div className="h-48">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.velocity} margin={{ left: 0, right: 8, top: 8, bottom: 0 }}>
                      <XAxis dataKey="name" {...CHART_AXIS} />
                      <YAxis {...CHART_AXIS} allowDecimals={false} />
                      <Tooltip cursor={{ fill: CHART.canvas }} contentStyle={{ border: 'none', borderRadius: 12, background: CHART.ink, color: '#fff', fontSize: 12 }} itemStyle={{ color: '#fff' }} labelStyle={{ color: '#fff' }} />
                      <Legend iconType="circle" wrapperStyle={{ fontSize: 12, color: CHART.ink2 }} />
                      <Bar dataKey="committed" name="Committed" fill={CHART.hatch} radius={[8, 8, 0, 0]} barSize={14} />
                      <Bar dataKey="completed" name="Completed" fill={CHART.accent} radius={[8, 8, 0, 0]} barSize={14} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </Card>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
