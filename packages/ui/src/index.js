// ============================================
// WEBFUDGE UI COMPONENT LIBRARY
// Main entry point for all UI components
// ============================================

// COMPONENTS - Form, Display, and Navigation
export {
  // Form Components
  Button,
  Input,
  workspaceSearchInputClassName,
  WorkspaceSearchInput,
  Select,
  SelectField,
  Checkbox,
  Textarea,
  // Display Components
  Card,
  Badge,
  Avatar,
  Table,
  TableColumnPicker,
  TableSortPanel,
  Pagination,
  EmptyState,
  TableResultsCount,
  TableEmptyBelow,
  KPICard,
  AnimatedValue,
  FormSectionCard,
  PwaInstallPrompt,
  LoginBrandCorner,
  LoginProductCredit,
  LoginMobileBrandHeader,
  SidebarProductBranding,
  WorkspaceHeader,
  WorkspaceBackButton,
  workspaceBackButtonClassName,
  TableCellCreated,
  TableCellDateOnly,
  TableCellOwner,
  TableCellStatusPill,
  TableCellRole,
  TableCellLeadStatus,
  TableCellText,
  TableCellOrangePill,
  TableCellSource,
  TableCellMultiline,
  TableCellPrimaryContact,
  TableCellTitleSubtitle,
  TableCellProbability,
  formatRelativeTime,
  formatTableDate,
  ownerDisplayFromUser,
  NextConnectFlag,
  TableCellNextConnect,
  getNextConnectFlagVariant,
  getNextConnectFlagLabel,
  toDateInputValue,
  LEAD_STATUS_OPTIONS,
  TASK_STATUS_OPTIONS,
  DEAL_STAGE_OPTIONS,
  ACCOUNT_STATUS_OPTIONS,
  PM_TASK_STATUS_OPTIONS,
  PROJECT_STATUS_OPTIONS,
  PROPOSAL_STATUS_OPTIONS,
  INVOICE_STATUS_OPTIONS,
  crmLeadTableSelectFillProps,
  crmTaskTableSelectFillProps,
  crmDealStageTableSelectFillProps,
  crmAccountTableSelectFillProps,
  crmPmTaskTableSelectFillProps,
  crmProjectTableSelectFillProps,
  crmProposalTableSelectFillProps,
  crmInvoiceTableSelectFillProps,
  TableCellTaskStatus,
  TableCellDealStage,
  TableCellProjectStatus,
  TableCellProposalStatus,
  TableCellInvoiceStatus,
  TableCellLeadStatusSelect,
  TableCellTaskStatusSelect,
  TableCellAccountStatusSelect,
  TableCellProjectStatusSelect,
  TableCellDealStageSelect,
  TableCellProposalStatusSelect,
  TableCellInvoiceStatusSelect,
  TableCellCrmRowActions,
  crmTableActionsColumn,
  TableRowActionMenuPortal,
  // Navigation Components
  Tabs,
  TabsWithActions,
  ViewToggleGroup,
  SegmentedControl,
  InlineNotice,
  FilterBar,
  FilterField,
  InfoPopover,
  ViewToggleButton,
  Modal,
  WorkspaceSearchModal,
  // Automation / Workflow Components
  NodeHandle,
  WorkflowStatusBadge,
  ActivitiesTimeline,
  EntityActivityPanel,
  EntityFilesPanel,
  ChatMessageAttachments,
  ChatMessageText,
  MentionComposer,
  ThreadsInbox,
  UnifiedWorkspaceCalendar,
  calendarToolbarCss,
  // Cross-app shared components
  AppPageHeader,
  ProgressBar,
  MeetingsEmbedList,
  TableSortDropdown,
  ListTable,
  AccessDeniedPanel,
  WorkspaceLayoutContent,
  SidebarNavRow,
  FileField,
  SidebarGroupLabel,
  SidebarBrandHeader,
  SidebarSectionPanel,
  visibleNavItems,
  SIDEBAR_CLASS,
  SidebarShell,
  SaasAccessGate,
  IS_SAAS_PLATFORM,
  useSaasApps,
  useSaasFeatureOffered,
  PlanGate,
  UpgradePrompt,
  PlanLimitNotice,
  usePlan,
  usePlanFeature,
  planErrorDetails,
  refreshSaasAccess,
  upgradeHref,
  AiApprovalQueue,
  FudgeAssistant,
  FudgeAssistantPage,
  HomeModeToggle,
  HomeViewSwitcher,
  useHomeMode,
  useAssistantUsage,
  ASSISTANT_NAME,
  WorkspaceProfileView,
  entityInfoLabelClass,
  InfoSection,
  DetailColumnHeading,
  InfoRow,
  SidebarCardTitle,
  // Dashboard charts
  GradientStackedBarChart,
  DonutChartFrame,
  DonutChartCenterLabel,
  DONUT_TOOLTIP_WRAPPER_STYLE,
  DashboardChartPanel,
  DashboardChartEmpty,
  DASHBOARD_CHART_ACCENT,
  DashboardBarTooltip,
  DASHBOARD_BAR_TOOLTIP_CURSOR,
  DashboardChartCanvas,
  PRIMARY_ORANGE_SHADES,
  LIGHT_CHART_FILLS,
  STACK_SERIES,
  STACK_ORDER,
  DashboardKpiRow,
  DashboardInsightShell,
  InsightCountBadge,
  DashboardProgressRow,
  progressBarColorForValue,
  HatchedBarChart,
  SegmentedGauge,
  RingStat,
  ShareColumns,
  StackedBar,
  StackedBarLegend,
  StatTile,
  PersonRow,
  PinnedLineChart,
  CHART,
  CHART_SERIES,
  CHART_AXIS,
  // Quick Actions FAB
  QuickActionsFab,
} from '../components';

// LAYOUTS - Page structure and containers
export {
  Container,
  Section,
  PageHeader,
  AppShell,
} from '../layouts';

// FEEDBACK - Loading states and user feedback
export * from '../feedback';

// HOOKS
export { useTableSort } from '../hooks/useTableSort';
export { useTableColumnPreferences } from '../hooks/useTableColumnPreferences';
export {
  useIndustrySelectOptions,
  collectDistinctIndustriesFromList,
} from '../hooks/useIndustrySelectOptions';

// UTILS
export {
  sortTableData,
  compareSortValues,
  enrichColumnsWithSort,
  toggleSortRule,
  readStoredSortRules,
  writeStoredSortRules,
} from '../utils/tableSort';
export { userSelectLabel, buildUserSelectOptions } from '../utils/userSelectOptions';

// THEME - Design tokens and configuration
export { theme, colors, spacing, borderRadius, shadows, typography } from '../themes';

// FLOW CANVAS: shared by every flow builder (Grow automations, Connect chatbot flows)
export { FlowCanvas, FlowStepList, FLOW_STEP_MIME, StepTile, layoutFlow, FLOW_NODE_WIDTH, useHistoryState, FlowBuilderFrame, FlowPanel, FlowField, InsertField, createGraphOps } from '../components/FlowCanvas';
export { Switch } from '../components/Switch';
export { NexaOrb } from '../components/FudgeAssistant/NexaOrb';

// INVOICES, QUOTES AND PRODUCTS: shared by Fudge Grow and Fudge Invoice
export * from '../components/Billing';
export * from '../components/ProductCatalogue';
export * from '../components/Reports';
