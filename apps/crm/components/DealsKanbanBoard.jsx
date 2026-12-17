'use client';

import { useCallback, useMemo, useState } from 'react';
import Link from 'next/link';
import { GripVertical } from 'lucide-react';
import {
  InitialsAvatar,
  KanbanColumnShell,
  KanbanEmpty,
  ValueChip,
  formatINR,
  formatShortDate,
  kanbanCardClass,
  personName,
} from './KanbanParts';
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

/** Strapi deal.stage keys — use for tab filters and kanban columns. */
export const DEAL_PIPELINE_STAGES = [
  { key: 'discovery', label: 'Discovery' },
  { key: 'prospect', label: 'Prospect' },
  { key: 'proposal', label: 'Proposal' },
  { key: 'negotiation', label: 'Negotiation' },
  { key: 'won', label: 'Won' },
  { key: 'lost', label: 'Lost' },
];

/** Minimal language: columns are neutral; only won/lost carry a value-chip tone. Kept for stageStyleFor() callers. */
const NEUTRAL_STYLE = { tone: 'neutral' };
const STAGE_STYLES = {
  won: { tone: 'won' },
  lost: { tone: 'lost' },
};
const COLOR_STYLES = {
  emerald: STAGE_STYLES.won,
  teal: STAGE_STYLES.won,
  red: STAGE_STYLES.lost,
};

export function stageStyleFor(stageKey, color) {
  return COLOR_STYLES[color] || STAGE_STYLES[stageKey] || NEUTRAL_STYLE;
}

const PRIORITY_PILL = {
  high: 'bg-rose-soft text-rose-ink',
  medium: 'bg-sand-soft text-sand-ink',
  low: 'bg-canvas text-ink-2',
};

function dealCompany(d) {
  return (
    d?.leadCompany?.companyName ||
    d?.leadCompany?.name ||
    d?.clientAccount?.companyName ||
    d?.clientAccount?.name ||
    null
  );
}

function DealCardInner({ deal, getDealHref, tone }) {
  const company = dealCompany(deal);
  const owner = personName(deal.assignedTo);
  const value = formatINR(deal.value);
  const date = formatShortDate(deal.expectedCloseDate);
  const href = getDealHref ? getDealHref(String(deal.id)) : null;
  const name = deal.name || 'Unnamed deal';
  const subtitle = [company, owner].filter(Boolean).join(' · ');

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
        <InitialsAvatar name={company || name} />
        <div className="min-w-0 flex-1">
          {titleNode}
          {subtitle ? <p className="mt-0.5 truncate text-xs text-ink-3">{subtitle}</p> : null}
        </div>
        <GripVertical className="mt-0.5 h-4 w-4 flex-shrink-0 text-ink-3 opacity-0 transition-opacity group-hover:opacity-100" />
      </div>

      {value || date || deal.priority ? (
        <div className="flex items-center justify-between gap-2 text-xs text-ink-3">
          <div className="flex min-w-0 items-center gap-1.5">
            {value ? <ValueChip tone={tone}>{value}</ValueChip> : null}
            {deal.priority ? (
              <span
                className={`inline-flex h-[22px] items-center rounded-pill px-2 text-xs font-medium capitalize ${
                  PRIORITY_PILL[deal.priority] || 'bg-canvas text-ink-2'
                }`}
              >
                {deal.priority}
              </span>
            ) : null}
          </div>
          {date ? <span className="shrink-0">{date}</span> : null}
        </div>
      ) : null}

      {deal.probability != null ? (
        <div className="h-1 w-full overflow-hidden rounded-full bg-canvas-2" title={`Win probability ${deal.probability}%`}>
          <div
            className="h-full rounded-full bg-accent transition-all"
            style={{ width: `${Math.min(100, deal.probability)}%` }}
          />
        </div>
      ) : null}
    </>
  );
}

function DealCard({ deal, overlay = false, getDealHref, canMoveDeal, tone }) {
  const canMove = canMoveDeal ? canMoveDeal(deal) : true;
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: String(deal.id),
    disabled: !canMove,
  });

  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...(canMove ? listeners : {})}
      className={kanbanCardClass({ canMove, isDragging, overlay })}
    >
      <DealCardInner deal={deal} getDealHref={getDealHref} tone={tone} />
    </div>
  );
}

function StageColumn({ stageKey, label, color, deals, isOver, getDealHref, canMoveDeal }) {
  const { setNodeRef } = useDroppable({ id: stageKey });
  const style = stageStyleFor(stageKey, color);
  const totalValue = deals.reduce((sum, d) => sum + (Number(d.value) || 0), 0);

  return (
    <KanbanColumnShell
      innerRef={setNodeRef}
      label={label}
      count={deals.length}
      isOver={isOver}
      footer={totalValue > 0 ? formatINR(totalValue) : null}
    >
      {deals.length === 0 ? (
        <KanbanEmpty isOver={isOver} label="No deals" />
      ) : (
        deals.map((d) => (
          <DealCard key={d.id} deal={d} getDealHref={getDealHref} canMoveDeal={canMoveDeal} tone={style.tone} />
        ))
      )}
    </KanbanColumnShell>
  );
}

/**
 * CRM deal pipeline board — columns from `stageColumns`; drag calls `onMoveDeal`.
 * @param {Array<{key: string, label: string, deals: object[]}>} stageColumns
 * @param {object[]} dealsLookup — full list to resolve dragged deal + overlay (e.g. all deals from API)
 * @param {(dealId: string, newStage: string) => void | Promise<void>} onMoveDeal
 * @param {(dealId: string) => string | undefined} [getDealHref] — if set, deal title links (pointer events don’t start drag)
 * @param {(deal: object) => boolean} [canMoveDeal] — if set, disables drag for records the user cannot edit
 */
export function DealsKanbanBoard({ stageColumns, dealsLookup, onMoveDeal, getDealHref, canMoveDeal }) {
  const [activeId, setActiveId] = useState(null);
  const [overId, setOverId] = useState(null);

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } })
  );

  const activeDeal = useMemo(() => {
    if (!activeId || !dealsLookup?.length) return null;
    return dealsLookup.find((d) => String(d.id) === activeId) ?? null;
  }, [activeId, dealsLookup]);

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
      const dealId = String(active.id);
      const newStage = String(over.id);
      const deal = dealsLookup.find((d) => String(d.id) === dealId);
      if (!deal) return;
      if (canMoveDeal && !canMoveDeal(deal)) return;
      const oldStage = String(deal.stageKey ?? (deal.stage || 'discovery').toLowerCase());
      if (oldStage === newStage) return;
      await onMoveDeal(dealId, newStage, deal);
    },
    [canMoveDeal, dealsLookup, onMoveDeal]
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
        {stageColumns.map(({ key, label, color, deals }) => (
          <StageColumn
            key={key}
            stageKey={key}
            label={label}
            color={color}
            deals={deals}
            isOver={overId === key}
            getDealHref={getDealHref}
            canMoveDeal={canMoveDeal}
          />
        ))}
        {stageColumns.length === 0 ? (
          <div className="flex min-h-[360px] min-w-full items-center justify-center rounded-2xl bg-canvas p-8 text-center">
            <p className="text-sm text-ink-2">No deals match your filters.</p>
          </div>
        ) : null}
      </div>

      <DragOverlay dropAnimation={{ duration: 180, easing: 'ease' }}>
        {activeDeal ? (
          <div className="flex w-[272px] rotate-1 flex-col gap-2.5 rounded-2xl bg-white p-3.5 shadow-[0_8px_28px_rgba(21,20,15,0.12)] ring-2 ring-accent/30">
            <DealCardInner deal={activeDeal} getDealHref={getDealHref} />
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
