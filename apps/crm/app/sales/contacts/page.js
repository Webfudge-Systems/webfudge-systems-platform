'use client';

import { ratioPercent, segmentsFromCounts, dailyCountSeries } from '@webfudge/utils'
import { useState, useEffect, useMemo, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import {
  Plus,
  Mail,
  Phone,
  Building2,
  Users,
  MoreHorizontal,
  Video,
  ClipboardList,
  Link2,
  Pencil,
  Trash2,
} from 'lucide-react';
import {
  Button,
  Table,
  Pagination,
  Avatar,
  LoadingSpinner,
  TabsWithActions,
  KPICard,
  TableCellCreated,
  TableCellDateOnly,
  TableCellOwner,
  TableCellStatusPill,
  TableCellRole,
  TableRowActionMenuPortal,
  Modal,
  useTableColumnPreferences,
  TableColumnPicker,
  TableResultsCount,
  TableEmptyBelow,
  PlanLimitNotice,
} from '@webfudge/ui';
import CRMPageHeader from '../../../components/CRMPageHeader';
import SavedViewsMenu, { useSavedViews, useApplyDefaultView } from '../../../components/SavedViewsMenu';
import { TableSortDropdown as CrmTableSortDropdown } from '@webfudge/ui';
import { useCrmTableSort } from '../../../hooks/useCrmTableSort';
import contactService from '../../../lib/api/contactService';
import strapiClient from '../../../lib/strapiClient';
import { canEditCRMRecord, canManageCRM } from '../../../lib/rbac';

function contactDisplayName(contact) {
  if (!contact) return 'Unnamed';
  if (contact.firstName && contact.lastName) return `${contact.firstName} ${contact.lastName}`;
  if (contact.name) return contact.name;
  return contact.email || 'Unnamed';
}

function contactInitials(contact) {
  const fn = contact?.firstName?.trim();
  const ln = contact?.lastName?.trim();
  if (fn && ln) return `${fn[0]}${ln[0]}`.toUpperCase();
  const name = contactDisplayName(contact);
  if (name && name.length >= 2) return name.slice(0, 2).toUpperCase();
  return (name?.[0] || contact?.email?.[0] || 'C').toUpperCase();
}

function companyLabel(contact) {
  return (
    contact.companyName ||
    contact.company ||
    contact.leadCompany?.companyName ||
    contact.leadCompany?.name ||
    null
  );
}

function humanizeField(value) {
  if (value == null || value === '') return '';
  return String(value)
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function tableTextCell(value) {
  const display = value != null && value !== '' ? String(value) : null;
  return (
    <span
      className="inline-block max-w-[200px] truncate whitespace-nowrap text-sm text-ink-2"
      title={display || ''}
    >
      {display || '—'}
    </span>
  );
}

function truncateText(text, max = 100) {
  if (text == null || text === '') return '—';
  const s = String(text).replace(/\s+/g, ' ').trim();
  if (s.length <= max) return s;
  return `${s.slice(0, max)}…`;
}

const COLUMN_VISIBILITY_STORAGE_KEY = 'crm.contacts.tableColumnVisibility';
const COLUMN_ORDER_STORAGE_KEY = 'crm.contacts.tableColumnOrder';
const COLUMN_WIDTHS_STORAGE_KEY = 'crm.contacts.tableColumnWidths';
const TABLE_SORT_STORAGE_KEY = 'crm.contacts.tableSort';

const TOGGLEABLE_COLUMNS = [
  { key: 'contactInfo', label: 'Contact info' },
  { key: 'role', label: 'Role' },
  { key: 'owner', label: 'Owner' },
  { key: 'createdAt', label: 'Created' },
  { key: 'status', label: 'Status' },
  { key: 'updatedAt', label: 'Updated' },
  { key: 'department', label: 'Department' },
  { key: 'jobTitle', label: 'Job title' },
  { key: 'source', label: 'Source' },
  { key: 'preferredContactMethod', label: 'Preferred contact method' },
  { key: 'companyName', label: 'Company name (text)' },
  { key: 'city', label: 'City' },
  { key: 'state', label: 'State' },
  { key: 'country', label: 'Country' },
  { key: 'zipCode', label: 'ZIP / postal' },
  { key: 'linkedIn', label: 'LinkedIn' },
  { key: 'twitter', label: 'Twitter / X' },
  { key: 'notes', label: 'Notes' },
];

const REORDERABLE_COLUMN_KEYS = TOGGLEABLE_COLUMNS.map((c) => c.key);

const DEFAULT_ON_KEYS = new Set([
 'contactInfo',
 'role',
 'owner',
 'createdAt',
 'status',
]);

const DEFAULT_COLUMN_VISIBILITY = TOGGLEABLE_COLUMNS.reduce((acc, { key }) => {
  acc[key] = DEFAULT_ON_KEYS.has(key);
  return acc;
}, {});

const DEFAULT_COLUMN_WIDTHS = {
  contact: 260,
  company: 220,
  contactInfo: 260,
  role: 150,
  owner: 190,
  createdAt: 140,
  status: 150,
  updatedAt: 140,
  department: 160,
  jobTitle: 180,
  source: 140,
  preferredContactMethod: 180,
  companyName: 200,
  city: 140,
  state: 140,
  country: 140,
  zipCode: 130,
  linkedIn: 150,
  twitter: 150,
  notes: 240,
  actions: 180,
};

const MIN_COLUMN_WIDTHS = {
  contact: 220,
  company: 180,
  contactInfo: 220,
  owner: 160,
  actions: 160,
};

export default function ContactsPage() {
  const initialFilters = useMemo(
    () => ({
      status: '',
      source: '',
      preferredContactMethod: '',
      assignedToId: '',
      companyQuery: '',
      hasEmail: '',
      hasPhone: '',
      dateRange: '',
    }),
    []
  );
  const router = useRouter();
  const [contacts, setContacts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [deletingId, setDeletingId] = useState(null);
  const [deleteContactId, setDeleteContactId] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [activeTab, setActiveTab] = useState('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [totalItems, setTotalItems] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [contactStats, setContactStats] = useState({
    all: 0,
    withEmail: 0,
    withPhone: 0,
    withCompany: 0,
  });
  const [filterFacets, setFilterFacets] = useState({
    sources: [],
    preferredContactMethods: [],
  });
  const [orgUsers, setOrgUsers] = useState([]);
  const [sortOpen, setSortOpen] = useState(false);
  /** More-options menu; portal anchor so dropdown is not clipped by table overflow */
  const [actionMenu, setActionMenu] = useState(null);
  const [showFilterModal, setShowFilterModal] = useState(false);
  const [appliedFilters, setAppliedFilters] = useState(initialFilters);
  const [draftFilters, setDraftFilters] = useState(initialFilters);
  const itemsPerPage = 15;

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
    applyColumnPreferences,
    columnWidths,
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

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchQuery), 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await strapiClient.getOrganizationUsers();
        if (!cancelled) setOrgUsers(Array.isArray(res?.data) ? res.data : []);
      } catch {
        if (!cancelled) setOrgUsers([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!columnPickerOpen && !sortOpen) return;
    const onDocMouseDown = (e) => {
      if (toolbarRef.current && !toolbarRef.current.contains(e.target)) {
        setColumnPickerOpen(false);
        setSortOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocMouseDown);
    return () => document.removeEventListener('mousedown', onDocMouseDown);
  }, [columnPickerOpen, sortOpen]);

  const fetchStats = useCallback(async () => {
    try {
      const stats = await contactService.getStats();
      setContactStats({
        all: stats.total ?? 0,
        withEmail: stats.withEmail ?? 0,
        withPhone: stats.withPhone ?? 0,
        withCompany: stats.withCompany ?? 0,
      });
      setFilterFacets(stats.facets || { sources: [], preferredContactMethods: [] });
    } catch (err) {
      console.error('Error fetching contact stats:', err);
    }
  }, []);

  const {
    sortRules,
    columnOptions: sortColumnOptions,
    hasActiveSort,
    addSortRule,
    removeSortRule,
    setRuleDirection,
    moveSortRule,
    clearSort,
    bindSortableColumns,
    setSortRules,
  } = useCrmTableSort({ entity: 'contact', storageKey: TABLE_SORT_STORAGE_KEY, data: contacts });

  const sortApiParam = useMemo(() => {
    if (!sortRules?.length) return 'createdAt:desc';
    const rule = sortRules[0];
    return `${rule.key}:${rule.direction}`;
  }, [sortRules]);

  const fetchContacts = useCallback(async () => {
    try {
      setLoading(true);
      const params = contactService.buildListParams({
        page: currentPage,
        pageSize: itemsPerPage,
        activeTab,
        searchQuery: debouncedSearch,
        appliedFilters,
        sort: sortApiParam,
      });
      const res = await contactService.getAll(params);
      setContacts(Array.isArray(res.data) ? res.data : []);
      const pag = res?.meta?.pagination;
      setTotalItems(pag?.total ?? 0);
      setTotalPages(Math.max(pag?.pageCount ?? 1, 1));
    } catch (err) {
      console.error('Error fetching contacts:', err);
    } finally {
      setLoading(false);
    }
  }, [currentPage, activeTab, debouncedSearch, appliedFilters, sortApiParam, itemsPerPage]);

  useEffect(() => {
    fetchStats();
  }, [fetchStats]);

  useEffect(() => {
    fetchContacts();
  }, [fetchContacts]);

  const statusFilterOptions = useMemo(
    () => [
      { value: 'ACTIVE', label: 'Active' },
      { value: 'INACTIVE', label: 'Inactive' },
      { value: 'LEAD', label: 'Lead' },
    ],
    []
  );

  const sourceFilterOptions = useMemo(
    () =>
      (filterFacets.sources || []).map((value) => ({
        value,
        label: humanizeField(value),
      })),
    [filterFacets.sources]
  );

  const preferredContactOptions = useMemo(
    () =>
      (filterFacets.preferredContactMethods || []).map((value) => ({
        value,
        label: humanizeField(value),
      })),
    [filterFacets.preferredContactMethods]
  );

  const assigneeFilterOptions = useMemo(() => {
    return orgUsers
      .map((user) => {
        const id = user.id ?? user.documentId;
        if (id == null) return null;
        const name =
          user.username ||
          [user.firstName, user.lastName].filter(Boolean).join(' ').trim() ||
          user.email ||
 `User ${id}`;
        return { value: String(id), label: name };
      })
      .filter(Boolean)
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [orgUsers]);

  const paginatedContacts = contacts;

  useEffect(() => {
    setCurrentPage(1);
  }, [debouncedSearch, activeTab, appliedFilters, sortApiParam]);

  const openFilterModal = useCallback(() => {
    setDraftFilters(appliedFilters);
    setShowFilterModal(true);
  }, [appliedFilters]);

  const applyFilters = useCallback(() => {
    setAppliedFilters(draftFilters);
    setShowFilterModal(false);
  }, [draftFilters]);

  const clearAllFilters = useCallback(() => {
    setDraftFilters(initialFilters);
    setAppliedFilters(initialFilters);
    setShowFilterModal(false);
  }, [initialFilters]);

  // Tab items
  // G3: saved views (server-side, per user, optionally shared with the team)
  const savedViews = useSavedViews('crm:contacts');
  const getViewConfig = useCallback(
    () => ({
      statusTab: activeTab,
      search: searchQuery,
      filters: appliedFilters,
      sort: sortRules,
      columns: { visibility: columnVisibility, order: columnOrder, widths: columnWidths },
    }),
    [activeTab, searchQuery, appliedFilters, sortRules, columnVisibility, columnOrder, columnWidths]
  );
  const applySavedView = useCallback(
    (c = {}) => {
      if (c.statusTab) setActiveTab(c.statusTab);
      setSearchQuery(typeof c.search === 'string' ? c.search : '');
      if (c.filters && typeof c.filters === 'object') {
        const next = { ...initialFilters, ...c.filters };
        setAppliedFilters(next);
        setDraftFilters(next);
      }
      if (Array.isArray(c.sort)) setSortRules(c.sort);
      if (c.columns) applyColumnPreferences(c.columns);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [initialFilters, setSortRules, applyColumnPreferences]
  );
  useApplyDefaultView(savedViews, applySavedView);
  const savedViewsMenu = <SavedViewsMenu saved={savedViews} getConfig={getViewConfig} onApply={applySavedView} />;

  const tabItems = [
    { key: 'all', label: 'All Contacts', count: contactStats.all },
    { key: 'withEmail', label: 'With Email', count: contactStats.withEmail },
    { key: 'withPhone', label: 'With Phone', count: contactStats.withPhone },
    { key: 'withCompany', label: 'With Company', count: contactStats.withCompany },
  ];

  const handleDeleteContact = useCallback(async (e, contactId) => {
    e.stopPropagation();
    if (!contactId || deletingId) return;
    if (!canManageCRM('contacts')) return;
    setDeleteContactId(contactId);
  }, [deletingId]);

  const confirmDeleteContact = useCallback(async () => {
    if (!deleteContactId || deletingId) return;
    try {
      setDeletingId(deleteContactId);
      await contactService.delete(deleteContactId);
      setDeleteContactId(null);
      await Promise.all([fetchStats(), fetchContacts()]);
    } catch (err) {
      console.error('Error deleting contact:', err);
    } finally {
      setDeletingId(null);
    }
  }, [deleteContactId, deletingId, fetchStats, fetchContacts]);

  const allTableColumns = useMemo(
    () => [
      {
        key: 'contact',
        label: 'CONTACT',
        fixed: true,
        render: (_, contact) => (
          <div className="flex min-w-[200px] items-center gap-3">
            <Avatar
              fallback={contactInitials(contact)}
              alt={contactDisplayName(contact)}
              size="sm"
              className="flex-shrink-0"
            />
            <div className="min-w-0">
              <div className="truncate font-semibold text-ink">{contactDisplayName(contact)}</div>
              <div className="truncate text-sm text-ink-2">
                {contact.jobTitle || contact.contactRole || '—'}
              </div>
            </div>
          </div>
        ),
      },
      {
        key: 'company',
        label: 'COMPANY',
        fixed: true,
        render: (_, contact) => {
          const name = companyLabel(contact);
          const isLead = !!contact.leadCompany;
          return (
            <div className="min-w-[160px]">
              <div className="truncate font-semibold text-ink">{name || '—'}</div>
              <div className="text-sm text-ink-2">{isLead ? 'Lead' : name ? 'Company' : '—'}</div>
            </div>
          );
        },
      },
      {
        key: 'contactInfo',
        visibilityKey: 'contactInfo',
        label: 'CONTACT INFO',
        render: (_, contact) => (
          <div className="min-w-[220px] space-y-1">
            <div className="flex items-center gap-2 text-sm text-ink">
              <Mail className="h-4 w-4 flex-shrink-0 text-ink-3" />
              <span className="truncate">{contact.email || 'No email'}</span>
            </div>
            <div className="flex items-center gap-2 text-sm text-ink-2">
              <Phone className="h-4 w-4 flex-shrink-0 text-ink-3" />
              <span className="truncate">{contact.phone || 'No phone'}</span>
            </div>
          </div>
        ),
      },
      {
        key: 'role',
        visibilityKey: 'role',
        label: 'ROLE',
        render: (_, contact) => (
          <TableCellRole
            isPrimaryContact={contact.isPrimaryContact}
            roleLabel={contact.contactRole}
          />
        ),
      },
      {
        key: 'owner',
        visibilityKey: 'owner',
        label: 'OWNER',
        render: (_, contact) => <TableCellOwner user={contact.assignedTo} />,
      },
      {
        key: 'createdAt',
        visibilityKey: 'createdAt',
        label: 'CREATED',
        render: (_, contact) => <TableCellCreated dateString={contact.createdAt} />,
      },
      {
        key: 'status',
        visibilityKey: 'status',
        label: 'STATUS',
        render: (_, contact) => <TableCellStatusPill status={contact.status} />,
      },
      {
        key: 'updatedAt',
        visibilityKey: 'updatedAt',
        label: 'UPDATED',
        render: (_, contact) => <TableCellDateOnly dateString={contact.updatedAt} />,
      },
      {
        key: 'department',
        visibilityKey: 'department',
        label: 'DEPARTMENT',
        render: (_, contact) => tableTextCell(contact.department),
      },
      {
        key: 'jobTitle',
        visibilityKey: 'jobTitle',
        label: 'JOB TITLE',
        render: (_, contact) => tableTextCell(contact.jobTitle),
      },
      {
        key: 'source',
        visibilityKey: 'source',
        label: 'SOURCE',
        render: (_, contact) => (
          <span className="whitespace-nowrap text-sm capitalize text-ink-2">
            {humanizeField(contact.source) || '—'}
          </span>
        ),
      },
      {
        key: 'preferredContactMethod',
        visibilityKey: 'preferredContactMethod',
        label: 'PREFERRED METHOD',
        render: (_, contact) => (
          <span className="whitespace-nowrap text-sm text-ink-2">
            {humanizeField(contact.preferredContactMethod || contact.preferredChannel) || '—'}
          </span>
        ),
      },
      {
        key: 'companyName',
        visibilityKey: 'companyName',
        label: 'CO. NAME (TEXT)',
        render: (_, contact) => tableTextCell(contact.companyName),
      },
      {
        key: 'city',
        visibilityKey: 'city',
        label: 'CITY',
        render: (_, contact) => tableTextCell(contact.city),
      },
      {
        key: 'state',
        visibilityKey: 'state',
        label: 'STATE',
        render: (_, contact) => tableTextCell(contact.state),
      },
      {
        key: 'country',
        visibilityKey: 'country',
        label: 'COUNTRY',
        render: (_, contact) => tableTextCell(contact.country),
      },
      {
        key: 'zipCode',
        visibilityKey: 'zipCode',
        label: 'ZIP',
        render: (_, contact) => tableTextCell(contact.zipCode),
      },
      {
        key: 'linkedIn',
        visibilityKey: 'linkedIn',
        label: 'LINKEDIN',
        render: (_, contact) => {
          const url = contact.linkedIn || contact.linkedinUrl || contact.linkedin;
          return url ? (
            <a
              href={url.startsWith('http') ? url : `https://${url}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-block max-w-[140px] truncate text-sm text-accent hover:underline"
              onClick={(e) => e.stopPropagation()}
            >
              Link
            </a>
          ) : (
            tableTextCell(null)
          );
        },
      },
      {
        key: 'twitter',
        visibilityKey: 'twitter',
        label: 'TWITTER / X',
        render: (_, contact) => tableTextCell(contact.twitter),
      },
      {
        key: 'notes',
        visibilityKey: 'notes',
        label: 'NOTES',
        render: (_, contact) => (
          <span
            className="inline-block max-w-[200px] line-clamp-2 text-sm text-ink-2"
            title={contact.notes || ''}
          >
            {truncateText(contact.notes, 80)}
          </span>
        ),
      },
      {
        key: 'actions',
        label: 'ACTIONS',
        fixed: true,
        render: (_, contact) => {
          const canEditContact = canEditCRMRecord('contacts', contact);
          const canDeleteContact = canManageCRM('contacts');
          return (
          <div className="flex min-w-[148px] items-center gap-0.5" onClick={(e) => e.stopPropagation()}>
            {/* More options dropdown */}
            <div className="relative">
              <Button
                variant="ghost"
                size="sm"
                className="p-2 text-sage-ink hover:bg-sage"
                title="More options"
                onClick={(e) => {
                  e.stopPropagation();
                  const r = e.currentTarget.getBoundingClientRect();
                  setActionMenu((prev) =>
                    prev?.id === contact.id
                      ? null
                      : { id: contact.id, top: r.bottom + 4, left: r.left, triggerEl: e.currentTarget }
                  );
                }}
              >
                <MoreHorizontal className="h-4 w-4" />
              </Button>
            </div>
            {canEditContact ? (
              <Button
                variant="ghost"
                size="sm"
                className="p-2 text-sage-ink hover:bg-sage"
                title="Edit"
                onClick={(e) => {
                  e.stopPropagation();
                  router.push(`/sales/contacts/${contact.id}/edit`);
                }}
              >
                <Pencil className="h-4 w-4" />
              </Button>
            ) : null}
            <Button
              variant="ghost"
              size="sm"
              className="p-2 text-accent hover:bg-accent-soft disabled:opacity-40"
              title="Send mail"
              disabled={!contact.email}
              onClick={(e) => {
                e.stopPropagation();
                if (contact.email) window.location.href = `mailto:${contact.email}`;
              }}
            >
              <Mail className="h-4 w-4" />
            </Button>
            {canDeleteContact ? (
              <Button
                variant="ghost"
                size="sm"
                className="p-2 text-rose-ink hover:bg-rose-soft disabled:opacity-50"
                title="Delete"
                disabled={deletingId === contact.id}
                onClick={(e) => handleDeleteContact(e, contact.id)}
              >
                {deletingId === contact.id ? <LoadingSpinner size="sm" /> : <Trash2 className="h-4 w-4" />}
              </Button>
            ) : null}
          </div>
          );
        },
      },
    ],
    [router, deletingId, handleDeleteContact]
  );

  const visibleTableColumns = useMemo(() => {
    const byKey = Object.fromEntries(allTableColumns.map((c) => [c.key, c]));
    const out = [];
    if (byKey.contact) out.push(byKey.contact);
    if (byKey.company) out.push(byKey.company);
    for (const key of columnOrder) {
      if (columnVisibility[key] && byKey[key]) out.push(byKey[key]);
    }
    if (byKey.actions) out.push(byKey.actions);
    return bindSortableColumns(out);
  }, [allTableColumns, columnVisibility, columnOrder, bindSortableColumns]);

  return (
    <div className="p-4 md:p-6 space-y-6">
      <CRMPageHeader
        title="Contacts"
        subtitle="Manage your contacts and relationships"
        breadcrumb={[
          { label: 'Dashboard', href: '/' },
          { label: 'Sales', href: '/sales' },
          { label: 'Contacts', href: '/sales/contacts' },
        ]}
        showActions={true}
        onAddClick={() => router.push('/sales/contacts/new')}
        onFilterClick={openFilterModal}
        onImportClick={() => router.push('/sales/import?entity=contact')}
        onExportClick={() => console.log('Export clicked')}
      />

      {/* SaaS: Grow Free plan contact limit (G16). Renders nothing on Internal or paid plans. */}
      <PlanLimitNotice app="crm" limit="contacts" />

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KPICard
          title="Total Contacts"
          value={contactStats.all}
          subtitle={contactStats.all === 0 ? 'No contacts' : `${contactStats.all} ${contactStats.all === 1 ? 'contact' : 'contacts'}`}
          icon={Users}
          colorScheme="orange"
          trend={dailyCountSeries(contacts, 'createdAt', 14)}
        />
        <KPICard
          title="With Email"
          value={contactStats.withEmail}
          subtitle={`${Math.round((contactStats.withEmail / contactStats.all) * 100) || 0}% of total`}
          icon={Mail}
          colorScheme="orange"
          progress={ratioPercent(contactStats.withEmail, contactStats.all)}
        />
        <KPICard
          title="With Phone"
          value={contactStats.withPhone}
          subtitle={`${Math.round((contactStats.withPhone / contactStats.all) * 100) || 0}% of total`}
          icon={Phone}
          colorScheme="orange"
          progress={ratioPercent(contactStats.withPhone, contactStats.all)}
        />
        <KPICard
          title="With Company"
          value={contactStats.withCompany}
          subtitle={`${Math.round((contactStats.withCompany / contactStats.all) * 100) || 0}% of total`}
          icon={Building2}
          colorScheme="orange"
          progress={ratioPercent(contactStats.withCompany, contactStats.all)}
        />
      </div>

      {/* Tabs + column picker */}
      <div className="relative" ref={toolbarRef}>
        <TabsWithActions
          tabs={tabItems.map((item) => ({
            key: item.key,
            label: item.label,
            badge: item.count.toString(),
          }))}
          activeTab={activeTab}
          onTabChange={setActiveTab}
          afterTabs={savedViewsMenu}
          showSearch={true}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          searchPlaceholder="Search..."
          showAdd={true}
          onAddClick={() => router.push('/sales/contacts/new')}
          addTitle="Add Contact"
          showFilter={true}
          onFilterClick={openFilterModal}
          showColumnVisibility={true}
          onColumnVisibilityClick={() => { setColumnPickerOpen((o) => !o); setSortOpen(false); }}
          columnVisibilityTitle="Show or hide columns"
          showSort={true}
          onSortClick={() => { setSortOpen((o) => !o); setColumnPickerOpen(false); }}
          hasActiveSort={hasActiveSort}
          sortTitle="Sort columns"
          showExport={true}
          onExportClick={() => console.log('Export clicked')}
          exportTitle="Export"
        />
        <CrmTableSortDropdown
          open={sortOpen}
          sortRules={sortRules}
          columnOptions={sortColumnOptions}
          onAddRule={addSortRule}
          onRemoveRule={removeSortRule}
          onSetDirection={setRuleDirection}
          onMoveRule={moveSortRule}
          onClear={clearSort}
        />
        <TableColumnPicker
          open={columnPickerOpen}
          description="Contact and company stay visible. Actions stay visible. Toggle other fields; drag column edges in the table to resize."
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

      {/* Results Count */}
      <TableResultsCount count={totalItems} />

      {/* Table */}
      <div className="bg-white rounded-card shadow-card overflow-hidden">
        {loading ? (
          <div className="p-12 flex flex-col items-center justify-center">
            <LoadingSpinner size="lg" message="Loading contacts..." />
          </div>
        ) : (
          <>
            <Table
              columns={visibleTableColumns}
              data={paginatedContacts}
              keyField="id"
              variant="modern"
              onRowClick={(row) => router.push(`/sales/contacts/${row.id}`)}
              {...tableResizeProps}
            />
            {paginatedContacts.length === 0 && (
              <TableEmptyBelow
                icon={Users}
                title="No contacts found"
                description={
                  searchQuery || activeTab !== 'all' ? 'Try adjusting your filters' : 'Add your first contact to get started'
                }
                action={
                  !searchQuery && activeTab === 'all' ? (
                    <Button variant="primary" onClick={() => router.push('/sales/contacts/new')}>
                      <Plus className="w-4 h-4 mr-2" />
                      Add Contact
                    </Button>
                  ) : null
                }
              />
            )}
            {totalPages > 1 && (
              <div className="px-6 py-4 bg-canvas border-t border-line">
                <Pagination
                  currentPage={currentPage}
                  totalPages={totalPages}
                  totalItems={totalItems}
                  itemsPerPage={itemsPerPage}
                  onPageChange={setCurrentPage}
                />
              </div>
            )}
          </>
        )}
      </div>

      <Modal
        isOpen={!!deleteContactId}
        onClose={() => {
          if (deletingId) return;
          setDeleteContactId(null);
        }}
        title="Delete Contact"
        size="md"
        closeOnBackdrop={!deletingId}
      >
        <div className="space-y-5">
          <div className="flex items-start gap-3 rounded-xl border border-rose-soft bg-rose-soft p-4">
            <Trash2 className="mt-0.5 h-5 w-5 shrink-0 text-rose-ink" />
            <p className="text-sm text-rose-ink">
              <span className="font-semibold">This action cannot be undone</span>
            </p>
          </div>
          <p className="text-sm text-ink-2">Are you sure you want to delete this contact?</p>
          <div className="mt-1 flex flex-col-reverse gap-3 border-t border-line pt-6 sm:flex-row sm:items-center sm:justify-between">
            <Button
              type="button"
              variant="muted"
              disabled={!!deletingId}
              onClick={() => setDeleteContactId(null)}
              className="w-full rounded-xl border-[1.5px] border-gray-400 bg-gray-300 px-5 py-2.5 sm:w-auto"
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="danger"
              disabled={!!deletingId}
              onClick={confirmDeleteContact}
              className="w-full min-w-[9rem] rounded-xl py-2.5 sm:w-auto"
            >
              {deletingId ? 'Deleting…' : 'Delete Contact'}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={showFilterModal}
        onClose={() => setShowFilterModal(false)}
        title="Filter Contacts"
        size="xl"
      >
        <div className="space-y-5">
          <p className="text-sm text-ink-2">Refine your contact search</p>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <label className="space-y-1.5">
              <span className="text-sm font-medium text-ink-2">Status</span>
              <select
                value={draftFilters.status}
                onChange={(e) => setDraftFilters((prev) => ({ ...prev, status: e.target.value }))}
                className="w-full rounded-lg border border-line bg-white px-3 py-2.5 text-sm focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
              >
                <option value="">Select status</option>
                {statusFilterOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1.5">
              <span className="text-sm font-medium text-ink-2">Source</span>
              <select
                value={draftFilters.source}
                onChange={(e) => setDraftFilters((prev) => ({ ...prev, source: e.target.value }))}
                className="w-full rounded-lg border border-line bg-white px-3 py-2.5 text-sm focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
              >
                <option value="">Select source</option>
                {sourceFilterOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1.5">
              <span className="text-sm font-medium text-ink-2">Preferred Method</span>
              <select
                value={draftFilters.preferredContactMethod}
                onChange={(e) =>
                  setDraftFilters((prev) => ({
                    ...prev,
                    preferredContactMethod: e.target.value,
                  }))
                }
                className="w-full rounded-lg border border-line bg-white px-3 py-2.5 text-sm focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
              >
                <option value="">Select method</option>
                {preferredContactOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1.5">
              <span className="text-sm font-medium text-ink-2">Assigned To</span>
              <select
                value={draftFilters.assignedToId}
                onChange={(e) =>
                  setDraftFilters((prev) => ({ ...prev, assignedToId: e.target.value }))
                }
                className="w-full rounded-lg border border-line bg-white px-3 py-2.5 text-sm focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
              >
                <option value="">Select assignee</option>
                {assigneeFilterOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1.5">
              <span className="text-sm font-medium text-ink-2">Company</span>
              <input
                value={draftFilters.companyQuery}
                onChange={(e) =>
                  setDraftFilters((prev) => ({ ...prev, companyQuery: e.target.value }))
                }
                placeholder="Filter by company..."
                className="w-full rounded-lg border border-line bg-white px-3 py-2.5 text-sm placeholder:text-ink-3 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
              />
            </label>
            <label className="space-y-1.5">
              <span className="text-sm font-medium text-ink-2">Email Availability</span>
              <select
                value={draftFilters.hasEmail}
                onChange={(e) => setDraftFilters((prev) => ({ ...prev, hasEmail: e.target.value }))}
                className="w-full rounded-lg border border-line bg-white px-3 py-2.5 text-sm focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
              >
                <option value="">All</option>
                <option value="yes">Has email</option>
                <option value="no">No email</option>
              </select>
            </label>
            <label className="space-y-1.5">
              <span className="text-sm font-medium text-ink-2">Phone Availability</span>
              <select
                value={draftFilters.hasPhone}
                onChange={(e) => setDraftFilters((prev) => ({ ...prev, hasPhone: e.target.value }))}
                className="w-full rounded-lg border border-line bg-white px-3 py-2.5 text-sm focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
              >
                <option value="">All</option>
                <option value="yes">Has phone</option>
                <option value="no">No phone</option>
              </select>
            </label>
            <label className="space-y-1.5">
              <span className="text-sm font-medium text-ink-2">Date Range</span>
              <select
                value={draftFilters.dateRange}
                onChange={(e) => setDraftFilters((prev) => ({ ...prev, dateRange: e.target.value }))}
                className="w-full rounded-lg border border-line bg-white px-3 py-2.5 text-sm focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
              >
                <option value="">Select date range</option>
                <option value="last7">Last 7 days</option>
                <option value="last30">Last 30 days</option>
                <option value="last90">Last 90 days</option>
                <option value="thisYear">This year</option>
              </select>
            </label>
          </div>
          <div className="flex items-center justify-between border-t border-line pt-4">
            <Button type="button" variant="outline" onClick={clearAllFilters}>
              Clear All
            </Button>
            <div className="flex items-center gap-2">
              <Button type="button" variant="muted" onClick={() => setShowFilterModal(false)}>
                Cancel
              </Button>
              <Button type="button" variant="primary" onClick={applyFilters}>
                Apply Filters
              </Button>
            </div>
          </div>
        </div>
      </Modal>

      {actionMenu &&
        (() => {
          const row = contacts.find((c) => c.id === actionMenu.id);
          if (!row) return null;
          return (
            <TableRowActionMenuPortal
              open
              anchor={{
                top: actionMenu.top,
                left: actionMenu.left,
                triggerEl: actionMenu.triggerEl,
              }}
              onClose={() => setActionMenu(null)}
            >
              <button
                type="button"
                className="flex w-full items-center gap-2.5 px-3 py-2 text-sm text-ink-2 transition-colors hover:bg-sage hover:text-sage-ink"
                onClick={() => {
                  setActionMenu(null);
                  console.log('Create meet for contact', row.id);
                }}
              >
                <Video className="h-4 w-4 shrink-0 text-sage-ink" />
                Create Meet
              </button>
              <button
                type="button"
                className="flex w-full items-center gap-2.5 px-3 py-2 text-sm text-ink-2 transition-colors hover:bg-sage hover:text-sage-ink"
                onClick={() => {
                  setActionMenu(null);
                  console.log('Create task for contact', row.id);
                }}
              >
                <ClipboardList className="h-4 w-4 shrink-0 text-sage-ink" />
                Create Task
              </button>
              <button
                type="button"
                className="flex w-full items-center gap-2.5 px-3 py-2 text-sm text-ink-2 transition-colors hover:bg-sage hover:text-sage-ink"
                onClick={() => {
                  setActionMenu(null);
                  navigator.clipboard.writeText(`${window.location.origin}/sales/contacts/${row.id}`);
                }}
              >
                <Link2 className="h-4 w-4 shrink-0 text-sage-ink" />
                Copy URL
              </button>
            </TableRowActionMenuPortal>
          );
        })()}
    </div>
  );
}
