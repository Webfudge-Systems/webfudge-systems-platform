'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight, GripVertical, Users } from 'lucide-react';
import { Button, Card, KPICard, LoadingSpinner, Select, Input, FilterBar, FilterField, SegmentedControl, InlineNotice, EmptyState } from '@webfudge/ui';
import { ratioPercent } from '@webfudge/utils';
import PMPageHeader from '../../components/PMPageHeader';
import strapiClient from '../../lib/strapiClient';

const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const mondayOf = (d = new Date()) => ymd(new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7)));
const addDays = (day, n) => {
  const [y, m, d] = day.split('-').map(Number);
  return ymd(new Date(y, m - 1, d + n));
};
const weekLabel = (ws) => new Date(`${ws}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
const STATE = {
  over: 'bg-rose-soft',
  full: 'bg-sand-soft',
  ok: 'bg-canvas',
  off: 'bg-canvas/60',
};

/** Approved leave and holidays from Fudge People. */
const daysOffLabel = (n) => `${n} ${n === 1 ? 'day' : 'days'} off`;

export default function CapacityPage() {
  const [weekStart, setWeekStart] = useState(() => mondayOf());
  const [weeks, setWeeks] = useState(4);
  const [departmentId, setDepartmentId] = useState('');
  const [jobRole, setJobRole] = useState('');
  const [plan, setPlan] = useState(null);
  const [manager, setManager] = useState(false);
  const [departments, setDepartments] = useState([]);
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');
  const [dragOver, setDragOver] = useState(null);
  const [selected, setSelected] = useState(null);
  const [estimate, setEstimate] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const res = await strapiClient.get('/capacity', { weekStart, weeks, ...(departmentId ? { departmentId } : {}), ...(jobRole ? { jobRole } : {}) });
      setPlan(res?.data || null);
      setManager(Boolean(res?.meta?.manager));
    } catch (e) {
      setError(e?.message || 'Could not load capacity');
    }
  }, [weekStart, weeks, departmentId, jobRole]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!manager) return;
    strapiClient
      .get('/departments')
      .then((r) => setDepartments(Array.isArray(r?.data) ? r.data : []))
      .catch(() => {});
  }, [manager]);

  const nextWeekOver = useMemo(() => {
    if (!plan) return [];
    const i = plan.weekStarts.indexOf(addDays(mondayOf(), 7));
    if (i < 0) return [];
    return plan.rows.filter((r) => r.cells[i]?.state === 'over').map((r) => r.name);
  }, [plan]);

  const kpis = useMemo(() => {
    if (!plan?.rows?.length) return null;
    let allocated = 0;
    let available = 0;
    let unestimated = 0;
    let overPeople = 0;
    for (const r of plan.rows) {
      let over = false;
      for (const c of r.cells) {
        allocated += c.allocated || 0;
        available += c.capacity ?? r.capacity ?? 0; // less leave and holidays from Fudge People
        unestimated += c.unestimated || 0;
        if (c.state === 'over') over = true;
      }
      if (over) overPeople += 1;
    }
    return { people: plan.rows.length, allocated, available, unestimated, overPeople };
  }, [plan]);

  const thisWeek = mondayOf();

  const act = async (fn, msg) => {
    setError('');
    setOk('');
    try {
      await fn();
      if (msg) setOk(msg);
      await load();
    } catch (e) {
      setError(e?.message || 'Could not save');
    }
  };

  const onDrop = (e, row, cell) => {
    e.preventDefault();
    setDragOver(null);
    let payload;
    try {
      payload = JSON.parse(e.dataTransfer.getData('application/json'));
    } catch {
      return;
    }
    const sameUser = payload.userId === row.userId;
    const sameWeek = payload.weekStart === cell.weekStart;
    if (sameUser && sameWeek) return;
    const data = {};
    if (!sameUser) data.assignee = row.userId;
    if (!sameWeek && payload.scheduledDate) {
      const offset = Math.max(0, Math.round((new Date(`${payload.scheduledDate}T00:00:00`) - new Date(`${payload.weekStart}T00:00:00`)) / 86400000));
      data.scheduledDate = addDays(cell.weekStart, Math.min(6, offset));
    } else if (!sameWeek) {
      data.scheduledDate = addDays(cell.weekStart, 4);
    }
    act(
      () => strapiClient.put(`/tasks/${payload.taskId}`, { data }),
 `Moved "${payload.name}"${!sameUser ? ` to ${row.name}` : ''}${!sameWeek ? ` (week of ${weekLabel(cell.weekStart)})` : ''}.`
    );
  };

  const saveEstimate = () => {
    if (!selected) return;
    const h = estimate === '' ? null : Number(estimate);
    if (h != null && (!Number.isFinite(h) || h < 0 || h > 500)) return setError('Estimate must be between 0 and 500 hours');
    act(() => strapiClient.put(`/tasks/${selected.id}`, { data: { estimatedHours: h } }), `Estimate saved for "${selected.name}".`);
    setSelected(null);
  };

  return (
    <div className="p-4 md:p-6 space-y-6">
      <PMPageHeader
        title="Capacity"
        subtitle="Who has room and who is over capacity: estimated hours per person per week. Drag a task to another person or week to rebalance."
        showBack={false}
        hideBreadcrumb
      />

      {kpis ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
          <KPICard
            title="People"
            value={kpis.people}
            subtitle={`${plan.weekStarts.length} weeks shown`}
          />
          <KPICard
            title="Booked hours"
            value={`${Math.round(kpis.allocated)}h`}
            subtitle={`of ${Math.round(kpis.available)}h capacity`}
            progress={ratioPercent(kpis.allocated, kpis.available)}
          />
          <KPICard
            title="Over capacity"
            value={kpis.overPeople}
            subtitle={kpis.overPeople === 1 ? 'person has an over-booked week' : 'people have an over-booked week'}
            progress={ratioPercent(kpis.overPeople, kpis.people)}
          />
          <KPICard
            title="Without estimate"
            value={kpis.unestimated}
            subtitle="open tasks missing hours"
          />
        </div>
      ) : null}

      <FilterBar>
        <FilterField label="Period">
          <div className="flex items-center gap-1">
            <Button variant="outline" size="sm" className="!h-10" onClick={() => setWeekStart((w) => addDays(w, -7))} aria-label="Previous week">
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <span className="min-w-[8rem] text-center text-[13px] font-medium text-ink">From {weekLabel(weekStart)}</span>
            <Button variant="outline" size="sm" className="!h-10" onClick={() => setWeekStart((w) => addDays(w, 7))} aria-label="Next week">
              <ChevronRight className="h-4 w-4" />
            </Button>
            <Button variant="outline" size="sm" className="!h-10" onClick={() => setWeekStart(mondayOf())}>
              This week
            </Button>
          </div>
        </FilterField>
        <FilterField label="Weeks">
          <SegmentedControl
            aria-label="Weeks shown"
            value={String(weeks)}
            onChange={(v) => setWeeks(Number(v))}
            options={[2, 4, 6, 8].map((n) => ({ value: String(n), label: String(n) }))}
          />
        </FilterField>
        {manager ? (
          <>
            <Select
              label="Team"
              containerClassName="w-48"
              value={departmentId}
              onChange={setDepartmentId}
              placeholder="Everyone"
              options={departments.map((d) => ({ value: String(d.id), label: d.name }))}
            />
            <Select
              label="Role"
              containerClassName="w-48"
              value={jobRole}
              onChange={setJobRole}
              placeholder="All roles"
              options={(plan?.jobRoles || []).map((r) => ({ value: r, label: r }))}
            />
          </>
        ) : null}
      </FilterBar>

      {nextWeekOver.length ? (
        <InlineNotice tone="warning">
          Over capacity next week: <span className="font-semibold">{nextWeekOver.join(', ')}</span>. Drag some of their tasks to someone with room.
        </InlineNotice>
      ) : null}
      {error ? <InlineNotice tone="error">{error}</InlineNotice> : null}
      {ok ? <InlineNotice tone="success">{ok}</InlineNotice> : null}

      {!plan ? (
        <div className="flex justify-center py-12">
          <LoadingSpinner />
        </div>
      ) : (
        <Card className="overflow-x-auto p-3">
          <table className="min-w-full border-separate border-spacing-1 text-sm">
            <thead>
              <tr className="text-left text-xs text-ink-3">
                <th className="min-w-[12rem] px-2 py-2 font-medium">Person</th>
                {plan.weekStarts.map((ws) => (
                  <th key={ws} className="min-w-[13rem] px-2 py-2 font-medium">
                    <span className={ws === thisWeek ? 'rounded-pill bg-accent px-2.5 py-1 text-white' : ''}>Week of {weekLabel(ws)}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {plan.rows.map((row) => (
                <tr key={row.userId} className="align-top">
                  <td className="px-2 py-2">
                    <p className="font-medium text-ink">{row.name}</p>
                    <p className="text-xs text-ink-2">{[row.jobRole, row.orgRole].filter(Boolean).join(' · ') || '—'}</p>
                    {manager ? (
                      <div className="mt-1 flex items-center gap-2 text-xs text-ink-2">
                        <label className="flex items-center gap-1">
                          <input
                            className="w-14 rounded-ctl border border-line bg-white px-1.5 py-0.5 text-right"
                            defaultValue={row.capacity}
                            inputMode="decimal"
                            aria-label={`${row.name} weekly capacity`}
                            onBlur={(e) => {
                              const v = Number(e.target.value);
                              if (v !== row.capacity) act(() => strapiClient.put(`/capacity/members/${row.userId}`, { data: { weeklyCapacityHours: v } }), `${row.name}: ${v} h/week.`);
                            }}
                          />
                          h/week
                        </label>
                        <input
                          className="w-24 rounded-ctl border border-line bg-white px-1.5 py-0.5"
                          defaultValue={row.jobRole || ''}
                          placeholder="Role"
                          aria-label={`${row.name} job role`}
                          onBlur={(e) => {
                            if ((e.target.value || null) !== (row.jobRole || null)) act(() => strapiClient.put(`/capacity/members/${row.userId}`, { data: { jobRole: e.target.value } }));
                          }}
                        />
                      </div>
                    ) : (
                      <p className="text-xs text-ink-2">{row.capacity} h/week</p>
                    )}
                    {row.noDate.length ? <p className="mt-1 text-xs text-ink-3">{row.noDate.length} open task(s) without a due date</p> : null}
                  </td>
                  {row.cells.map((cell) => {
                    const key = `${row.userId}|${cell.weekStart}`;
                    return (
                      <td
                        key={cell.weekStart}
                        className={`rounded-ctl p-2 ${STATE[cell.state]} ${cell.weekStart === thisWeek ? 'ring-1 ring-accent' : ''} ${dragOver === key ? 'ring-2 ring-accent' : ''}`}
                        onDragOver={(e) => {
                          if (!manager) return;
                          e.preventDefault();
                          setDragOver(key);
                        }}
                        onDragLeave={() => setDragOver((k) => (k === key ? null : k))}
                        onDrop={(e) => manager && onDrop(e, row, cell)}
                        aria-label={`${row.name}, week of ${weekLabel(cell.weekStart)}: ${cell.allocated} of ${cell.capacity ?? row.capacity} hours${cell.daysOff ? `, ${daysOffLabel(cell.daysOff)}` : ''}`}
                      >
                        <div className="mb-1.5 flex items-baseline justify-between">
                          <span className={`text-sm font-semibold tabular-nums ${cell.state === 'over' ? 'text-rose-ink' : 'text-ink'}`}>
                            {cell.allocated}h <span className="font-normal text-ink-2">/ {cell.capacity ?? row.capacity}h</span>
                          </span>
                          {cell.utilization != null ? <span className="text-xs text-ink-2">{cell.utilization}%</span> : null}
                        </div>
                        {cell.daysOff ? <p className="mb-1 text-xs text-sky-ink">{daysOffLabel(cell.daysOff)}</p> : null}
                        {cell.unestimated ? <p className="mb-1 text-xs text-sand-ink">{cell.unestimated} without estimate</p> : null}
                        <ul className="space-y-1">
                          {cell.tasks.map((t) => (
                            <li
                              key={t.id}
                              draggable={manager}
                              onDragStart={(e) =>
                                e.dataTransfer.setData(
 'application/json',
                                  JSON.stringify({ taskId: t.id, name: t.name, userId: row.userId, weekStart: cell.weekStart, scheduledDate: t.scheduledDate })
                                )
                              }
                              className={`flex items-center gap-1 rounded-ctl bg-white px-2 py-1 text-xs ${t.overdue ? 'text-rose-ink' : ''} ${manager ? 'cursor-grab' : ''}`}
                            >
                              {manager ? <GripVertical className="h-3 w-3 shrink-0 text-ink-3" aria-hidden /> : null}
                              <button
                                type="button"
                                className="min-w-0 flex-1 truncate text-left text-ink"
                                title={`${t.name}${t.project ? ` · ${t.project.name}` : ''}${t.overdue ? ' · overdue' : ''}`}
                                onClick={() => {
                                  setSelected(t);
                                  setEstimate(t.estimatedHours == null ? '' : String(t.estimatedHours));
                                }}
                              >
                                {t.name}
                              </button>
                              <span className={`shrink-0 tabular-nums ${t.estimatedHours == null ? 'text-sand-ink' : 'text-ink-2'}`}>
                                {t.estimatedHours == null ? '?' : `${t.estimatedHours}h`}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </td>
                    );
                  })}
                </tr>
              ))}
              {!plan.rows.length ? (
                <tr>
                  <td colSpan={plan.weekStarts.length + 1}>
                    <EmptyState icon={Users} title="Nobody matches these filters" description="Try another team or role." className="py-8" />
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </Card>
      )}

      {selected ? (
        <Card className="flex flex-wrap items-end gap-3 p-4">
          <div className="min-w-0 flex-1">
            <p className="font-medium text-ink">{selected.name}</p>
            <p className="text-xs text-ink-2">
              {selected.project?.name ? `${selected.project.name} · ` : ''}Due {selected.scheduledDate || '—'}
              {selected.overdue ? ' · overdue' : ''}
            </p>
          </div>
          <Input
            label="Estimate (hours)"
            containerClassName="w-36"
            value={estimate}
            onChange={(e) => setEstimate(e.target.value)}
            inputMode="decimal"
            autoFocus
          />
          <Button onClick={saveEstimate}>Save estimate</Button>
          <Link href={`/tasks/${selected.id}`} className="text-sm font-medium text-accent hover:text-accent">
            Open task
          </Link>
          <Button variant="outline" onClick={() => setSelected(null)}>
            Close
          </Button>
        </Card>
      ) : null}

      <p className="text-xs text-ink-3">
        Hours come from task estimates (click a task to set one). Overdue open tasks count in the first week. Amber = 80%+ booked, red = over capacity. The current week is outlined in orange.
        {manager ? ' Drag a task onto another person to reassign it, or onto another week to move its due date.' : ''}
      </p>
    </div>
  );
}
