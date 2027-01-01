'use client';

import { useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { Button } from '../Button';
import { Card } from '../Card';
import { InlineNotice } from '../InlineNotice';
import { Input } from '../Input';
import { Modal } from '../Modal';
import { StepTile } from '../FlowCanvas';
import { digits, pctError, pctValue } from './catalogue';

/** The approval rule as one readable sentence; it is changed in a small window. */
export default function DiscountRule({ service, max, canEdit, onSaved }) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (open) { setValue(max == null ? '' : String(max)); setError(''); }
  }, [open, max]);
  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await service.updateQuotePolicy(pctValue(value));
      setOpen(false);
      onSaved(pctValue(value));
    } catch (err) {
      setError(err?.message || 'Could not save it.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card className="!py-4">
      <div className="flex flex-wrap items-center gap-3">
        <StepTile icon={ShieldCheck} tint="sage" />
        <div className="mr-auto min-w-0">
          <p className="text-sm font-semibold text-ink">{max == null ? 'Any discount can be sent without approval' : `Discounts above ${max}% need a manager’s approval`}</p>
          <p className="text-xs text-ink-2">{max == null ? 'Set a limit to have a manager check bigger discounts before a quote goes out.' : 'The quote waits until a manager or admin approves it. A product or price book can have its own limit.'}</p>
        </div>
        {canEdit ? <Button variant="secondary" size="sm" rounded="pill" onClick={() => setOpen(true)}>{max == null ? 'Set a limit' : 'Change'}</Button> : null}
      </div>
      <Modal isOpen={open} onClose={() => setOpen(false)} title="Discount approval" subtitle="Quotes with a bigger discount wait for a manager or admin." icon={ShieldCheck} size="sm">
        <form onSubmit={save}>
          <Input label="Ask for approval above, %" aria-label="Ask for approval above" value={value} onChange={(e) => setValue(digits(e.target.value))} error={pctError(value)} inputMode="decimal" placeholder="No limit" autoFocus />
          <p className="mt-1.5 text-xs text-ink-2">Leave it empty for no limit.</p>
          {error ? <InlineNotice tone="error" className="mt-3">{error}</InlineNotice> : null}
          <Modal.Footer>
            <Button type="button" variant="ghost" rounded="pill" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" rounded="pill" loading={busy} disabled={busy || Boolean(pctError(value))}>Save</Button>
          </Modal.Footer>
        </form>
      </Modal>
    </Card>
  );
}
