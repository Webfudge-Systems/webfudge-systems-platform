'use client';

import { useMemo } from 'react';
import { useParams } from 'next/navigation';
import { InvoiceDetailPage } from '@webfudge/ui';
import CRMPageHeader from '../../../../components/CRMPageHeader';
import { billingService } from '../../../../lib/billing';
import { canManageCRM, canWriteCRM } from '../../../../lib/rbac';

const CRUMBS = [{ label: 'Dashboard', href: '/' }, { label: 'Invoices', href: '/clients/invoices' }];
const clientPage = (invoice) => (invoice.clientAccount?.id ? `/clients/accounts/${invoice.clientAccount.id}` : null);

export default function InvoicePage() {
  const { id } = useParams();
  const can = useMemo(() => {
    const write = canWriteCRM('client_invoices');
    return { write, pay: write, manage: canManageCRM('client_invoices') };
  }, []);
  return <InvoiceDetailPage Header={CRMPageHeader} breadcrumb={CRUMBS} service={billingService} id={id} base="/clients/invoices" can={can} customerHref={clientPage} />;
}
