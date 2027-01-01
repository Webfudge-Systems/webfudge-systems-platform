'use client';

import { Suspense } from 'react';
import { FormSkeleton } from '@webfudge/ui';
import QuoteEditor from '../../../../../components/billing/QuoteEditor';

export default function NewPage() {
  return <Suspense fallback={<div className="p-4 md:p-6"><FormSkeleton card /></div>}><QuoteEditor kind="QUOTE" /></Suspense>;
}
