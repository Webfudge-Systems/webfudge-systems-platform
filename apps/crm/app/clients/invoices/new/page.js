'use client';

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { FormSkeleton, InvoiceEditorPage } from '@webfudge/ui';
import CRMPageHeader from '../../../../components/CRMPageHeader';
import { billingService } from '../../../../lib/billing';

const CRUMBS = [{ label: 'Dashboard', href: '/' }, { label: 'Invoices', href: '/clients/invoices' }];

function NewInvoice() {
  const client = useSearchParams().get('clientAccount');
  return <InvoiceEditorPage Header={CRMPageHeader} breadcrumb={CRUMBS} service={billingService} base="/clients/invoices" customerId={client ? `client-${client}` : null} />;
}

export default function NewInvoicePage() {
  return <Suspense fallback={<div className="p-4 md:p-6"><FormSkeleton card /></div>}><NewInvoice /></Suspense>;
}
