'use client';

import { Suspense } from 'react';
import { useParams } from 'next/navigation';
import { FormSkeleton } from '@webfudge/ui';
import QuoteEditor from '../../../../../components/billing/QuoteEditor';

export default function EditPage() {
  const { id } = useParams();
  return <Suspense fallback={<div className="p-4 md:p-6"><FormSkeleton card /></div>}><QuoteEditor id={id} /></Suspense>;
}
