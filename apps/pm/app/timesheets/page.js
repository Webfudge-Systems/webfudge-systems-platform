'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, ClipboardList, Download, Lock, Plus, Send, X } from 'lucide-react';
import { Button, Card, KPICard, LoadingSpinner, Select, Input, Table, SegmentedControl, InlineNotice, EmptyState } from '@webfudge/ui';
import { ratioPercent } from '@webfudge/utils';
import PMPageHeader from '../../components/PMPageHeader';
import taskService from '../../lib/api/taskService';
import timesheetService, { addDays, downloadCsv, mondayOf, ymd } from '../../lib/api/timesheetService';

const cellClass =
 'h-10 w-[4.5rem] rounded-ctl border border-line bg-white px-2 text-right text-[13px] tabular-nums hover:border-ink-3 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20 disabled:border-transparent disabled:bg-transparent';

const STATUS = {
  draft: { label: 'Draft', cls: 'bg-canvas-2 text-ink-2' },
  submitted: { label: 'Submitted, waiting for approval', cls: 'bg-sand-soft text-sand-ink' },
  approved: { label: 'Approved', cls: 'bg-sage text-sage-ink' },
  rejected: { label: 'Sent back', cls: 'bg-rose-soft text-rose-ink' },
};
const fmtH = (h) => (Number(h) || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const dayLabel = (d) => new Date(`${d}T00:00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' });

function Banner({ tone = 'error', children }) {
  return <InlineNotice tone={tone === 'error' ? 'error' : 'success'}>{children}</InlineNotice>;
}

/** Rows (one per task) from the week's entries plus rows the user added. */
function buildRows(entries, extraTasks) {
  const map = new Map();
  for (const e of entries) {
    const id = e.task?.id;
    if (!id) continue;
    const row = map.get(id) || { taskId: id, name: e.task.name, project: e.project?.name || '', billable: e.billable, hours: {} };
    row.hours[e.date] = (row.hours[e.date] || 0) + e.hours;
    row.billable = e.billable;
    map.set(id, row);
  }
  for (const t of extraTasks) if (!map.has(t.id)) map.set(t.id, { taskId: t.id, name: t.name, project: t.project || '', billable: t.billable !== false, hours: {} });
  return [...map.values()];
}

function WeekTab({ initialWeek }) {
  const [weekStart, setWeekStart] = useState(initialWeek);
  const [week, setWeek] = useState(null);
  const [extra, setExtra] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [pick, setPick] = useState('');
  const [drafts, setDrafts] = useState({});
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError('');
    try {
      setWeek(await timesheetService.getWeek(weekStart));
      setDrafts({});
    } catch (e) {
      setError(e?.message || 'Could not load the timesheet');
    }
  }, [weekStart]);

  useEffect(() => {
    setWeek(null);
    setExtra([]);
    load();
  }, [load]);

  useEffect(() => {
    taskService
      .getAllTasks({ pageSize: 100, sort: 'updatedAt:desc' })
      .then((r) =>
        setTasks(
          (r?.data || []).map((t) => ({
            id: t.id,
            name: t.name || t.attributes?.name,
            billable: t.billable,
            project: (t.projects || [])[0]?.name || '',
          }))
        )
      )
      .catch(() => {});
  }, []);

  const rows = useMemo(() => (week ? buildRows(week.entries, extra) : []), [week, extra]);
  const days = week?.days || [];
  const status = week?.sheet?.status || 'draft';
  const canEdit = Boolean(week?.canEdit);
  const dayTotals = days.map((d) => rows.reduce((a, r) => a + (r.hours[d] || 0), 0));
  const total = dayTotals.reduce((a, b) => a + b, 0);
  const billable = rows.filter((r) => r.billable).reduce((a, r) => a + Object.values(r.hours).reduce((x, y) => x + y, 0), 0);

  const saveCell = async (row, day) => {
    const key = `${row.taskId}|${day}`;
    if (!(key in drafts)) return;
    const raw = String(drafts[key]).trim();
    const hours = raw === '' ? 0 : Number(raw);
    if (!Number.isFinite(hours) || hours < 0 || hours > 24) {
      setError('Enter hours between 0 and 24');
      return;
    }
    if (hours === (row.hours[day] || 0)) {
      setDrafts((d) => {
        const n = { ...d };
        delete n[key];
        return n;
      });
      return;
    }
    setError('');
    try {
      const res = await timesheetService.setCell({ date: day, taskId: row.taskId, hours, billable: row.billable });
      setWeek((w) => ({ ...w, entries: res.entries, sheet: { ...w.sheet, status: w.sheet.status === 'rejected' ? 'draft' : w.sheet.status, totalHours: res.totalHours, billableHours: res.billableHours } }));
      setDrafts((d) => {
        const n = { ...d };
        delete n[key];
        return n;
      });
    } catch (e) {
      setError(e?.message || 'Could not save');
    }
  };

  const toggleBillable = async (row) => {
    if (!Object.keys(row.hours).length) {
      setExtra((x) => x.map((t) => (t.id === row.taskId ? { ...t, billable: !row.billable } : t)));
      return;
    }
    try {
      const res = await timesheetService.setRowBillable(weekStart, row.taskId, !row.billable);
      setWeek((w) => ({ ...w, entries: res.entries }));
    } catch (e) {
      setError(e?.message || 'Could not save');
    }
  };

  const submit = async () => {
    setBusy(true);
    setError('');
    setOk('');
    try {
      await timesheetService.submit(weekStart);
      setOk('Week submitted for approval. It is locked until a manager approves or sends it back.');
      await load();
    } catch (e) {
      setError(e?.message || 'Could not submit');
    } finally {
      setBusy(false);
    }
  };

  const exportWeek = () =>
    downloadCsv(
 `timesheet_${weekStart}.csv`,
      rows,
      [
        { label: 'Task', key: 'name' },
        { label: 'Project', key: 'project' },
        { label: 'Billable', get: (r) => (r.billable ? 'Yes' : 'No') },
        ...days.map((d) => ({ label: d, get: (r) => r.hours[d] || '' })),
        { label: 'Total', get: (r) => Object.values(r.hours).reduce((a, b) => a + b, 0) },
      ]
    );

  const addRow = () => {
    const t = tasks.find((x) => String(x.id) === String(pick));
    if (t && !rows.some((r) => r.taskId === t.id)) setExtra((x) => [...x, t]);
    setPick('');
  };

  const st = STATUS[status] || STATUS.draft;
  const todayKey = ymd(new Date());
  const isWeekend = (d) => {
    const g = new Date(`${d}T00:00:00`).getDay();
    return g === 0 || g === 6;
  };
  const rangeLabel = `${new Date(`${weekStart}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} – ${new Date(`${addDays(weekStart, 6)}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}`;
  const isThisWeek = weekStart === ymd(mondayOf());
  const addOptions = tasks
    .filter((t) => !rows.some((r) => r.taskId === t.id))
    .map((t) => ({ value: String(t.id), label: `${t.name}${t.project ? ` · ${t.project}` : ''}` }));
  const canSubmit = canEdit && !busy && total > 0;

  const dayColumns = days.map((d) => {
    const weekend = isWeekend(d);
    const today = d === todayKey;
    return {
      key: `d-${d}`,
      label: (
        <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-pill px-2.5 py-1 text-[13px] ${today ? 'bg-accent font-semibold text-white' : weekend ? 'text-ink-3' : 'font-medium text-ink-2'}`}>
          {dayLabel(d)}
        </span>
      ),
      headerClassName: `!text-right ${weekend ? 'bg-canvas/70' : ''}`,
      className: `text-right ${weekend ? 'bg-canvas/70' : ''}`,
      render: (_v, r) => {
        const key = `${r.taskId}|${d}`;
        const value = key in drafts ? drafts[key] : r.hours[d] ? String(r.hours[d]) : '';
        return (
          <input
            className={`${cellClass} ${today ? 'border-accent/50' : ''}`}
            inputMode="decimal"
            value={value}
            placeholder={canEdit ? '–' : ''}
            disabled={!canEdit}
            aria-label={`${r.name} ${d}`}
            onChange={(e) => setDrafts((x) => ({ ...x, [key]: e.target.value }))}
            onBlur={() => saveCell(r, d)}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          />
        );
      },
    };
  });

  const columns = [
    {
      key: 'name',
      label: 'Task',
      className: 'min-w-[16rem]',
      render: (_v, r) => (
        <div className="min-w-0">
          <p className="truncate text-[14px] font-semibold text-ink">{r.name}</p>
          {r.project ? <p className="truncate text-[13px] text-ink-3">{r.project}</p> : null}
        </div>
      ),
    },
    {
      key: 'billable',
      label: 'Billable',
      render: (_v, r) => (
        <input
          type="checkbox"
          className="h-4 w-4 accent-[var(--color-accent,#ff6a00)]"
          checked={r.billable}
          disabled={!canEdit}
          onChange={() => toggleBillable(r)}
          aria-label={`${r.name} billable`}
        />
      ),
    },
    ...dayColumns,
    {
      key: 'total',
      label: 'Total',
      headerClassName: '!text-right',
      className: 'text-right',
      render: (_v, r) => <span className="text-[14px] font-semibold tabular-nums text-ink">{fmtH(Object.values(r.hours).reduce((a, b) => a + b, 0))}</span>,
    },
  ];

  const footer = (
    <tr className="text-[14px] font-semibold text-ink">
      <td className="px-4 py-3" colSpan={2}>
        Total <span className="ml-2 text-[13px] font-normal text-ink-3">{fmtH(billable)} h billable</span>
      </td>
      {dayTotals.map((t, i) => (
        <td key={days[i]} className={`px-4 py-3 text-right tabular-nums ${isWeekend(days[i]) ? 'bg-canvas/70' : ''}`}>
          {t ? fmtH(t) : <span className="font-normal text-ink-3">–</span>}
        </td>
      ))}
      <td className="px-4 py-3 text-right tabular-nums">{fmtH(total)}</td>
    </tr>
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <div className="inline-flex items-center gap-1 rounded-pill bg-white p-1 shadow-card" role="group" aria-label="Week">
          <button
            type="button"
            onClick={() => setWeekStart((w) => addDays(w, -7))}
            aria-label="Previous week"
            className="grid h-8 w-8 place-items-center rounded-pill text-ink-2 transition-colors hover:bg-canvas hover:text-ink"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="min-w-[11rem] px-2 text-center text-[13px] font-semibold tabular-nums text-ink">{rangeLabel}</span>
          <button
            type="button"
            onClick={() => setWeekStart((w) => addDays(w, 7))}
            aria-label="Next week"
            className="grid h-8 w-8 place-items-center rounded-pill text-ink-2 transition-colors hover:bg-canvas hover:text-ink"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
        <Button variant="outline" rounded="pill" onClick={() => setWeekStart(ymd(mondayOf()))} disabled={isThisWeek} className={isThisWeek ? '!opacity-100 !text-ink-3' : ''}>
          This week
        </Button>
        <span className={`inline-flex items-center gap-1.5 rounded-pill px-3 py-1.5 text-[13px] font-medium ${st.cls}`}>
          {status === 'approved' || status === 'submitted' ? <Lock className="h-3.5 w-3.5" aria-hidden /> : null}
          {st.label}
        </span>
        <div className="ml-auto flex items-center gap-2">
          <Button variant="outline" onClick={exportWeek} disabled={!rows.length} className={!rows.length ? '!opacity-100 !text-ink-3' : ''}>
            <Download className="mr-1.5 h-4 w-4" aria-hidden />
            Export CSV
          </Button>
          {canEdit ? (
            <Button onClick={submit} disabled={!canSubmit} className={!canSubmit ? '!bg-canvas-2 !text-ink-3 !opacity-100' : ''}>
              <Send className="mr-1.5 h-4 w-4" aria-hidden />
              Submit week
            </Button>
          ) : null}
        </div>
      </div>

      {week ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
          <KPICard
            title="Hours this week"
            value={fmtH(total)}
            subtitle={`${rows.length} ${rows.length === 1 ? 'task' : 'tasks'}`}
            trend={dayTotals.some(Boolean) ? dayTotals : undefined}
          />
          <KPICard
            title="Billable"
            value={fmtH(billable)}
            subtitle={total ? `${ratioPercent(billable, total)}% of logged hours` : 'No hours yet'}
            progress={ratioPercent(billable, total)}
          />
          <KPICard
            title="Non-billable"
            value={fmtH(Math.max(0, total - billable))}
            subtitle="Internal and unpaid time"
            progress={ratioPercent(Math.max(0, total - billable), total)}
          />
          <KPICard
            title="Days logged"
            value={dayTotals.filter(Boolean).length}
            subtitle={`of ${days.length} days`}
            progress={ratioPercent(dayTotals.filter(Boolean).length, days.length)}
          />
        </div>
      ) : null}

      {status === 'rejected' && week?.sheet?.decisionNote ? (
        <Banner>
          Sent back by {week.sheet.decidedBy?.name || 'your manager'}: {week.sheet.decisionNote}
        </Banner>
      ) : null}
      {error ? <Banner>{error}</Banner> : null}
      {ok ? <Banner tone="ok">{ok}</Banner> : null}

      {!week ? (
        <div className="flex justify-center py-12">
          <LoadingSpinner />
        </div>
      ) : (
        <div className="overflow-hidden rounded-card bg-white shadow-card">
          {rows.length ? (
            <Table variant="modernEmbedded" keyField="taskId" columns={columns} data={rows} footer={footer} />
          ) : (
            <EmptyState
              icon={ClipboardList}
              title="No time logged this week"
              description={canEdit ? 'Add a task to start logging hours, or start a timer on any task.' : 'Nothing was logged for this week.'}
              action={
                canEdit ? (
                  <Button onClick={() => document.getElementById('ts-add-task')?.focus()}>
                    <Plus className="mr-1.5 h-4 w-4" aria-hidden />
                    Add a task
                  </Button>
                ) : null
              }
              className="py-14"
            />
          )}
          {canEdit ? (
            <div className="flex flex-wrap items-end gap-3 border-t border-line bg-canvas/50 p-4">
              <Select
                id="ts-add-task"
                label="Add a task row"
                containerClassName="w-full max-w-md"
                value={pick}
                onChange={setPick}
                searchable
                searchPlaceholder="Search tasks…"
                placeholder="Search tasks to add…"
                options={addOptions}
              />
              <Button variant="outline" onClick={addRow} disabled={!pick} className={!pick ? '!opacity-100 !text-ink-3' : ''}>
                <Plus className="mr-1.5 h-4 w-4" aria-hidden />
                Add row
              </Button>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}

function ApprovalsTab() {
  const [status, setStatus] = useState('submitted');
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');
  const [rejecting, setRejecting] = useState(null);
  const [note, setNote] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      setRows(await timesheetService.approvals(status));
    } catch (e) {
      setRows([]);
      setError(e?.message || 'Could not load timesheets');
    }
  }, [status]);

  useEffect(() => {
    setRows(null);
    load();
  }, [load]);

  const act = async (fn, msg) => {
    setError('');
    setOk('');
    try {
      await fn();
      setOk(msg);
      setRejecting(null);
      setNote('');
      await load();
    } catch (e) {
      setError(e?.message || 'Could not save');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <SegmentedControl
          size="sm"
          aria-label="Timesheet status"
          value={status}
          onChange={setStatus}
          options={[
            { value: 'submitted', label: 'Waiting for approval' },
            { value: 'approved', label: 'Approved' },
            { value: 'rejected', label: 'Sent back' },
            { value: 'all', label: 'All' },
          ]}
        />
      </div>
      {error ? <Banner>{error}</Banner> : null}
      {ok ? <Banner tone="ok">{ok}</Banner> : null}
      {rows === null ? (
        <div className="flex justify-center py-12">
          <LoadingSpinner />
        </div>
      ) : !rows.length ? (
        <Card>
          <EmptyState icon={ClipboardList} title="Nothing here" description="No timesheets match this filter." className="py-8" />
        </Card>
      ) : (
        <Card className="divide-y divide-line p-0">
          {rows.map((s) => (
            <div key={s.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="font-medium text-ink">{s.user?.name}</p>
                <p className="text-xs text-ink-2">
                  Week of {new Date(`${s.weekStart}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })} ·{' '}
                  {fmtH(s.totalHours)} h ({fmtH(s.billableHours)} billable)
                  {s.decisionNote ? ` · "${s.decisionNote}"` : ''}
                </p>
              </div>
              <span className={`rounded-pill px-2.5 py-1 text-[11px] font-semibold ${(STATUS[s.status] || STATUS.draft).cls}`}>{(STATUS[s.status] || STATUS.draft).label.split(',')[0]}</span>
              {s.status === 'submitted' ? (
                rejecting === s.id ? (
                  <form
                    className="flex w-full flex-wrap gap-2 md:w-auto"
                    onSubmit={(e) => {
                      e.preventDefault();
                      act(() => timesheetService.reject(s.id, note), `Sent back to ${s.user?.name}.`);
                    }}
                  >
                    <Input containerClassName="min-w-[14rem] flex-1" value={note} onChange={(e) => setNote(e.target.value)} placeholder="What needs fixing?" aria-label="Reason" required />
                    <Button type="submit" variant="outline">
                      Send back
                    </Button>
                    <Button type="button" variant="outline" onClick={() => setRejecting(null)}>
                      Cancel
                    </Button>
                  </form>
                ) : (
                  <div className="flex gap-2">
                    <Button size="sm" onClick={() => act(() => timesheetService.approve(s.id), `Approved ${s.user?.name}'s week.`)}>
                      <Check className="mr-1 h-4 w-4" aria-hidden />
                      Approve
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => setRejecting(s.id)}>
                      <X className="mr-1 h-4 w-4" aria-hidden />
                      Send back
                    </Button>
                  </div>
                )
              ) : null}
            </div>
          ))}
        </Card>
      )}
    </div>
  );
}

function ReportTab({ isApprover }) {
  const today = new Date();
  const [from, setFrom] = useState(ymd(new Date(today.getFullYear(), today.getMonth(), 1)));
  const [to, setTo] = useState(ymd(today));
  const [groupBy, setGroupBy] = useState('client');
  const [status, setStatus] = useState('approved');
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    setError('');
    timesheetService
      .report({ from, to, groupBy, status })
      .then((r) => setReport(r.data))
      .catch((e) => {
        setReport(null);
        setError(e?.message || 'Could not load the report');
      });
  }, [from, to, groupBy, status]);

  const label = { person: 'Person', project: 'Project', client: 'Client' }[groupBy];

  const exportEntries = async () => {
    const rows = await timesheetService.entries({ from, to, status });
    downloadCsv(`time-entries_${from}_to_${to}.csv`, rows, [
      { label: 'Date', key: 'date' },
      { label: 'Person', get: (r) => r.user?.name },
      { label: 'Client', get: (r) => r.client?.name },
      { label: 'Project', get: (r) => r.project?.name },
      { label: 'Task', get: (r) => r.task?.name },
      { label: 'Hours', key: 'hours' },
      { label: 'Billable', get: (r) => (r.billable ? 'Yes' : 'No') },
      { label: 'Status', key: 'status' },
      { label: 'Note', key: 'note' },
    ]);
  };

  return (
    <div className="space-y-4">
      <Card className="flex flex-wrap items-end gap-3 p-4">
        <Input label="From" type="date" containerClassName="w-44" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
        <Input label="To" type="date" containerClassName="w-44" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
        <div className="w-44">
          <Select
            label="Group by"
            value={groupBy}
            allowEmpty={false}
            onChange={setGroupBy}
            options={[
              { value: 'client', label: 'Client' },
              { value: 'project', label: 'Project' },
              { value: 'person', label: 'Person' },
            ]}
          />
        </div>
        <div className="w-56">
          <Select
            label="Hours"
            value={status}
            allowEmpty={false}
            onChange={setStatus}
            options={[
              { value: 'approved', label: 'Approved only' },
              { value: 'all', label: 'All (incl. not yet approved)' },
            ]}
          />
        </div>
        <div className="ml-auto">
          <Button variant="outline" onClick={exportEntries}>
            <Download className="mr-1 h-4 w-4" aria-hidden />
            Export entries CSV
          </Button>
        </div>
      </Card>
      {!isApprover ? <p className="text-sm text-ink-2">Showing your own hours. Managers see the whole team.</p> : null}
      {error ? <Banner>{error}</Banner> : null}
      {report ? (
        <Card className="p-3">
          {!report.rows.length ? (
            <EmptyState
              icon={ClipboardList}
              title={status === 'approved' ? 'No approved hours in this period' : 'No hours in this period'}
              description="Try a wider date range."
              className="py-8"
            />
          ) : (
            <Table
              variant="modernEmbedded"
              keyField="key"
              columns={[
                { key: 'label', label: label },
                { key: 'hours', label: 'Hours', render: (v) => <span className="tabular-nums">{fmtH(v)}</span> },
                { key: 'billableHours', label: 'Billable', render: (v) => <span className="tabular-nums">{fmtH(v)}</span> },
                { key: 'nonBillableHours', label: 'Non-billable', render: (v) => <span className="tabular-nums">{fmtH(v)}</span> },
                { key: 'billablePct', label: 'Billable %', render: (v) => <span className="tabular-nums">{v}%</span> },
              ]}
              data={[
                ...report.rows,
                {
                  key: '__total',
                  label: 'Total',
                  hours: report.totals.hours,
                  billableHours: report.totals.billableHours,
                  nonBillableHours: report.totals.nonBillableHours,
                  billablePct: report.totals.hours ? Math.round((report.totals.billableHours / report.totals.hours) * 100) : 0,
                },
              ]}
            />
          )}
        </Card>
      ) : null}
    </div>
  );
}

export default function TimesheetsPage() {
  const [tab, setTab] = useState('week');
  const [initialWeek, setInitialWeek] = useState(null);
  const [isApprover, setIsApprover] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const w = params.get('week');
    const t = params.get('tab');
    setInitialWeek(w && /^\d{4}-\d{2}-\d{2}$/.test(w) ? ymd(mondayOf(new Date(`${w}T00:00:00`))) : ymd(mondayOf()));
    if (t === 'approvals' || t === 'report') setTab(t);
    timesheetService
      .getWeek(ymd(mondayOf()))
      .then((r) => setIsApprover(Boolean(r?.canApprove)))
      .catch(() => {});
  }, []);

  const tabs = [
    ['week', 'My timesheet'],
    ...(isApprover ? [['approvals', 'Approvals']] : []),
    ['report', 'Hours report'],
  ];

  return (
    <div className="p-4 md:p-6 space-y-6">
      <PMPageHeader
        title="Timesheets"
        subtitle="Log your week, submit it for approval, report billable hours"
        showBack={false}
        hideBreadcrumb
      />
      <SegmentedControl
        aria-label="Timesheet views"
        value={tab}
        onChange={setTab}
        options={tabs.map(([value, label]) => ({ value, label }))}
      />
      {tab === 'week' && initialWeek ? <WeekTab initialWeek={initialWeek} /> : null}
      {tab === 'approvals' && isApprover ? <ApprovalsTab /> : null}
      {tab === 'report' ? <ReportTab isApprover={isApprover} /> : null}
    </div>
  );
}
