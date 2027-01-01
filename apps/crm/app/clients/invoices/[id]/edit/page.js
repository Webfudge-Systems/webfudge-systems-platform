'use client';

import { useParams } from 'next/navigation';
import { InvoiceEditorPage } from '@webfudge/ui';
import CRMPageHeader from '../../../../../components/CRMPageHeader';
import { billingService } from '../../../../../lib/billing';

const CRUMBS = [{ label: 'Dashboard', href: '/' }, { label: 'Invoices', href: '/clients/invoices' }];

export default function EditInvoicePage() {
  const { id } = useParams();
  return <InvoiceEditorPage Header={CRMPageHeader} breadcrumb={CRUMBS} service={billingService} base="/clients/invoices" id={id} />;
}
