'use client'

import Link from 'next/link'
import { clsx } from 'clsx'
import { useSlidingPill } from '../../hooks/useMotion'
import { SlidingPill } from '../SegmentedControl/SlidingPill'
import { Search, Plus, List, LayoutGrid, CalendarDays, Eye, Filter, ListChecks, ArrowUpDown, RefreshCw } from 'lucide-react'

/**
 * Advanced Tabs component with integrated actions, search, and view toggles
 * Perfect for CRM-style list/board views with filtering and actions
 *
 * Variants:
 * - glass | modern | default — toolbar + tabs (list pages)
 * - pill — white pill-shaped track, evenly spaced tabs; active = solid orange pill, inactive = text only (detail pages)
 */
export function TabsWithActions({
  tabs = [],
  activeTab,
  onTabChange,

  // Search props
  showSearch = false,
  searchQuery = '',
  onSearchChange,
  searchPlaceholder = 'Search...',

  // Actions props
  showAdd = false,
  onAddClick,
  /** When set, renders the add control as a Next.js Link (preferred for app navigation). */
  addHref,
  addTitle = 'Add New',

  showFilter = false,
  onFilterClick,
  filterTitle = 'Filter',

  showBulkEdit = false,
  onBulkEditClick,
  bulkEditActive = false,
  bulkEditTitle = 'Bulk edit',

  /** Round icon button that reloads the list; spins while `refreshing`. */
  showRefresh = false,
  onRefreshClick,
  refreshing = false,
  refreshTitle = 'Refresh',

  showColumnVisibility = false,
  onColumnVisibilityClick,
  columnVisibilityTitle = 'Column Visibility',

  showSort = false,
  onSortClick,
  sortTitle = 'Sort',
  hasActiveSort = false,

  // View toggle props
  showViewToggle = false,
  activeView = 'list',
  onViewChange,
  viewOptions = ['list', 'board'],
  listViewTitle = 'List view',
  boardViewTitle = 'Board view',
  calendarViewTitle = 'Calendar view',

  /** Rendered immediately after the tab buttons (e.g. list/table/kanban icons), still left of search/actions */
  afterTabs = null,

  /** When false, only the action toolbar (search, add, filter, etc.) is rendered — no tab buttons. */
  showTabs = true,

  // Styling
  className,
  variant = 'glass',
  /** `stretch` — track grows, tabs share width (list toolbars). `hug` — track fits tabs with even inner padding (header sub-nav). */
  pillTrack = 'stretch',
  ...props
}) {
  const handleTabClick = (tabId) => {
    if (onTabChange) {
      onTabChange(tabId)
    }
  }

  const hasRightPanel =
    showSearch ||
    (showAdd && (addHref || onAddClick)) ||
    (showFilter && onFilterClick) ||
    (showBulkEdit && onBulkEditClick) ||
    (showColumnVisibility && onColumnVisibilityClick) ||
    (showRefresh && onRefreshClick) ||
    (showSort && onSortClick) ||
    showViewToggle

  const hasAfterTabs = Boolean(afterTabs)

  const isPill = variant === 'pill'
  const pill = useSlidingPill(`${activeTab}|${tabs.length}`, showTabs && tabs.some((t) => (t.id || t.key) === activeTab))
  const pillHug = isPill && pillTrack === 'hug'

  const containerClasses = {
    glass:
      'flex items-center justify-between gap-3 bg-white rounded-card shadow-card p-3',
    modern:
      'flex items-center justify-between gap-3 bg-white rounded-card shadow-card p-3',
    default: 'flex items-center justify-between gap-3 bg-transparent border-b border-line pb-3',
  }

  /** Light pill track — same as CRM/PM detail pages (white bar, orange active tab). */
  const lightPillTrackShell =
    'flex min-h-[48px] items-center gap-1 overflow-x-auto rounded-full bg-white px-1.5 py-1.5 shadow-card [scrollbar-width:none] [&::-webkit-scrollbar]:hidden'
  const lightPillTrackStretchClass = `${lightPillTrackShell} min-w-0 flex-1`
  const lightPillTrackHugClass = `${lightPillTrackShell} w-fit max-w-full shrink-0`

  const pillTabButtonClass = (tabId, { flexGrow = false } = {}) => {
    const active = activeTab === tabId
    return clsx(
      flexGrow
        ? 'flex min-w-[5rem] flex-1 basis-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3 py-2.5 text-sm transition-colors duration-200'
        : 'flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-4 py-2.5 text-sm transition-colors duration-200',
      active
        ? clsx('relative font-medium text-white', !pill.ready && 'bg-ink')
        : 'relative bg-transparent font-normal text-ink-2 hover:bg-canvas hover:text-ink'
    )
  }

  const pillBadgeClass = (tabId) =>
    clsx(
      'rounded-full px-2 py-0.5 text-xs font-medium transition-all duration-200',
      activeTab === tabId
        ? 'bg-white/20 text-white'
        : 'bg-canvas-2 text-ink-2'
    )

  const tabButtonClass = (tabId) => {
    const active = activeTab === tabId
    if (isPill) {
      return pillTabButtonClass(tabId, { flexGrow: !pillHug })
    }
    return clsx(
      'flex items-center whitespace-nowrap rounded-pill px-4 py-2.5 text-sm font-medium transition-colors duration-200',
      active
        ? clsx('relative text-white', !pill.ready && 'bg-ink')
        : clsx('relative text-ink-2 hover:text-ink', variant === 'default' ? 'bg-white' : 'bg-transparent')
    )
  }

  const badgeClass = (tabId) => {
    const active = activeTab === tabId
    if (isPill) {
      return pillBadgeClass(tabId)
    }
    return clsx(
      'ml-2 rounded-full px-2 py-0.5 text-xs font-medium transition-all duration-300',
      active ? 'bg-white/20 text-white' : 'bg-canvas-2 text-ink-2'
    )
  }

  const tabButtons = tabs.map((tab) => {
    const tabId = tab.id || tab.key
    return (
      <button
        key={tabId}
        type="button"
        data-active={activeTab === tabId}
        onClick={() => handleTabClick(tabId)}
        className={tabButtonClass(tabId)}
      >
        <span>{tab.label}</span>
        {tab.badge !== undefined && tab.badge !== null && tab.badge !== '' && (
          <span className={badgeClass(tabId)}>{tab.badge}</span>
        )}
      </button>
    )
  })

  const pillTrackClass = pillHug ? lightPillTrackHugClass : lightPillTrackStretchClass

  const tabScrollArea = (
    <div
      ref={pill.trackRef}
      className={clsx(
        'relative',
        isPill
          ? pillTrackClass
          : 'flex min-w-0 flex-1 items-center gap-2 overflow-x-auto'
      )}
    >
      <SlidingPill pill={pill} className="bg-ink" />
      {tabButtons}
    </div>
  )

  const tabRow = hasAfterTabs ? (
    <div className="flex min-w-0 flex-1 items-center gap-2 md:gap-3">
      {tabScrollArea}
      <div className="flex shrink-0 items-center border-l border-line pl-2.5 md:pl-3.5">
        {afterTabs}
      </div>
    </div>
  ) : (
    tabScrollArea
  )

  const rightPanel = (
    <div className="flex flex-shrink-0 items-center gap-2">
      {showSearch && (
        <div className="hidden lg:flex items-center">
          <div className="relative w-full sm:w-auto">
            <Search
              className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 transform text-ink-3"
            />
            <input
              type="text"
              placeholder={searchPlaceholder}
              value={searchQuery}
              onChange={(e) => onSearchChange?.(e.target.value)}
              className={
                'w-64 rounded-pill border border-line bg-white py-2.5 pl-10 pr-4 text-sm text-ink transition-colors duration-200 placeholder:text-ink-3 focus:border-accent/60 focus:outline-none focus:ring-2 focus:ring-accent/25'
              }
            />
          </div>
        </div>
      )}

      {showAdd && (addHref || onAddClick) && (
        addHref ? (
          <Link
            href={addHref}
            className={
              'flex h-10 w-10 items-center justify-center rounded-full bg-white text-accent transition-colors duration-200 hover:bg-accent-soft'
            }
            title={addTitle}
            aria-label={addTitle}
          >
            <Plus className="h-5 w-5" />
          </Link>
        ) : (
          <button
            type="button"
            onClick={onAddClick}
            className={
              'flex h-10 w-10 items-center justify-center rounded-full bg-white text-accent transition-colors duration-200 hover:bg-accent-soft'
            }
            title={addTitle}
            aria-label={addTitle}
          >
            <Plus className="h-5 w-5" />
          </button>
        )
      )}

      {showViewToggle && (
        <>
          {viewOptions.includes('list') && (
            <button
              onClick={() => onViewChange?.('list')}
              className={clsx(
                'flex h-10 w-10 items-center justify-center rounded-full transition-colors duration-200',
                activeView === 'list'
                  ? 'bg-ink text-white'
                  : 'bg-white text-ink-2 hover:text-ink hover:bg-canvas-2'
              )}
              title={listViewTitle}
            >
              <List className="h-5 w-5" />
            </button>
          )}
          {viewOptions.includes('board') && (
            <button
              onClick={() => onViewChange?.('board')}
              className={clsx(
                'flex h-10 w-10 items-center justify-center rounded-full transition-colors duration-200',
                activeView === 'board'
                  ? 'bg-ink text-white'
                  : 'bg-white text-ink-2 hover:text-ink hover:bg-canvas-2'
              )}
              title={boardViewTitle}
            >
              <LayoutGrid className="h-5 w-5" />
            </button>
          )}
          {viewOptions.includes('calendar') && (
            <button
              onClick={() => onViewChange?.('calendar')}
              className={clsx(
                'flex h-10 w-10 items-center justify-center rounded-full transition-colors duration-200',
                activeView === 'calendar'
                  ? 'bg-ink text-white'
                  : 'bg-white text-ink-2 hover:text-ink hover:bg-canvas-2'
              )}
              title={calendarViewTitle}
            >
              <CalendarDays className="h-5 w-5" />
            </button>
          )}
        </>
      )}

      {showFilter && onFilterClick && (
        <button
          onClick={onFilterClick}
          className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-ink-2 transition-colors duration-200 hover:text-ink hover:bg-canvas-2"
          title={filterTitle}
        >
          <Filter className="h-5 w-5" />
        </button>
      )}

      {showBulkEdit && onBulkEditClick && (
        <button
          type="button"
          onClick={onBulkEditClick}
          className={clsx(
            'flex items-center gap-2 whitespace-nowrap rounded-pill px-3.5 py-2 text-sm font-medium transition-colors duration-200',
            bulkEditActive
              ? 'bg-ink text-white'
              : 'bg-white text-ink-2 hover:text-ink hover:bg-canvas-2'
          )}
          title={bulkEditTitle}
        >
          <ListChecks className="h-4 w-4 flex-shrink-0" />
          <span className="hidden lg:inline">{bulkEditTitle}</span>
        </button>
      )}

      {showRefresh && onRefreshClick && (
        <button
          type="button"
          onClick={onRefreshClick}
          disabled={refreshing}
          className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-ink-2 transition-colors duration-200 hover:text-ink hover:bg-canvas-2 disabled:opacity-60"
          title={refreshTitle}
          aria-label={refreshTitle}
        >
          <RefreshCw className={clsx('h-5 w-5', refreshing && 'animate-spin')} />
        </button>
      )}

      {showColumnVisibility && onColumnVisibilityClick && (
        <button
          onClick={onColumnVisibilityClick}
          className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-ink-2 transition-colors duration-200 hover:text-ink hover:bg-canvas-2"
          title={columnVisibilityTitle}
        >
          <Eye className="h-5 w-5" />
        </button>
      )}

      {showSort && onSortClick && (
        <button
          type="button"
          onClick={onSortClick}
          className={clsx(
            'flex h-10 w-10 items-center justify-center rounded-full transition-colors duration-200',
            hasActiveSort
              ? 'bg-ink text-white hover:bg-ink/90'
              : 'bg-white text-ink-2 hover:text-ink hover:bg-canvas-2'
          )}
          title={sortTitle}
          aria-pressed={hasActiveSort}
        >
          <ArrowUpDown className="h-5 w-5" />
        </button>
      )}
    </div>
  )

  const showTabNav = showTabs && tabs.length > 0
  const toolbarOnly = !showTabs && hasRightPanel && !isPill

  if (isPill) {
    return (
      <div
        className={clsx(
          'flex items-center gap-3',
          pillHug ? 'w-fit max-w-full' : 'w-full',
          !pillHug && hasRightPanel && 'justify-between',
          className
        )}
        {...props}
      >
        {showTabNav ? tabRow : null}
        {hasRightPanel ? rightPanel : null}
      </div>
    )
  }

  return (
    <div
      className={clsx(
        containerClasses[variant] || containerClasses.glass,
        toolbarOnly && 'ml-auto w-fit max-w-full',
        className
      )}
      {...props}
    >
      {showTabNav ? tabRow : null}
      {rightPanel}
    </div>
  )
}

export default TabsWithActions
