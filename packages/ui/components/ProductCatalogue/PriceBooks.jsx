'use client';

import { useEffect, useState } from 'react';
import { MoreHorizontal, Star, Tags, Trash2 } from 'lucide-react';
import { Badge } from '../Badge';
import { Button } from '../Button';
import { Card } from '../Card';
import { EmptyState } from '../EmptyState';
import { InlineNotice } from '../InlineNotice';
import { Input } from '../Input';
import { Modal } from '../Modal';
import { StepTile } from '../FlowCanvas';
import { Table } from '../Table';
import { TableRowActionMenuPortal } from '../TableRowActionMenuPortal';
import { digits, lookOf, money, pctError, pctValue, perUnit } from './catalogue';

const NAMES = ['Partner', 'Government', 'Retail'];
const lower = (price, pct) => String(Math.round(price * (100 - pct)) / 100);
const toDraft = (b) => ({ prices: Object.fromEntries(Object.entries(b.prices || {}).map(([k, v]) => [k, String(v)])), max: b.maxDiscountPct == null ? '' : String(b.maxDiscountPct) });

function NewBookModal({ service, open, products, onClose, onDone }) {
  const [name, setName] = useState('');
  const [pct, setPct] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (open) { setName(''); setPct(''); setError(''); }
  }, [open]);
  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const prices = Number(pct) > 0 ? Object.fromEntries(products.map((p) => [p.id, Number(lower(p.unitPrice, Number(pct)))])) : {};
      await onDone(await service.createPriceBook({ name: name.trim(), prices }));
    } catch (err) {
      setError(err?.message || 'Could not add it.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal isOpen={open} onClose={onClose} title="New price book" subtitle="Different prices for one kind of client." icon={Tags}>
      <form onSubmit={save} className="space-y-4">
        <div>
          <Input label="Name" aria-label="Name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Partner" autoFocus maxLength={100} />
          <div className="mt-2 flex flex-wrap gap-2">
            {NAMES.map((n) => <Button key={n} type="button" variant="muted" size="sm" rounded="pill" onClick={() => setName(n)}>{n}</Button>)}
          </div>
        </div>
        <Input label="Start this much below your normal prices, % (optional)" aria-label="Percent below normal prices" value={pct} onChange={(e) => setPct(digits(e.target.value))} error={pctError(pct)} inputMode="decimal" placeholder="10" />
        <p className="text-xs text-ink-2">You can change each price afterwards.</p>
        {error ? <InlineNotice tone="error">{error}</InlineNotice> : null}
        <Modal.Footer>
          <Button type="button" variant="ghost" rounded="pill" onClick={onClose}>Cancel</Button>
          <Button type="submit" rounded="pill" loading={busy} disabled={busy || !name.trim() || Boolean(pctError(pct))}>Add price book</Button>
        </Modal.Footer>
      </form>
    </Modal>
  );
}

/** `drafts` lives in the page, so unsaved prices survive switching between books and tabs. */
export default function PriceBooks({ service, books, products, canEdit, drafts, setDrafts, adding, setAdding, reload, onSaid }) {
  const [openId, setOpenId] = useState(null);
  const [busy, setBusy] = useState(null);
  const [menu, setMenu] = useState(null);
  const [removing, setRemoving] = useState(null);
  const [pct, setPct] = useState('');
  const book = books.find((b) => b.id === openId) || books.find((b) => b.isDefault) || books[0];

  const act = async (key, fn, said) => {
    setBusy(key);
    try {
      await fn();
      await reload();
      onSaid('success', said);
      return true;
    } catch (e) {
      onSaid('error', e?.message || 'Could not save it.');
      return false;
    } finally {
      setBusy(null);
    }
  };

  const modal = (
    <NewBookModal
      service={service} open={adding} products={products} onClose={() => setAdding(false)}
      onDone={async (made) => { await reload(); setOpenId(made?.id); setAdding(false); onSaid('success', `${made?.name || 'The price book'} is ready. Change any price below.`); }}
    />
  );
  if (!book) {
    return (
      <Card>
        <EmptyState
          icon={Tags} title="Everyone pays the same price"
          description="Add a price book when some clients pay different prices, such as partners. Pick it on a quote and its prices fill in."
          action={canEdit ? <Button variant="secondary" rounded="pill" onClick={() => setAdding(true)}>Add a price book</Button> : null}
        />
        {modal}
      </Card>
    );
  }

  const draft = drafts[book.id] || toDraft(book);
  const dirty = Boolean(drafts[book.id]);
  const change = (patch) => setDrafts((all) => ({ ...all, [book.id]: { ...draft, ...patch } }));
  const discard = (id) => setDrafts((all) => Object.fromEntries(Object.entries(all).filter(([k]) => k !== String(id))));
  const save = () => act('save', async () => {
    await service.updatePriceBook(book.id, {
      prices: Object.fromEntries(Object.entries(draft.prices).filter(([, v]) => String(v).trim() !== '').map(([k, v]) => [k, Number(v)])),
      maxDiscountPct: pctValue(draft.max),
    });
    await reload();
    discard(book.id);
  }, `${book.name} prices saved.`);

  const columns = [
    {
      key: 'name', label: 'Product',
      render: (_, p) => (
        <div className="flex min-w-0 items-center gap-3">
          <StepTile {...lookOf(p)} size="sm" />
          <span className="min-w-0 max-w-[18rem] truncate text-sm font-medium text-ink">{p.name}</span>
          {p.active ? null : <Badge size="sm">Hidden</Badge>}
        </div>
      ),
    },
    { key: 'unitPrice', label: 'Normal price', render: (_, p) => <span className="whitespace-nowrap text-sm tabular-nums text-ink-2">{money(p.unitPrice)} {perUnit(p.unit)}</span> },
    {
      key: 'price', label: `${book.name} price`,
      render: (_, p) => {
        const v = draft.prices[p.id] ?? '';
        const off = v === '' || !p.unitPrice ? 0 : Math.round((1 - Number(v) / p.unitPrice) * 1000) / 10;
        return (
          <div className="flex items-center gap-3">
            <Input containerClassName="w-36" className="tabular-nums" value={v} placeholder="Same" inputMode="decimal" disabled={!canEdit} aria-label={`${p.name} price in ${book.name}`} onChange={(e) => change({ prices: { ...draft.prices, [p.id]: digits(e.target.value) } })} />
            <span className={`w-20 whitespace-nowrap text-xs tabular-nums ${off > 0 ? 'text-sage-ink' : 'text-ink-2'}`}>{off ? `${Math.abs(off)}% ${off > 0 ? 'less' : 'more'}` : ''}</span>
          </div>
        );
      },
    },
  ];
  const item = 'flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm text-ink-2 transition-colors hover:bg-canvas hover:text-ink';

  return (
    <div className="grid items-start gap-4 xl:grid-cols-[16rem_minmax(0,1fr)]">
      <Card className="!p-2">
        <ul className="grid gap-1 sm:grid-cols-3 xl:grid-cols-1">
          {books.map((b) => {
            const own = Object.keys(b.prices || {}).filter((id) => products.some((p) => String(p.id) === id)).length;
            const on = b.id === book.id;
            return (
              <li key={b.id}>
                <button type="button" aria-current={on ? 'true' : undefined} onClick={() => { setOpenId(b.id); setPct(''); }} className={`w-full rounded-ctl px-3 py-2.5 text-left transition-colors ${on ? 'bg-canvas' : 'hover:bg-canvas/60'}`}>
                  <span className="flex items-center gap-2 text-sm font-semibold text-ink">
                    <span className="min-w-0 truncate">{b.name}</span>
                    {b.isDefault ? <Star className="h-3.5 w-3.5 shrink-0 fill-current text-accent" aria-label="Used by default" /> : null}
                  </span>
                  <span className="text-xs text-ink-2">{drafts[b.id] ? 'Not saved yet' : own ? `${own} special ${own === 1 ? 'price' : 'prices'}` : 'Same as normal prices'}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </Card>

      <div className="overflow-hidden rounded-card bg-white shadow-card">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3 px-6 py-4">
          <div className="mr-auto min-w-0">
            <h2 className="truncate text-base font-semibold text-ink">{book.name}</h2>
            <p className="text-xs text-ink-2">{book.isDefault ? 'New quotes start with this book.' : 'Pick it on a quote to use these prices.'} An empty price stays normal.</p>
          </div>
          {canEdit ? (
            <>
              <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); change({ prices: Object.fromEntries(products.map((p) => [p.id, lower(p.unitPrice, Number(pct))])) }); setPct(''); }}>
                <Input containerClassName="w-20" value={pct} onChange={(e) => setPct(digits(e.target.value))} inputMode="decimal" placeholder="10" aria-label="Percent below normal prices" />
                <span className="whitespace-nowrap text-sm text-ink-2">% below normal</span>
                <Button type="submit" variant="secondary" size="sm" rounded="pill" disabled={!products.length || pct === '' || Boolean(pctError(pct))}>Fill all</Button>
              </form>
              <Button
                variant="ghost" size="sm" className="h-9 w-9 !p-0" aria-label={`More for ${book.name}`} title="More"
                onClick={(e) => { const el = e.currentTarget; const box = el.getBoundingClientRect(); setMenu((m) => (m ? null : { top: box.bottom + 4, left: box.right - 200, triggerEl: el })); }}
              >
                <MoreHorizontal className="h-4 w-4" />
              </Button>
            </>
          ) : null}
        </div>
        {products.length ? <Table key={book.id} columns={columns} data={products} keyField="id" variant="modernEmbedded" /> : <EmptyState icon={Tags} title="No products to price yet" description="Add a product first, then set its price here." />}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-6 py-4">
          <div className="flex items-center gap-2 text-sm text-ink-2">
            Ask for approval above
            <Input containerClassName="w-24" value={draft.max} onChange={(e) => change({ max: digits(e.target.value) })} inputMode="decimal" placeholder="Usual" disabled={!canEdit} aria-label="Discount limit for this book" />
            % discount
          </div>
          {canEdit ? (
            <div className="flex items-center gap-2">
              {dirty ? <Button variant="ghost" rounded="pill" onClick={() => discard(book.id)}>Undo changes</Button> : null}
              <Button rounded="pill" loading={busy === 'save'} disabled={!dirty || Boolean(busy) || Boolean(pctError(draft.max))} onClick={save}>Save prices</Button>
            </div>
          ) : null}
        </div>
      </div>

      {menu ? (
        <TableRowActionMenuPortal open anchor={menu} onClose={() => setMenu(null)}>
          <button type="button" className={item} onClick={() => { setMenu(null); act('default', () => service.updatePriceBook(book.id, { isDefault: !book.isDefault }), book.isDefault ? 'New quotes start with normal prices.' : `New quotes start with ${book.name} prices.`); }}><Star className="h-4 w-4" /> {book.isDefault ? 'Stop using by default' : 'Use by default'}</button>
          <button type="button" className={`${item} hover:!bg-rose-soft hover:!text-rose-ink`} onClick={() => { setMenu(null); setRemoving(book); }}><Trash2 className="h-4 w-4" /> Delete</button>
        </TableRowActionMenuPortal>
      ) : null}
      <Modal isOpen={Boolean(removing)} onClose={() => setRemoving(null)} title={`Delete ${removing?.name || 'this price book'}?`} subtitle="Quotes you already made keep their prices." size="sm">
        <Modal.Footer>
          <Button variant="ghost" rounded="pill" onClick={() => setRemoving(null)}>Keep it</Button>
          <Button variant="danger" rounded="pill" loading={busy === 'delete'} onClick={async () => { if (await act('delete', () => service.removePriceBook(removing.id), `${removing.name} deleted.`)) discard(removing.id); setRemoving(null); }}>Delete</Button>
        </Modal.Footer>
      </Modal>
      {modal}
    </div>
  );
}
