'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, Copy, LayoutTemplate, MoreHorizontal, Pencil, Plus, Trash2, Workflow } from 'lucide-react';
import {
  Button, Card, EmptyState, InlineNotice, Modal, StepTile, Switch, Table, TableCellDateOnly, TableResultsCount, TableRowActionMenuPortal, TableSkeleton, TabsWithActions,
  WorkflowStatusBadge,
} from '@webfudge/ui';
import CRMPageHeader from '../../components/CRMPageHeader';
import { deleteWorkflow, getWorkflow, getWorkflowMeta, getWorkflows, pauseWorkflow, publishWorkflow, saveWorkflow } from './services/automationService';
import AskNexa from './components/AskNexa';
import { stepOf } from './utils/steps';
import { ASK_KEY, TEMPLATES } from './utils/templates';

const IDEAS = ['Email new website leads and remind me to call the next day', 'Let Nexa answer price questions on WhatsApp', 'Create a project when a deal is won'];
const EMPTY = {
  active: ['Nothing is switched on', 'Turn one on and it runs by itself.'],
  draft: ['No drafts', 'Automations you have not switched on yet show up here.'],
  paused: ['Nothing is paused', 'Automations you switch off show up here.'],
};

const ago = (iso) => {
  const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  if (mins < 1440) return `${Math.floor(mins / 60)} h ago`;
  return `${Math.floor(mins / 1440)} d ago`;
};

/** The steps as a short row of tiles: you can see what an automation does without opening it. */
function Path({ steps = [] }) {
  const shown = steps.slice(0, 5);
  return (
    <span className="flex items-center">
      {shown.map((id, i) => {
        const s = stepOf(id);
        return (
          <span key={i} title={s?.title} className="flex items-center">
            {i ? <span aria-hidden className="h-px w-2.5 bg-ink-3/50" /> : null}
            <StepTile icon={s?.icon} tint={s?.tint} size="sm" />
          </span>
        );
      })}
      {steps.length > shown.length ? <span className="ml-2 text-xs text-ink-2">+{steps.length - shown.length}</span> : null}
    </span>
  );
}

function TemplateGrid({ onPick }) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {TEMPLATES.map((t) => (
        <button key={t.id} type="button" onClick={() => onPick(t)} className="group flex flex-col rounded-card bg-canvas p-4 text-left transition-colors hover:bg-canvas-2">
          <Path steps={[t.trigger[0], ...t.steps.map((s) => s[0])]} />
          <span className="mt-4 text-sm font-semibold text-ink">{t.name}</span>
          <span className="mt-1 flex-1 text-[13px] leading-relaxed text-ink-2">{t.description}</span>
          <span className="mt-3 flex items-center gap-1 text-xs font-medium text-ink-2 group-hover:text-accent">Use this <ArrowRight className="h-3 w-3" aria-hidden /></span>
        </button>
      ))}
    </div>
  );
}

export default function AutomationsPage() {
  const router = useRouter();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [meta, setMeta] = useState(null);
  const [failed, setFailed] = useState(false);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('all');
  const [query, setQuery] = useState('');
  const [switching, setSwitching] = useState(null);
  const [menu, setMenu] = useState(null);
  const [gallery, setGallery] = useState(false);
  const [removing, setRemoving] = useState(null);
  const [busy, setBusy] = useState(false);
  const canEdit = meta ? meta.canEdit : false;

  const load = useCallback((quiet) => {
    if (quiet !== true) setLoading(true);
    setFailed(false);
    Promise.all([getWorkflows(), getWorkflowMeta()])
      .then(([list, info]) => {
        setRows(list);
        setMeta(info);
      })
      .catch(() => setFailed(true))
      .finally(() => setLoading(false));
  }, []);
  useEffect(() => {
    load();
    const refresh = () => load(true); // Nexa added or changed one from its panel
    window.addEventListener('fudge:nexa-change', refresh);
    return () => window.removeEventListener('fudge:nexa-change', refresh);
  }, [load]);

  const count = (status) => rows.filter((r) => r.status === status).length;
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((r) => (tab === 'all' || r.status === tab) && (!q || `${r.name} ${(r.steps || []).map((s) => stepOf(s)?.title).join(' ')}`.toLowerCase().includes(q)));
  }, [rows, tab, query]);

  const open = useCallback((id) => router.push(`/automations/${id}`), [router]);
  const useTemplate = (t) => router.push(`/automations/new?template=${t.id}`);
  const ask = (text) => {
    window.sessionStorage.setItem(ASK_KEY, text);
    router.push('/automations/new');
  };
  const flip = useCallback(async (row, on) => {
    setSwitching(row.id);
    setError('');
    try {
      const w = on ? await publishWorkflow(row.id) : await pauseWorkflow(row.id);
      setRows((list) => list.map((r) => (r.id === row.id ? { ...r, status: w.status } : r)));
    } catch (e) {
      setError(`${row.name} is not ready to switch on. ${e?.message || ''}`);
    } finally {
      setSwitching(null);
    }
  }, []);
  const copy = async (row) => {
    setMenu(null);
    try {
      const w = await getWorkflow(row.id);
      const made = await saveWorkflow({ name: `${w.name} copy`, description: w.description, nodes: w.nodes, edges: w.edges });
      open(made.id);
    } catch (e) {
      setError(e?.message || 'Could not copy it.');
    }
  };
  const remove = async () => {
    setBusy(true);
    try {
      await deleteWorkflow(removing.id);
      setRows((list) => list.filter((r) => r.id !== removing.id));
    } catch (e) {
      setError(e?.message || 'Could not delete it.');
    } finally {
      setRemoving(null);
      setBusy(false);
    }
  };

  const columns = useMemo(() => [
    {
      key: 'name', label: 'Automation',
      render: (_, r) => (
        <div className="min-w-0 max-w-[24rem]">
          <p className="truncate text-sm font-semibold text-ink">{r.name || 'Untitled automation'}</p>
          <p className="truncate text-xs text-ink-2">{r.triggerEvent ? meta?.events?.[r.triggerEvent] || stepOf(r.steps?.[0])?.description : 'No start chosen yet'}</p>
        </div>
      ),
    },
    { key: 'steps', label: 'Steps', render: (_, r) => <Path steps={r.steps} /> },
    {
      key: 'status', label: 'Status',
      render: (_, r) => (
        <div className="flex items-center gap-3">
          {canEdit ? <Switch checked={r.status === 'active'} disabled={switching === r.id} label={r.status === 'active' ? `Pause ${r.name}` : `Turn on ${r.name}`} onChange={(on) => flip(r, on)} /> : null}
          <WorkflowStatusBadge status={r.status} />
        </div>
      ),
    },
    { key: 'runs', label: 'Runs', render: (_, r) => (r.runCount ? <span className="whitespace-nowrap text-sm tabular-nums text-ink">{r.runCount}<span className="text-ink-2"> · {ago(r.lastRunAt)}</span></span> : <span className="text-sm text-ink-2">Not yet</span>) },
    { key: 'updatedAt', label: 'Changed', render: (_, r) => <TableCellDateOnly dateString={r.updatedAt} /> },
    ...(canEdit ? [{
      key: 'actions', label: '',
      render: (_, r) => (
        <Button
          variant="ghost" size="sm" className="h-8 w-8 !p-0" aria-label={`More for ${r.name}`} title="More"
          onClick={(e) => {
            e.stopPropagation();
            const box = e.currentTarget.getBoundingClientRect();
            const el = e.currentTarget;
            setMenu((m) => (m?.row.id === r.id ? null : { row: r, top: box.bottom + 4, left: box.right - 180, triggerEl: el }));
          }}
        >
          <MoreHorizontal className="h-4 w-4" />
        </Button>
      ),
    }] : []),
  ], [meta, canEdit, switching, flip]);

  const item = 'flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm text-ink-2 transition-colors hover:bg-canvas hover:text-ink';
  const fresh = !loading && !failed && !rows.length;

  return (
    <div className="space-y-5 p-4 md:p-6">
      <CRMPageHeader
        title="Automations"
        subtitle="Work that happens by itself when something changes in Grow or Connect"
        breadcrumb={[{ label: 'Automations' }]}
        actions={canEdit ? (
          <div className="flex items-center gap-2">
            {fresh ? null : <Button variant="secondary" rounded="pill" onClick={() => setGallery(true)}><LayoutTemplate className="mr-2 h-4 w-4" />Templates</Button>}
            <Button rounded="pill" onClick={() => router.push('/automations/new')}><Plus className="mr-2 h-4 w-4" />New automation</Button>
          </div>
        ) : null}
      />

      {canEdit && meta?.aiEnabled ? (
        <Card>
          <AskNexa title="Tell Nexa what should happen by itself" placeholder="When a new lead comes from the website, email them and remind the owner to call tomorrow" ideas={IDEAS} onAsk={ask} />
        </Card>
      ) : null}

      {error ? <InlineNotice tone="error">{error}</InlineNotice> : null}

      {failed ? (
        <Card><EmptyState icon={Workflow} title="Automations could not be loaded" description="Check your connection and try again." action={<Button rounded="pill" onClick={load}>Try again</Button>} /></Card>
      ) : fresh ? (
        canEdit ? (
          <Card>
            <h2 className="text-base font-semibold text-ink">Or start from one of these</h2>
            <p className="mb-4 mt-1 text-sm text-ink-2">Every step can be changed before you switch it on.</p>
            <TemplateGrid onPick={useTemplate} />
          </Card>
        ) : (
          <Card><EmptyState icon={Workflow} title="No automations yet" description="An admin or manager can set them up for your team." /></Card>
        )
      ) : (
        <TabsWithActions
          tabs={[
            { key: 'all', label: 'All', badge: String(rows.length) }, { key: 'active', label: 'Active', badge: String(count('active')) },
            { key: 'draft', label: 'Drafts', badge: String(count('draft')) }, { key: 'paused', label: 'Paused', badge: String(count('paused')) },
          ]}
          activeTab={tab}
          onTabChange={setTab}
          showSearch
          searchQuery={query}
          onSearchChange={setQuery}
          searchPlaceholder="Search automations"
        />
      )}
      {fresh || failed ? null : <TableResultsCount count={shown.length} loading={loading} />}
      {fresh || failed ? null : (
        <div className="overflow-hidden rounded-card bg-white shadow-card">
          {loading ? <TableSkeleton label="Loading automations" /> : shown.length ? (
            <Table columns={columns} data={shown} keyField="id" variant="modernEmbedded" onRowClick={(r) => open(r.id)} />
          ) : (
            <EmptyState icon={Workflow} title={query ? 'Nothing matches your search' : EMPTY[tab]?.[0] || 'Nothing here'} description={query ? 'Try another word.' : EMPTY[tab]?.[1]} />
          )}
        </div>
      )}

      <Modal isOpen={gallery} onClose={() => setGallery(false)} title="Templates" subtitle="Pick one, change what you need, then switch it on." icon={LayoutTemplate} size="xl">
        <TemplateGrid onPick={useTemplate} />
      </Modal>

      <Modal isOpen={Boolean(removing)} onClose={() => setRemoving(null)} title="Delete this automation?" subtitle={`“${removing?.name || 'Untitled automation'}” stops running and leaves this list.`} size="sm">
        <div className="flex justify-end gap-2">
          <Button variant="ghost" rounded="pill" onClick={() => setRemoving(null)}>Keep it</Button>
          <Button variant="danger" rounded="pill" loading={busy} onClick={remove}>Delete</Button>
        </div>
      </Modal>

      {menu ? (
        <TableRowActionMenuPortal open anchor={menu} onClose={() => setMenu(null)}>
          <button type="button" className={item} onClick={() => open(menu.row.id)}><Pencil className="h-4 w-4" /> Open</button>
          <button type="button" className={item} onClick={() => copy(menu.row)}><Copy className="h-4 w-4" /> Make a copy</button>
          <button type="button" className={`${item} hover:!bg-rose-soft hover:!text-rose-ink`} onClick={() => { setRemoving(menu.row); setMenu(null); }}><Trash2 className="h-4 w-4" /> Delete</button>
        </TableRowActionMenuPortal>
      ) : null}
    </div>
  );
}
