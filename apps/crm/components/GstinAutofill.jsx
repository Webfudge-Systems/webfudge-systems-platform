'use client';

import { useState } from 'react';
import { Search } from 'lucide-react';
import { IS_SAAS_PLATFORM } from '@webfudge/ui';
import enrichmentService from '../lib/api/enrichmentService';

/**
 * G25: type a GSTIN, press "Fetch details", and the legal name, address and state fill in. Nothing is
 * saved here: the values go into the form for the rep to review. SaaS only.
 * onFill receives { gstin, companyName?, address?, city?, state?, zipCode? }.
 */
export default function GstinAutofill({ value, onChange, onFill }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  if (!IS_SAAS_PLATFORM) return null;

  const fetchDetails = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const d = await enrichmentService.lookupGstin(value);
      onFill?.(d.fields || {});
      setMsg({ ok: true, text: d.found ? `Filled from the GST registry (${d.state}). Please check the details.` : `State set to ${d.state}. No other details were found.` });
    } catch (err) {
      setMsg({ ok: false, text: err?.message || 'Could not look up this GSTIN.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <label className="mb-1 block text-sm font-medium text-gray-700" htmlFor="gstin-autofill">
        GSTIN
      </label>
      <div className="flex gap-2">
        <input
          id="gstin-autofill"
          className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm uppercase"
          value={value || ''}
          maxLength={15}
          placeholder="27ABCDE1234F1Z5"
          onChange={(e) => onChange?.(e.target.value.toUpperCase())}
        />
        <button
          type="button"
          onClick={fetchDetails}
          disabled={busy || String(value || '').trim().length !== 15}
          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-gray-300 px-3 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
        >
          <Search className="h-4 w-4" aria-hidden />
          {busy ? 'Fetching…' : 'Fetch details'}
        </button>
      </div>
      {msg && <p className={`mt-1 text-xs ${msg.ok ? 'text-gray-500' : 'text-red-600'}`}>{msg.text}</p>}
    </div>
  );
}
