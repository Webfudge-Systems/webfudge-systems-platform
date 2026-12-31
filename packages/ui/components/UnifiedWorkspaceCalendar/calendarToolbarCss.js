import { CHART } from '../DashboardCharts/chartTokens'

/**
 * FullCalendar draws its own toolbar, so it cannot use our components directly. This makes it look
 * like them: Month / Week / Day as the grouped ViewToggleGroup pill, plain round arrows, quiet Today.
 * Used by every calendar; `scope` is the wrapper's class selector.
 */
export const calendarToolbarCss = (scope) => `
        ${scope} .fc-toolbar { flex-wrap: wrap; gap: 0.75rem; }
        ${scope} .fc-toolbar-title { font-size: 1rem; font-weight: 600; color: ${CHART.ink}; }
        ${scope} .fc-toolbar-chunk { display: flex; align-items: center; gap: 0.5rem; }
        ${scope} .fc-button {
          margin: 0 !important;
          border: 1px solid transparent !important;
          border-radius: 999px !important;
          background: transparent !important;
          box-shadow: none !important;
          padding: 0.375rem 1rem !important;
          font-size: 0.875rem !important;
          font-weight: 500 !important;
          line-height: 1.25rem !important;
          color: ${CHART.ink2} !important;
          transition: background-color 0.2s, color 0.2s !important;
        }
        ${scope} .fc-button:hover { color: ${CHART.ink} !important; }
        ${scope} .fc-button:focus-visible { box-shadow: 0 0 0 2px ${CHART.accentMid} !important; }
        ${scope} .fc-button:disabled { opacity: 0.5 !important; }
        ${scope} .fc-prev-button,
        ${scope} .fc-next-button {
          display: inline-flex !important;
          align-items: center;
          justify-content: center;
          width: 2.25rem;
          height: 2.25rem;
          flex: none !important;
          padding: 0 !important;
        }
        ${scope} .fc-prev-button:hover,
        ${scope} .fc-next-button:hover { background: ${CHART.canvas} !important; }
        ${scope} .fc-today-button { border-color: ${CHART.line} !important; }
        ${scope} .fc-toolbar-chunk:last-child .fc-button-group {
          gap: 0.125rem;
          padding: 0.25rem;
          border-radius: 999px;
          background: ${CHART.canvas};
        }
        ${scope} .fc-button.fc-button-active,
        ${scope} .fc-button.fc-button-active:hover {
          background: ${CHART.accent} !important;
          color: white !important;
        }`

export default calendarToolbarCss
