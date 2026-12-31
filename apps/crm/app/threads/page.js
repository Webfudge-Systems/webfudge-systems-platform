'use client';

import { ThreadsInbox } from '@webfudge/ui';
import { useAuth } from '@webfudge/auth';
import CRMPageHeader from '../../components/CRMPageHeader';
import { fetchChatMentionUsers } from '../../lib/chatMentionUsers';
import { entityChatMediaProps } from '../../lib/entityMedia';
import { THREAD_KINDS, fetchThreadsFeed } from '../../lib/threadKinds';

export default function ThreadsPage() {
  const { user } = useAuth();
  return (
    <div className="flex h-full flex-col p-4 md:p-6">
      <CRMPageHeader
        title="Threads"
        subtitle="What your team is saying about leads, deals, contacts and clients"
        breadcrumb={[{ label: 'Threads', href: '/threads' }]}
      />
      <ThreadsInbox
        className="flex-1"
        kinds={THREAD_KINDS}
        fetchFeed={fetchThreadsFeed}
        fetchPeople={fetchChatMentionUsers}
        currentUserId={user?.id ?? null}
        uploadFiles={entityChatMediaProps.uploadFilesFn}
        apiBase={entityChatMediaProps.apiBase}
        storageKey="fudge.grow.threads"
        emptyDescription="Comments on a lead, deal, contact or client appear here."
      />
    </div>
  );
}
