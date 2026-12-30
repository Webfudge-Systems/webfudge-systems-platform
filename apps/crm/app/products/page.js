'use client';

import { useCallback, useEffect, useState } from 'react';
import { Package, Pencil, Plus, Star, Trash2 } from 'lucide-react';
import { Button, Card, EmptyState, Select, SelectField, ListSkeleton } from '@webfudge/ui';
import CRMPageHeader from '../../components/CRMPageHeader';
import productService from '../../lib/api/productService';
import { GST_RATES } from '../../lib/gst';
import { canManageCRM, canWriteCRM } from '../../lib/rbac';

const inputClass =
 'w-full rounded-lg border border-line px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20 disabled:bg-canvas';
const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 });
const EMPTY = { name: '', kind: 'service', hsnSac: '', unit: 'Nos', unitPrice: '', gstRate: 18, sku: '', description: '' };

function Banner({ tone, children }) {
  const cls = tone === 'error' ? 'border-rose-soft bg-rose-soft text-rose-ink' : 'border-sage bg-sage text-sage-ink';
  return (
    <p className={`rounded-lg border px-4 py-2.5 text-sm ${cls}`} role={tone === 'error' ? 'alert' : 'status'}>
      {children}
    </p>
  );
}

/** G27: components of a bundle; optional ones are add-ons the rep can tick on the quote. */
function BundleEditor({ items, onChange, catalogue, selfId }) {
  const options = (catalogue || []).filter((p) => p.id !== selfId && !(p.bundleItems || []).length);
  const update = (i, patch) => onChange(items.map((it, j) => (j === i ? { ...it, ...patch } : it)));
  return (
    <div className="space-y-2 text-sm md:col-span-6">
      <span className="block font-medium text-ink-2">Bundle contents (optional)</span>
      {items.map((it, i) => (
        <div key={i} className="flex flex-wrap items-center gap-2">
          <SelectField className={`${inputClass} max-w-xs`} value={it.productId} onChange={(e) => update(i, { productId: Number(e.target.value) })}>
            {options.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </SelectField>
          <input className={`${inputClass} w-20`} value={it.qty} onChange={(e) => update(i, { qty: e.target.value })} inputMode="numeric" aria-label="Quantity" />
          <label className="flex items-center gap-1">
            <input type="checkbox" checked={Boolean(it.optional)} onChange={(e) => update(i, { optional: e.target.checked })} /> Optional add-on
          </label>
          <button type="button" className="text-rose-ink hover:underline" onClick={() => onChange(items.filter((_, j) => j !== i))}>Remove</button>
        </div>
      ))}
      {options.length ? (
        <button type="button" className="font-semibold text-accent hover:underline" onClick={() => onChange([...items, { productId: options[0].id, qty: 1, optional: false }])}>
          + Add product to bundle
        </button>
      ) : null}
    </div>
  );
}

function ProductForm({ initial, onSave, onCancel, busy, catalogue }) {
  const [d, setD] = useState({ ...EMPTY, ...initial, unitPrice: initial?.unitPrice ?? '', maxDiscountPct: initial?.maxDiscountPct ?? '', bundleItems: initial?.bundleItems || [] });
  const set = (k, v) => setD((x) => ({ ...x, [k]: v }));
  return (
    <form
      className="grid gap-3 md:grid-cols-6"
      onSubmit={(e) => {
        e.preventDefault();
        onSave({
          ...d,
          unitPrice: Number(d.unitPrice) || 0,
          gstRate: Number(d.gstRate),
          maxDiscountPct: String(d.maxDiscountPct).trim() === '' ? null : Number(d.maxDiscountPct),
          bundleItems: d.bundleItems.map((it) => ({ ...it, qty: Number(it.qty) || 1 })),
        });
      }}
    >
      <label className="text-sm md:col-span-2">
        <span className="mb-1 block font-medium text-ink-2">Name</span>
        <input className={inputClass} value={d.name} onChange={(e) => set('name', e.target.value)} required placeholder="Website design" />
      </label>
      <label className="text-sm">
        <span className="mb-1 block font-medium text-ink-2">Type</span>
        <Select value={d.kind} onChange={(v) => set('kind', v)} options={[{ value: 'service', label: 'Service (SAC)' }, { value: 'product', label: 'Product (HSN)' }]} allowEmpty={false} />
      </label>
      <label className="text-sm">
        <span className="mb-1 block font-medium text-ink-2">{d.kind === 'product' ? 'HSN' : 'SAC'}</span>
        <input className={inputClass} value={d.hsnSac} onChange={(e) => set('hsnSac', e.target.value.replace(/\D/g, '').slice(0, 8))} placeholder={d.kind === 'product' ? '8471' : '998314'} inputMode="numeric" />
      </label>
      <label className="text-sm">
        <span className="mb-1 block font-medium text-ink-2">Price (₹, excl. GST)</span>
        <input className={inputClass} value={d.unitPrice} onChange={(e) => set('unitPrice', e.target.value)} inputMode="decimal" required />
      </label>
      <label className="text-sm">
        <span className="mb-1 block font-medium text-ink-2">GST</span>
        <Select value={d.gstRate} onChange={(v) => set('gstRate', v)} options={[...(GST_RATES).map((r) => ({ value: r, label: `${r}%` }))]} allowEmpty={false} />
      </label>
      <label className="text-sm">
        <span className="mb-1 block font-medium text-ink-2">Unit</span>
        <input className={inputClass} value={d.unit} onChange={(e) => set('unit', e.target.value)} placeholder="Nos, hrs, month" />
      </label>
      <label className="text-sm">
        <span className="mb-1 block font-medium text-ink-2">SKU (optional)</span>
        <input className={inputClass} value={d.sku} onChange={(e) => set('sku', e.target.value)} />
      </label>
      <label className="text-sm">
        <span className="mb-1 block font-medium text-ink-2">Max discount % (optional)</span>
        <input className={inputClass} value={d.maxDiscountPct} onChange={(e) => set('maxDiscountPct', e.target.value)} inputMode="decimal" placeholder="Org limit" />
      </label>
      <label className="text-sm md:col-span-2">
        <span className="mb-1 block font-medium text-ink-2">Description (optional)</span>
        <input className={inputClass} value={d.description} onChange={(e) => set('description', e.target.value)} />
      </label>
      <BundleEditor items={d.bundleItems} onChange={(v) => set('bundleItems', v)} catalogue={catalogue} selfId={initial?.id} />
      <div className="flex items-end justify-end gap-2 md:col-span-6">
        {onCancel ? (
          <Button type="button" variant="outline" onClick={onCancel} disabled={busy}>
            Cancel
          </Button>
        ) : null}
        <Button type="submit" disabled={busy || !d.name.trim()}>
          {initial?.id ? 'Save' : 'Add product'}
        </Button>
      </div>
    </form>
  );
}

export default function ProductsPage() {
  const canEdit = canManageCRM('settings');
  const [products, setProducts] = useState(null);
  const [books, setBooks] = useState([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const [editing, setEditing] = useState(null);
  const [adding, setAdding] = useState(false);
  const [bookId, setBookId] = useState(null);
  const [bookPrices, setBookPrices] = useState({});
  const [newBook, setNewBook] = useState('');
  const [orgMax, setOrgMax] = useState('');
  const [bookMax, setBookMax] = useState('');

  const load = useCallback(async () => {
    try {
      const [p, b, policy] = await Promise.all([productService.list(), productService.listPriceBooks(), productService.getQuotePolicy()]);
      setProducts(p);
      setBooks(b);
      setOrgMax(policy?.maxDiscountPct == null ? '' : String(policy.maxDiscountPct));
    } catch (e) {
      setProducts([]);
      setMessage({ tone: 'error', text: e?.message || 'Could not load the catalogue' });
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const book = books.find((b) => b.id === bookId) || null;
  useEffect(() => {
    setBookPrices(Object.fromEntries(Object.entries(book?.prices || {}).map(([k, v]) => [k, String(v)])));
    setBookMax(book?.maxDiscountPct == null ? '' : String(book.maxDiscountPct));
  }, [book]);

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

  return (
    <div className="p-4 md:p-6 space-y-6">
      <CRMPageHeader
        title="Products & prices"
        subtitle="What you sell, with GST and HSN/SAC. Quotes and invoices are built from this list."
        breadcrumb={[{ label: 'Products & prices', href: '/products' }]}
        actions={
          canWriteCRM('proposals') ? (
            <Button as="a" href="/clients/proposals/quote/new" variant="outline" rounded="pill">
              New quote
            </Button>
          ) : null
        }
      />
      {message ? <Banner tone={message.tone}>{message.text}</Banner> : null}
      {!canEdit ? <p className="text-sm text-ink-2">You can view the catalogue. Only CRM admins can change it.</p> : null}

      {products === null ? (
        <ListSkeleton avatar={false} rows={5} card />
      ) : (
        <>
          <Card className="space-y-4 border border-line p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-ink">Catalogue ({products.length})</h2>
              {canEdit && !adding && products.length ? (
                <Button onClick={() => setAdding(true)}>
                  <Plus className="mr-1 h-4 w-4" aria-hidden />
                  New product
                </Button>
              ) : null}
            </div>
            {adding ? (
              <div className="rounded-lg border border-accent-soft bg-accent-soft/40 p-4">
                <ProductForm
                  catalogue={products}
                  busy={busy}
                  onCancel={() => setAdding(false)}
                  onSave={async (d) => {
                    if (await run(() => productService.create(d), `"${d.name}" added.`)) setAdding(false);
                  }}
                />
              </div>
            ) : null}
            {products.length ? (
              <div className="overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead>
                    <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-2">
                      <th className="px-2 py-2 font-medium">Name</th>
                      <th className="px-2 py-2 font-medium">HSN/SAC</th>
                      <th className="px-2 py-2 text-right font-medium">Price</th>
                      <th className="px-2 py-2 text-right font-medium">GST</th>
                      <th className="px-2 py-2 font-medium">Unit</th>
                      <th className="px-2 py-2 font-medium">Active</th>
                      <th className="px-2 py-2" />
                    </tr>
                  </thead>
                  <tbody>
                    {products.map((p) =>
                      editing === p.id ? (
                        <tr key={p.id}>
                          <td colSpan={7} className="bg-accent-soft/40 p-3">
                            <ProductForm
                              catalogue={products}
                              initial={p}
                              busy={busy}
                              onCancel={() => setEditing(null)}
                              onSave={async (d) => {
                                if (await run(() => productService.update(p.id, d), 'Saved.')) setEditing(null);
                              }}
                            />
                          </td>
                        </tr>
                      ) : (
                        <tr key={p.id} className="border-b border-line">
                          <td className="px-2 py-2">
                            <p className="font-medium text-ink">{p.name}</p>
                            {p.description ? <p className="text-xs text-ink-2">{p.description}</p> : null}
                          </td>
                          <td className="px-2 py-2 tabular-nums text-ink-2">{p.hsnSac || '—'}</td>
                          <td className="px-2 py-2 text-right tabular-nums">{inr.format(p.unitPrice)}</td>
                          <td className="px-2 py-2 text-right tabular-nums">{p.gstRate}%</td>
                          <td className="px-2 py-2 text-ink-2">{p.unit}</td>
                          <td className="px-2 py-2">
                            <input
                              type="checkbox"
                              checked={p.active}
                              disabled={!canEdit || busy}
                              onChange={(e) => run(() => productService.update(p.id, { active: e.target.checked }))}
                              aria-label={`${p.name} active`}
                            />
                          </td>
                          <td className="px-2 py-2 text-right">
                            {canEdit ? (
                              <>
                                <button type="button" className="rounded p-1.5 text-ink-2 hover:bg-canvas" onClick={() => setEditing(p.id)} aria-label={`Edit ${p.name}`}>
                                  <Pencil className="h-4 w-4" />
                                </button>
                                <button
                                  type="button"
                                  className="rounded p-1.5 text-rose-ink hover:bg-rose-soft"
                                  onClick={() => window.confirm(`Delete "${p.name}"? Existing quotes and invoices keep their copy.`) && run(() => productService.remove(p.id), 'Deleted.')}
                                  aria-label={`Delete ${p.name}`}
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              </>
                            ) : null}
                          </td>
                        </tr>
                      )
                    )}
                  </tbody>
                </table>
              </div>
            ) : adding ? null : (
              <EmptyState
                icon={Package}
                title="No products yet"
                description={canEdit ? 'Add the services and products you quote for.' : 'A CRM admin can add the services and products you quote for.'}
                action={
                  canEdit ? (
                    <Button rounded="pill" onClick={() => setAdding(true)}>
                      New product
                    </Button>
                  ) : null
                }
                className="py-8"
              />
            )}
          </Card>

          <Card className="space-y-4 border border-line p-5">
            <div>
              <h2 className="text-base font-semibold text-ink">Price books</h2>
              <p className="mt-1 text-sm text-ink-2">
                Alternate price lists (e.g. Partner, Government, Retail). Quotes pick a price book; products without a price here use the list price.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {books.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => setBookId(b.id === bookId ? null : b.id)}
                  className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-sm ${b.id === bookId ? 'border-accent bg-accent-soft text-accent' : 'border-line text-ink-2'}`}
                >
                  {b.isDefault ? <Star className="h-3.5 w-3.5 text-amber-500" fill="currentColor" aria-label="Default" /> : null}
                  {b.name}
                </button>
              ))}
              {canEdit ? (
                <form
                  className="flex gap-2"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!newBook.trim()) return;
                    if (await run(() => productService.createPriceBook({ name: newBook.trim() }), 'Price book added.')) setNewBook('');
                  }}
                >
                  <input className={`${inputClass} w-48`} value={newBook} onChange={(e) => setNewBook(e.target.value)} placeholder="New price book" aria-label="New price book name" />
                  <Button type="submit" variant="outline" disabled={!newBook.trim() || busy}>
                    Add
                  </Button>
                </form>
              ) : null}
            </div>
            {book ? (
              <div className="space-y-3">
                <div className="overflow-x-auto">
                  <table className="min-w-full text-sm">
                    <thead>
                      <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-2">
                        <th className="px-2 py-2 font-medium">Product</th>
                        <th className="px-2 py-2 text-right font-medium">List price</th>
                        <th className="px-2 py-2 text-right font-medium">{book.name} price</th>
                      </tr>
                    </thead>
                    <tbody>
                      {products.map((p) => (
                        <tr key={p.id} className="border-b border-line">
                          <td className="px-2 py-2 text-ink">{p.name}</td>
                          <td className="px-2 py-2 text-right tabular-nums text-ink-2">{inr.format(p.unitPrice)}</td>
                          <td className="px-2 py-2 text-right">
                            <input
                              className={`${inputClass} w-32 text-right`}
                              value={bookPrices[p.id] ?? ''}
                              placeholder="List price"
                              inputMode="decimal"
                              disabled={!canEdit}
                              aria-label={`${p.name} price in ${book.name}`}
                              onChange={(e) => setBookPrices((x) => ({ ...x, [p.id]: e.target.value }))}
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {canEdit ? (
                  <div className="flex flex-wrap items-end justify-end gap-2">
                    <label className="mr-auto text-sm">
                      <span className="mb-1 block font-medium text-ink-2">Max discount % for this book</span>
                      <input className={`${inputClass} w-32`} value={bookMax} onChange={(e) => setBookMax(e.target.value)} inputMode="decimal" placeholder="Org limit" />
                    </label>
                    <Button variant="outline" onClick={() => run(() => productService.updatePriceBook(book.id, { isDefault: !book.isDefault }), book.isDefault ? 'No longer the default.' : `${book.name} is now the default price book.`)} disabled={busy}>
                      {book.isDefault ? 'Remove default' : 'Make default'}
                    </Button>
                    <Button
                      variant="outline"
                      onClick={() => window.confirm(`Delete the price book "${book.name}"?`) && run(() => productService.removePriceBook(book.id), 'Price book deleted.').then(() => setBookId(null))}
                      disabled={busy}
                    >
                      Delete
                    </Button>
                    <Button
                      onClick={() =>
                        run(
                          () =>
                            productService.updatePriceBook(book.id, {
                              prices: Object.fromEntries(Object.entries(bookPrices).filter(([, v]) => String(v).trim() !== '').map(([k, v]) => [k, Number(v)])),
                              maxDiscountPct: bookMax.trim() === '' ? null : Number(bookMax),
                            }),
 'Prices saved.'
                        )
                      }
                      disabled={busy}
                    >
                      Save prices
                    </Button>
                  </div>
                ) : null}
              </div>
            ) : null}
          </Card>

          <Card className="space-y-3 border border-line p-5">
            <h2 className="text-base font-semibold text-ink">Discount approval</h2>
            <p className="text-sm text-ink-2">Quotes with a bigger discount than this need a CRM manager or admin to approve them before they can be sent. Leave blank for no limit. A product or price book can set its own limit.</p>
            <div className="flex flex-wrap items-end gap-2">
              <label className="text-sm">
                <span className="mb-1 block font-medium text-ink-2">Max discount %</span>
                <input className={`${inputClass} w-32`} value={orgMax} onChange={(e) => setOrgMax(e.target.value)} inputMode="decimal" disabled={!canEdit} placeholder="No limit" />
              </label>
              {canEdit ? (
                <Button variant="outline" onClick={() => run(() => productService.updateQuotePolicy(orgMax.trim() === '' ? null : Number(orgMax)), 'Discount limit saved.')} disabled={busy}>
                  Save limit
                </Button>
              ) : null}
            </div>
          </Card>
        </>
      )}
    </div>
  );
}
