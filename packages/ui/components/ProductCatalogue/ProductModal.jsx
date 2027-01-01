'use client';

import { useState } from 'react';
import { ChevronDown, IndianRupee, Package, Plus, X } from 'lucide-react';
import { Button } from '../Button';
import { Checkbox } from '../Checkbox';
import { InlineNotice } from '../InlineNotice';
import { Input } from '../Input';
import { Modal } from '../Modal';
import { SegmentedControl } from '../SegmentedControl';
import { Select } from '../Select';
import { GST_RATES } from '../Billing/billing';
import { bundleTotal, digits, isBundle, money, pctError, pctValue, withGst } from './catalogue';

const EMPTY = { name: '', kind: 'service', hsnSac: '', unit: 'Nos', unitPrice: '', gstRate: 18, sku: '', description: '', maxDiscountPct: '', bundleItems: [] };
const UNITS = ['Nos', 'project', 'month', 'hour'];
const KINDS = [{ value: 'service', label: 'Service' }, { value: 'product', label: 'Product' }, { value: 'bundle', label: 'Bundle' }];

/** What a bundle contains. Optional items are add-ons the rep can tick on the quote. */
function BundleEditor({ doc, items, onChange, choices, error }) {
  // The next one to add: something on sale that is not in the bundle yet, when there is one.
  const next = choices.find((c) => c.active && !items.some((it) => it.productId === c.id)) || choices[0];
  const update = (i, patch) => onChange(items.map((it, j) => (j === i ? { ...it, ...patch } : it)));
  return (
    <div>
      <p className="text-xs font-medium text-ink-2">What is in it</p>
      <p className="mt-0.5 text-xs text-ink-2">Picking the bundle on {doc.a} adds these items, each at its own price.</p>
      <div className="mt-2 space-y-2">
        {items.map((it, i) => (
          <div key={i} className="flex flex-wrap items-center gap-3">
            <Select containerClassName="min-w-[12rem] flex-1" value={it.productId} onChange={(v) => update(i, { productId: Number(v) })} options={choices.map((p) => ({ value: p.id, label: p.name }))} allowEmpty={false} aria-label="Item" />
            <Input containerClassName="w-20" value={it.qty} onChange={(e) => update(i, { qty: digits(e.target.value) })} inputMode="numeric" aria-label="Quantity" />
            <Checkbox label="Optional" checked={Boolean(it.optional)} onChange={(on) => update(i, { optional: on })} />
            <Button type="button" variant="ghost" size="sm" className="h-8 w-8 !p-0" aria-label="Remove item" title="Remove" onClick={() => onChange(items.filter((_, j) => j !== i))}><X className="h-4 w-4" /></Button>
          </div>
        ))}
        {next ? <Button type="button" variant="secondary" size="sm" rounded="pill" onClick={() => onChange([...items, { productId: next.id, qty: 1, optional: false }])}><Plus className="mr-1.5 h-3.5 w-3.5" />Add an item</Button> : null}
        {error ? <p role="alert" className="text-xs text-rose-ink">{error}</p> : null}
      </div>
    </div>
  );
}

function ProductForm({ doc, discountRule, initial, catalogue, onSave, onClose }) {
  const [d, setD] = useState(() => ({ ...EMPTY, ...initial, unitPrice: initial?.unitPrice ?? '', maxDiscountPct: initial?.maxDiscountPct ?? '', bundleItems: initial?.bundleItems || [] }));
  const [type, setType] = useState(isBundle(initial) ? 'bundle' : initial?.kind || 'service');
  const [more, setMore] = useState(Boolean(initial?.sku || (discountRule && initial?.maxDiscountPct != null)));
  const [saving, setSaving] = useState(null);
  const [tried, setTried] = useState(false);
  const [error, setError] = useState('');
  const set = (k) => (v) => setD((x) => ({ ...x, [k]: v }));
  const typed = (k, clean = (v) => v) => (e) => set(k)(clean(e.target.value));

  const bundle = type === 'bundle';
  const code = type === 'product' ? 'HSN' : 'SAC';
  const choices = (catalogue || []).filter((p) => p.id !== initial?.id && !isBundle(p));
  const total = bundleTotal(d.bundleItems, catalogue || []);
  const pickType = (v) => {
    setType(v);
    if (v === 'bundle' && !d.bundleItems.length) set('bundleItems')([{ productId: (choices.find((c) => c.active) || choices[0]).id, qty: 1, optional: false }]);
  };
  const errors = {
    name: d.name.trim() ? '' : 'Give it a name',
    items: bundle && !d.bundleItems.length ? 'Add at least one item' : '',
    unitPrice: !bundle && (String(d.unitPrice).trim() === '' || Number.isNaN(Number(d.unitPrice))) ? 'Add a price' : '',
    hsnSac: !bundle && d.hsnSac && !/^\d{4,8}$/.test(d.hsnSac) ? 'Use 4 to 8 digits' : '',
    maxDiscountPct: bundle ? '' : pctError(d.maxDiscountPct),
  };
  const show = (k) => (tried ? errors[k] : '');

  const save = async (another) => {
    setTried(true);
    if (Object.values(errors).some(Boolean)) {
      if (errors.maxDiscountPct) setMore(true);
      return;
    }
    setSaving(another ? 'another' : 'save');
    setError('');
    try {
      await onSave({
        name: d.name.trim(), kind: type === 'product' ? 'product' : 'service', hsnSac: d.hsnSac, unit: d.unit.trim() || 'Nos', sku: d.sku, description: d.description,
        unitPrice: bundle ? total.price : Number(d.unitPrice), gstRate: Number(d.gstRate), maxDiscountPct: bundle ? null : pctValue(d.maxDiscountPct),
        bundleItems: bundle ? d.bundleItems.map((it) => ({ ...it, qty: Number(it.qty) || 1 })) : [],
      }, another);
    } catch (e) {
      setError(e?.message || 'Could not save it.');
      setSaving(null);
    }
  };

  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); save(false); }} className="space-y-4">
      <SegmentedControl options={choices.length || bundle ? KINDS : KINDS.slice(0, 2)} value={type} onChange={pickType} size="md" aria-label="Type" />
      <Input label="Name" aria-label="Name" value={d.name} onChange={typed('name')} error={show('name')} placeholder={bundle ? 'Launch pack' : 'Website design'} autoFocus={!initial?.name} maxLength={200} />
      <Input label={`Description on the ${doc.one}`} aria-label={`Description on the ${doc.one}`} value={d.description} onChange={typed('description')} placeholder="What the client gets" />

      {bundle ? <BundleEditor doc={doc} items={d.bundleItems} onChange={set('bundleItems')} choices={choices} error={show('items')} /> : (
        <div className="grid gap-4 sm:grid-cols-3">
          <Input label="Price before GST" aria-label="Price before GST" icon={IndianRupee} value={d.unitPrice} onChange={typed('unitPrice', digits)} error={show('unitPrice')} inputMode="decimal" placeholder="45000" autoFocus={Boolean(initial?.name && !initial?.id)} />
          <div>
            <Input label="Per" aria-label="Unit" value={d.unit} onChange={typed('unit')} list="product-units" placeholder="project" maxLength={60} />
            <datalist id="product-units">{UNITS.map((u) => <option key={u} value={u} />)}</datalist>
          </div>
          <Select label="GST" value={d.gstRate} onChange={set('gstRate')} options={GST_RATES.map((r) => ({ value: r, label: r ? `${r}%` : 'No GST' }))} allowEmpty={false} />
        </div>
      )}
      <p className="flex items-baseline justify-between rounded-ctl bg-canvas px-4 py-3 text-sm text-ink-2">
        {bundle ? 'All items together, with GST' : 'The client pays'}
        <span className="text-base font-semibold tabular-nums text-ink">{money(bundle ? total.withGst : withGst(d.unitPrice, d.gstRate))}</span>
      </p>

      {bundle && total.hidden.length ? <InlineNotice tone="warning">{total.hidden.join(', ')} {total.hidden.length === 1 ? 'is' : 'are'} hidden, so {doc.many} leave {total.hidden.length === 1 ? 'it' : 'them'} out.</InlineNotice> : null}

      {bundle ? null : (
        <div>
          <Input label={`${code} code`} aria-label={`${code} code`} value={d.hsnSac} onChange={typed('hsnSac', (v) => v.replace(/\D/g, '').slice(0, 8))} error={show('hsnSac')} placeholder={type === 'product' ? '8471' : '998314'} inputMode="numeric"/>
          <p className="mt-1.5 text-xs text-ink-2">The tax code printed on invoices. Your accountant can confirm it.</p>
          <Button type="button" variant="ghost" size="sm" className="-ml-3 mt-2" aria-expanded={more} onClick={() => setMore((v) => !v)}>
            More options<ChevronDown className={`ml-1.5 h-4 w-4 transition-transform ${more ? 'rotate-180' : ''}`} aria-hidden />
          </Button>
          {more ? (
            <div className="fudge-rise mt-3 space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <Input label="Your own code (SKU)" aria-label="SKU" value={d.sku} onChange={typed('sku')} maxLength={60} />
                {discountRule ? <Input label="Largest discount without approval, %" aria-label="Largest discount without approval" value={d.maxDiscountPct} onChange={typed('maxDiscountPct', digits)} error={show('maxDiscountPct')} inputMode="decimal" placeholder="Same as other products" /> : null}
              </div>
            </div>
          ) : null}
        </div>
      )}

      {error ? <InlineNotice tone="error">{error}</InlineNotice> : null}
      <Modal.Footer>
        <Button type="button" variant="ghost" rounded="pill" onClick={onClose}>Cancel</Button>
        {initial?.id ? null : <Button type="button" variant="secondary" rounded="pill" loading={saving === 'another'} disabled={Boolean(saving)} onClick={() => save(true)}>Save and add another</Button>}
        <Button type="submit" rounded="pill" loading={saving === 'save'} disabled={Boolean(saving)}>{initial?.id ? 'Save changes' : 'Add product'}</Button>
      </Modal.Footer>
    </form>
  );
}

/** `editing`: null (closed), {} or a starter (new), or a saved product. `formKey` clears the form for "add another". */
export default function ProductModal({ doc, discountRule, editing, formKey, catalogue, onSave, onClose }) {
  return (
    <Modal isOpen={Boolean(editing)} onClose={onClose} title={editing?.id ? 'Edit product' : 'New product or service'} subtitle={`It can be picked on any new ${doc.one}.`} icon={Package} size="lg">
      <ProductForm key={formKey} doc={doc} discountRule={discountRule} initial={editing} catalogue={catalogue} onSave={onSave} onClose={onClose} />
    </Modal>
  );
}
