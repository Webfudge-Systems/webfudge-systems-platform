'use client';

import { useEffect, useState } from 'react';
import { Button, InlineNotice, Modal, SegmentedControl } from '@webfudge/ui';
import { payWithRazorpay } from '@webfudge/ui/utils/razorpay.js';
import prospectingService from '../lib/api/prospectingService';

const inr = (n) => `₹${Number(n).toLocaleString('en-IN', { minimumFractionDigits: Number.isInteger(Number(n)) ? 0 : 2, maximumFractionDigits: 2 })}`;

/** Buys a pack of lead credits with Razorpay. The backend sets the price and only sends packs to admins who can buy. */
export default function BuyCreditsModal({ open, onClose, packs, testPayments, onBought }) {
  const [packId, setPackId] = useState(null);
  const [paying, setPaying] = useState(false);
  const [error, setError] = useState('');
  const [unconfirmed, setUnconfirmed] = useState(false); // paid, but the confirmation call failed
  const pack = packs.find((p) => p.id === packId) || packs[0];

  useEffect(() => {
    if (open) setError('');
  }, [open]);

  async function pay() {
    setPaying(true);
    setError('');
    let paid = false;
    try {
      const response = await payWithRazorpay(await prospectingService.buyCredits(pack.id));
      if (!response) return;
      paid = true;
      const { payment } = await prospectingService.confirmPayment(response);
      await onBought(pack, payment.invoiceNumber);
    } catch (e) {
      setUnconfirmed(paid);
      if (!paid) setError(e?.message || 'Something went wrong. Try again.');
    } finally {
      setPaying(false);
    }
  }

  if (!pack) return null;
  return (
    <Modal isOpen={open} onClose={paying ? () => {} : onClose} title="Buy lead credits" size="sm">
      {unconfirmed ? (
        // The Razorpay webhook adds the credits on its own, so never invite a second payment here.
        <div className="space-y-5">
          <InlineNotice tone="warning">Your payment went through, but we could not confirm it yet. The credits will appear within a few minutes. Please do not pay again.</InlineNotice>
          <div className="flex justify-end"><Button variant="secondary" onClick={onClose}>Close</Button></div>
        </div>
      ) : (
        <div className="space-y-5">
          <p className="text-sm text-ink-2">Bought credits do not expire. They are used after your monthly credits run out, while you are on a paid plan.</p>
          <SegmentedControl aria-label="Pack" options={packs.map((p) => ({ value: p.id, label: `${p.credits} credits` }))} value={pack.id} onChange={setPackId} />
          <div>
            <p className="text-3xl font-semibold tabular-nums tracking-tight text-ink">{inr(pack.price)}</p>
            <p className="mt-1 text-sm text-ink-2">{inr(pack.price / pack.credits)} per contact found. With GST ({inr(pack.tax)}) you pay {inr(pack.total)}.</p>
          </div>
          {testPayments ? <InlineNotice tone="info">Test mode: no real money moves.</InlineNotice> : null}
          {error ? <InlineNotice tone="error">{error}</InlineNotice> : null}
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="secondary" disabled={paying} onClick={onClose}>Cancel</Button>
            <Button loading={paying} disabled={paying} onClick={pay}>{`Pay ${inr(pack.total)}`}</Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
