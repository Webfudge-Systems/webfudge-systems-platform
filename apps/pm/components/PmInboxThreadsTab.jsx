'use client'

import { CheckSquare, FolderOpen } from 'lucide-react'
import { Badge, ThreadsInbox, ownerDisplayFromUser } from '@webfudge/ui'
import { useAuth } from '@webfudge/auth'
import { formatDate } from '@webfudge/utils'
import { fetchChatMentionUsers } from '../lib/api/chatMentionUsers'
import { transformPriority, transformProjectStatus, transformStatus } from '../lib/api/dataTransformers'
import { fetchPmThreadsCommentsFeed } from '../lib/api/pmInboxService'
import { fetchProjectComments, addProjectComment } from '../lib/api/projectActivityService'
import projectService from '../lib/api/projectService'
import { fetchTaskComments, addTaskComment } from '../lib/api/taskActivityService'
import taskService from '../lib/api/taskService'
import { entityChatMediaProps } from '../lib/entityMedia'

const LIMIT = 100
const record = (res) => {
  const row = res?.data ?? res ?? {}
  return row.attributes ? { id: row.id, ...row.attributes } : row
}
const person = (user, none) => (user?.id || user?.data?.id ? ownerDisplayFromUser(user.data?.attributes ?? user).label : none)

const KINDS = {
  project: {
    label: 'Project',
    plural: 'Projects',
    icon: FolderOpen,
    href: (id) => `/projects/${id}`,
    fetchMessages: (id) => fetchProjectComments({ projectId: id, limit: LIMIT }),
    addMessage: (id, message) => addProjectComment({ projectId: id, ...message }),
    fetchDetails: async (id) => {
      const p = record(await projectService.getProjectById(id))
      return [
        { label: 'Status', value: <Badge size="sm">{transformProjectStatus(p.status)}</Badge> },
        { label: 'Manager', value: person(p.projectManager, 'Nobody yet') },
        { label: 'Client', value: p.clientAccount?.companyName },
        { label: 'Ends', value: formatDate(p.endDate) },
      ]
    },
  },
  task: {
    label: 'Task',
    plural: 'Tasks',
    icon: CheckSquare,
    tint: 'bg-sky-soft text-sky-ink',
    href: (id) => `/tasks/${id}`,
    fetchMessages: (id) => fetchTaskComments({ taskId: id, limit: LIMIT }),
    addMessage: (id, message) => addTaskComment({ taskId: id, ...message }),
    fetchDetails: async (id) => {
      const t = record(await taskService.getTaskById(id))
      const projects = Array.isArray(t.projects) ? t.projects : t.projects?.data || []
      return [
        { label: 'Status', value: <Badge size="sm">{transformStatus(t.status)}</Badge> },
        { label: 'Assignee', value: person(t.assignee, 'Nobody yet') },
        { label: 'Due', value: formatDate(t.scheduledDate) },
        { label: 'Priority', value: t.priority ? transformPriority(t.priority) : null },
        { label: 'Project', value: projects[0]?.name || projects[0]?.attributes?.name },
      ]
    },
  },
}

/** Work's side of the shared conversations page: comments on projects and tasks. */
export default function PmInboxThreadsTab() {
  const { user } = useAuth()
  return (
    <ThreadsInbox
      className="h-[calc(100dvh-14.5rem)]"
      kinds={KINDS}
      fetchFeed={fetchPmThreadsCommentsFeed}
      fetchPeople={fetchChatMentionUsers}
      currentUserId={user?.id ?? null}
      uploadFiles={entityChatMediaProps.uploadFilesFn}
      apiBase={entityChatMediaProps.apiBase}
      storageKey="fudge.work.threads"
      emptyDescription="Comments on a project or task appear here."
    />
  )
}
