'use client';

import { useCallback, useMemo, useState } from 'react';
import Link from 'next/link';
import { GripVertical } from 'lucide-react';
import {
  DndContext,
  DragOverlay,
  MouseSensor,
  TouchSensor,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { primaryContactForLeadCompany } from '../lib/leadCompanyContacts';
import { stageStyleFor } from './DealsKanbanBoard';
import {
  InitialsAvatar,
  KanbanColumnShell,
  KanbanEmpty,
  ValueChip,
  formatINR,
  kanbanCardClass,
  personName,
} from './KanbanParts';

/** Strapi lead-company.status keys — use for tab filters and kanban columns. */
export const LEAD_PIPELINE_STAGES = [
  { key: 'new', label: 'New' },
  { key: 'contacted', label: 'Contacted' },
  { key: 'qualified', label: 'Qualified' },
  { key: 'lost', label: 'Lost' },
  { key: 'converted', label: 'Converted' },
];

const STAGE_STYLES = {
  qualified: { tone: 'won' },
  converted: { tone: 'won' },
  lost: { tone: 'lost' },
};

function assigneeName(company) {
  return personName(company?.assignedTo);
}

function LeadCardInner({ company, getLeadHref, tone }) {
  const { name: contactName } = primaryContactForLeadCompany(company);
  const value = formatINR(company.dealValue);
  const href = getLeadHref ? getLeadHref(String(company.id)) : null;
  const owner = assigneeName(company);
  const name = company.companyName || 'Unnamed company';
  const source = company.source ? String(company.source).replace(/_/g, ' ') : null;
  const subtitle = [contactName, owner].filter(Boolean).join(' · ');

  const titleNode = href ? (
    <Link
      href={href}
      onPointerDown={(e) => e.stopPropagation()}
      className="line-clamp-2 block text-sm font-semibold leading-snug text-ink hover:text-accent"
    >
      {name}
    </Link>
  ) : (
    <p className="line-clamp-2 text-sm font-semibold leading-snug text-ink">{name}</p>
  );

  return (
    <>
      <div className="flex items-start gap-3">
        <InitialsAvatar name={name} />
        <div className="min-w-0 flex-1">
          {titleNode}
          {subtitle ? <p className="mt-0.5 truncate text-xs text-ink-3">{subtitle}</p> : null}
        </div>
        <GripVertical className="mt-0.5 h-4 w-4 flex-shrink-0 text-ink-3 opacity-0 transition-opacity group-hover:opacity-100" />
      </div>

      {value || source ? (
        <div className="flex items-center justify-between gap-2 text-xs text-ink-3">
          {value ? <ValueChip tone={tone}>{value}</ValueChip> : <span />}
          {source ? <span className="truncate capitalize">{source}</span> : null}
        </div>
      ) : null}
    </>
  );
}

function LeadCard({ company, overlay = false, getLeadHref, canMoveLead, tone }) {
  const canMove = canMoveLead ? canMoveLead(company) : true;
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: String(company.id),
    disabled: !canMove,
  });

  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...(canMove ? listeners : {})}
      className={kanbanCardClass({ canMove, isDragging, overlay })}
    >
      <LeadCardInner company={company} getLeadHref={getLeadHref} tone={tone} />
    </div>
  );
}

function StatusColumn({ stageKey, label, color, companies, isOver, getLeadHref, canMoveLead }) {
  const { setNodeRef } = useDroppable({ id: stageKey });
  const style = color ? stageStyleFor(stageKey, color) : STAGE_STYLES[stageKey] || { tone: 'neutral' };
  const totalValue = companies.reduce((sum, c) => sum + (Number(c.dealValue) || 0), 0);

  return (
    <KanbanColumnShell
      innerRef={setNodeRef}
      label={label}
      count={companies.length}
      isOver={isOver}
      footer={totalValue > 0 ? formatINR(totalValue) : null}
    >
      {companies.length === 0 ? (
        <KanbanEmpty isOver={isOver} label="No leads" />
      ) : (
        companies.map((c) => (
          <LeadCard key={c.id} company={c} getLeadHref={getLeadHref} canMoveLead={canMoveLead} tone={style.tone} />
        ))
      )}
    </KanbanColumnShell>
  );
}

/**
 * CRM lead pipeline board — columns from `statusColumns`; drag calls `onMoveLead`.
 */
export function LeadsKanbanBoard({ statusColumns, leadsLookup, onMoveLead, getLeadHref, canMoveLead }) {
  const [activeId, setActiveId] = useState(null);
  const [overId, setOverId] = useState(null);

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } })
  );

  const activeLead = useMemo(() => {
    if (!activeId || !leadsLookup?.length) return null;
    return leadsLookup.find((c) => String(c.id) === activeId) ?? null;
  }, [activeId, leadsLookup]);

  const handleDragStart = useCallback(({ active }) => {
    setActiveId(String(active.id));
  }, []);

  const handleDragOver = useCallback(({ over }) => {
    setOverId(over?.id ?? null);
  }, []);

  const handleDragEnd = useCallback(
    async ({ active, over }) => {
      setActiveId(null);
      setOverId(null);
      if (!over) return;
      const leadId = String(active.id);
      const newStatus = String(over.id);
      const lead = leadsLookup.find((c) => String(c.id) === leadId);
      if (!lead) return;
      if (canMoveLead && !canMoveLead(lead)) return;
      const oldStatus = (lead.status || 'new').toLowerCase();
      if (oldStatus === newStatus) return;
      await onMoveLead(leadId, newStatus, lead);
    },
    [canMoveLead, leadsLookup, onMoveLead]
  );

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={pointerWithin}
      onDragStart={handleDragStart}
      onDragOver={handleDragOver}
      onDragEnd={handleDragEnd}
    >
      <div className="flex gap-4 overflow-x-auto p-4 pb-5 md:p-5">
        {statusColumns.map(({ key, label, color, companies }) => (
          <StatusColumn
            key={key}
            stageKey={key}
            label={label}
            color={color}
            companies={companies}
            isOver={overId === key}
            getLeadHref={getLeadHref}
            canMoveLead={canMoveLead}
          />
        ))}
        {statusColumns.length === 0 ? (
          <div className="flex min-h-[360px] min-w-full items-center justify-center rounded-2xl bg-canvas p-8 text-center">
            <p className="text-sm text-ink-2">No leads match your filters.</p>
          </div>
        ) : null}
      </div>

      <DragOverlay dropAnimation={{ duration: 180, easing: 'ease' }}>
        {activeLead ? (
          <div className="flex w-[272px] rotate-1 flex-col gap-2.5 rounded-2xl bg-white p-3.5 shadow-[0_8px_28px_rgba(21,20,15,0.12)] ring-2 ring-accent/30">
            <LeadCardInner company={activeLead} getLeadHref={getLeadHref} />
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
