'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { CalendarClock, Video } from 'lucide-react';
import { Card, IS_SAAS_PLATFORM } from '@webfudge/ui';
import calendarService from '../lib/api/calendarService';

const PROVIDER = { google: 'Google Calendar', microsoft: 'Outlook' };
const STATUS_TONE = { scheduled: 'bg-sky-50 text-sky-700', completed: 'bg-emerald-50 text-emerald-700', cancelled: 'bg-gray-100 text-gray-500', no_show: 'bg-amber-50 text-amber-700' };
const when = (v) => (v ? new Date(v).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '');

/** G9: meetings on a lead / contact / deal, with the calendar each one is synced to. SaaS only. */
export default function CalendarPanel({ leadId, contactId, dealId }) {
  const [items, setItems] = useState(null);

  useEffect(() => {
    if (!IS_SAAS_PLATFORM || !(leadId || contactId || dealId)) return undefined;
    let live = true;
    calendarService
      .timeline({ leadCompanyId: leadId, contactId, dealId })
      .then((rows) => live && setItems(rows))
      .catch(() => live && setItems([]));
    return () => {
      live = false;
    };
  }, [leadId, contactId, dealId]);

  if (!IS_SAAS_PLATFORM || items === null) return null;
  return (
    <Card className="space-y-3 border border-gray-200 p-4">
      <div className="flex items-center justify-between">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-gray-900"><CalendarClock className="h-4 w-4" aria-hidden />Meetings &amp; calendar</h3>
        <Link href="/settings/calendar" className="text-xs font-medium text-orange-600 hover:underline">Calendar settings</Link>
      </div>
      {items.length === 0 ? (
        <p className="text-sm text-gray-500">No meetings yet. Bookings and calendar events with this contact will show up here.</p>
      ) : (
        <ul className="space-y-2">
          {items.map((m) => (
            <li key={m.id} className="rounded-lg border border-gray-100 px-3 py-2 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Link href={`/meetings/${m.id}`} className="font-medium text-gray-900 hover:underline">{m.title}</Link>
                <span className={`rounded-full px-2 py-0.5 text-xs ${STATUS_TONE[m.status] || STATUS_TONE.scheduled}`}>{String(m.status).replace('_', ' ')}</span>
              </div>
              <p className="text-xs text-gray-500">{when(m.startTime)}{m.host ? ` · ${m.host}` : ''}</p>
              <p className="mt-1 flex flex-wrap items-center gap-x-3 text-xs text-gray-500">
                {m.calendar ? (
                  <span>
                    {m.calendar.removed ? 'Removed from' : 'Synced with'} {PROVIDER[m.calendar.provider] || 'your calendar'}
                    {m.calendar.origin === 'booking' ? ' · booked online' : m.calendar.origin === 'calendar' ? ' · from calendar' : ''}
                  </span>
                ) : (
                  <span>Not on a calendar</span>
                )}
                {m.calendar?.joinUrl ? (
                  <a href={m.calendar.joinUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-orange-600 hover:underline"><Video className="h-3 w-3" aria-hidden />Join</a>
                ) : null}
              </p>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
