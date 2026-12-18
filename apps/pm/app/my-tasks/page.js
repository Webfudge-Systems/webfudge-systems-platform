'use client';

export const dynamic = 'force-dynamic';

import { ratioPercent, segmentsFromCounts, dailyCountSeries } from '@webfudge/utils'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@webfudge/auth';
import {
  Avatar,
  IS_SAAS_PLATFORM,
  Button,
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
  ViewToggleGroup,
  ViewToggleButton,
  ownerDisplayFromUser,
  TableCellTaskStatusSelect,
  PM_TASK_STATUS_OPTIONS,
  useTableColumnPreferences,
  TableColumnPicker,
  TableEmptyBelow,
} from '@webfudge/ui';
import {
  CalendarDays,
  CheckSquare,
  ChevronRight,
  ClipboardList,
  Copy,
  Edit3,
  Eye,
  FolderKanban,
  GanttChart,
  Kanban,
  LayoutList,
  Link2,
  ListTodo,
  MessageSquarePlus,
  MoreHorizontal,
  Pencil,
  PlayCircle,
  Plus,
  SendHorizontal,
  Table2,
  Trash2,
  CheckCircle,
  Users,
} from 'lucide-react';
import PMPageHeader from '../../components/PMPageHeader';
import PMRowActions from '../../components/PMRowActions';
import QuickCreateTaskModal from '../../components/QuickCreateTaskModal';
import {
  isTaskOverdue,
  MyTasksKanbanBoard,
  MyTasksListByStatus,
  MyTasksTimelineView,
} from '../../components/MyTasksViews';
import { TaskCalendarView, TaskViewToolbar, TaskWorkloadView } from '../../components/TaskViews';
import useSavedViews from '../../lib/useSavedViews';
import { TaskSubtasksAfterRow, TaskSubtasksToggleButton } from '../../components/TaskSubtasksTableExtras';
import TaskAssigneesPicker from '../../components/TaskAssigneesPicker';
import {
  pmTableSelectFillProps,
  PRIORITY_OPTIONS,
} from '../../components/PMStatusBadge';
import { hasActiveListFilters, matchesDueDateRange } from '@webfudge/utils';
import projectService from '../../lib/api/projectService';
import { fetchPmAssignableUsers } from '../../lib/api/messageService';
import taskService from '../../lib/api/taskService';
import taskCommentService from '../../lib/api/taskCommentService';
import { transformProject, transformTask, transformUser } from '../../lib/api/dataTransformers';
import { usePmTableSort } from '../../hooks/usePmTableSort';
import { TableSortDropdown as PmTableSortDropdown } from '@webfudge/ui';
import {
  buildChildrenByParentId,
  enrichTasksWithProjectManager,
  filterMajorTasks,
  filterMyTasksTableRoots,
  isMajorTask,
  mergeTasksById,
} from '../../lib/taskListUtils';
import {
  canCreateSubtaskOnTask,
  canDeleteTaskInPm,
  canEditTaskInPm,
  getPmOrgRoleKind,
} from '../../lib/pmOrgRoles';

const TABLE_SORT_STORAGE_KEY = 'pm.myTasks.tableSort';
const TABLE_PAGE_SIZE = 12;

const STATUS_TABS = [
  { id: 'MY_TASKS', label: 'My Tasks' },
  { id: 'IN_PROGRESS', label: 'In Progress Tasks' },
  { id: 'OVERDUE', label: 'Overdue Tasks' },
  { id: 'all', label: 'All Tasks' },
];

/** Completed/cancelled tasks stay on All Tasks but are hidden from My Tasks. */
const MY_TASKS_EXCLUDED_STATUSES = new Set(['COMPLETED', 'CANCELLED']);

const COLUMN_VISIBILITY_STORAGE_KEY = 'pm.myTasks.tableColumnVisibility';
const COLUMN_ORDER_STORAGE_KEY = 'pm.myTasks.tableColumnOrder';
const COLUMN_WIDTHS_STORAGE_KEY = 'pm.myTasks.tableColumnWidths';
const TASK_VIEW_STORAGE_KEY = 'pm.myTasks.taskView';

/** Default pixel widths for resizable table columns (keyed by column `key`). */
const DEFAULT_COLUMN_WIDTHS = {
  name: 300,
  project: 168,
  status: 170,
  priority: 140,
  assigner: 140,
  assignees: 130,
  startDate: 120,
  dueDate: 120,
  tags: 140,
  description: 200,
  createdAt: 120,
  updatedAt: 120,
  recurrence: 120,
  actions: 220,
};

/** Enforced minimums when loading saved widths (e.g. after older defaults). */
const MIN_COLUMN_WIDTHS = {
  actions: 220,
};

const TASK_VIEW_MODES = ['list', 'table', 'kanban', 'timeline', 'calendar', 'workload'];

const TASK_FILTER_INITIAL = {
  status: '',
  priority: '',
  projectId: '',
  assigneeId: '',
  assignerId: '',
  dueDateRange: '',
  tagQuery: '',
  nameQuery: '',
};

function taskAssigneeIds(task) {
  const ids = new Set();
  for (const id of task.assigneeUserIds || []) {
    if (id != null) ids.add(String(id));
  }
  for (const assignee of task.assignees || []) {
    if (assignee?.id != null) ids.add(String(assignee.id));
  }
  if (task.assigneeId != null) ids.add(String(task.assigneeId));
  return ids;
}

function taskMatchesTags(task, tagQuery) {
  if (!tagQuery?.trim()) return true;
  const q = tagQuery.trim().toLowerCase();
  const tags = Array.isArray(task.tags) ? task.tags : [];
  return tags.some((tag) => String(tag).toLowerCase().includes(q));
}

function readStoredTaskView() {
  if (typeof window === 'undefined') return 'table';
  try {
    const v = window.localStorage.getItem(TASK_VIEW_STORAGE_KEY);
    if (TASK_VIEW_MODES.includes(v)) return v;
  } catch {
    /* ignore */
  }
  return 'table';
}

/** Optional columns (task name + actions always visible). Extra fields default off until enabled. */
const TOGGLEABLE_COLUMNS = [
  { key: 'project', label: 'Project' },
  { key: 'status', label: 'Status' },
  { key: 'priority', label: 'Priority' },
  { key: 'assigner', label: 'Reporter' },
  { key: 'assignees', label: 'Assignees' },
  { key: 'startDate', label: 'Start date' },
  { key: 'dueDate', label: 'Due date' },
  { key: 'tags', label: 'Tags' },
  { key: 'description', label: 'Description' },
  { key: 'createdAt', label: 'Created' },
  { key: 'updatedAt', label: 'Last updated' },
  { key: 'recurrence', label: 'Repeat' },
];

const DEFAULT_ON_COLUMN_KEYS = new Set([
 'project',
 'status',
 'priority',
 'assigner',
 'assignees',
 'startDate',
 'dueDate',
]);

const REORDERABLE_COLUMN_KEYS = TOGGLEABLE_COLUMNS.map((c) => c.key);

const DEFAULT_COLUMN_VISIBILITY = TOGGLEABLE_COLUMNS.reduce((acc, { key }) => {
  acc[key] = DEFAULT_ON_COLUMN_KEYS.has(key);
  return acc;
}, {});

function assignerStrapiShape(row, users) {
  const u = users.find((x) => Number(x.id) === Number(row.assignerId));
  if (!u) return null;
  const parts = (u.name || '').trim().split(/\s+/);
  return {
    id: u.id,
    name: u.name,
    avatar: u.avatar,
    firstName: u.firstName || parts[0] || '',
    lastName: u.lastName || parts.slice(1).join(' ') || '',
    email: u.email || '',
    username: u.name || u.email || '',
  };
}

/** Clear label for table (no Select): prefer API name, then roster, then fallback. */
function assignerTableLabel(row, assignerUser, derived) {
  const a = row.assignerName && String(row.assignerName).trim();
  if (a) return a;
  if (assignerUser?.name?.trim()) return assignerUser.name.trim();
  if (assignerUser?.email?.trim()) return assignerUser.email.trim();
  const lbl = derived?.label;
  if (lbl && lbl !== 'Unassigned') return lbl;
  if (row.assignerId != null) return `User ${row.assignerId}`;
  return '';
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

export default function MyTasksPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user } = useAuth();
  const openedCreateFromQuery = useRef(false);
  const loadTasksRequestIdRef = useRef(0);
  const [allTasks, setAllTasks] = useState([]);
  const [projects, setProjects] = useState([]);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savingId, setSavingId] = useState(null);
  const [activeTab, setActiveTab] = useState('MY_TASKS');
  const [taskViewMode, setTaskViewMode] = useState(() =>
    typeof window === 'undefined' ? 'table' : readStoredTaskView()
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [appliedFilters, setAppliedFilters] = useState(TASK_FILTER_INITIAL);
  const [draftFilters, setDraftFilters] = useState(TASK_FILTER_INITIAL);
  const [filterOpen, setFilterOpen] = useState(false);
  const [taskModal, setTaskModal] = useState({ open: false, task: null, parentContext: null });
  const [expandedSubtaskParents, setExpandedSubtaskParents] = useState(() => new Set());
  const [deleteModal, setDeleteModal] = useState({ open: false, task: null });
  const [promoteModal, setPromoteModal] = useState({ open: false, task: null });
  const [sortPickerOpen, setSortPickerOpen] = useState(false);
  const [commentComposerMenu, setCommentComposerMenu] = useState(null);
  const [commentDraft, setCommentDraft] = useState('');
  const [commentsByTask, setCommentsByTask] = useState({});
  const [commentCountsByTaskId, setCommentCountsByTaskId] = useState({});
  const [commentLoadingTaskId, setCommentLoadingTaskId] = useState(null);
  const [commentSubmitting, setCommentSubmitting] = useState(false);
  const [commentError, setCommentError] = useState('');
  const [tablePage, setTablePage] = useState(1);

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

  const getUserId = useCallback(() => {
    const u = user?.attributes || user;
    return u?.id || user?.id || null;
  }, [user]);

  const pmOrgRoleKind = useMemo(() => getPmOrgRoleKind(), []);
  const memberScopedTasks = pmOrgRoleKind === 'member';

  const loadTasks = useCallback(async ({ silent = false, mergeWithPrevious = false } = {}) => {
    const requestId = ++loadTasksRequestIdRef.current;
    try {
      if (!silent) setLoading(true);
      const params = { pageSize: 500, sort: 'updatedAt:desc' };
      if (appliedFilters.priority) params.priority = appliedFilters.priority;
      if (appliedFilters.projectId) params.projectId = appliedFilters.projectId;

      const rawList = await taskService.fetchAllTasks(params);
      if (requestId !== loadTasksRequestIdRef.current) return;
      const list = rawList.map(transformTask).filter(Boolean);
      if (mergeWithPrevious) {
        setAllTasks((prev) => mergeTasksById(list, prev));
      } else {
        setAllTasks(list);
      }
    } catch (error) {
      console.error('Load tasks error:', error);
      if (requestId !== loadTasksRequestIdRef.current) return;
      if (!silent) setAllTasks([]);
    } finally {
      if (requestId === loadTasksRequestIdRef.current && !silent) setLoading(false);
    }
  }, [appliedFilters.priority, appliedFilters.projectId]);

  const currentUserId = useMemo(() => {
    const id = getUserId();
    return id == null ? null : String(id);
  }, [getUserId]);

  const isMyTask = useCallback(
    (task) => {
      if (!currentUserId) return false;
      const directAssigneeIds = (task.assigneeUserIds || []).map((id) => String(id));
      if (directAssigneeIds.includes(currentUserId)) return true;
      const assigneeIdsFromObjects = (task.assignees || [])
        .map((assignee) => assignee?.id)
        .filter((id) => id != null)
        .map((id) => String(id));
      return assigneeIdsFromObjects.includes(currentUserId);
    },
    [currentUserId]
  );

  const isActiveMyTask = useCallback(
    (task) => isMyTask(task) && !MY_TASKS_EXCLUDED_STATUSES.has(task.strapiStatus),
    [isMyTask]
  );

  const allTasksEnriched = useMemo(
    () => enrichTasksWithProjectManager(allTasks, projects),
    [allTasks, projects]
  );

  const majorTasks = useMemo(() => filterMajorTasks(allTasksEnriched), [allTasksEnriched]);

  const filteredTasks = useMemo(() => {
    let list = [...allTasksEnriched];
    if (activeTab !== 'all') {
      if (activeTab === 'MY_TASKS') list = list.filter(isActiveMyTask);
      else if (activeTab === 'OVERDUE') list = list.filter(isTaskOverdue);
      else if (activeTab === 'IN_PROGRESS') list = list.filter((task) => task.strapiStatus === 'IN_PROGRESS');
    }
    if (searchQuery) {
      const query = searchQuery.toLowerCase();
      list = list.filter((task) => {
        const assigneeNames = (task.assignees || []).map((a) => a.name).join(' ');
        return [task.name, task.project, task.assigneeName, task.assignerName, assigneeNames, task.description].some(
          (value) => String(value || '').toLowerCase().includes(query)
        );
      });
    }
    list = list.filter((task) => {
      const st = (task.strapiStatus || '').toUpperCase();
      const assigneeIds = taskAssigneeIds(task);
      const assignerId = task.assignerId != null ? String(task.assignerId) : '';
      const projectId = task.projectId != null ? String(task.projectId) : '';
      return (
        (!appliedFilters.status || st === appliedFilters.status) &&
        (!appliedFilters.priority ||
          (task.priority || '').toLowerCase() === appliedFilters.priority.toLowerCase()) &&
        (!appliedFilters.projectId || projectId === appliedFilters.projectId) &&
        (!appliedFilters.assigneeId || assigneeIds.has(appliedFilters.assigneeId)) &&
        (!appliedFilters.assignerId || assignerId === appliedFilters.assignerId) &&
        (!appliedFilters.nameQuery ||
          (task.name || '').toLowerCase().includes(appliedFilters.nameQuery.toLowerCase())) &&
        taskMatchesTags(task, appliedFilters.tagQuery) &&
        (!appliedFilters.dueDateRange ||
          (appliedFilters.dueDateRange === 'overdue'
            ? isTaskOverdue(task)
            : matchesDueDateRange(task.dueDate, appliedFilters.dueDateRange)))
      );
    });
    return list;
  }, [allTasksEnriched, activeTab, searchQuery, isActiveMyTask, appliedFilters]);

  /** My Tasks: assigned subtasks as rows; hide major tasks that have subtasks. Other tabs: major only. */
  const tableRootTasks = useMemo(() => {
    if (activeTab === 'MY_TASKS') return filterMyTasksTableRoots(filteredTasks, allTasksEnriched);
    return filteredTasks.filter((task) => isMajorTask(task, allTasksEnriched));
  }, [filteredTasks, activeTab, allTasksEnriched]);

  const {
    sortedData: sortedTableRootTasks,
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
    entity: 'task',
    storageKey: TABLE_SORT_STORAGE_KEY,
    data: tableRootTasks,
  });

  const totalTableRows = sortedTableRootTasks.length;
  const totalTablePages = Math.max(1, Math.ceil(totalTableRows / TABLE_PAGE_SIZE));
  const paginatedTableTasks = useMemo(() => {
    if (taskViewMode !== 'table') return sortedTableRootTasks;
    const start = (tablePage - 1) * TABLE_PAGE_SIZE;
    return sortedTableRootTasks.slice(start, start + TABLE_PAGE_SIZE);
  }, [sortedTableRootTasks, tablePage, taskViewMode]);

  const childrenByParentId = useMemo(() => {
    const excludeIds =
      activeTab === 'MY_TASKS' ? new Set(filteredTasks.map((t) => t?.id).filter(Boolean)) : undefined;
    return buildChildrenByParentId(allTasksEnriched, { excludeTaskIds: excludeIds });
  }, [allTasksEnriched, activeTab, filteredTasks]);

  const toggleSubtaskExpand = useCallback((taskId) => {
    setExpandedSubtaskParents((prev) => {
      const next = new Set(prev);
      if (next.has(taskId)) next.delete(taskId);
      else next.add(taskId);
      return next;
    });
  }, []);

  useEffect(() => {
    const ids = tableRootTasks.map((t) => t?.id).filter(Boolean);
    if (!ids.length) return;
    let cancelled = false;
    (async () => {
      try {
        const counts = await taskCommentService.fetchTaskCommentCounts({ taskIds: ids });
        if (!cancelled) setCommentCountsByTaskId((prev) => ({ ...prev, ...(counts || {}) }));
      } catch {
        /* ignore */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [tableRootTasks]);

  const taskKpis = useMemo(() => {
    const out = { total: majorTasks.length, todo: 0, inProgress: 0, completed: 0 };
    for (const task of majorTasks) {
      if (task.strapiStatus === 'SCHEDULED') out.todo += 1;
      if (task.strapiStatus === 'IN_PROGRESS') out.inProgress += 1;
      if (task.strapiStatus === 'COMPLETED') out.completed += 1;
    }
    return out;
  }, [majorTasks]);

  const loadLookups = useCallback(async () => {
    try {
      const [projectRes, rawUsers] = await Promise.all([
        projectService.getAllProjects({ pageSize: 200, sort: 'name:asc' }),
        fetchPmAssignableUsers(),
      ]);
      setProjects((projectRes?.data || []).map(transformProject).filter(Boolean));
      setUsers(rawUsers.map(transformUser).filter(Boolean));
    } catch (error) {
      console.error('Load lookups error:', error);
    }
  }, []);

  useEffect(() => {
    loadTasks();
  }, [loadTasks]);

  useEffect(() => {
    setTablePage(1);
  }, [activeTab, searchQuery, appliedFilters, taskViewMode]);

  const hasActiveFilters = useMemo(() => hasActiveListFilters(appliedFilters), [appliedFilters]);

  const openFilterModal = useCallback(() => {
    setDraftFilters(appliedFilters);
    setFilterOpen(true);
  }, [appliedFilters]);

  const applyFilters = useCallback(() => {
    setAppliedFilters(draftFilters);
    setFilterOpen(false);
  }, [draftFilters]);

  const clearAllFilters = useCallback(() => {
    setDraftFilters(TASK_FILTER_INITIAL);
    setAppliedFilters(TASK_FILTER_INITIAL);
    setFilterOpen(false);
  }, []);

  const userFilterOptions = useMemo(
    () =>
      users
        .map((u) => ({ value: String(u.id), label: u.name || u.email || `User ${u.id}` }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    [users]
  );

  useEffect(() => {
    const maxPage = Math.max(1, Math.ceil(sortedTableRootTasks.length / TABLE_PAGE_SIZE));
    setTablePage((prev) => Math.min(prev, maxPage));
  }, [sortedTableRootTasks.length]);

  useEffect(() => {
    loadLookups();
  }, [loadLookups]);

  const persistTaskView = useCallback((mode) => {
    try {
      window.localStorage.setItem(TASK_VIEW_STORAGE_KEY, mode);
    } catch {
      /* ignore */
    }
  }, []);

  // W3: saved views (server-side, per user); the default one opens first.
  const savedViews = useSavedViews('my-tasks');
  const appliedMyTasksDefault = useRef(false);
  useEffect(() => {
    if (!savedViews.loaded || appliedMyTasksDefault.current) return;
    appliedMyTasksDefault.current = true;
    const v = savedViews.defaultView?.config?.view;
    if (v && TASK_VIEW_MODES.includes(v)) setTaskViewMode(v);
  }, [savedViews.loaded, savedViews.defaultView]);

  const handleTaskViewChange = useCallback((mode) => {
    setTaskViewMode(mode);
    persistTaskView(mode);
    if (mode !== 'table') {
      setColumnPickerOpen(false);
      setSortPickerOpen(false);
    }
  }, [persistTaskView]);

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

  useEffect(() => {
    const create = searchParams.get('createTask');
    if (create !== '1' && create !== 'true') {
      openedCreateFromQuery.current = false;
      return;
    }
    if (openedCreateFromQuery.current) return;
    openedCreateFromQuery.current = true;
    setTaskModal({ open: true, task: null, parentContext: null });
    router.replace('/my-tasks', { scroll: false });
  }, [router, searchParams]);

  const tabsWithBadges = useMemo(() => {
    const counts = { all: majorTasks.length, MY_TASKS: 0, IN_PROGRESS: 0, OVERDUE: 0 };
    counts.MY_TASKS = filterMyTasksTableRoots(
      allTasksEnriched.filter(isActiveMyTask),
      allTasksEnriched
    ).length;
    for (const task of majorTasks) {
      if (task.strapiStatus === 'IN_PROGRESS') counts.IN_PROGRESS += 1;
      if (isTaskOverdue(task)) counts.OVERDUE += 1;
    }
    return STATUS_TABS.map((tab) => ({ ...tab, badge: counts[tab.id] || 0 }));
  }, [allTasksEnriched, majorTasks, isActiveMyTask]);

  const updateTask = useCallback(
    async (task, patch) => {
      try {
        setSavingId(task.id);
        await taskService.updateTask(task.id, patch);
        await loadTasks();
      } catch (error) {
        console.error('Update task error:', error);
      } finally {
        setSavingId(null);
      }
    },
    [loadTasks]
  );

  const handleSaveTask = async (payload) => {
    try {
      setSaving(true);
      let savedTask = null;
      if (taskModal.task) {
        const res = await taskService.updateTask(taskModal.task.id, payload);
        savedTask = transformTask(res?.data);
      } else {
        const res = await taskService.createTask(payload);
        savedTask = transformTask(res?.data);
      }
      setTaskModal({ open: false, task: null, parentContext: null });
      if (savedTask?.id) {
        setAllTasks((prev) => mergeTasksById([savedTask], prev));
      }
      await loadTasks({ silent: true, mergeWithPrevious: true });
    } catch (error) {
      console.error('Save task error:', error);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteTask = async () => {
    if (!deleteModal.task || !canDeleteTaskInPm(deleteModal.task, getUserId())) return;
    try {
      setSaving(true);
      await taskService.deleteTask(deleteModal.task.id);
      setDeleteModal({ open: false, task: null });
      await loadTasks();
    } catch (error) {
      console.error('Delete task error:', error);
    } finally {
      setSaving(false);
    }
  };

  const handlePromoteSubtask = async () => {
    const st = promoteModal.task;
    if (!st?.id || memberScopedTasks) return;
    try {
      setSaving(true);
      await taskService.promoteSubtaskToMajorTask(st.id);
      setPromoteModal({ open: false, task: null });
      await loadTasks();
    } catch (error) {
      console.error('Promote subtask error:', error);
    } finally {
      setSaving(false);
    }
  };

  const copyTaskLink = useCallback(async (task) => {
    await navigator.clipboard?.writeText(`${window.location.origin}/tasks/${task.id}`);
  }, []);

  const openCommentComposer = useCallback(async (taskId, anchor) => {
    setCommentComposerMenu(anchor ? { id: taskId, ...anchor } : { id: taskId });
    setCommentDraft('');
    setCommentError('');
    setCommentLoadingTaskId(taskId);
    try {
      const res = await taskCommentService.fetchTaskComments({ taskId, limit: 20 });
      setCommentsByTask((prev) => ({ ...prev, [taskId]: res?.data || [] }));
    } catch (e) {
      setCommentError(e?.message || 'Could not load comments');
      setCommentsByTask((prev) => ({ ...prev, [taskId]: prev[taskId] || [] }));
    } finally {
      setCommentLoadingTaskId(null);
    }
  }, []);

  const closeCommentComposer = useCallback(() => {
    setCommentComposerMenu(null);
    setCommentDraft('');
    setCommentError('');
  }, []);

  const submitTaskComment = useCallback(async () => {
    const taskId = commentComposerMenu?.id;
    const text = commentDraft.trim();
    if (!taskId || !text) return;
    setCommentSubmitting(true);
    setCommentError('');
    try {
      const res = await taskCommentService.addTaskComment({ taskId, comment: text });
      const newComment = res?.data;
      if (newComment) {
        setCommentsByTask((prev) => ({
          ...prev,
          [taskId]: [newComment, ...(Array.isArray(prev[taskId]) ? prev[taskId] : [])],
        }));
      }
      setCommentCountsByTaskId((prev) => ({
        ...prev,
        [String(taskId)]: Math.max(
          1,
          (parseInt(prev[String(taskId)] || prev[taskId] || 0, 10) || 0) + 1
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
        label: 'TASK NAME',
        defaultWidth: '300px',
        className: 'align-top',
        render: (_, row) => {
          const initial = (row.name || 'T').trim().charAt(0).toUpperCase() || 'T';
          const commentCount = Number(commentCountsByTaskId[String(row.id)] || 0);
          return (
            <div className="flex min-w-0 max-w-full items-start gap-3">
              <Avatar fallback={initial} alt={row.name} size="sm" className="flex-shrink-0 bg-ink-3 text-white" />
              <div className="min-w-0 flex-1">
                <div className="flex items-start gap-2">
                  <button
                    type="button"
                    onClick={() => router.push(`/tasks/${row.id}`)}
                    className="min-w-0 flex-1 text-left hover:text-accent"
                  >
                    <TableCellTitleSubtitle
                      title={row.name}
                      subtitle={`${row.description || 'No description'}${row.recurrenceSummary ? ` · ${row.recurrenceSummary}` : ''}`}
                    />
                  </button>
                  <TaskSubtasksToggleButton
                    row={row}
                    expanded={expandedSubtaskParents.has(row.id)}
                    onToggle={toggleSubtaskExpand}
                  />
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
                    aria-label={`Comment on ${row.name || 'task'}`}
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
      key: 'project',
      visibilityKey: 'project',
      label: 'PROJECT',
      className: 'align-middle',
      headerClassName: 'align-middle',
      render: (_, row) =>
        row.project ? (
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              const slugOrId = row.projectSlug || row.projectId;
              if (slugOrId != null && slugOrId !== '') {
                router.push(`/projects/${slugOrId}`);
              }
            }}
            title={`Open project: ${row.project}`}
            className="inline-flex w-full min-w-[140px] max-w-[240px] items-center gap-2 rounded-lg bg-canvas py-1.5 pl-2.5 pr-2 text-left text-xs font-semibold text-accent shadow-sm transition hover:border-accent-soft hover:bg-accent-soft/90"
          >
            <FolderKanban className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden />
            <span className="min-w-0 flex-1 truncate">{row.project}</span>
            {row.projectSlug || row.projectId ? (
              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden />
            ) : null}
          </button>
        ) : (
          <span
            className="inline-flex w-full min-w-[140px] max-w-[240px] items-center gap-2 rounded-lg border border-dashed border-line bg-canvas py-1.5 px-2.5 text-xs font-medium text-ink-2"
            title="No project linked"
          >
            <FolderKanban className="h-3.5 w-3.5 shrink-0 text-ink-3" aria-hidden />
            No project
          </span>
        ),
    },
    {
      key: 'status',
      visibilityKey: 'status',
      label: 'STATUS',
      render: (_, row) => (
        <TableCellTaskStatusSelect
          status={row.strapiStatus}
          onStatusChange={(status) => updateTask(row, { status })}
          saving={savingId === row.id}
          options={PM_TASK_STATUS_OPTIONS}
          fillStyle="pm"
        />
      ),
    },
    {
      key: 'priority',
      visibilityKey: 'priority',
      label: 'PRIORITY',
      render: (_, row) => (
        <div onClick={(event) => event.stopPropagation()}>
          <Select
            value={row.priority}
            options={PRIORITY_OPTIONS}
            onChange={(priority) => updateTask(row, { priority })}
            disabled={savingId === row.id}
            {...pmTableSelectFillProps(row.priority, 'priority')}
            containerClassName="min-w-[130px]"
            placeholder="Priority"
          />
        </div>
      ),
    },
    {
      key: 'assigner',
      visibilityKey: 'assigner',
      label: 'REPORTER',
      render: (_, row) => {
        const assignerUser = row.assigner || assignerStrapiShape(row, users);
        const derived = ownerDisplayFromUser(assignerUser);
        const label = assignerTableLabel(row, assignerUser, derived);
        const empty = !label;
        return (
          <div
            className="flex min-w-[180px] max-w-[min(280px,22vw)] items-center gap-2.5 py-0.5"
            onClick={(event) => event.stopPropagation()}
            title={label || 'No reporter'}
          >
            <Avatar
              src={assignerUser?.avatar || undefined}
              fallback={empty ? '?' : derived.avatarFallback}
              alt={label || 'Reporter'}
              size="sm"
              className={`flex-shrink-0 text-white ${empty ? 'bg-line text-ink-2' : 'bg-ink-3'}`}
            />
            <span className={`min-w-0 flex-1 truncate text-xs font-semibold leading-tight ${empty ? 'text-ink-3' : 'text-ink'}`}>
              {empty ? '—' : label}
            </span>
          </div>
        );
      },
    },
    {
      key: 'assignees',
      visibilityKey: 'assignees',
      label: 'ASSIGNEES',
      render: (_, row) => (
        <div className="min-w-[120px] py-0.5" onClick={(event) => event.stopPropagation()}>
          <TaskAssigneesPicker
            userIds={row.assigneeUserIds || []}
            assignees={row.assignees}
            users={users}
            onChange={(assigneeUserIds) => updateTask(row, { assigneeUserIds })}
            disabled={savingId === row.id}
            compact
          />
        </div>
      ),
    },
    {
      key: 'startDate',
      visibilityKey: 'startDate',
      label: 'START DATE',
      render: (_, row) => <TableCellCreated dateString={row.startDate} dateMode="calendar" />,
    },
    {
      key: 'dueDate',
      visibilityKey: 'dueDate',
      label: 'DUE DATE',
      render: (_, row) => (
        <div className={isTaskOverdue(row) ? '[&_.font-semibold]:text-rose-ink [&_.text-ink-2]:text-rose-ink/90' : ''}>
          <TableCellCreated dateString={row.dueDate} dateMode="calendar" />
        </div>
      ),
    },
    {
      key: 'tags',
      visibilityKey: 'tags',
      label: 'TAGS',
      render: (_, row) => {
        const raw = row.tags;
        const bits = Array.isArray(raw)
          ? raw.map((t) => (typeof t === 'string' ? t : t?.name ?? t?.label ?? '')).filter(Boolean)
          : [];
        const text = bits.length ? bits.join(', ') : '';
        return text ? (
          <span className="line-clamp-2 max-w-[200px] text-xs text-ink-2" title={text}>
            {text}
          </span>
        ) : (
          <span className="text-xs text-ink-3">—</span>
        );
      },
    },
    {
      key: 'description',
      visibilityKey: 'description',
      label: 'DESCRIPTION',
      render: (_, row) => {
        const d = (row.description || '').trim();
        return d ? (
          <span className="line-clamp-2 max-w-[220px] text-xs leading-snug text-ink-2" title={d}>
            {d}
          </span>
        ) : (
          <span className="text-xs text-ink-3">—</span>
        );
      },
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
      key: 'recurrence',
      visibilityKey: 'recurrence',
      label: 'REPEAT',
      render: (_, row) => (
        <span className="line-clamp-2 max-w-[180px] text-xs text-ink-2" title={row.recurrenceSummary || ''}>
          {row.recurrenceSummary?.trim() ? row.recurrenceSummary : '—'}
        </span>
      ),
    },
    {
      key: 'actions',
      label: 'ACTIONS',
      resizable: false,
      defaultWidth: '220px',
      headerClassName: 'whitespace-nowrap',
      className: 'whitespace-nowrap align-middle',
      render: (_, row) => (
        <div className="flex items-center justify-end gap-0.5" onClick={(event) => event.stopPropagation()}>
          <PMRowActions
            wrapperClassName="flex shrink-0 items-center"
            triggerClassName="inline-flex h-9 w-9 items-center justify-center rounded-md p-2 text-sage-ink transition hover:bg-sage"
            items={[
              { label: 'View', icon: Eye, onClick: () => router.push(`/tasks/${row.id}`) },
              ...(canEditTaskInPm(row, getUserId())
                ? [{ label: 'Edit', icon: Edit3, onClick: () => setTaskModal({ open: true, task: row, parentContext: null }) }]
                : []),
              { label: 'Copy link', icon: Copy, onClick: () => copyTaskLink(row) },
              ...(canDeleteTaskInPm(row, getUserId())
                ? [{ label: 'Delete', icon: Trash2, danger: true, onClick: () => setDeleteModal({ open: true, task: row }) }]
                : []),
            ]}
          />
          {canEditTaskInPm(row, getUserId()) ? (
          <Button
            variant="ghost"
            size="sm"
            className="p-2 text-sage-ink hover:bg-sage"
            title="Edit task"
            onClick={(event) => {
              event.stopPropagation();
              setTaskModal({ open: true, task: row, parentContext: null });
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
              copyTaskLink(row);
            }}
          >
            <Link2 className="h-4 w-4" />
          </Button>
          {canDeleteTaskInPm(row, getUserId()) ? (
          <Button
            variant="ghost"
            size="sm"
            className="p-2 text-rose-ink hover:bg-rose-soft"
            title="Delete task"
            onClick={(event) => {
              event.stopPropagation();
              setDeleteModal({ open: true, task: row });
            }}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
          ) : null}
        </div>
      ),
    },
    ],
    [
      router,
      users,
      savingId,
      updateTask,
      copyTaskLink,
      setTaskModal,
      setDeleteModal,
      commentCountsByTaskId,
      commentComposerMenu,
      openCommentComposer,
      expandedSubtaskParents,
      toggleSubtaskExpand,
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
    return taskViewMode === 'table' ? bindSortableColumns(out) : out;
  }, [columnOrder, columnVisibility, taskTableDataColumns, taskViewMode, bindSortableColumns]);

  const taskViewSwitcher = (
    <ViewToggleGroup aria-label="Task layout">
      <ViewToggleButton active={taskViewMode === 'list'} title="List (grouped by status)" onClick={() => handleTaskViewChange('list')}>
        <LayoutList className="h-[18px] w-[18px]" strokeWidth={2} />
      </ViewToggleButton>
      <ViewToggleButton active={taskViewMode === 'table'} title="Table" onClick={() => handleTaskViewChange('table')}>
        <Table2 className="h-[18px] w-[18px]" strokeWidth={2} />
      </ViewToggleButton>
      <ViewToggleButton active={taskViewMode === 'kanban'} title="Kanban" onClick={() => handleTaskViewChange('kanban')}>
        <Kanban className="h-[18px] w-[18px]" strokeWidth={2} />
      </ViewToggleButton>
      <ViewToggleButton active={taskViewMode === 'timeline'} title="Timeline" onClick={() => handleTaskViewChange('timeline')}>
        <GanttChart className="h-[18px] w-[18px]" strokeWidth={2} />
      </ViewToggleButton>
      <ViewToggleButton active={taskViewMode === 'calendar'} title="Calendar" onClick={() => handleTaskViewChange('calendar')}>
        <CalendarDays className="h-[18px] w-[18px]" strokeWidth={2} />
      </ViewToggleButton>
      <ViewToggleButton active={taskViewMode === 'workload'} title="Workload" onClick={() => handleTaskViewChange('workload')}>
        <Users className="h-[18px] w-[18px]" strokeWidth={2} />
      </ViewToggleButton>
    </ViewToggleGroup>
  );
  const myTasksViewSwitcher = (
    <div className="flex flex-wrap items-center gap-2">
      {taskViewSwitcher}
      <TaskViewToolbar
        savedOnly
        view={taskViewMode}
        onViewChange={(mode) => TASK_VIEW_MODES.includes(mode) && handleTaskViewChange(mode)}
        saved={savedViews}
      />
    </div>
  );

  return (
    <div className="space-y-6 p-4 md:p-6">
      <PMPageHeader
        title="My Tasks"
        subtitle="Track and manage project work with CRM-style task records"
        breadcrumb={[{ label: 'PM', href: '/' }, { label: 'My Tasks', href: '/my-tasks' }]}
        showProfile
        showActions
        onAddClick={() => setTaskModal({ open: true, task: null, parentContext: null })}
        onFilterClick={openFilterModal}
        hasActiveFilters={hasActiveFilters}
        onImportClick={() => console.log('Import clicked')}
        onExportClick={() => console.log('Export clicked')}
      />

      {IS_SAAS_PLATFORM && (
        <Link href="/my-tasks/my-day" className="flex items-center justify-between rounded-xl border border-orange-200 bg-orange-50 px-4 py-3 text-sm text-orange-800 hover:bg-orange-100">
          <span><strong>My Day</strong> · your tasks planned around meetings and capacity, plus Ask Work</span>
          <span aria-hidden>→</span>
        </Link>
      )}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
        <KPICard
          title="Total Tasks"
          value={taskKpis.total}
          subtitle={
            taskKpis.total === 0 ? 'No tasks' : `${taskKpis.total} ${taskKpis.total === 1 ? 'task' : 'tasks'}`
          }
          icon={ClipboardList}
          colorScheme="orange"
          segments={segmentsFromCounts([taskKpis.todo, taskKpis.inProgress, taskKpis.completed])}
        />
        <KPICard
          title="To Do"
          value={taskKpis.todo}
          subtitle={taskKpis.todo === 0 ? 'No tasks' : `${taskKpis.todo} ${taskKpis.todo === 1 ? 'task' : 'tasks'}`}
          icon={ListTodo}
          colorScheme="orange"
          progress={ratioPercent(taskKpis.todo, taskKpis.total)}
        />
        <KPICard
          title="In Progress"
          value={taskKpis.inProgress}
          subtitle={
            taskKpis.inProgress === 0 ? 'No tasks' : `${taskKpis.inProgress} ${taskKpis.inProgress === 1 ? 'task' : 'tasks'}`
          }
          icon={PlayCircle}
          colorScheme="orange"
          progress={ratioPercent(taskKpis.inProgress, taskKpis.total)}
        />
        <KPICard
          title="Completed"
          value={taskKpis.completed}
          subtitle={
            taskKpis.completed === 0 ? 'No tasks' : `${taskKpis.completed} ${taskKpis.completed === 1 ? 'task' : 'tasks'}`
          }
          icon={CheckCircle}
          colorScheme="orange"
          progress={ratioPercent(taskKpis.completed, taskKpis.total)}
        />
      </div>

      <div className="relative" ref={toolbarRef}>
        <TabsWithActions
          tabs={tabsWithBadges}
          activeTab={activeTab}
          onTabChange={(id) => {
            setActiveTab(id);
          }}
          afterTabs={myTasksViewSwitcher}
          showSearch
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          searchPlaceholder="Search tasks..."
          showAdd
          onAddClick={() => setTaskModal({ open: true, task: null, parentContext: null })}
          addTitle="Add Task"
          showFilter
          onFilterClick={openFilterModal}
          filterTitle={hasActiveFilters ? 'Filters active' : 'Filter tasks'}
          showColumnVisibility={taskViewMode === 'table'}
          onColumnVisibilityClick={() => {
            setSortPickerOpen(false);
            setColumnPickerOpen((open) => !open);
          }}
          columnVisibilityTitle="Show or hide columns"
          showSort={taskViewMode === 'table'}
          onSortClick={() => {
            setColumnPickerOpen(false);
            setSortPickerOpen((open) => !open);
          }}
          hasActiveSort={hasActiveSort}
          sortTitle="Sort tasks (Shift+click headers for multi-sort)"
          variant="glass"
        />
        <PmTableSortDropdown
          open={sortPickerOpen && taskViewMode === 'table'}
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
          open={columnPickerOpen && taskViewMode === 'table'}
          description="Task name and actions stay visible. Drag column edges in the table to resize."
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

      <div className="text-sm text-ink-2">
        Showing <span className="font-semibold text-ink">{totalTableRows}</span> result
        {totalTableRows !== 1 ? 's' : ''}
        {taskViewMode === 'table' && totalTableRows > TABLE_PAGE_SIZE ? (
          <>
            {' '}
            (page {tablePage} of {totalTablePages})
          </>
        ) : null}
      </div>

      <div className="overflow-x-auto rounded-xl border border-line bg-white shadow-sm">
        {loading ? (
          <div className="flex flex-col items-center justify-center p-12">
            <LoadingSpinner size="lg" message="Loading tasks..." />
          </div>
        ) : taskViewMode === 'table' ? (
          <>
            <Table
              columns={visibleTableColumns}
              data={paginatedTableTasks}
              keyField="id"
              variant="modernEmbedded"
              {...tableResizeProps}
              onRowClick={(row) => router.push(`/tasks/${row.id}`)}
              renderAfterRow={(row) => (
                <TaskSubtasksAfterRow
                  row={row}
                  expanded={expandedSubtaskParents.has(row.id)}
                  colSpan={visibleTableColumns.length}
                  users={users}
                  savingId={savingId}
                  childrenByParentId={childrenByParentId}
                  onUpdateTask={updateTask}
                  onOpenTask={(subtask) => router.push(`/tasks/${subtask.id}`)}
                  onEditTask={(subtask) => setTaskModal({ open: true, task: subtask, parentContext: null })}
                  onCopyTaskLink={copyTaskLink}
                  onDeleteTask={(subtask) => setDeleteModal({ open: true, task: subtask })}
                  onPromoteSubtask={(subtask) => setPromoteModal({ open: true, task: subtask })}
                  currentUserId={getUserId()}
                  memberScopedTasks={memberScopedTasks}
                  canAddSubtaskOnTask={(r) => canCreateSubtaskOnTask(r, getUserId())}
                  onAddSubtask={(r) =>
                    setTaskModal({
                      open: true,
                      task: null,
                      parentContext: {
                        id: r.id,
                        name: r.name,
                        projectId: r.projectId,
                      },
                    })
                  }
                />
              )}
            />
            {tableRootTasks.length === 0 && (
              <TableEmptyBelow
                icon={CheckSquare}
                title="No tasks found"
                description={
                  searchQuery || activeTab !== 'all'
                    ? 'Try adjusting your filters'
                    : 'Create your first task to get started'
                }
                action={
                  !searchQuery && activeTab === 'all' ? (
                    <Button variant="primary" onClick={() => setTaskModal({ open: true, task: null, parentContext: null })} className="gap-2">
                      <Plus className="mr-2 h-4 w-4" />
                      Create Task
                    </Button>
                  ) : undefined
                }
              />
            )}
            {totalTablePages > 1 ? (
              <Pagination
                currentPage={tablePage}
                totalPages={totalTablePages}
                totalItems={totalTableRows}
                itemsPerPage={TABLE_PAGE_SIZE}
                onPageChange={setTablePage}
                className="border-t border-line bg-canvas"
              />
            ) : null}
          </>
        ) : taskViewMode === 'list' ? (
          <MyTasksListByStatus
            tasks={tableRootTasks}
            router={router}
            updateTask={updateTask}
            savingId={savingId}
          />
        ) : taskViewMode === 'kanban' ? (
          tableRootTasks.length === 0 ? (
            <TableEmptyBelow
              icon={CheckSquare}
              title="No tasks found"
              description={
                searchQuery || activeTab !== 'all' ? 'Try adjusting your filters' : 'Create your first task to get started'
              }
              bordered={false}
            />
          ) : (
            <MyTasksKanbanBoard
              tasks={tableRootTasks}
              router={router}
              updateTask={updateTask}
              activeTab={activeTab}
            />
          )
        ) : taskViewMode === 'calendar' ? (
          <TaskCalendarView tasks={tableRootTasks} />
        ) : taskViewMode === 'workload' ? (
          <TaskWorkloadView tasks={tableRootTasks} />
        ) : (
          <MyTasksTimelineView tasks={tableRootTasks} router={router} />
        )}
      </div>

      <Modal isOpen={filterOpen} onClose={() => setFilterOpen(false)} title="Filter Tasks" size="lg">
        <div className="space-y-5">
          <p className="text-sm text-ink-2">Refine tasks by status, people, schedule, and tags</p>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Select
              label="Status"
              value={draftFilters.status}
              options={PM_TASK_STATUS_OPTIONS.filter((opt) => opt.value !== 'OVERDUE')}
              onChange={(status) => setDraftFilters((prev) => ({ ...prev, status }))}
              placeholder="Any status"
            />
            <Select
              label="Priority"
              value={draftFilters.priority}
              options={PRIORITY_OPTIONS}
              onChange={(priority) => setDraftFilters((prev) => ({ ...prev, priority }))}
              placeholder="Any priority"
            />
            <Select
              label="Project"
              value={draftFilters.projectId}
              options={projects.map((project) => ({ value: String(project.id), label: project.name }))}
              onChange={(projectId) => setDraftFilters((prev) => ({ ...prev, projectId }))}
              placeholder="Any project"
            />
            <Select
              label="Assignee"
              value={draftFilters.assigneeId}
              options={userFilterOptions}
              onChange={(assigneeId) => setDraftFilters((prev) => ({ ...prev, assigneeId }))}
              placeholder="Anyone"
            />
            <Select
              label="Reporter"
              value={draftFilters.assignerId}
              options={userFilterOptions}
              onChange={(assignerId) => setDraftFilters((prev) => ({ ...prev, assignerId }))}
              placeholder="Anyone"
            />
            <Select
              label="Due date"
              value={draftFilters.dueDateRange}
              options={[
                { value: 'overdue', label: 'Overdue (before today)' },
                { value: 'today', label: 'Due today' },
                { value: 'week', label: 'Due within 7 days' },
                { value: 'next30', label: 'Due within 30 days' },
                { value: 'noDate', label: 'No due date' },
              ]}
              onChange={(dueDateRange) => setDraftFilters((prev) => ({ ...prev, dueDateRange }))}
              placeholder="Any time"
            />
            <label className="space-y-1.5 md:col-span-2">
              <span className="text-sm font-medium text-ink-2">Tags contain</span>
              <input
                value={draftFilters.tagQuery}
                onChange={(e) => setDraftFilters((prev) => ({ ...prev, tagQuery: e.target.value }))}
                placeholder="Filter by tag…"
                className="w-full rounded-lg border border-line px-3 py-2.5 text-sm placeholder:text-ink-3 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
              />
            </label>
            <label className="space-y-1.5 md:col-span-2">
              <span className="text-sm font-medium text-ink-2">Task name contains</span>
              <input
                value={draftFilters.nameQuery}
                onChange={(e) => setDraftFilters((prev) => ({ ...prev, nameQuery: e.target.value }))}
                placeholder="Filter by title…"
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

      <QuickCreateTaskModal
        isOpen={taskModal.open}
        onClose={() => setTaskModal({ open: false, task: null, parentContext: null })}
        onSubmit={handleSaveTask}
        task={taskModal.task}
        parentContext={taskModal.parentContext}
        projects={projects}
        users={users}
        defaultAssignerId={getUserId() ? String(getUserId()) : ''}
        defaultStatus={activeTab === 'IN_PROGRESS' ? 'IN_PROGRESS' : 'SCHEDULED'}
        assigneePickerScopedToProject
        requiresAssignmentApproval={memberScopedTasks}
        saving={saving}
      />

      <Modal isOpen={deleteModal.open} onClose={() => setDeleteModal({ open: false, task: null })} title="Delete Task" size="sm">
        <div className="space-y-5">
          <p className="text-sm text-ink-2">
            Delete <span className="font-semibold text-ink">{deleteModal.task?.name}</span>? This action cannot be undone.
          </p>
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setDeleteModal({ open: false, task: null })} disabled={saving}>
              Cancel
            </Button>
            <Button variant="danger" onClick={handleDeleteTask} disabled={saving}>
              {saving ? 'Deleting...' : 'Delete'}
            </Button>
          </div>
        </div>
      </Modal>

      {!memberScopedTasks ? (
        <Modal
          isOpen={promoteModal.open}
          onClose={() => setPromoteModal({ open: false, task: null })}
          title="Make major task"
          size="sm"
        >
          <div className="space-y-5">
            <p className="text-sm text-ink-2">
              Convert{' '}
              <span className="font-semibold text-ink">{promoteModal.task?.name || 'this subtask'}</span>{' '}
              into a standalone major task? It will no longer appear under its parent.
            </p>
            <div className="flex justify-end gap-3">
              <Button variant="outline" onClick={() => setPromoteModal({ open: false, task: null })} disabled={saving}>
                Cancel
              </Button>
              <Button onClick={handlePromoteSubtask} disabled={saving}>
                {saving ? 'Converting...' : 'Make major task'}
              </Button>
            </div>
          </div>
        </Modal>
      ) : null}

      {commentComposerMenu &&
        (() => {
          const taskRow =
            filteredTasks.find((t) => t.id === commentComposerMenu.id) ||
            allTasks.find((t) => t.id === commentComposerMenu.id);
          if (!taskRow) return null;
          const taskComments = Array.isArray(commentsByTask[taskRow.id]) ? commentsByTask[taskRow.id] : [];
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
                      {taskComments.length}
                    </span>
                  </div>
                  <p className="mt-1 truncate text-xs text-ink-2">{taskRow.name || 'Task'}</p>
                </div>

                <div className="max-h-56 overflow-y-auto bg-canvas/50 px-4 py-3">
                  {commentLoadingTaskId === taskRow.id ? (
                    <div className="py-4">
                      <LoadingSpinner size="sm" message="Loading comments..." />
                    </div>
                  ) : taskComments.length > 0 ? (
                    <div className="relative">
                      <div
                        className="pointer-events-none absolute bottom-3 left-3 top-3 w-px bg-accent"
                        aria-hidden
                      />
                      <ul className="relative m-0 list-none space-y-3 p-0 pr-1" role="list">
                        {taskComments.map((row) => (
                          <li key={row.id} className="relative flex gap-3">
                            <div className="relative z-[1] flex w-6 shrink-0 justify-center pt-0.5">
                              <Avatar
                                size="xs"
                                alt={actorDisplay(row.actor)}
                                fallback={actorDisplay(row.actor).charAt(0).toUpperCase()}
                                className="shadow-sm ring-2 ring-white"
                              />
                            </div>
                            <div className="min-w-0 flex-1 rounded-xl border border-line bg-white px-3 py-2.5 shadow-sm">
                              <div className="mb-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                <p className="text-xs font-semibold text-ink">{actorDisplay(row.actor)}</p>
                                <span className="text-xs text-ink-3">• {formatCommentTime(row.createdAt)}</span>
                              </div>
                              <p className="whitespace-pre-wrap break-words text-sm text-ink-2">
                                <ChatMessageText text={commentTextFromMeta(row.meta)} />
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
                        submitTaskComment();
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
                        onClick={submitTaskComment}
                        disabled={!commentDraft.trim() || commentSubmitting}
                        aria-label={`Send comment for ${taskRow.name || 'task'}`}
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
