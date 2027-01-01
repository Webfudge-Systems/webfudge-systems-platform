'use client';

import { useEffect, useState } from 'react';
import { Button, FileField, InlineNotice, Input, Modal, SegmentedControl, Select, Textarea, billingToday } from '@webfudge/ui';
import adAttributionService from '../lib/api/adAttributionService';

const SAMPLE = 'date,campaign_name,ad_name,spend\n2026-12-01,Spring Offer,Video A,1200\n2026-12-01,Spring Offer,Carousel B,800';
const WAYS = [{ value: 'day', label: 'One day' }, { value: 'file', label: 'From a file' }];
export const PLATFORMS = [{ value: 'meta', label: 'Meta' }, { value: 'google', label: 'Google' }, { value: 'other', label: 'Other' }];

/** Ad spend, typed in for one day or read from an Ads Manager file. `onSaved(message)` reloads the report. */
export default function AdSpendModal({ isOpen, onClose, onSaved, platform: start, from, to }) {
  const [way, setWay] = useState('day');
  const [platform, setPlatform] = useState('meta');
  const [day, setDay] = useState({ date: billingToday(), campaignName: '', adName: '', spend: '' });
  const [csv, setCsv] = useState('');
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [hasSample, setHasSample] = useState(false);
  const set = (key) => (e) => setDay((d) => ({ ...d, [key]: e.target.value }));

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    setPlatform(start || 'meta');
    adAttributionService.adapters().then((r) => setHasSample((r?.data || []).some((a) => a.key === 'mock'))).catch(() => {});
  }, [isOpen, start]);

  const run = async (what, send, message) => {
    setBusy(what);
    setError('');
    try {
      const res = await send();
      setDay((d) => ({ ...d, spend: '', adName: '' }));
      setCsv('');
      setFile(null);
      onSaved(message(res?.data || {}));
    } catch (e) {
      setError(e?.message || 'That could not be saved. Please try again.');
    } finally {
      setBusy('');
    }
  };
  const save = () => (way === 'day'
    ? run('save', () => adAttributionService.addSpend({ ...day, platform }), () => 'Spend saved.')
    : run('save', () => adAttributionService.importCsv(csv, platform), (d) => `${d.created} days added, ${d.updated} updated${d.skipped ? `, ${d.skipped} skipped` : ''}.`));
  const ready = way === 'day' ? day.date && day.campaignName.trim() && Number(day.spend) > 0 : csv.trim();

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Add ad spend" subtitle="Leads and sales are matched to it by campaign and ad name.">
      <div className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <SegmentedControl aria-label="How to add it" options={WAYS} value={way} onChange={setWay} />
          <Select aria-label="Where the ads ran" containerClassName="w-36" allowEmpty={false} value={platform} options={PLATFORMS} onChange={setPlatform} />
        </div>
        {way === 'day' ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input label="Date" type="date" max={billingToday()} value={day.date} onChange={set('date')} />
            <Input label="Spend (₹)" type="number" min="0" value={day.spend} onChange={set('spend')} />
            <Input label="Campaign" value={day.campaignName} onChange={set('campaignName')} />
            <Input label="Ad (optional)" value={day.adName} onChange={set('adName')} />
          </div>
        ) : (
          <>
            <FileField accept=".csv,text/csv" hint="A Meta Ads Manager export works as it is. Adding the same day again updates it." value={file} onFile={async (f) => { setFile(f); setCsv(await f.text()); }} onClear={() => { setFile(null); setCsv(''); }} />
            <Textarea label="Or paste the rows" rows={4} placeholder={SAMPLE} value={csv} onChange={(e) => setCsv(e.target.value)} />
          </>
        )}
        {error ? <InlineNotice tone="error">{error}</InlineNotice> : null}
        <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
          {hasSample ? <Button variant="ghost" rounded="pill" className="mr-auto" loading={busy === 'sample'} disabled={Boolean(busy)} onClick={() => run('sample', () => adAttributionService.sync('mock', from, to), () => 'Sample data added.')}>Add sample data</Button> : null}
          <Button variant="secondary" rounded="pill" onClick={onClose}>Cancel</Button>
          <Button rounded="pill" loading={busy === 'save'} disabled={!ready || Boolean(busy)} onClick={save}>Save</Button>
        </div>
      </div>
    </Modal>
  );
}
