'use client'

import { useEffect, useRef, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import Link from 'next/link'
import {
  AlertTriangle,
  Bell,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Image,
  LogOut,
  Search,
  Upload,
  User,
} from 'lucide-react'
import {
  useAuth,
  resolveUserDisplayName,
  resolveUserInitials,
  resolveUserRole,
} from '@webfudge/auth'
import { Avatar, Card } from '../index'
import { WorkspaceBackButton } from '../WorkspaceBackButton'
import { ListSkeleton, Skeleton } from '../../feedback'

export function WorkspaceHeader({
  title,
  subtitle,
  breadcrumb = [],
  hideContext = false,
  hideBreadcrumb = false,
  showSearch = false,
  showActions = false,
  showProfile = true,
  searchPlaceholder,
  onSearchChange,
  onAddClick,
  onFilterClick,
  onImportClick,
  onExportClick,
  onShareImageClick,
  actions,
  children,
  hasActiveFilters = false,
  notificationService,
  renderGlobalSearchModal,
  searchInputClassName,
  actionButtonClassName,
  notificationDropdownClassName,
  profileDropdownClassName,
  showBack = false,
  onBack,
  backLabel = 'Back',
  titleClassName,
  onProfileClick,
  headerExtras,
}) {
  const pathname = usePathname()
  const router = useRouter()
  const { user, logout, currentOrg } = useAuth()
  const [showProfileDropdown, setShowProfileDropdown] = useState(false)
  const [showNotificationDropdown, setShowNotificationDropdown] = useState(false)
  const [showGlobalSearch, setShowGlobalSearch] = useState(false)
  const [searchInputValue, setSearchInputValue] = useState('')
  const [notifications, setNotifications] = useState([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [loadingNotifications, setLoadingNotifications] = useState(false)
  const notificationDropdownRef = useRef(null)
  const profileCloseTimerRef = useRef(null)

  const getCurrentUserId = () => {
    if (!user) return null
    const userData = user.attributes || user
    return userData.id || user.id || userData.documentId || user.documentId || null
  }

  useEffect(() => {
    if (!notificationService) return undefined
    const loadNotifications = async () => {
      const userId = getCurrentUserId()
      if (!userId) return
      try {
        const list = await notificationService.getNotifications(userId)
        const transformed = list.map((n) => notificationService.transformNotification(n))
        setNotifications(transformed)
        setUnreadCount(transformed.filter((n) => !n.isRead).length)
      } catch (error) {
        console.error('Error loading notifications:', error)
      } finally {
        setLoadingNotifications(false)
      }
    }
    // Only the first load shows an outline; the 30s refresh swaps the list quietly.
    if (getCurrentUserId()) setLoadingNotifications(true)
    void loadNotifications()
    const pollInterval = setInterval(loadNotifications, 30000)
    return () => clearInterval(pollInterval)
  }, [user, notificationService])

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (
        notificationDropdownRef.current &&
        !notificationDropdownRef.current.contains(event.target)
      ) {
        setShowNotificationDropdown(false)
      }
    }
    if (showNotificationDropdown) {
      document.addEventListener('mousedown', handleClickOutside)
      return () => document.removeEventListener('mousedown', handleClickOutside)
    }
    return undefined
  }, [showNotificationDropdown])

  const openProfileDropdown = () => {
    if (profileCloseTimerRef.current) {
      clearTimeout(profileCloseTimerRef.current)
      profileCloseTimerRef.current = null
    }
    setShowProfileDropdown(true)
  }

  const scheduleCloseProfileDropdown = () => {
    if (profileCloseTimerRef.current) clearTimeout(profileCloseTimerRef.current)
    profileCloseTimerRef.current = setTimeout(() => {
      setShowProfileDropdown(false)
      profileCloseTimerRef.current = null
    }, 150)
  }

  useEffect(() => {
    return () => {
      if (profileCloseTimerRef.current) clearTimeout(profileCloseTimerRef.current)
    }
  }, [])

  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k' && showSearch) {
        e.preventDefault()
        setShowGlobalSearch(true)
      }
      if (e.key === 'Escape' && showGlobalSearch) setShowGlobalSearch(false)
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [showSearch, showGlobalSearch])

  const handleNotificationClick = async (notification) => {
    if (!notification?.id) return
    if (!notification.isRead) {
      await handleMarkAsRead(notification.id)
    }
    if (notification.href) {
      setShowNotificationDropdown(false)
      router.push(notification.href)
    }
  }

  const handleMarkAsRead = async (notificationId) => {
    if (!notificationService) return
    try {
      await notificationService.markAsRead(notificationId)
      setNotifications((prev) =>
        prev.map((n) => (n.id === notificationId ? { ...n, isRead: true } : n))
      )
      setUnreadCount((prev) => Math.max(0, prev - 1))
    } catch (error) {
      console.error('Error marking notification as read:', error)
    }
  }

  const handleMarkAllAsRead = async () => {
    if (!notificationService) return
    const userId = getCurrentUserId()
    if (!userId) return
    try {
      await notificationService.markAllAsRead(userId)
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })))
      setUnreadCount(0)
    } catch (error) {
      console.error('Error marking all as read:', error)
    }
  }

  const breadcrumbItems = hideBreadcrumb
    ? []
    : breadcrumb.length > 0
      ? breadcrumb.map((item) => {
          if (typeof item === 'string') {
            const segments = pathname.split('/').filter(Boolean)
            const itemIndex = breadcrumb.findIndex((b) => b === item)
            if (itemIndex >= 0 && itemIndex < segments.length) {
              const href = '/' + segments.slice(0, itemIndex + 1).join('/')
              return { label: item, href }
            }
            return { label: item, href: '#' }
          }
          const label = typeof item.label === 'string' ? item.label : 'Page'
          return { label, href: item.href || '#' }
        })
      : pathname
          .split('/')
          .filter(Boolean)
          .map((segment, index, array) => ({
            href: '/' + array.slice(0, index + 1).join('/'),
            label: segment.charAt(0).toUpperCase() + segment.slice(1).replace(/-/g, ' '),
          }))

  const resolvedActionClass =
    actionButtonClassName ||
    'p-2.5 bg-white rounded-full text-ink-2 hover:text-ink hover:bg-canvas-2 transition-colors duration-200'

  const resolvedSearchClass =
    searchInputClassName ||
    'w-64 pl-10 pr-4 py-2.5 bg-white border border-line rounded-full text-sm focus:outline-none focus:ring-2 focus:ring-accent/25 focus:border-accent/60 transition-colors duration-200 placeholder:text-ink-3 text-ink'

  const hasDefaultActionButtons = !!(onImportClick || onExportClick || onShareImageClick)
  const activeRole =
    currentOrg?.role ||
    currentOrg?.roleName ||
    currentOrg?.roleCode ||
    resolveUserRole(user) ||
    'User'
  const activeOrgName = currentOrg?.name || 'Active workspace'
  const activeRoleLabel = String(activeRole)
    .replace(/[-_]/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
  const profileEmail = (user?.attributes || user)?.email || user?.email || ''
  const premiumAvatarClass =
    'bg-accent-soft text-accent font-semibold'
  const profileMenuItemClass =
    'w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium text-brand-foreground transition-colors hover:bg-brand-hover'
  const profileMenuIconClass = 'h-[18px] w-[18px] shrink-0 text-brand-text-light stroke-[2.2]'
  const handleBack = onBack ?? (() => router.back())

  // Quiet context line (today's date and the active workspace) for pages with no breadcrumb row.
  const contextLine = [
    new Date().toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' }),
    currentOrg?.name,
  ]
    .filter(Boolean)
    .join(' · ')

  // Record pages pass a "Loading…" title until the record arrives; show its outline instead of the word.
  const titleLoading = typeof title === 'string' && /^loading(…|\.\.\.)?$/i.test(title.trim())

  return (
    <Card data-stage-skip variant="ghost" className={`relative z-[40] -mx-4 -mt-4 mb-4 !rounded-none !border-b !border-line !bg-white !px-4 !py-3 md:-mx-6 md:-mt-6 md:!px-6 md:flex md:min-h-[6.75rem] md:flex-col md:justify-center`}>
      {/* One fixed minimum height so the top bar does not jump between Dashboard, lists and forms. */}
      <div className="flex items-center justify-between">
        <div className="flex-1">
          {showBack || breadcrumbItems.length > 0 ? (
            <div className="mb-1 flex items-center gap-1.5 text-xs text-ink-3">
              {showBack ? (
                <button
                  type="button"
                  onClick={handleBack}
                  aria-label={backLabel}
                  title={backLabel}
                  className="mr-0.5 grid h-6 w-6 place-items-center rounded-full border border-line bg-white text-ink-2 transition-colors hover:border-ink-3 hover:text-ink"
                >
                  <ChevronLeft className="h-3.5 w-3.5" aria-hidden />
                </button>
              ) : null}
              {breadcrumbItems.map((item, index) => (
                <div key={index} className="flex items-center gap-1.5">
                  {index === breadcrumbItems.length - 1 ? (
                    <span className="font-medium text-ink-2">{String(item.label || '')}</span>
                  ) : (
                    <Link href={item.href || '#'} className="transition-colors hover:text-ink">
                      {String(item.label || '')}
                    </Link>
                  )}
                  {index < breadcrumbItems.length - 1 && <ChevronRight className="h-3 w-3" aria-hidden />}
                </div>
              ))}
            </div>
          ) : !hideContext ? (
            <p className="mb-1 max-w-[18rem] truncate whitespace-nowrap text-xs text-ink-3" suppressHydrationWarning>
              {contextLine}
            </p>
          ) : null}
          <h1
            className={
              titleClassName ||
              'whitespace-nowrap text-xl sm:text-[28px] font-semibold text-ink mb-0.5 tracking-[-0.02em] leading-snug'
            }
          >
            {titleLoading ? (
              <Skeleton className="my-1.5 h-6 w-48 rounded-ctl" />
            ) : (
              <span key={typeof title === 'string' ? title : 'title'} className="fudge-fade inline-block">{title}</span>
            )}
          </h1>
          {subtitle && !titleLoading ? <p className="fudge-fade text-sm leading-relaxed text-ink-2">{subtitle}</p> : null}
        </div>

        {(children || showSearch || (showActions && hasDefaultActionButtons) || actions) && (
          <div className="flex shrink-0 items-center gap-4 ml-4">
            {showSearch && (
              <div className="relative hidden md:block">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-ink-3" />
                <input
                  type="text"
                  placeholder={searchPlaceholder || 'Search... (⌘K)'}
                  value={searchInputValue}
                  onChange={(e) => {
                    const value = e.target.value
                    setSearchInputValue(value)
                    if (onSearchChange) onSearchChange(value)
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !onSearchChange) {
                      e.preventDefault()
                      setShowGlobalSearch(true)
                    }
                  }}
                  className={`${resolvedSearchClass} pr-14`}
                />
                <kbd className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 rounded-md border border-line bg-canvas px-1.5 py-0.5 font-sans text-[10px] font-medium text-ink-3">⌘K</kbd>
              </div>
            )}

            {children ||
              (showActions && hasDefaultActionButtons && (
                <div className="flex items-center gap-2">
                  {onImportClick && (
                    <button
                      onClick={onImportClick}
                      className={`${resolvedActionClass} flex items-center gap-2 whitespace-nowrap`}
                    >
                      <Upload className="w-5 h-5 text-brand-text-light" />
                      <span className="text-sm font-semibold text-brand-text-light">Import</span>
                    </button>
                  )}
                  {onExportClick && (
                    <button
                      onClick={onExportClick}
                      className={`${resolvedActionClass} flex items-center gap-2 whitespace-nowrap`}
                    >
                      <Download className="w-5 h-5 text-brand-text-light" />
                      <span className="text-sm font-bold text-brand-text-light">Export</span>
                    </button>
                  )}
                  {onShareImageClick && (
                    <button
                      onClick={onShareImageClick}
                      className={resolvedActionClass}
                      title="Share Image"
                    >
                      <Image className="w-5 h-5 text-brand-text-light" />
                    </button>
                  )}
                </div>
              ))}

            {actions &&
              (Array.isArray(actions) ? (
                actions.map((action, index) => (
                  <button
                    key={index}
                    onClick={action.onClick}
                    className={`${resolvedActionClass} ${action.className || ''}`}
                  >
                    {action.icon ? <action.icon className="w-5 h-5 text-brand-text-light" /> : null}
                  </button>
                ))
              ) : (
                <div className="flex items-center gap-2">{actions}</div>
              ))}
          </div>
        )}

        {showProfile && (
          <div className="flex min-w-0 items-center gap-3 ml-4">
            {headerExtras}
            <div className="relative shrink-0" ref={notificationDropdownRef}>
              <button
                onClick={() => setShowNotificationDropdown(!showNotificationDropdown)}
                className="group relative p-2.5 rounded-full bg-white hover:bg-canvas-2 transition-colors duration-200"
                title="Notifications"
              >
                <Bell className="h-5 w-5 origin-top text-brand-text-light transition-transform duration-200 group-hover:rotate-12" />
                {unreadCount > 0 ? (
                  <span key={unreadCount} className="fudge-pop absolute top-1.5 right-1.5 min-w-[1.25rem] h-5 px-1 bg-accent text-white text-[10px] font-semibold rounded-full flex items-center justify-center">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                ) : null}
                {notifications.some((n) => !n.isRead && n.isUrgent) ? (
                  <span
                    className="absolute top-1 right-1 h-2.5 w-2.5 rounded-full bg-accent border border-white"
                    aria-hidden
                  />
                ) : null}
              </button>
              {showNotificationDropdown && (
                <>
                  <div
                    className="fixed inset-0 z-[99998]"
                    onClick={() => setShowNotificationDropdown(false)}
                  />
                  <div
                    className={`fudge-pop origin-top-right fixed right-6 top-20 w-96 bg-white rounded-card shadow-[0_16px_48px_rgba(21,20,15,0.14)] z-[99999] max-h-[600px] flex flex-col ${notificationDropdownClassName || ''}`}
                  >
                    <div className="p-4 border-b border-line flex items-center justify-between">
                      <h3 className="font-semibold text-brand-foreground">Notifications</h3>
                      {unreadCount > 0 ? (
                        <button
                          onClick={handleMarkAllAsRead}
                          className="text-xs text-brand-primary hover:text-brand-primary/80 flex items-center gap-1"
                        >
                          <CheckCheck className="w-3 h-3" />
                          Mark all as read
                        </button>
                      ) : null}
                    </div>
                    <div className="flex-1 overflow-y-auto">
                      {loadingNotifications ? (
                        <ListSkeleton avatar={false} label="Loading notifications" className="p-4" />
                      ) : notifications.length === 0 ? (
                        <div className="p-8 text-center text-brand-text-light">
                          <Bell className="w-12 h-12 mx-auto mb-2 opacity-50" />
                          <p className="text-sm">No notifications</p>
                        </div>
                      ) : (
                        <div className="divide-y divide-line">
                          {notifications.map((notification) => (
                            <button
                              key={notification.id}
                              onClick={() => handleNotificationClick(notification)}
                              className={`w-full text-left p-4 hover:bg-brand-hover transition-colors ${
                                notification.isUrgent && !notification.isRead
                                  ? 'bg-sand-soft/70'
                                  : !notification.isRead
                                    ? 'bg-canvas/70'
                                    : ''
                              }`}
                            >
                              <div className="flex items-start gap-3">
                                {notification.isUrgent ? (
                                  <AlertTriangle className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
                                ) : (
                                  <div
                                    className={`w-2 h-2 rounded-full mt-2 flex-shrink-0 ${!notification.isRead ? 'bg-accent' : 'bg-transparent'}`}
                                  />
                                )}
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-center gap-2">
                                    <p
                                      className={`text-sm font-medium ${!notification.isRead ? 'text-brand-foreground' : 'text-brand-text-light'}`}
                                    >
                                      {notification.title}
                                    </p>
                                    {notification.isUrgent && !notification.isRead ? (
                                      <span className="text-[10px] font-medium text-sand-ink bg-sand-soft px-1.5 py-0.5 rounded-full">
                                        Urgent
                                      </span>
                                    ) : null}
                                  </div>
                                  <p className="text-xs text-brand-text-light mt-1 line-clamp-2">
                                    {notification.message}
                                  </p>
                                  <p className="text-xs text-brand-text-light mt-2">
                                    {notification.timeAgo}
                                  </p>
                                </div>
                                {!notification.isRead ? (
                                  <Check className="w-4 h-4 text-accent flex-shrink-0 mt-1" />
                                ) : null}
                              </div>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* When the row is full, the name and email give way first; the avatar and the actions stay whole. */}
            <div className="relative min-w-0">
              <div
                className="relative min-w-0"
                onMouseEnter={openProfileDropdown}
                onMouseLeave={scheduleCloseProfileDropdown}
              >
                <button className="flex w-full min-w-[5rem] items-center gap-3 p-1.5 pr-3 rounded-full bg-white hover:bg-canvas-2 transition-colors duration-200">
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar
                      fallback={resolveUserInitials(user)}
                      alt={resolveUserDisplayName(user)}
                      size="md"
                      className={`shrink-0 ${premiumAvatarClass}`}
                    />
                    <div className="hidden min-w-0 text-left lg:block">
                      <p className="truncate text-sm font-semibold text-brand-foreground">
                        {resolveUserDisplayName(user)}
                      </p>
                      <p className="max-w-[11rem] truncate text-xs text-brand-text-light">
                        {profileEmail}
                      </p>
                    </div>
                  </div>
                  <ChevronDown
                    className={`w-4 h-4 shrink-0 text-brand-text-light transition-transform ${showProfileDropdown ? 'rotate-180' : ''}`}
                  />
                </button>
                {showProfileDropdown && (
                  <>
                    <div
                      className="fixed inset-0 z-[99998]"
                      onClick={() => setShowProfileDropdown(false)}
                    />
                    <div
                      className={`fudge-pop origin-top-right fixed right-6 top-20 w-80 bg-white rounded-card shadow-[0_16px_48px_rgba(21,20,15,0.14)] z-[99999] ${profileDropdownClassName || ''}`}
                    >
                      <div className="p-4">
                        <div className="flex items-center gap-3">
                          <Avatar
                            fallback={resolveUserInitials(user)}
                            alt={resolveUserDisplayName(user)}
                            size="xl"
                            className={premiumAvatarClass}
                          />
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-brand-foreground">
                              {resolveUserDisplayName(user)}
                            </p>
                            <p className="truncate text-xs text-brand-text-light">{profileEmail}</p>
                            <p
                              className="mt-2 truncate text-xs font-medium text-accent"
                              title={`${activeRoleLabel} • ${activeOrgName}`}
                            >
                              {activeRoleLabel} • {activeOrgName}
                            </p>
                            <p className="mt-1 text-[11px] text-brand-text-light">
                              Account access synced from workspace role
                            </p>
                          </div>
                        </div>
                      </div>
                      <div className="mx-4 border-t border-line" />
                      <div className="p-2">
                        <p className="px-3 pb-1 pt-1 text-[11px] font-semibold uppercase tracking-wide text-brand-text-light">
                          Account Actions
                        </p>
                        <button
                          className={profileMenuItemClass}
                          onClick={() => {
                            setShowProfileDropdown(false)
                            if (onProfileClick) onProfileClick()
                            else router.push('/profile')
                          }}
                        >
                          <User className={profileMenuIconClass} />
                          <span>View Profile</span>
                        </button>
                      </div>
                      <div className="mx-4 border-t border-line" />
                      <div className="p-2">
                        <p className="px-3 pb-1 pt-1 text-[11px] font-semibold uppercase tracking-wide text-brand-text-light">
                          Danger Zone
                        </p>
                        <button
                          onClick={logout}
                          className="w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium text-rose-ink transition-colors hover:bg-rose-soft"
                        >
                          <LogOut className="h-[18px] w-[18px] shrink-0 stroke-[2.2]" />
                          <span>Sign Out</span>
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {showSearch && renderGlobalSearchModal
        ? renderGlobalSearchModal({
            isOpen: showGlobalSearch,
            onClose: () => setShowGlobalSearch(false),
            initialQuery: searchInputValue,
          })
        : null}
    </Card>
  )
}

export default WorkspaceHeader
