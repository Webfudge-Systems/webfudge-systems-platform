'use client';

export const dynamic = 'force-dynamic';

import { ratioPercent, segmentsFromCounts, dailyCountSeries } from '@webfudge/utils'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@webfudge/auth';
import {
  Avatar,
  Button,
  Card,
  KPICard,
  LoadingSpinner,
  Modal,
  Pagination,
  Select,
  Table,
  TableCellCreated,
  TableCellTitleSubtitle,
  TableRowActionMenuPortal,
  TabsWithActions,
  Textarea,
  ChatMessageText,
  ViewToggleButton,
  ViewToggleGroup,
  ownerDisplayFromUser,
  TableCellProjectStatusSelect,
  PROJECT_STATUS_OPTIONS,
  useTableColumnPreferences,
  TableColumnPicker,
  TableResultsCount,
  TableEmptyBelow,
} from '@webfudge/ui';
import { clsx } from 'clsx';
import {
  CheckCircle,
  Copy,
  Edit3,
  Eye,
  FolderOpen,
  Link2,
  ListTodo,
  MessageSquarePlus,
  Lock,
  Pencil,
  PlayCircle,
  Plus,
  Table2,
  SendHorizontal,
  Trash2,
  Kanban,
} from 'lucide-react';
import PMPageHeader from '../../components/PMPageHeader';
import useWorkspaces from '../../lib/useWorkspaces';
import { ProgressBar as PMProgress } from '@webfudge/ui';
import PMRowActions from '../../components/PMRowActions';
import ProjectsKanbanBoard from '../../components/ProjectsKanbanBoard';
import { fetchPmAssignableUsers } from '../../lib/api/messageService';
import {
  addProjectComment,
  fetchProjectCommentCounts,
  fetchProjectComments,
} from '../../lib/api/projectActivityService';
import projectService from '../../lib/api/projectService';
import { transformProject, transformUser } from '../../lib/api/dataTransformers';
import { canWritePM } from '../../lib/rbac';
import { canCreateProjectsInPm, canEditProjectInPm } from '../../lib/pmOrgRoles';
import { usePmTableSort } from '../../hooks/usePmTableSort';
import { TableSortDropdown as PmTableSortDropdown } from '@webfudge/ui';
import { hasActiveListFilters, matchesCreatedDateRange } from '@webfudge/utils';

const TABLE_SORT_STORAGE_KEY = 'pm.projects.tableSort';
const PROJECT_FETCH_PAGE_SIZE = 500;

const PROJECT_FILTER_INITIAL = {
  status: '',
  ownerId: '',
  clientQuery: '',
  dateRange: '',
  nameQuery: '',
};

const STATUS_TABS = [
  { id: 'all', label: 'All Projects' },
  { id: 'ACTIVE', label: 'Active' },
  { id: 'PLANNING', label: 'Planning' },
  { id: 'IN_PROGRESS', label: 'In Progress' },
  { id: 'ON_HOLD', label: 'On Hold' },
  { id: 'COMPLETED', label: 'Completed' },
];

const COLUMN_VISIBILITY_STORAGE_KEY = 'pm.projects.tableColumnVisibility';
const COLUMN_ORDER_STORAGE_KEY = 'pm.projects.tableColumnOrder';
const COLUMN_WIDTHS_STORAGE_KEY = 'pm.projects.tableColumnWidths';

/** Default pixel widths for resizable table columns (keyed by column `key`). */
const DEFAULT_COLUMN_WIDTHS = {
  name: 280,
  status: 170,
  progress: 150,
  projectManager: 200,
  endDate: 130,
  startDate: 130,
  tasks: 110,
  team: 130,
  client: 170,
  budget: 120,
  description: 200,
  createdAt: 120,
  updatedAt: 120,
  actions: 220,
};

const MIN_COLUMN_WIDTHS = {
  actions: 220,
};

const TOGGLEABLE_COLUMNS = [
  { key: 'status', label: 'Status' },
  { key: 'progress', label: 'Progress %' },
  { key: 'projectManager', label: 'Owner' },
  { key: 'endDate', label: 'Due date' },
  { key: 'startDate', label: 'Start date' },
  { key: 'tasks', label: 'Tasks (done / total)' },
  { key: 'team', label: 'Team' },
  { key: 'client', label: 'Client' },
  { key: 'budget', label: 'Budget' },
  { key: 'description', label: 'Description' },
  { key: 'createdAt', label: 'Created' },
  { key: 'updatedAt', label: 'Last updated' },
];

const DEFAULT_ON_COLUMN_KEYS = new Set(['status', 'progress', 'projectManager', 'endDate']);

const REORDERABLE_COLUMN_KEYS = TOGGLEABLE_COLUMNS.map((c) => c.key);

const DEFAULT_COLUMN_VISIBILITY = TOGGLEABLE_COLUMNS.reduce((acc, { key }) => {
  acc[key] = DEFAULT_ON_COLUMN_KEYS.has(key);
  return acc;
}, {});

/** Same badge chrome as My Tasks / CRM status selects */
function isProjectOverdue(project) {
  if (!project?.endDate) return false;
  const due = new Date(project.endDate);
  if (Number.isNaN(due.getTime())) return false;
  return due < new Date() && project.strapiStatus !== 'COMPLETED' && project.strapiStatus !== 'CANCELLED';
}

function ownerLabel(user) {
  return user?.name || user?.username || user?.email || 'Unassigned';
}

/** Roster-first user shape for owner cell (matches assigner column on My Tasks). */
function projectManagerUserForRow(row, users) {
  const pmId = row.projectManager?.id;
  if (!pmId) return null;
  const fromRoster = users.find((x) => Number(x.id) === Number(pmId));
  if (fromRoster) return fromRoster;
  const pm = row.projectManager;
  if (!pm) return null;
  const parts = String(pm.name || '').trim().split(/\s+/);
  return {
    id: pm.id,
    name: pm.name,
    avatar: pm.avatar,
    firstName: pm.firstName || parts[0] || '',
    lastName: pm.lastName || parts.slice(1).join(' ') || '',
    email: pm.email || '',
    username: pm.name || pm.email || '',
  };
}

function ownerTableLabel(pmUser, derived) {
  const n = pmUser?.name?.trim();
  if (n) return n;
  if (pmUser?.email?.trim()) return pmUser.email.trim();
  const lbl = derived?.label;
  if (lbl && lbl !== 'Unassigned') return lbl;
  if (pmUser?.id != null) return `User ${pmUser.id}`;
  return '';
}

/** Company / client name → avatar initials (aligned with owner column UX). */
function clientNameInitials(name) {
  const n = String(name || '').trim();
  if (!n) return '?';
  const parts = n.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return n.slice(0, 2).toUpperCase() || '?';
}

function actorDisplay(actor) {
  if (!actor || typeof actor !== 'object') return 'Unknown user';
  if (actor.username) return actor.username;
  if (actor.email) return actor.email;
  if (actor.id != null) return `User ${actor.id}`;
  return 'Unknown user';
}

function commentTextFromMeta(meta) {
  if (meta == null) return '';
  if (typeof meta === 'string') {
    try {
      const parsed = JSON.parse(meta);
      return typeof parsed?.comment === 'string' ? parsed.comment : '';
    } catch {
      return '';
    }
  }
  if (typeof meta === 'object' && typeof meta.comment === 'string') {
    return meta.comment;
  }
  return '';
}

function formatCommentTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function formatShortDate(iso) {
  if (!iso) return 'No due date';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'No due date';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

/** Overlapping avatar rings — same vocabulary as TaskAssigneesPicker */
const TEAM_STACK_RINGS = [
 'ring-2 ring-line ring-offset-[2px] ring-offset-white',
 'ring-2 ring-line ring-offset-[2px] ring-offset-white',
 'ring-2 ring-line ring-offset-[2px] ring-offset-white',
];

function TeamAvatarStack({ members, maxShown = 4, className }) {
  const list = Array.isArray(members) ? members.filter(Boolean) : [];
  if (list.length === 0) {
    return <span className={clsx('text-xs text-ink-3', className)}>—</span>;
  }
  const shown = list.slice(0, maxShown);
  const overflow = list.length - shown.length;
  const title = list
    .map((m) => m?.name || m?.username || m?.email)
    .filter(Boolean)
    .join(', ');
  return (
    <div className={clsx('flex items-center pt-0.5', className)} title={title}>
      {shown.map((m, i) => {
        const derived = ownerDisplayFromUser(m);
        return (
          <Avatar
            key={m.id ?? `t-${i}`}
            src={m.avatar || undefined}
            alt={derived.label}
            fallback={derived.avatarFallback}
            size="sm"
            className={clsx(
 'relative border-2 border-white bg-ink-3 text-white',
              TEAM_STACK_RINGS[i % TEAM_STACK_RINGS.length],
              i > 0 && '-ml-2'
            )}
            style={{ zIndex: 10 + i }}
          />
        );
      })}
      {overflow > 0 ? (
        <span
          className="-ml-2 inline-flex h-7 min-w-[1.625rem] items-center justify-center rounded-full border-2 border-white bg-canvas-2 px-1 text-[10px] font-bold text-ink ring-2 ring-line ring-offset-2 ring-offset-white"
          style={{ zIndex: 20 + shown.length }}
        >
          +{overflow}
        </span>
      ) : null}
    </div>
  );
}

export default function ProjectsPage() {
  const router = useRouter();
  const { user: authUser } = useAuth();
  const currentUserId = useMemo(() => {
    const u = authUser?.attributes || authUser;
    return u?.id ?? authUser?.id ?? null;
  }, [authUser]);
  const [projects, setProjects] = useState([]);
  const [users, setUsers] = useState([]);
  const [kpiRows, setKpiRows] = useState([]);
  const [kpiTotal, setKpiTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('all');
  const [activeView, setActiveView] = useState('list');
  const [searchQuery, setSearchQuery] = useState('');
  const [appliedFilters, setAppliedFilters] = useState(PROJECT_FILTER_INITIAL);
  // W1: the sidebar's active workspace filters this page
  const { activeId: activeWorkspaceId, active: activeWorkspace, ready: workspaceReady } = useWorkspaces();
  const projectsRequestRef = useRef(0);
  const kpiRequestRef = useRef(0);
  const [draftFilters, setDraftFilters] = useState(PROJECT_FILTER_INITIAL);
  const [filterOpen, setFilterOpen] = useState(false);
  const [deleteModal, setDeleteModal] = useState({ open: false, project: null });
  const [savingId, setSavingId] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalProjects, setTotalProjects] = useState(0);
  const [sortPickerOpen, setSortPickerOpen] = useState(false);
  const [commentComposerMenu, setCommentComposerMenu] = useState(null);
  const [commentDraft, setCommentDraft] = useState('');
  const [commentsByProject, setCommentsByProject] = useState({});
  const [commentCountsByProjectId, setCommentCountsByProjectId] = useState({});
  const [commentLoadingProjectId, setCommentLoadingProjectId] = useState(null);
  const [commentSubmitting, setCommentSubmitting] = useState(false);
  const [commentError, setCommentError] = useState('');
  const [ownerMenuProjectId, setOwnerMenuProjectId] = useState(null);
  const projectOwnerMenuRef = useRef(null);
  const pageSize = 12;

  const {
    columnVisibility,
    columnOrder,
    columnPickerOpen,
    setColumnPickerOpen,
    columnDropIndicator,
    toolbarRef,
    setColumnVisible,
    handleColumnDragStart,
    handleColumnDragEnd,
    handleColumnRowDragOver,
    handleColumnListDragLeave,
    handleColumnDrop,
    resetColumnTablePreferences,
    tableResizeProps,
  } = useTableColumnPreferences({
    visibilityStorageKey: COLUMN_VISIBILITY_STORAGE_KEY,
    orderStorageKey: COLUMN_ORDER_STORAGE_KEY,
    widthsStorageKey: COLUMN_WIDTHS_STORAGE_KEY,
    defaultVisibility: DEFAULT_COLUMN_VISIBILITY,
    reorderableKeys: REORDERABLE_COLUMN_KEYS,
    defaultWidths: DEFAULT_COLUMN_WIDTHS,
    minWidths: MIN_COLUMN_WIDTHS,
  });

  const canShowAddProject = useMemo(() => canWritePM('projects') && canCreateProjectsInPm(), []);

  const filteredProjects = useMemo(() => {
    return projects.filter((project) => {
      if (!project) return false;
      if (appliedFilters.clientQuery) {
        const q = appliedFilters.clientQuery.toLowerCase();
        if (!(project.clientName || '').toLowerCase().includes(q)) return false;
      }
      if (appliedFilters.nameQuery) {
        const q = appliedFilters.nameQuery.toLowerCase();
        if (!(project.name || '').toLowerCase().includes(q)) return false;
      }
      if (appliedFilters.dateRange && !matchesCreatedDateRange(project.createdAt, appliedFilters.dateRange)) {
        return false;
      }
      return true;
    });
  }, [projects, appliedFilters]);

  const {
    sortedData: sortedProjects,
    bindSortableColumns,
    hasActiveSort,
    sortRules,
    columnOptions: sortColumnOptions,
    addSortRule,
    removeSortRule,
    setRuleDirection,
    moveSortRule,
    clearSort,
    maxRules: sortMaxRules,
  } = usePmTableSort({
    entity: 'project',
    storageKey: TABLE_SORT_STORAGE_KEY,
    data: filteredProjects,
  });

  const loadUsers = useCallback(async () => {
    try {
      const raw = await fetchPmAssignableUsers();
      setUsers(raw.map(transformUser).filter(Boolean));
    } catch (error) {
      console.error('Load users error:', error);
      setUsers([]);
    }
  }, []);

  const loadKpiData = useCallback(async () => {
    if (!workspaceReady) return;
    const requestId = ++kpiRequestRef.current;
    try {
      const res = await projectService.getAllProjects({
        page: 1,
        pageSize: 500,
        sort: 'updatedAt:desc',
        workspaceId: activeWorkspaceId,
      });
      if (requestId !== kpiRequestRef.current) return; // a newer request (other workspace) won
      const rows = (res?.data || []).map(transformProject).filter(Boolean);
      setKpiRows(rows);
      setKpiTotal(res?.meta?.pagination?.total ?? rows.length);
    } catch (error) {
      console.error('Load KPI projects error:', error);
      setKpiRows([]);
      setKpiTotal(0);
    }
  }, [activeWorkspaceId, workspaceReady]);

  const loadProjects = useCallback(async () => {
    if (!workspaceReady) return;
    const requestId = ++projectsRequestRef.current;
    try {
      setLoading(true);
      const params = {
        page: 1,
        pageSize: PROJECT_FETCH_PAGE_SIZE,
        sort: 'updatedAt:desc',
        search: searchQuery,
        workspaceId: activeWorkspaceId,
      };
      const status = appliedFilters.status || (activeTab !== 'all' ? activeTab : '');
      if (status) params.status = status;
      if (appliedFilters.ownerId) params.ownerId = appliedFilters.ownerId;
      const res = await projectService.getAllProjects(params);
      if (requestId !== projectsRequestRef.current) return; // a newer request (other workspace) won
      const transformed = (res?.data || []).map(transformProject).filter(Boolean);
      setProjects(transformed);
      setTotalProjects(transformed.length);
    } catch (error) {
      console.error('Load projects error:', error);
      if (requestId !== projectsRequestRef.current) return;
      setProjects([]);
      setTotalProjects(0);
    } finally {
      if (requestId === projectsRequestRef.current) setLoading(false);
    }
  }, [activeTab, activeWorkspaceId, workspaceReady, appliedFilters.ownerId, appliedFilters.status, searchQuery]);

  useEffect(() => {
    loadProjects();
  }, [loadProjects]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  useEffect(() => {
    const ids = projects.map((p) => p?.id).filter(Boolean);
    if (!ids.length) return;
    let cancelled = false;
    (async () => {
      try {
        const counts = await fetchProjectCommentCounts({ projectIds: ids });
        if (!cancelled) setCommentCountsByProjectId((prev) => ({ ...prev, ...(counts || {}) }));
      } catch {
        /* ignore */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [projects]);

  useEffect(() => {
    if (ownerMenuProjectId == null) return;
    const fn = (e) => {
      if (projectOwnerMenuRef.current && !projectOwnerMenuRef.current.contains(e.target)) {
        setOwnerMenuProjectId(null);
      }
    };
    document.addEventListener('mousedown', fn);
    return () => document.removeEventListener('mousedown', fn);
  }, [ownerMenuProjectId]);

  useEffect(() => {
    loadKpiData();
  }, [loadKpiData]);

  useEffect(() => {
    if (!columnPickerOpen && !sortPickerOpen) return;
    const onDocMouseDown = (event) => {
      if (toolbarRef.current && !toolbarRef.current.contains(event.target)) {
        setColumnPickerOpen(false);
        setSortPickerOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocMouseDown);
    return () => document.removeEventListener('mousedown', onDocMouseDown);
  }, [columnPickerOpen, sortPickerOpen]);

  const tabCounts = useMemo(() => {
    const counts = { all: kpiTotal };
    for (const project of kpiRows) {
      counts[project.strapiStatus] = (counts[project.strapiStatus] || 0) + 1;
    }
    return counts;
  }, [kpiRows, kpiTotal]);

  const projectKpis = useMemo(() => {
    const out = { total: kpiTotal, active: 0, inProgress: 0, completed: 0 };
    for (const p of kpiRows) {
      if (p.strapiStatus === 'ACTIVE') out.active += 1;
      if (p.strapiStatus === 'IN_PROGRESS') out.inProgress += 1;
      if (p.strapiStatus === 'COMPLETED') out.completed += 1;
    }
    return out;
  }, [kpiRows, kpiTotal]);

  const tabsWithBadges = STATUS_TABS.map((tab) => ({ ...tab, badge: tabCounts[tab.id] || 0 }));
  const displayTotal = filteredProjects.length;
  const totalPages = Math.max(1, Math.ceil(displayTotal / pageSize));
  const hasActiveFilters = hasActiveListFilters(appliedFilters);

  const openFilterModal = useCallback(() => {
    setDraftFilters(appliedFilters);
    setFilterOpen(true);
  }, [appliedFilters]);

  const applyFilters = useCallback(() => {
    setAppliedFilters(draftFilters);
    setFilterOpen(false);
    setCurrentPage(1);
  }, [draftFilters]);

  const clearAllFilters = useCallback(() => {
    setDraftFilters(PROJECT_FILTER_INITIAL);
    setAppliedFilters(PROJECT_FILTER_INITIAL);
    setFilterOpen(false);
    setCurrentPage(1);
  }, []);
  const pagedProjects = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return sortedProjects.slice(start, start + pageSize);
  }, [currentPage, pageSize, sortedProjects]);

  const updateProjectStatus = useCallback(
    async (project, status) => {
      try {
        setSavingId(project.id);
        await projectService.updateProject(project.id, { status });
        await loadProjects();
        await loadKpiData();
      } catch (error) {
        console.error('Update project status error:', error);
      } finally {
        setSavingId(null);
      }
    },
    [loadProjects, loadKpiData]
  );

  const updateProjectManager = useCallback(
    async (project, userId) => {
      try {
        setSavingId(project.id);
        await projectService.updateProject(project.id, {
          projectManager: userId ? Number(userId) : null,
        });
        await loadProjects();
        await loadKpiData();
      } catch (error) {
        console.error('Update project manager error:', error);
      } finally {
        setSavingId(null);
      }
    },
    [loadProjects, loadKpiData]
  );

  const handleDelete = async () => {
    if (!deleteModal.project) return;
    try {
      setDeleting(true);
      await projectService.deleteProject(deleteModal.project.id);
      setDeleteModal({ open: false, project: null });
      await loadProjects();
      await loadKpiData();
    } catch (error) {
      console.error('Delete project error:', error);
    } finally {
      setDeleting(false);
    }
  };

  const copyProjectLink = useCallback(async (project) => {
    const href = `${window.location.origin}/projects/${project.slug || project.id}`;
    await navigator.clipboard?.writeText(href);
  }, []);

  const openCommentComposer = useCallback(async (projectId, anchor) => {
    setCommentComposerMenu(anchor ? { id: projectId, ...anchor } : { id: projectId });
    setCommentDraft('');
    setCommentError('');
    setCommentLoadingProjectId(projectId);
    try {
      const res = await fetchProjectComments({ projectId, limit: 20 });
      setCommentsByProject((prev) => ({ ...prev, [projectId]: res?.data || [] }));
    } catch (e) {
      setCommentError(e?.message || 'Could not load comments');
      setCommentsByProject((prev) => ({ ...prev, [projectId]: prev[projectId] || [] }));
    } finally {
      setCommentLoadingProjectId(null);
    }
  }, []);

  const closeCommentComposer = useCallback(() => {
    setCommentComposerMenu(null);
    setCommentDraft('');
    setCommentError('');
  }, []);

  const submitProjectComment = useCallback(async () => {
    const projectId = commentComposerMenu?.id;
    const text = commentDraft.trim();
    if (!projectId || !text) return;
    setCommentSubmitting(true);
    setCommentError('');
    try {
      const res = await addProjectComment({ projectId, comment: text });
      const newComment = res?.data;
      if (newComment) {
        setCommentsByProject((prev) => ({
          ...prev,
          [projectId]: [newComment, ...(Array.isArray(prev[projectId]) ? prev[projectId] : [])],
        }));
      }
      setCommentCountsByProjectId((prev) => ({
        ...prev,
        [String(projectId)]: Math.max(
          1,
          (parseInt(prev[String(projectId)] || prev[projectId] || 0, 10) || 0) + 1
        ),
      }));
      setCommentDraft('');
    } catch (e) {
      setCommentError(e?.message || 'Could not post comment');
    } finally {
      setCommentSubmitting(false);
    }
  }, [commentComposerMenu, commentDraft]);

  const taskTableDataColumns = useMemo(
    () => [
      {
        key: 'name',
        label: 'PROJECT NAME',
        defaultWidth: '280px',
        className: 'align-top',
        render: (_, row) => {
          const initial = (row.name || 'P').trim().charAt(0).toUpperCase() || 'P';
          const commentCount = Number(commentCountsByProjectId[String(row.id)] || 0);
          return (
            <div className="flex min-w-0 max-w-full items-start gap-3">
              <Avatar fallback={initial} alt={row.name} size="sm" className="flex-shrink-0 bg-ink-3 text-white" />
              <div className="min-w-0 flex-1">
                <div className="flex items-start gap-2">
                  <button
                    type="button"
                    onClick={() => router.push(`/projects/${row.slug || row.id}`)}
                    className="min-w-0 flex-1 text-left hover:text-accent"
                  >
                    <TableCellTitleSubtitle
                      title={
                        <span className="inline-flex items-center gap-1.5">
                          {row.name}
                          {row.isPrivate && (
                            <Lock className="inline h-3 w-3 text-ink-3 shrink-0" title="Private project" />
                          )}
                        </span>
                      }
                      subtitle={row.description || row.clientName || 'No description'}
                    />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      const r = e.currentTarget.getBoundingClientRect();
                      openCommentComposer(row.id, {
                        top: r.bottom + 8,
                        left: r.left,
                        triggerEl: e.currentTarget,
                      });
                    }}
                    className={`relative mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border transition ${
                      commentCount > 0
                        ? 'border-accent-soft bg-accent-soft text-accent hover:bg-accent-soft'
                        : 'border-transparent text-ink-2 hover:border-line hover:bg-white hover:text-ink-2'
                    } ${commentComposerMenu?.id === row.id ? 'border-line bg-white text-ink-2' : ''} ${
                      commentCount > 0 ? '' : 'opacity-0 group-hover:opacity-100'
                    }`}
                    aria-label={`Comment on ${row.name || 'project'}`}
                    title="Comments"
                  >
                    <MessageSquarePlus className="h-3.5 w-3.5" />
                    {commentCount > 0 ? (
                      <span
                        className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-accent ring-2 ring-white"
                        aria-hidden
                      />
                    ) : null}
                  </button>
                </div>
              </div>
            </div>
          );
        },
      },
      {
        key: 'status',
        visibilityKey: 'status',
        label: 'STATUS',
        render: (_, row) => {
          const canEditRow = canEditProjectInPm(row, currentUserId);
          return (
            <TableCellProjectStatusSelect
              status={row.strapiStatus}
              onStatusChange={(status) => updateProjectStatus(row, status)}
              saving={savingId === row.id}
              canEdit={canEditRow}
            />
          );
        },
      },
      {
        key: 'progress',
        visibilityKey: 'progress',
        label: 'PROGRESS %',
        render: (_, row) => <PMProgress value={row.progress} />,
      },
      {
        key: 'projectManager',
        visibilityKey: 'projectManager',
        label: 'OWNER',
        render: (_, row) => {
          const canEditRow = canEditProjectInPm(row, currentUserId);
          const pmUser = projectManagerUserForRow(row, users);
          const derived = ownerDisplayFromUser(pmUser);
          const label = ownerTableLabel(pmUser, derived);
          const empty = !label;
          const menuOpen = ownerMenuProjectId === row.id;
          return (
            <div
              ref={menuOpen ? projectOwnerMenuRef : undefined}
              className="relative min-w-[180px] max-w-[min(280px,22vw)] py-0.5"
              onClick={(event) => event.stopPropagation()}
            >
              <button
                type="button"
                disabled={savingId === row.id || !canEditRow}
                onClick={() => setOwnerMenuProjectId((id) => (id === row.id ? null : row.id))}
                className="flex w-full min-w-0 items-center gap-2.5 rounded-lg text-left transition hover:bg-canvas disabled:opacity-45"
                title={canEditRow ? label || 'Choose owner' : 'Only admins or this project’s manager can change owner'}
              >
                <Avatar
                  src={pmUser?.avatar || undefined}
                  fallback={empty ? '?' : derived.avatarFallback}
                  alt={label || 'Owner'}
                  size="sm"
                  className={`flex-shrink-0 text-white ${empty ? 'bg-line text-ink-2' : 'bg-ink-3'}`}
                />
                <span
                  className={`min-w-0 flex-1 truncate text-xs font-semibold leading-tight ${
                    empty ? 'text-ink-3' : 'text-ink'
                  }`}
                >
                  {empty ? '—' : label}
                </span>
              </button>
              {menuOpen ? (
                <div
                  className="absolute left-0 top-full z-50 mt-1 max-h-60 w-[min(100%,16rem)] overflow-y-auto rounded-lg border border-line bg-white py-1 shadow-card"
                  role="listbox"
                  aria-label="Project owner"
                >
                  <button
                    type="button"
                    className={`flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-medium ${
                      !row.projectManager?.id ? 'bg-accent-soft text-accent' : 'text-ink-2 hover:bg-canvas'
                    }`}
                    onClick={() => {
                      setOwnerMenuProjectId(null);
                      updateProjectManager(row, '');
                    }}
                  >
                    Unassigned
                  </button>
                  {users.map((u) => {
                    const selected = Number(row.projectManager?.id) === Number(u.id);
                    return (
                      <button
                        key={u.id}
                        type="button"
                        className={`flex w-full items-center gap-2 px-3 py-2 text-left text-xs ${
                          selected ? 'bg-accent-soft font-semibold text-accent' : 'text-ink hover:bg-canvas'
                        }`}
                        onClick={() => {
                          setOwnerMenuProjectId(null);
                          updateProjectManager(row, String(u.id));
                        }}
                      >
                        <span className="min-w-0 flex-1 truncate">{ownerLabel(u)}</span>
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </div>
          );
        },
      },
      {
        key: 'endDate',
        visibilityKey: 'endDate',
        label: 'DUE DATE',
        render: (_, row) => (
          <div
            className={
              isProjectOverdue(row) ? '[&_.font-semibold]:text-rose-ink [&_.text-ink-2]:text-rose-ink/90' : ''
            }
          >
            <TableCellCreated dateString={row.endDate} dateMode="calendar" />
          </div>
        ),
      },
      {
        key: 'startDate',
        visibilityKey: 'startDate',
        label: 'START',
        render: (_, row) => <TableCellCreated dateString={row.startDate} dateMode="calendar" />,
      },
      {
        key: 'tasks',
        visibilityKey: 'tasks',
        label: 'TASKS',
        render: (_, row) => (
          <span className="text-xs font-semibold tabular-nums text-ink">
            {row.completedTasks ?? 0}/{row.totalTasks ?? 0}
          </span>
        ),
      },
      {
        key: 'team',
        visibilityKey: 'team',
        label: 'TEAM',
        render: (_, row) => (
          <div onClick={(event) => event.stopPropagation()}>
            <TeamAvatarStack members={row.teamMembers ?? row.team ?? []} maxShown={4} />
          </div>
        ),
      },
      {
        key: 'client',
        visibilityKey: 'client',
        label: 'CLIENT',
        render: (_, row) => {
          const label = row.clientName?.trim() || '';
          const empty = !label;
          const initials = clientNameInitials(label);
          return (
            <div
              className="flex min-w-0 max-w-[min(220px,24vw)] items-center gap-2.5 py-0.5"
              onClick={(event) => event.stopPropagation()}
            >
              <Avatar
                fallback={empty ? '?' : initials}
                alt={label || 'Client account'}
                size="sm"
                className={`flex-shrink-0 text-white ${empty ? 'bg-line text-ink-2' : 'bg-ink-3'}`}
              />
              <span
                className={`min-w-0 flex-1 truncate text-xs font-semibold leading-tight ${
                  empty ? 'text-ink-3' : 'text-ink'
                }`}
                title={empty ? 'No client linked to this project' : label}
              >
                {empty ? '—' : label}
              </span>
            </div>
          );
        },
      },
      {
        key: 'budget',
        visibilityKey: 'budget',
        label: 'BUDGET',
        render: (_, row) => {
          const b = row.budget;
          if (b == null || b === '') return <span className="text-xs text-ink-2">—</span>;
          const n = Number(b);
          const text = Number.isFinite(n) ? n.toLocaleString('en-IN') : String(b);
          return <span className="text-xs font-semibold tabular-nums text-ink">{text}</span>;
        },
      },
      {
        key: 'description',
        visibilityKey: 'description',
        label: 'DESCRIPTION',
        render: (_, row) => (
          <span className="line-clamp-2 max-w-[200px] text-xs text-ink-2" title={row.description || ''}>
            {row.description?.trim() || '—'}
          </span>
        ),
      },
      {
        key: 'createdAt',
        visibilityKey: 'createdAt',
        label: 'CREATED',
        render: (_, row) => <TableCellCreated dateString={row.createdAt} />,
      },
      {
        key: 'updatedAt',
        visibilityKey: 'updatedAt',
        label: 'UPDATED',
        render: (_, row) => <TableCellCreated dateString={row.updatedAt} />,
      },
      {
        key: 'actions',
        label: 'ACTIONS',
        resizable: false,
        className: 'whitespace-nowrap',
        render: (_, row) => {
          const canMutateProject = canEditProjectInPm(row, currentUserId);
          return (
          <div className="flex min-w-[220px] items-center gap-0.5" onClick={(event) => event.stopPropagation()}>
            <PMRowActions
              wrapperClassName="flex shrink-0 items-center"
              triggerClassName="inline-flex h-9 w-9 items-center justify-center rounded-md p-2 text-sage-ink transition hover:bg-sage"
              items={[
                { label: 'View', icon: Eye, onClick: () => router.push(`/projects/${row.slug || row.id}`) },
                ...(canMutateProject
                  ? [
                      {
                        label: 'Edit',
                        icon: Edit3,
                        onClick: () => router.push(`/projects/${row.slug || row.id}?edit=1`),
                      },
                    ]
                  : []),
                { label: 'Copy link', icon: Copy, onClick: () => copyProjectLink(row) },
                ...(canMutateProject
                  ? [
                      {
                        label: 'Delete',
                        icon: Trash2,
                        danger: true,
                        onClick: () => setDeleteModal({ open: true, project: row }),
                      },
                    ]
                  : []),
              ]}
            />
            {canMutateProject ? (
            <Button
              variant="ghost"
              size="sm"
              className="p-2 text-sage-ink hover:bg-sage"
              title="Edit project"
              onClick={(event) => {
                event.stopPropagation();
                router.push(`/projects/${row.slug || row.id}?edit=1`);
              }}
            >
              <Pencil className="h-4 w-4" />
            </Button>
            ) : null}
            <Button
              variant="ghost"
              size="sm"
              className="p-2 text-accent hover:bg-accent-soft"
              title="Copy link"
              onClick={(event) => {
                event.stopPropagation();
                copyProjectLink(row);
              }}
            >
              <Link2 className="h-4 w-4" />
            </Button>
            {canMutateProject ? (
            <Button
              variant="ghost"
              size="sm"
              className="p-2 text-rose-ink hover:bg-rose-soft"
              title="Delete project"
              onClick={(event) => {
                event.stopPropagation();
                setDeleteModal({ open: true, project: row });
              }}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
            ) : null}
          </div>
          );
        },
      },
    ],
    [
      router,
      users,
      savingId,
      currentUserId,
      updateProjectStatus,
      updateProjectManager,
      copyProjectLink,
      commentCountsByProjectId,
      commentComposerMenu,
      openCommentComposer,
      ownerMenuProjectId,
    ]
  );

  const visibleTableColumns = useMemo(() => {
    const byKey = Object.fromEntries(taskTableDataColumns.map((c) => [c.key, c]));
    const out = [];
    if (byKey.name) out.push(byKey.name);
    for (const key of columnOrder) {
      const col = byKey[key];
      if (!col?.visibilityKey) continue;
      if (!columnVisibility[col.visibilityKey]) continue;
      out.push(col);
    }
    if (byKey.actions) out.push(byKey.actions);
    return activeView === 'list' ? bindSortableColumns(out) : out;
  }, [columnOrder, columnVisibility, taskTableDataColumns, activeView, bindSortableColumns]);

  const projectViewSwitcher = (
    <ViewToggleGroup aria-label="Project layout">
      <ViewToggleButton
        active={activeView === 'list'}
        title="Table"
        onClick={() => setActiveView('list')}
      >
        <Table2 className="h-[18px] w-[18px]" strokeWidth={2} />
      </ViewToggleButton>
      <ViewToggleButton
        active={activeView === 'kanban'}
        title="Kanban"
        onClick={() => setActiveView('kanban')}
      >
        <Kanban className="h-[18px] w-[18px]" strokeWidth={2} />
      </ViewToggleButton>
    </ViewToggleGroup>
  );

  return (
    <div className="space-y-6 p-4 md:p-6">
      <PMPageHeader
        title="Projects"
        subtitle={
          activeWorkspace
            ? `Workspace: ${activeWorkspace.name}`
            : 'Manage delivery work with CRM-style project records'
        }
        breadcrumb={[{ label: 'PM', href: '/' }, { label: 'Projects', href: '/projects' }]}
        showProfile
        showActions
        onAddClick={canShowAddProject ? () => router.push('/projects/add') : undefined}
        onFilterClick={openFilterModal}
        hasActiveFilters={hasActiveFilters}
        onImportClick={() => console.log('Import clicked')}
        onExportClick={() => console.log('Export clicked')}
      />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
        <KPICard
          title="Total Projects"
          value={projectKpis.total}
          subtitle={
            projectKpis.total === 0
              ? 'No projects'
              : `${projectKpis.total} ${projectKpis.total === 1 ? 'project' : 'projects'}`
          }
          icon={FolderOpen}
          colorScheme="orange"
          segments={segmentsFromCounts([projectKpis.active, projectKpis.inProgress, projectKpis.completed])}
        />
        <KPICard
          title="Active"
          value={projectKpis.active}
          subtitle={
            projectKpis.active === 0
              ? 'No projects'
              : `${projectKpis.active} ${projectKpis.active === 1 ? 'project' : 'projects'}`
          }
          icon={ListTodo}
          colorScheme="orange"
          progress={ratioPercent(projectKpis.active, projectKpis.total)}
        />
        <KPICard
          title="In Progress"
          value={projectKpis.inProgress}
          subtitle={
            projectKpis.inProgress === 0
              ? 'No projects'
              : `${projectKpis.inProgress} ${projectKpis.inProgress === 1 ? 'project' : 'projects'}`
          }
          icon={PlayCircle}
          colorScheme="orange"
          progress={ratioPercent(projectKpis.inProgress, projectKpis.total)}
        />
        <KPICard
          title="Completed"
          value={projectKpis.completed}
          subtitle={
            projectKpis.completed === 0
              ? 'No projects'
              : `${projectKpis.completed} ${projectKpis.completed === 1 ? 'project' : 'projects'}`
          }
          icon={CheckCircle}
          colorScheme="orange"
          progress={ratioPercent(projectKpis.completed, projectKpis.total)}
        />
      </div>

      <div className="relative" ref={toolbarRef}>
        <TabsWithActions
          tabs={tabsWithBadges}
          activeTab={activeTab}
          onTabChange={(id) => {
            setActiveTab(id);
            setAppliedFilters((prev) => ({ ...prev, status: '' }));
            setCurrentPage(1);
          }}
          showSearch
          searchQuery={searchQuery}
          onSearchChange={(value) => {
            setSearchQuery(value);
            setCurrentPage(1);
          }}
          searchPlaceholder="Search projects..."
          showAdd={canShowAddProject}
          onAddClick={() => router.push('/projects/add')}
          addTitle="Create Project"
          showFilter
          onFilterClick={openFilterModal}
          filterTitle={hasActiveFilters ? 'Filters active' : 'Filter projects'}
          afterTabs={projectViewSwitcher}
          showColumnVisibility={activeView === 'list'}
          onColumnVisibilityClick={() => {
            setSortPickerOpen(false);
            setColumnPickerOpen((open) => !open);
          }}
          columnVisibilityTitle="Show or hide columns"
          showSort={activeView === 'list'}
          onSortClick={() => {
            setColumnPickerOpen(false);
            setSortPickerOpen((open) => !open);
          }}
          hasActiveSort={hasActiveSort}
          sortTitle="Sort projects (Shift+click headers for multi-sort)"
          variant="glass"
        />
        <PmTableSortDropdown
          open={sortPickerOpen && activeView === 'list'}
          sortRules={sortRules}
          columnOptions={sortColumnOptions}
          onAddRule={addSortRule}
          onRemoveRule={removeSortRule}
          onSetDirection={setRuleDirection}
          onMoveRule={moveSortRule}
          onClear={clearSort}
          maxRules={sortMaxRules}
        />
        <TableColumnPicker
          open={columnPickerOpen && activeView === 'list'}
          description="Project name and actions stay visible. Drag column edges in the table to resize."
          reorderableRows={TOGGLEABLE_COLUMNS}
          columnVisibility={columnVisibility}
          columnOrder={columnOrder}
          columnDropIndicator={columnDropIndicator}
          onSetVisible={setColumnVisible}
          onDragStart={handleColumnDragStart}
          onDragEnd={handleColumnDragEnd}
          onRowDragOver={handleColumnRowDragOver}
          onListDragLeave={handleColumnListDragLeave}
          onDrop={handleColumnDrop}
          onReset={resetColumnTablePreferences}
        />
      </div>

      <TableResultsCount count={displayTotal} />

      {loading ? (
        <div className="overflow-hidden rounded-card bg-white shadow-card">
          <div className="flex flex-col items-center justify-center p-12">
            <LoadingSpinner size="lg" message="Loading projects..." />
          </div>
        </div>
      ) : activeView === 'kanban' ? (
        <div className="overflow-x-auto rounded-xl border border-line bg-canvas/60">
          {displayTotal === 0 ? (
            <TableEmptyBelow
              icon={FolderOpen}
              title="No projects found"
              description={
                searchQuery || activeTab !== 'all' || hasActiveFilters
                  ? 'Try adjusting your filters or search'
                  : 'Create your first project to get started'
              }
              bordered={false}
            />
          ) : (
            <ProjectsKanbanBoard
              projects={sortedProjects}
              router={router}
              currentUserId={currentUserId}
              onStatusChange={updateProjectStatus}
            />
          )}
        </div>
      ) : (
        <div className="overflow-hidden rounded-card bg-white shadow-card">
          <>
            <Table
              columns={visibleTableColumns}
              data={pagedProjects}
              keyField="id"
              variant="modern"
              {...tableResizeProps}
              onRowClick={(row) => router.push(`/projects/${row.slug || row.id}`)}
            />
            {displayTotal === 0 ? (
              <TableEmptyBelow
                icon={FolderOpen}
                title="No projects found"
                description={
                  searchQuery || activeTab !== 'all' || hasActiveFilters
                    ? 'Try adjusting your filters or search'
                    : 'Create your first project to get started'
                }
                action={
                  !searchQuery && activeTab === 'all' && !hasActiveFilters && canShowAddProject ? (
                    <Button variant="primary" onClick={() => router.push('/projects/add')} className="gap-2">
                      <Plus className="mr-2 h-4 w-4" />
                      Create Project
                    </Button>
                  ) : undefined
                }
              />
            ) : null}
            {totalPages > 1 ? (
              <Pagination
                currentPage={currentPage}
                totalPages={totalPages}
                totalItems={displayTotal}
                itemsPerPage={pageSize}
                onPageChange={setCurrentPage}
                className="border-t border-line bg-canvas"
              />
            ) : null}
          </>
        </div>
      )}

      <Modal isOpen={filterOpen} onClose={() => setFilterOpen(false)} title="Filter Projects" size="lg">
        <div className="space-y-5">
          <p className="text-sm text-ink-2">Refine projects by status, owner, client, and dates</p>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Select
              label="Status"
              value={draftFilters.status}
              options={PROJECT_STATUS_OPTIONS}
              onChange={(value) => setDraftFilters((prev) => ({ ...prev, status: value }))}
              placeholder="Any status"
            />
            <Select
              label="Owner"
              value={draftFilters.ownerId}
              options={users.map((user) => ({ value: String(user.id), label: ownerLabel(user) }))}
              onChange={(value) => setDraftFilters((prev) => ({ ...prev, ownerId: value }))}
              placeholder="Any owner"
            />
            <label className="space-y-1.5 md:col-span-2">
              <span className="text-sm font-medium text-ink-2">Client name contains</span>
              <input
                value={draftFilters.clientQuery}
                onChange={(e) => setDraftFilters((prev) => ({ ...prev, clientQuery: e.target.value }))}
                placeholder="Filter by client account…"
                className="w-full rounded-lg border border-line px-3 py-2.5 text-sm placeholder:text-ink-3 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
              />
            </label>
            <label className="space-y-1.5">
              <span className="text-sm font-medium text-ink-2">Created</span>
              <select
                value={draftFilters.dateRange}
                onChange={(e) => setDraftFilters((prev) => ({ ...prev, dateRange: e.target.value }))}
                className="w-full rounded-lg border border-line bg-white px-3 py-2.5 text-sm focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
              >
                <option value="">Any time</option>
                <option value="last7">Last 7 days</option>
                <option value="last30">Last 30 days</option>
                <option value="last90">Last 90 days</option>
                <option value="thisYear">This year</option>
              </select>
            </label>
            <label className="space-y-1.5">
              <span className="text-sm font-medium text-ink-2">Project name contains</span>
              <input
                value={draftFilters.nameQuery}
                onChange={(e) => setDraftFilters((prev) => ({ ...prev, nameQuery: e.target.value }))}
                placeholder="Filter by project title…"
                className="w-full rounded-lg border border-line px-3 py-2.5 text-sm placeholder:text-ink-3 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
              />
            </label>
          </div>
          <div className="flex items-center justify-between border-t border-line pt-4">
            <Button type="button" variant="outline" onClick={clearAllFilters}>
              Clear all
            </Button>
            <div className="flex items-center gap-2">
              <Button type="button" variant="muted" onClick={() => setFilterOpen(false)}>
                Cancel
              </Button>
              <Button type="button" variant="primary" onClick={applyFilters}>
                Apply Filters
              </Button>
            </div>
          </div>
          {hasActiveFilters ? <p className="text-xs text-accent">Active filters are applied.</p> : null}
        </div>
      </Modal>

      <Modal
        isOpen={deleteModal.open}
        onClose={() => setDeleteModal({ open: false, project: null })}
        title="Delete Project"
        size="sm"
      >
        <div className="space-y-5">
          <p className="text-sm text-ink-2">
            Delete <span className="font-semibold text-ink">{deleteModal.project?.name}</span>? This action cannot
            be undone.
          </p>
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setDeleteModal({ open: false, project: null })} disabled={deleting}>
              Cancel
            </Button>
            <Button variant="danger" onClick={handleDelete} disabled={deleting}>
              {deleting ? 'Deleting...' : 'Delete'}
            </Button>
          </div>
        </div>
      </Modal>

      {commentComposerMenu &&
        (() => {
          const projectRow = projects.find((p) => p.id === commentComposerMenu.id);
          if (!projectRow) return null;
          const projectComments = Array.isArray(commentsByProject[projectRow.id])
            ? commentsByProject[projectRow.id]
            : [];
          return (
            <TableRowActionMenuPortal
              open
              anchor={{
                top: commentComposerMenu.top,
                left: commentComposerMenu.left,
                triggerEl: commentComposerMenu.triggerEl,
              }}
              onClose={closeCommentComposer}
              menuClassName="w-[360px] rounded-2xl border border-line bg-white p-0 shadow-card"
              menuWidthPx={360}
            >
              <div className="overflow-hidden rounded-2xl">
                <div className="border-b border-line bg-white px-4 py-3">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-semibold text-ink">Comments</p>
                    <span className="rounded-full bg-accent-soft px-2 py-0.5 text-xs font-medium text-accent">
                      {projectComments.length}
                    </span>
                  </div>
                  <p className="mt-1 truncate text-xs text-ink-2">{projectRow.name || 'Project'}</p>
                </div>

                <div className="max-h-56 overflow-y-auto bg-canvas/50 px-4 py-3">
                  {commentLoadingProjectId === projectRow.id ? (
                    <div className="py-4">
                      <LoadingSpinner size="sm" message="Loading comments..." />
                    </div>
                  ) : projectComments.length > 0 ? (
                    <div className="relative">
                      <div
                        className="pointer-events-none absolute bottom-3 left-3 top-3 w-px bg-accent"
                        aria-hidden
                      />
                      <ul className="relative m-0 list-none space-y-3 p-0 pr-1" role="list">
                        {projectComments.map((cRow) => (
                          <li key={cRow.id} className="relative flex gap-3">
                            <div className="relative z-[1] flex w-6 shrink-0 justify-center pt-0.5">
                              <Avatar
                                size="xs"
                                alt={actorDisplay(cRow.actor)}
                                fallback={actorDisplay(cRow.actor).charAt(0).toUpperCase()}
                                className="shadow-sm ring-2 ring-white"
                              />
                            </div>
                            <div className="min-w-0 flex-1 rounded-xl border border-line bg-white px-3 py-2.5 shadow-sm">
                              <div className="mb-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                <p className="text-xs font-semibold text-ink">{actorDisplay(cRow.actor)}</p>
                                <span className="text-xs text-ink-3">• {formatCommentTime(cRow.createdAt)}</span>
                              </div>
                              <p className="whitespace-pre-wrap break-words text-sm text-ink-2">
                                <ChatMessageText text={commentTextFromMeta(cRow.meta)} />
                              </p>
                            </div>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : (
                    <p className="rounded-lg border border-dashed border-line bg-white px-3 py-3 text-xs text-ink-2">
                      No comments yet. Start the thread.
                    </p>
                  )}
                </div>

                <div className="space-y-2.5 border-t border-line bg-white px-4 py-3">
                  {commentError ? (
                    <p className="rounded-md border border-rose-soft bg-rose-soft px-2 py-1.5 text-xs text-rose-ink">{commentError}</p>
                  ) : null}

                  <Textarea
                    value={commentDraft}
                    onChange={(e) => setCommentDraft(e.target.value)}
                    rows={2}
                    resize="none"
                    autoFocus
                    placeholder="Add a comment..."
                    className="rounded-xl border-accent-soft text-sm text-ink placeholder:text-ink-3 focus:ring-accent/20"
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        e.preventDefault();
                        closeCommentComposer();
                      }
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        submitProjectComment();
                      }
                    }}
                  />
                  <div className="flex items-center justify-between">
                    <p className="text-[11px] text-ink-3">Enter to post, Shift+Enter for new line</p>
                    <div className="flex items-center gap-2">
                      <Button type="button" variant="muted" size="sm" onClick={closeCommentComposer}>
                        Cancel
                      </Button>
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        onClick={submitProjectComment}
                        disabled={!commentDraft.trim() || commentSubmitting}
                        aria-label={`Send comment for ${projectRow.name || 'project'}`}
                        className="inline-flex items-center gap-1.5"
                      >
                        <SendHorizontal className="h-3.5 w-3.5" />
                        <span>{commentSubmitting ? 'Posting...' : 'Post'}</span>
                      </Button>
                    </div>
                  </div>
                </div>
              </div>
            </TableRowActionMenuPortal>
          );
        })()}
    </div>
  );
}
