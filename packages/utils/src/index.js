// Cross-app base URLs
export { getAppUrl } from './appUrls';
export { getApiUrl } from './apiUrl';

// Export all formatters
export * from './formatters';

// CRM/PM shared data and field-mapping helpers
export * from './crmShared';

export {
  buildWorkspaceCalendarEvents,
  filterWorkspaceCalendarEvents,
  projectOverlapsRange,
  computeNextOccurrence,
  expandTaskOccurrencesInRange,
  mergeTaskListsForCalendar,
  formatRecurrenceSummaryLine,
} from './workspace-calendar';

export { listCacheBust, strapiRowId, paginateStrapiList } from './api/paginateStrapiList';

export {
  startOfDay,
  endOfDay,
  daysSinceDate,
  matchesCreatedDateRange,
  matchesDueDateRange,
  hasActiveListFilters,
  matchesNumericRange,
} from './listFilters';

export {
  pickUploadedFile,
  normalizeUploadedFile,
  resolveMediaUrl,
  isImageMime,
  formatFileSize,
  uploadFileToStrapi,
  uploadFilesToStrapi,
} from './media/upload';

export { dailyCountSeries, cumulativeSeries, ratioPercent, segmentsFromCounts } from './kpiSeries'
