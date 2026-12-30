'use client';

import { useEffect, useState } from 'react';
import { CalendarClock, CalendarDays, Check, Clock, Copy, ExternalLink, Link2, Settings2 } from 'lucide-react';
import {
  Button,
  Card,
  Checkbox,
  FormSectionCard,
  IS_SAAS_PLATFORM,
  FormSkeleton,
  InlineNotice,
  Input,
  SegmentedControl,
} from '@webfudge/ui';
import CRMPageHeader from '../../../components/CRMPageHeader';
import cadenceService from '../../../lib/api/cadenceService';
import { canWriteCRM } from '../../../lib/rbac';

const DAYS = [
  ['mon', 'Monday'], ['tue', 'Tuesday'], ['wed', 'Wednesday'], ['thu', 'Thursday'], ['fri', 'Friday'], ['sat', 'Saturday'], ['sun', 'Sunday'],
];
const DEFAULT_HOURS = ['10:00', '17:00'];
const TIME_CLS = 'rounded-ctl border border-line bg-white px-3 py-1.5 text-sm text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/25 disabled:opacity-60';

export default function BookingPageSettings() {
  const canWrite = canWriteCRM('meetings');
  const [form, setForm] = useState(null);
  const [saved, setSaved] = useState(null);
  const [msg, setMsg] = useState(null); // { tone, text }
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    cadenceService
      .getMyBookingPage()
      .then((res) => {
        const p =
          res?.data || {
            slug: res?.meta?.suggestedSlug || '',
            enabled: false,
            title: 'Intro call',
            description: '',
            durationMinutes: 30,
            bufferMinutes: 10,
            minNoticeMinutes: 240,
            daysAhead: 14,
            timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata',
            location: '',
            availability: { mon: [DEFAULT_HOURS], tue: [DEFAULT_HOURS], wed: [DEFAULT_HOURS], thu: [DEFAULT_HOURS], fri: [DEFAULT_HOURS] },
          };
        setForm(p);
        setSaved(JSON.stringify(p));
      })
      .catch((e) => setMsg({ tone: 'error', text: e.message }));
  }, []);

  if (!IS_SAAS_PLATFORM) return <div className="p-6 text-sm text-ink-2">Booking pages are available in Fudge Grow.</div>;
  if (!form) {
    return (
      <div className="space-y-6 p-4 md:p-6">
        {msg ? <InlineNotice tone="error">{msg.text}</InlineNotice> : <FormSkeleton card label="Loading booking page" />}
      </div>
    );
  }

  const dirty = JSON.stringify(form) !== saved;
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const setDay = (day, win) => set({ availability: { ...(form.availability || {}), [day]: win ? [win] : [] } });
  const link = typeof window !== 'undefined' && form.slug ? `${window.location.origin}/book/${form.slug}` : '';
  const openDays = DAYS.filter(([k]) => form.availability?.[k]?.[0]);

  async function save() {
    setSaving(true);
    setMsg(null);
    try {
      const res = await cadenceService.saveMyBookingPage(form);
      setForm(res.data);
      setSaved(JSON.stringify(res.data));
      setMsg({ tone: 'success', text: 'Booking page saved' });
    } catch (e) {
      setMsg({ tone: 'error', text: e.message });
    } finally {
      setSaving(false);
    }
  }

  const copyLink = async () => {
    await navigator.clipboard?.writeText(link);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const num = (k, label, min, max, unit) => (
    <Input
      label={`${label} (${unit})`}
      type="number"
      min={min}
      max={max}
      value={form[k] ?? ''}
      onChange={(e) => set({ [k]: Number(e.target.value) })}
      disabled={!canWrite}
    />
  );

  return (
    <div className="space-y-6 p-4 pb-24 md:p-6 md:pb-24">
      <CRMPageHeader
        title="My booking page"
        subtitle="A public link where leads pick a free time on your calendar. Bookings become CRM meetings on the lead."
        breadcrumb={[
          { label: 'Dashboard', href: '/' },
          { label: 'Meetings', href: '/meetings' },
          { label: 'Booking page', href: '/meetings/booking-page' },
        ]}
      />

      {msg ? <InlineNotice tone={msg.tone}>{msg.text}</InlineNotice> : null}

      <Card className="rounded-card">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-ink">Public link</p>
            <p className="mt-1 flex items-center gap-2 break-all text-sm text-ink-2">
              <Link2 className="h-4 w-4 shrink-0" aria-hidden />
              {link || 'Choose a link name below'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <SegmentedControl
              aria-label="Page status"
              value={form.enabled ? 'live' : 'off'}
              onChange={(v) => canWrite && set({ enabled: v === 'live' })}
              options={[
                { value: 'live', label: 'Live' },
                { value: 'off', label: 'Off' },
              ]}
            />
            <Button variant="outline" size="sm" rounded="pill" disabled={!link} onClick={copyLink}>
              {copied ? <Check className="mr-1.5 h-4 w-4" aria-hidden /> : <Copy className="mr-1.5 h-4 w-4" aria-hidden />}
              {copied ? 'Copied' : 'Copy link'}
            </Button>
            <Button as="a" href={link || undefined} target="_blank" rel="noreferrer" variant="outline" size="sm" rounded="pill" disabled={!link || !form.enabled}>
              <ExternalLink className="mr-1.5 h-4 w-4" aria-hidden /> Open page
            </Button>
          </div>
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
        <div className="space-y-4">
          <FormSectionCard icon={CalendarClock} title="Meeting" description="What leads see when they book.">
            <div className="grid gap-4 md:grid-cols-2">
              <Input label="Link name" value={form.slug} onChange={(e) => set({ slug: e.target.value.toLowerCase() })} disabled={!canWrite} />
              <Input label="Meeting title" value={form.title || ''} onChange={(e) => set({ title: e.target.value })} disabled={!canWrite} />
              <Input containerClassName="md:col-span-2" label="Location or video link" value={form.location || ''} onChange={(e) => set({ location: e.target.value })} disabled={!canWrite} />
            </div>
            <div className="mt-4">
              <Checkbox
                checked={Boolean(form.addVideoLink)}
                onChange={(on) => set({ addVideoLink: on?.target ? on.target.checked : on })}
                disabled={!canWrite}
                label="Add a Google Meet or Teams link to each booking"
              />
              <p className="ml-7 mt-1 text-xs text-ink-2">Needs a connected calendar. Leave the location empty to use the generated link.</p>
            </div>
          </FormSectionCard>

          <FormSectionCard icon={CalendarDays} title="Availability" description="Your weekly hours. Times that clash with your CRM meetings are hidden automatically.">
            <div className="space-y-2">
              {DAYS.map(([key, label]) => {
                const win = form.availability?.[key]?.[0];
                return (
                  <div key={key} className="flex flex-wrap items-center gap-3 text-sm">
                    <div className="w-36">
                      <Checkbox
                        checked={Boolean(win)}
                        onChange={(on) => setDay(key, (on?.target ? on.target.checked : on) ? DEFAULT_HOURS : null)}
                        disabled={!canWrite}
                        label={label}
                      />
                    </div>
                    {win ? (
                      <>
                        <input type="time" value={win[0]} onChange={(e) => setDay(key, [e.target.value, win[1]])} className={TIME_CLS} disabled={!canWrite} aria-label={`${label} start`} />
                        <span className="text-ink-3">to</span>
                        <input type="time" value={win[1]} onChange={(e) => setDay(key, [win[0], e.target.value])} className={TIME_CLS} disabled={!canWrite} aria-label={`${label} end`} />
                      </>
                    ) : (
                      <span className="text-xs text-ink-3">Unavailable</span>
                    )}
                  </div>
                );
              })}
            </div>
            <div className="mt-4 max-w-sm">
              <Input label="Timezone" value={form.timezone || ''} onChange={(e) => set({ timezone: e.target.value })} disabled={!canWrite} />
            </div>
          </FormSectionCard>

          <FormSectionCard icon={Settings2} title="Scheduling rules" description="How much room to leave around each booking.">
            <div className="grid gap-4 sm:grid-cols-2">
              {num('durationMinutes', 'Length', 5, 480, 'min')}
              {num('bufferMinutes', 'Gap between meetings', 0, 240, 'min')}
              {num('minNoticeMinutes', 'Minimum notice', 0, 43200, 'min')}
              {num('daysAhead', 'Bookable days ahead', 1, 60, 'days')}
            </div>
          </FormSectionCard>

          <Card className="rounded-card">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-ink">Calendar</p>
                <p className="text-sm text-ink-2">Connect Google or Outlook to hide your other busy times and put each booking on your calendar.</p>
              </div>
              <Button as="a" href="/settings/calendar" variant="outline" size="sm" rounded="pill">Connect calendar</Button>
            </div>
          </Card>
        </div>

        <Card className="rounded-card lg:sticky lg:top-4">
          <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-ink-2">What leads see</p>
          <div className="rounded-card bg-canvas p-4">
            <p className="text-base font-semibold text-ink">{form.title || 'Meeting'}</p>
            <p className="mt-1 flex items-center gap-1.5 text-sm text-ink-2">
              <Clock className="h-4 w-4" aria-hidden /> {form.durationMinutes || 30} min
            </p>
            {form.location ? <p className="mt-1 text-sm text-ink-2">{form.location}</p> : null}
            <p className="mt-3 text-xs text-ink-2">Open {openDays.length ? openDays.map(([, l]) => l.slice(0, 3)).join(', ') : 'no days yet'}, up to {form.daysAhead || 14} days ahead.</p>
            <p className="mt-1 text-xs text-ink-3">{form.timezone}</p>
          </div>
        </Card>
      </div>

      {canWrite ? (
        <div className={`fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white px-4 py-3 transition-transform md:left-auto md:px-6 ${dirty ? 'translate-y-0' : 'translate-y-full'}`} role="region" aria-label="Unsaved changes">
          <div className="flex items-center justify-end gap-3">
            <span className="text-sm text-ink-2">You have unsaved changes</span>
            <Button variant="outline" rounded="pill" onClick={() => setForm(JSON.parse(saved))}>Discard</Button>
            <Button rounded="pill" loading={saving} onClick={save}>Save</Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
