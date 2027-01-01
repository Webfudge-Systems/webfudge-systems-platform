'use client';

import { Button, ProductCataloguePage } from '@webfudge/ui';
import CRMPageHeader from '../../components/CRMPageHeader';
import productService from '../../lib/api/productService';
import { canManageCRM, canWriteCRM } from '../../lib/rbac';

const HEADER = {
  title: 'Products & prices',
  subtitle: 'What you sell and what it costs. Quotes and invoices fill in from here.',
  breadcrumb: [{ label: 'Products & prices', href: '/products' }],
};
const FEATURES = { priceBooks: true, discountRule: true };

export default function ProductsPage() {
  return (
    <ProductCataloguePage
      service={productService}
      Header={CRMPageHeader}
      header={HEADER}
      features={FEATURES}
      canManage={canManageCRM('settings')}
      emptyHint="An admin can add the products and services you quote for."
      actions={canWriteCRM('proposals') ? <Button as="a" href="/clients/proposals/quote/new" variant="secondary" rounded="pill">New quote</Button> : null}
    />
  );
}
