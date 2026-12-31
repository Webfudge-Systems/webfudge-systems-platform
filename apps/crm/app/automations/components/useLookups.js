'use client';

import { useEffect, useMemo, useState } from 'react';
import { buildUserSelectOptions } from '@webfudge/ui';
import { fetchChatMentionUsers } from '../../../lib/chatMentionUsers';
import cadenceService from '../../../lib/api/cadenceService';
import { useLeadSourceOptions } from '../../../lib/leadSources';
import useLeadStatuses from '../../../lib/useLeadStatuses';
import { getWorkflowMeta } from '../services/automationService';

/** The people, statuses, cadences and templates a step can point at, as Select options. */
export default function useLookups() {
  const [people, setPeople] = useState([]);
  const [cadences, setCadences] = useState([]);
  const [meta, setMeta] = useState(null);
  const sources = useLeadSourceOptions();
  const statuses = useLeadStatuses();
  useEffect(() => {
    let live = true;
    const put = (set) => (v) => { if (live) set(v); };
    getWorkflowMeta().then(put(setMeta)).catch(() => {});
    fetchChatMentionUsers().then((rows) => put(setPeople)(buildUserSelectOptions(rows, { includeUnassigned: false }))).catch(() => {});
    cadenceService.list().then((r) => put(setCadences)((Array.isArray(r) ? r : r?.data || []).map((c) => ({ value: String(c.id), label: c.name })))).catch(() => {});
    return () => { live = false; };
  }, []);
  const look = useMemo(() => ({
    people, cadences, sources, statuses,
    assignees: [{ value: 'rules', label: 'Use the assignment rules' }, ...people],
    projectTemplates: (meta?.projectTemplates || []).map((t) => ({ value: t.key, label: t.name })),
    whatsappTemplates: (meta?.whatsappTemplates || []).map((t) => ({ value: String(t.id), label: t.name })),
  }), [people, cadences, sources, statuses, meta]);
  return { look, meta };
}
