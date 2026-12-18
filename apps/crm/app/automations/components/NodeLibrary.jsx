'use client';

import { useState, memo } from 'react';
import {
  Users, Briefcase, Calendar, UserPlus, Receipt,
  Mail, CheckSquare, TrendingUp, UserCheck, MessageSquare,
  GitBranch, Clock, Plug, Zap, Circle, Search, ChevronDown, ChevronRight,
} from 'lucide-react';
import { NODE_CATEGORIES, NODE_TYPE_COLORS } from '../utils/nodeTypes';

// ─── Icon map ─────────────────────────────────────────────────────────────────

const ICON_MAP = {
  Users, Briefcase, Calendar, UserPlus, Receipt,
  Mail, CheckSquare, TrendingUp, UserCheck, MessageSquare,
  GitBranch, Clock, Plug, Zap, Circle,
};

function NodeIcon({ name, className }) {
  const Icon = ICON_MAP[name] || Circle;
  return <Icon className={className} />;
}

// ─── Library item (draggable) ─────────────────────────────────────────────────

const LibraryItem = memo(function LibraryItem({ node }) {
  const colors = NODE_TYPE_COLORS[node.type] || NODE_TYPE_COLORS.action;

  const handleDragStart = (e) => {
    e.dataTransfer.setData('application/automation-node-type', node.id);
    e.dataTransfer.effectAllowed = 'copy';
  };

  return (
    <div
      draggable
      onDragStart={handleDragStart}
      className={[
 'flex items-center gap-2.5 px-3 py-2.5 rounded-lg border cursor-grab active:cursor-grabbing',
 'transition-all duration-150 hover:shadow-sm group',
        colors.bg,
        colors.border,
      ].join(' ')}
    >
      <div className={`w-7 h-7 rounded-md flex items-center justify-center flex-shrink-0 ${colors.badge}`}>
        <NodeIcon name={node.iconName} className={`w-3.5 h-3.5 ${colors.icon}`} />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold text-ink leading-tight truncate">
          {node.label}
        </p>
        <p className="text-[10px] text-ink-2 leading-tight truncate mt-0.5">
          {node.description}
        </p>
      </div>
      <div className="opacity-0 group-hover:opacity-100 transition-opacity text-ink-3">
        <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
            d="M12 5v.01M12 12v.01M12 19v.01M12 6a1 1 0 110-2 1 1 0 010 2zm0 7a1 1 0 110-2 1 1 0 010 2zm0 7a1 1 0 110-2 1 1 0 010 2z" />
        </svg>
      </div>
    </div>
  );
});

// ─── Category section ─────────────────────────────────────────────────────────

const CategorySection = memo(function CategorySection({ category, defaultOpen = true }) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <div>
      <button
        className="flex items-center justify-between w-full px-1 py-1.5 text-left group"
        onClick={() => setOpen((v) => !v)}
      >
        <div className="flex items-center gap-1.5">
          <span className="text-[11px] font-bold uppercase tracking-wider text-ink-2">
            {category.label}
          </span>
          <span className="text-[10px] text-ink-3 bg-canvas px-1.5 py-0.5 rounded-full">
            {category.nodes.length}
          </span>
        </div>
        {open
          ? <ChevronDown className="w-3.5 h-3.5 text-ink-3" />
          : <ChevronRight className="w-3.5 h-3.5 text-ink-3" />
        }
      </button>

      {open && (
        <div className="space-y-1.5 mt-1 pb-2">
          {category.nodes.map((node) => (
            <LibraryItem key={node.id} node={node} />
          ))}
        </div>
      )}
    </div>
  );
});

// ─── NodeLibrary panel ────────────────────────────────────────────────────────

function NodeLibrary() {
  const [search, setSearch] = useState('');

  const filtered = search.trim()
    ? NODE_CATEGORIES.map((cat) => ({
        ...cat,
        nodes: cat.nodes.filter(
          (n) =>
            n.label.toLowerCase().includes(search.toLowerCase()) ||
            n.description.toLowerCase().includes(search.toLowerCase())
        ),
      })).filter((cat) => cat.nodes.length > 0)
    : NODE_CATEGORIES;

  return (
    <div className="flex flex-col h-full bg-white border-r border-line">
      {/* Header */}
      <div className="px-4 pt-4 pb-3 border-b border-line">
        <h3 className="text-sm font-semibold text-ink mb-3">Node Library</h3>
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-ink-3 pointer-events-none" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search nodes…"
            className="w-full pl-8 pr-3 py-1.5 text-xs bg-canvas border border-line rounded-lg focus:outline-none focus:ring-2 focus:ring-accent/30 focus:border-accent placeholder:text-ink-3"
          />
        </div>
      </div>

      {/* Hint */}
      <div className="px-4 py-2 bg-accent-soft border-b border-accent-soft">
        <p className="text-[10px] text-accent font-medium">
          Drag nodes onto the canvas to build your workflow
        </p>
      </div>

      {/* Node list */}
      <div className="flex-1 overflow-y-auto px-3 py-3 space-y-3">
        {filtered.length === 0 ? (
          <div className="text-center py-8">
            <p className="text-xs text-ink-3">No nodes match your search</p>
          </div>
        ) : (
          filtered.map((cat, idx) => (
            <CategorySection key={cat.id} category={cat} defaultOpen={idx === 0} />
          ))
        )}
      </div>

      {/* Footer */}
      <div className="px-4 py-3 border-t border-line">
        <p className="text-[10px] text-ink-3 text-center">
          {NODE_CATEGORIES.reduce((sum, c) => sum + c.nodes.length, 0)} node types available
        </p>
      </div>
    </div>
  );
}

export default memo(NodeLibrary);
