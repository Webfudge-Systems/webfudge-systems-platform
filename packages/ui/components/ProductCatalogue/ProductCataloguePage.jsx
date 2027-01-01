'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowRight, Copy, MoreHorizontal, Package, Pencil, Plus, Trash2 } from 'lucide-react';
import { Badge } from '../Badge';
import { Button } from '../Button';
import { Card } from '../Card';
import { EmptyState } from '../EmptyState';
import { InlineNotice } from '../InlineNotice';
import { Modal } from '../Modal';
import { Pagination } from '../Pagination';
import { SegmentedControl } from '../SegmentedControl';
import { StepTile } from '../FlowCanvas';
import { Switch } from '../Switch';
import { Table } from '../Table';
import { TableRowActionMenuPortal } from '../TableRowActionMenuPortal';
import { TabsWithActions } from '../TabsWithActions';
import { TableResultsCount } from '../TableEmptyBelow';
import { TableSkeleton } from '../../feedback/Skeleton';
import { bundleTotal, isBundle, kindOf, lookOf, money, perUnit, STARTERS, withGst } from './catalogue';
import DiscountRule from './DiscountRule';
import PriceBooks from './PriceBooks';
import ProductModal from './ProductModal';

const PER_PAGE = 25;
const DOCS = { quote: { one: 'quote', a: 'a quote', many: 'quotes' }, invoice: { one: 'invoice', a: 'an invoice', many: 'invoices' } };
const KINDS = {
  all: { label: 'All', test: () => true },
  service: { label: 'Services', test: (p) => p.kind !== 'product' && !isBundle(p) },
  product: { label: 'Products', test: (p) => p.kind === 'product' && !isBundle(p) },
  bundle: { label: 'Bundles', test: isBundle },
  hidden: { label: 'Hidden', test: (p) => !p.active },
};

function Starters({ fills, onPick }) {
  const card = 'group flex min-h-[9.5rem] flex-col rounded-card p-4 text-left transition-colors';
  return (
    <Card>
      <h2 className="text-base font-semibold text-ink">What do you sell?</h2>
      <p className="mb-4 mt-1 text-sm text-ink-2">Pick one to start and add your price. Once it is here, it fills in by itself on {fills}.</p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {STARTERS.map((s) => (
          <button key={s.name} type="button" onClick={() => onPick(s)} className={`${card} bg-canvas hover:bg-canvas-2`}>
            <StepTile icon={s.icon} tint={s.tint} size="sm" />
            <span className="mt-3 text-sm font-semibold text-ink">{s.name}</span>
            <span className="mt-0.5 flex-1 text-[13px] leading-relaxed text-ink-2">{s.description}</span>
            <span className="mt-3 flex items-center gap-1 text-xs font-medium text-ink-2 group-hover:text-accent">Add your price <ArrowRight className="h-3 w-3" aria-hidden /></span>
          </button>
        ))}
        <button type="button" onClick={() => onPick({})} className={`${card} border border-dashed border-ink-3/50 hover:border-accent/60`}>
          <StepTile icon={Plus} size="sm" />
          <span className="mt-3 text-sm font-semibold text-ink">Something else</span>
          <span className="mt-0.5 text-[13px] leading-relaxed text-ink-2">Start from an empty form</span>
        </button>
      </div>
    </Card>
  );
}

/**
 * The list of products and services with their prices, used by Fudge Grow (Products & prices) and Fudge Invoice (Items).
 * - service (keep it the same object between renders): list, create, update, remove; for price books also
 *   listPriceBooks, createPriceBook, updatePriceBook, removePriceBook; for the discount rule also getQuotePolicy, updateQuotePolicy
 * - Header: the app's page header; header: its title, subtitle and breadcrumb
 * - canManage: may add and change; actions: an extra header button once there are products
 * - doc: 'quote' | 'invoice', what people pick these on
 */
export function ProductCataloguePage({ service, Header, header, canManage: canEdit = false, actions = null, doc: docKey = 'quote', emptyHint = 'An admin can add the products and services you sell.', features = {} }) {
  const { priceBooks = false, discountRule = false } = features;
  const doc = DOCS[docKey];
  const [products, setProducts] = useState(null);
  const [books, setBooks] = useState([]);
  const [max, setMax] = useState(null);
  const [failed, setFailed] = useState(false);
  const [said, setSaid] = useState(null);
  const [tab, setTab] = useState('products');
  const [kind, setKind] = useState('all');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState(null);
  const [formKey, setFormKey] = useState(0);
  const [menu, setMenu] = useState(null);
  const [removing, setRemoving] = useState(null);
  const [busy, setBusy] = useState(null);
  const [addingBook, setAddingBook] = useState(false);
  const [drafts, setDrafts] = useState({});

  const load = useCallback(async () => {
    const [p, b, policy] = await Promise.all([service.list(), priceBooks ? service.listPriceBooks() : [], discountRule ? service.getQuotePolicy() : null]);
    setProducts(p);
    setBooks(b);
    setMax(policy?.maxDiscountPct ?? null);
  }, [service, priceBooks, discountRule]);
  const start = useCallback(() => {
    setFailed(false);
    load().catch(() => setFailed(true));
  }, [load]);
  useEffect(() => { start(); }, [start]);
  const say = useCallback((tone, text) => setSaid({ tone, text }), []);
  useEffect(() => {
    if (!said) return undefined;
    const t = setTimeout(() => setSaid(null), said.tone === 'error' ? 9000 : 4000);
    return () => clearTimeout(t);
  }, [said]);

  const openForm = useCallback((p) => {
    setMenu(null);
    setFormKey((k) => k + 1);
    setEditing(p);
  }, []);
  const saveProduct = async (data, another) => {
    if (editing?.id) await service.update(editing.id, data);
    else await service.create(data);
    await load().catch(() => {});
    say('success', editing?.id ? `${data.name} saved.` : `${data.name} added.`);
    if (another) openForm({ kind: data.kind, gstRate: data.gstRate });
    else setEditing(null);
  };
  const flip = useCallback(async (p, active) => {
    setBusy(p.id);
    try {
      await service.update(p.id, { active });
      setProducts((list) => list.map((x) => (x.id === p.id ? { ...x, active } : x)));
    } catch (e) {
      say('error', e?.message || 'Could not change it.');
    } finally {
      setBusy(null);
    }
  }, [say, service]);
  const remove = async () => {
    setBusy('delete');
    try {
      await service.remove(removing.id);
      setProducts((list) => list.filter((x) => x.id !== removing.id));
      say('success', `${removing.name} deleted.`);
    } catch (e) {
      say('error', e?.message || 'Could not delete it.');
    } finally {
      setRemoving(null);
      setBusy(null);
    }
  };

  const all = useMemo(() => products || [], [products]);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return all.filter((p) => KINDS[kind].test(p) && (!q || `${p.name} ${p.description} ${p.sku} ${p.hsnSac}`.toLowerCase().includes(q)));
  }, [all, kind, query]);
  const pages = Math.max(1, Math.ceil(shown.length / PER_PAGE));
  const at = Math.min(page, pages);
  // Only the filters that would show something, so a short list stays plain.
  const kinds = Object.entries(KINDS).map(([value, k]) => ({ value, label: k.label, count: all.filter(k.test).length })).filter((k) => k.value === 'all' || k.count || k.value === kind);

  const columns = useMemo(() => [
    {
      key: 'name', label: 'Product or service',
      render: (_, p) => (
        <div className={`flex min-w-0 items-center gap-3 ${p.active ? '' : 'opacity-60'}`}>
          <StepTile {...lookOf(p)} />
          <div className="min-w-0 max-w-[24rem]">
            <p className="flex items-center gap-2 text-sm font-semibold text-ink"><span className="truncate">{p.name}</span>{isBundle(p) ? <Badge size="sm">Bundle of {p.bundleItems.length}</Badge> : null}</p>
            <p className="truncate text-xs text-ink-2">{p.description || kindOf(p)}</p>
          </div>
        </div>
      ),
    },
    {
      key: 'unitPrice', label: 'Price',
      render: (_, p) => {
        const sum = isBundle(p) ? bundleTotal(p.bundleItems, all) : null;
        return (
          <div className="whitespace-nowrap">
            <p className="text-sm font-semibold tabular-nums text-ink">{money(sum ? sum.price : p.unitPrice)} <span className="font-normal text-ink-2">{sum ? 'for all items' : perUnit(p.unit)}</span></p>
            <p className="text-xs tabular-nums text-ink-2">{sum ? `${money(sum.withGst)} with GST` : p.gstRate ? `${money(withGst(p.unitPrice, p.gstRate))} with ${p.gstRate}% GST` : 'No GST'}</p>
          </div>
        );
      },
    },
    { key: 'hsnSac', label: 'Tax code', render: (_, p) => <span className="whitespace-nowrap text-sm tabular-nums text-ink-2">{isBundle(p) ? 'From its items' : p.hsnSac ? `${p.kind === 'product' ? 'HSN' : 'SAC'} ${p.hsnSac}` : 'Not set'}</span> },
    { key: 'active', label: `On new ${doc.many}`, render: (_, p) => (canEdit ? <Switch checked={p.active} disabled={busy === p.id} label={p.active ? `Hide ${p.name} from new ${doc.many}` : `Show ${p.name} on new ${doc.many}`} onChange={(on) => flip(p, on)} /> : <span className="text-sm text-ink-2">{p.active ? 'Yes' : 'Hidden'}</span>) },
    ...(canEdit ? [{
      key: 'actions', label: '',
      render: (_, p) => (
        <Button
          variant="ghost" size="sm" className="h-8 w-8 !p-0" aria-label={`More for ${p.name}`} title="More"
          onClick={(e) => {
            e.stopPropagation();
            const el = e.currentTarget;
            const box = el.getBoundingClientRect();
            setMenu((m) => (m?.row.id === p.id ? null : { row: p, top: box.bottom + 4, left: box.right - 180, triggerEl: el }));
          }}
        >
          <MoreHorizontal className="h-4 w-4" />
        </Button>
      ),
    }] : []),
  ], [all, canEdit, busy, flip, doc.many]);

  // A short list still offers the common services it does not have yet.
  const ideas = canEdit && all.length && all.length < 5 && kind === 'all' && !query ? STARTERS.filter((s) => !all.some((p) => p.name.toLowerCase() === s.name.toLowerCase())) : [];
  const loading = products === null && !failed;
  const fresh = !loading && !failed && !all.length;
  const onBooks = tab === 'books' && !(fresh && !books.length);
  const inBundles = removing ? all.filter((p) => p.bundleItems.some((i) => i.productId === removing.id)).length : 0;
  const item = 'flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm text-ink-2 transition-colors hover:bg-canvas hover:text-ink';
  const firstUse = canEdit ? <Starters fills={docKey === 'quote' ? 'quotes and invoices' : doc.many} onPick={openForm} /> : <Card><EmptyState icon={Package} title="No products yet" description={emptyHint} /></Card>;

  return (
    <div className="space-y-5 p-4 pb-24 md:p-6 md:pb-24">
      <Header
        {...header}
        actions={loading || failed ? null : (
          <div className="flex items-center gap-2">
            {fresh ? null : actions}
            {canEdit ? <Button rounded="pill" onClick={() => (onBooks ? setAddingBook(true) : openForm({}))}><Plus className="mr-2 h-4 w-4" />{onBooks ? 'New price book' : 'New product'}</Button> : null}
          </div>
        )}
      />

      {said ? <InlineNotice floating tone={said.tone}>{said.text}</InlineNotice> : null}

      {failed ? <Card><EmptyState icon={Package} title="Products could not be loaded" description="Check your connection and try again." action={<Button rounded="pill" onClick={start}>Try again</Button>} /></Card> : null}
      {failed || (fresh && !books.length) ? null : (
        <TabsWithActions
          tabs={[{ key: 'products', label: 'Products', badge: loading ? '' : String(all.length) }, ...(priceBooks ? [{ key: 'books', label: 'Price books', badge: loading ? '' : String(books.length) }] : [])]}
          activeTab={tab}
          onTabChange={setTab}
          showSearch={!onBooks}
          searchQuery={query}
          onSearchChange={(v) => { setQuery(v); setPage(1); }}
          searchPlaceholder="Search name or code"
          actions={!onBooks && kinds.length > 2 ? <SegmentedControl options={kinds} value={kind} onChange={(v) => { setKind(v); setPage(1); }} aria-label="Show" /> : null}
        />
      )}
      {failed ? null : onBooks && !loading ? (
        <PriceBooks service={service} books={books} products={all.filter((p) => !isBundle(p))} canEdit={canEdit} drafts={drafts} setDrafts={setDrafts} adding={addingBook} setAdding={setAddingBook} reload={load} onSaid={say} />
      ) : fresh ? firstUse : (
        <>
          <TableResultsCount count={shown.length} loading={loading} />
          <div className="overflow-hidden rounded-card bg-white shadow-card">
            {loading ? <TableSkeleton label="Loading products" /> : shown.length ? (
              <Table columns={columns} data={shown.slice((at - 1) * PER_PAGE, at * PER_PAGE)} keyField="id" variant="modernEmbedded" onRowClick={canEdit ? openForm : undefined} />
            ) : (
              <EmptyState icon={Package} title={query ? 'Nothing matches your search' : 'Nothing here'} description={query ? 'Try another word or code.' : 'Pick another filter to see more.'} />
            )}
          </div>
          {ideas.length ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="mr-1 text-sm text-ink-2">Also sell one of these?</span>
              {ideas.map((s) => <Button key={s.name} variant="secondary" size="sm" rounded="pill" onClick={() => openForm(s)}><Plus className="mr-1.5 h-3.5 w-3.5" />{s.name}</Button>)}
            </div>
          ) : null}
          {pages > 1 ? <Pagination currentPage={at} totalPages={pages} totalItems={shown.length} itemsPerPage={PER_PAGE} onPageChange={setPage} /> : null}
        </>
      )}

      {loading || failed || !discountRule ? null : <DiscountRule service={service} max={max} canEdit={canEdit} onSaved={(v) => { setMax(v); say('success', v == null ? 'Discount limit removed.' : `Discounts above ${v}% now need approval.`); }} />}

      <ProductModal doc={doc} discountRule={discountRule} editing={editing} formKey={formKey} catalogue={all} onSave={saveProduct} onClose={() => setEditing(null)} />

      <Modal isOpen={Boolean(removing)} onClose={() => setRemoving(null)} title={`Delete ${removing?.name || 'this product'}?`} subtitle={`${docKey === 'quote' ? 'Quotes and invoices' : 'Invoices'} you already made keep their copy.${inBundles ? ` It is also left out of ${inBundles} ${inBundles === 1 ? 'bundle' : 'bundles'}.` : ''}`} size="sm">
        <Modal.Footer>
          <Button variant="ghost" rounded="pill" onClick={() => setRemoving(null)}>Keep it</Button>
          <Button variant="danger" rounded="pill" loading={busy === 'delete'} onClick={remove}>Delete</Button>
        </Modal.Footer>
      </Modal>

      {menu ? (
        <TableRowActionMenuPortal open anchor={menu} onClose={() => setMenu(null)}>
          <button type="button" className={item} onClick={() => openForm(menu.row)}><Pencil className="h-4 w-4" /> Edit</button>
          <button type="button" className={item} onClick={() => openForm({ ...menu.row, id: undefined, name: `${menu.row.name} copy` })}><Copy className="h-4 w-4" /> Make a copy</button>
          <button type="button" className={`${item} hover:!bg-rose-soft hover:!text-rose-ink`} onClick={() => { setRemoving(menu.row); setMenu(null); }}><Trash2 className="h-4 w-4" /> Delete</button>
        </TableRowActionMenuPortal>
      ) : null}
    </div>
  );
}
