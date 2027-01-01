// ============================================
// CORE UI COMPONENTS
// Form, Display, and Navigation Components
// ============================================

// FORM COMPONENTS
export { Button } from './Button';
export { Input, PasswordInput, workspaceSearchInputClassName, WorkspaceSearchInput } from './Input';
export { Select, SelectField } from './Select';
export { Checkbox } from './Checkbox';
export { Textarea } from './Textarea';

// DISPLAY COMPONENTS
export { Card } from './Card';
export { Badge } from './Badge';
export { Avatar } from './Avatar';
export { Table } from './Table';
export { TableColumnPicker } from './TableColumnPicker';
export { TableSortPanel } from './TableSortPanel';
export { Pagination } from './Pagination';
export { EmptyState } from './EmptyState';
export { TableResultsCount, TableEmptyBelow } from './TableEmptyBelow';
export { KPICard } from './KPICard';
export { AnimatedValue } from './AnimatedValue';
export { FormSectionCard } from './FormSectionCard';
export { PwaInstallPrompt } from './PwaInstallPrompt';
export { WorkspaceHeader } from './WorkspaceHeader';
export {
  LoginBrandCorner,
  LoginProductCredit,
  LoginMobileBrandHeader,
  SidebarProductBranding,
} from './LoginBrandCorner';
export { WorkspaceBackButton, workspaceBackButtonClassName } from './WorkspaceBackButton';
export {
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
  TableCellNextConnect,
  formatRelativeTime,
  formatTableDate,
  ownerDisplayFromUser,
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
} from './TableCrmCells';
export {
  NextConnectFlag,
  getNextConnectFlagVariant,
  getNextConnectFlagLabel,
  toDateInputValue,
} from './NextConnectFlag';
export { TableRowActionMenuPortal } from './TableRowActionMenuPortal';

// NAVIGATION COMPONENTS
export { Tabs } from './Tabs';
export { TabsWithActions } from './TabsWithActions';
export { ViewToggleGroup, ViewToggleButton } from './ViewToggleGroup';
export { SegmentedControl } from './SegmentedControl';
export { InlineNotice, useSaid } from './InlineNotice';
export { FilterBar, FilterField } from './FilterBar';
export { InfoPopover } from './InfoPopover';
export { Modal } from './Modal';
export { WorkspaceSearchModal } from './WorkspaceSearchModal';

// AUTOMATION / WORKFLOW COMPONENTS
export { NodeHandle } from './NodeHandle';
export { WorkflowStatusBadge } from './WorkflowStatusBadge';

// CROSS-APP SHARED COMPONENTS
export { AppPageHeader } from './AppPageHeader';
export { ProgressBar } from './ProgressBar';
export { MeetingsEmbedList } from './MeetingsEmbedList';
export { TableSortDropdown } from './TableSortDropdown';
export { ListTable, MoneyCell, NameCell, RowMenu, TextCell, menuColumn } from './ListTable';
export { AccessDeniedPanel } from './AccessDeniedPanel';
export { WorkspaceLayoutContent } from './WorkspaceLayoutContent';
export { SidebarNavRow, SidebarGroupLabel, SidebarBrandHeader, SidebarSectionPanel, SidebarShell, SIDEBAR_CLASS, visibleNavItems } from './SidebarNav';
export { FileField } from './FileField';
export { SaasAccessGate, IS_SAAS_PLATFORM, useSaasApps, useSaasFeatureOffered } from './SaasAccessGate';
export { PlanGate, UpgradePrompt, PlanLimitNotice, usePlan, usePlanFeature, planErrorDetails, refreshSaasAccess, upgradeHref } from './PlanGate';
export { AiApprovalQueue } from './AiApprovalQueue';
export { FudgeAssistant, FudgeAssistantPage, HomeModeToggle, HomeViewSwitcher, useHomeMode, useAssistantUsage, ASSISTANT_NAME, NexaOrb } from './FudgeAssistant';
export { ProfileHeaderCard, WorkspaceProfileView } from './WorkspaceProfileView';
export {
  entityInfoLabelClass,
  InfoSection,
  DetailColumnHeading,
  InfoRow,
  SidebarCardTitle,
} from './EntityDetailLayout';

// CRM / entity activity (timeline + chats panel)
export { ActivitiesTimeline } from './ActivitiesTimeline';
export { EntityActivityPanel } from './EntityActivityPanel';
export { EntityFilesPanel } from './EntityFilesPanel';
export { ChatMessageAttachments } from './ChatMessageAttachments';
export { ChatMessageText } from './ChatMessageText';
export { ThreadsInbox } from './ThreadsInbox';
export { MentionComposer } from './MentionComposer';

// Workspace calendar (CRM + PM — meetings, tasks, project timelines)
export { UnifiedWorkspaceCalendar, calendarToolbarCss } from './UnifiedWorkspaceCalendar';

// DASHBOARD CHARTS — shared across CRM, PM, and beyond
export {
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
} from './DashboardCharts';

// QUICK ACTIONS FAB — shared floating action button base
export { QuickActionsFab } from './QuickActionsFab';

// FUDGE AI ASSISTANT: confirm card for write tools (step 2)
export { ConfirmCard, createConfirmService } from './FudgeAssistant/ConfirmCard';

// FLOW CANVAS: shared by every flow builder (Grow automations, Connect chatbot flows)
export { FlowCanvas, FlowStepList, FLOW_STEP_MIME, StepTile, layoutFlow, FLOW_NODE_WIDTH, useHistoryState, FlowBuilderFrame, FlowPanel, FlowField, InsertField, createGraphOps } from './FlowCanvas';
export { Switch } from './Switch';

// INVOICES, QUOTES AND PRODUCTS: shared by Fudge Grow and Fudge Invoice
export * from './Billing';
export * from './ProductCatalogue';

// REPORT PAGES: period bar, charts, tables and export, shared by every app
export { FilterModal } from './FilterModal';
export * from './Reports';
