'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import { ShieldX } from 'lucide-react';
import { IS_SAAS_PLATFORM, PlanGate } from '@webfudge/ui';
import DealCallListWidget from '../components/dashboard/DealCallListWidget';
import RevenueForecastWidget from '../components/dashboard/RevenueForecastWidget';
import CRMPageHeader from '../components/CRMPageHeader';
import {
  DashboardViewSwitcher,
  PersonalDashboardView,
  SalesDashboardView,
  ManagerDashboardView,
} from '../components/dashboard';
import { canReadCRM } from '../lib/rbac';
import {
  DASHBOARD_VIEW_IDS,
  getAvailableDashboardViews,
  resolveDashboardView,
  readStoredDashboardView,
  storeDashboardView,
} from '../lib/dashboardViews';

export default function DashboardPage() {
  const [activeView, setActiveView] = useState(DASHBOARD_VIEW_IDS.PERSONAL);

  const canViewDashboard = canReadCRM('dashboard');
  const canViewAnalytics = canReadCRM('analytics');
  const canViewLeads = canReadCRM('leads');
  const canViewMeetings = canReadCRM('meetings');

  const availableViews = useMemo(() => getAvailableDashboardViews(), []);
  const availableViewIds = useMemo(() => availableViews.map((v) => v.id), [availableViews]);

  const setView = useCallback(
    (viewId) => {
      const resolved = resolveDashboardView(viewId, availableViewIds);
      setActiveView(resolved);
      storeDashboardView(resolved);
    },
    [availableViewIds]
  );

  useEffect(() => {
    const stored = readStoredDashboardView();
    setActiveView(resolveDashboardView(stored, availableViewIds));
  }, [availableViewIds]);

  const viewSwitcher =
    availableViews.length > 1 ? (
      <DashboardViewSwitcher views={availableViews} activeId={activeView} onChange={setView} />
    ) : null;

  if (!canViewDashboard) {
    return (
      <div className="flex min-h-full items-center justify-center p-8">
        <div className="max-w-md text-center">
          <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-full bg-rose-soft">
            <ShieldX className="h-8 w-8 text-rose-ink" />
          </div>
          <h1 className="mb-2 text-2xl font-bold text-ink">CRM dashboard unavailable</h1>
          <p className="text-ink-2">Your current role does not have read access to the CRM dashboard.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-full space-y-4 p-4 md:p-6">
      <CRMPageHeader
        title={getGreeting()}
        breadcrumb={[]}
        showSearch
        searchPlaceholder="Search anything..."
        actions={viewSwitcher}
      />

      {/* G19 (SaaS): daily call list for reps; revenue forecast on the sales and manager views. */}
      {IS_SAAS_PLATFORM && canReadCRM('deals') && activeView === DASHBOARD_VIEW_IDS.PERSONAL && (
        <PlanGate feature="crm.deal_health" compact>
          <DealCallListWidget />
        </PlanGate>
      )}
      {IS_SAAS_PLATFORM && canReadCRM('deals') && activeView !== DASHBOARD_VIEW_IDS.PERSONAL && (
        <div className="grid gap-4 xl:grid-cols-2">
          <PlanGate feature="crm.deal_health" compact>
            <DealCallListWidget />
          </PlanGate>
          <RevenueForecastWidget />
        </div>
      )}

      {activeView === DASHBOARD_VIEW_IDS.PERSONAL && (
        <PersonalDashboardView canViewLeads={canViewLeads} canViewMeetings={canViewMeetings} />
      )}
          {activeView === DASHBOARD_VIEW_IDS.SALES && (
            <SalesDashboardView canViewAnalytics={canViewAnalytics} canViewLeads={canViewLeads} />
          )}
      {activeView === DASHBOARD_VIEW_IDS.MANAGER && (
        <ManagerDashboardView canViewLeads={canViewLeads} canViewMeetings={canViewMeetings} />
      )}
    </div>
  );
}

function getGreeting() {
  const h = new Date().getHours();
  if (h < 12) return 'Good Morning';
  if (h < 18) return 'Good Afternoon';
  return 'Good Evening';
}

