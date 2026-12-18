/** Task types (ticket W4). Stored on task.taskType; default 'task'. */
export const TASK_TYPES = {
  task: { label: 'Task', badge: 'bg-canvas text-ink-2' },
  bug: { label: 'Bug', badge: 'bg-rose-soft text-rose-ink' },
  deliverable: { label: 'Deliverable', badge: 'bg-sky-soft text-sky-ink' },
  milestone: { label: 'Milestone', badge: 'bg-sand-soft text-sand-ink' },
};

export const TASK_TYPE_OPTIONS = Object.entries(TASK_TYPES).map(([value, { label }]) => ({ value, label }));

export function taskTypeMeta(type) {
  return TASK_TYPES[type] || TASK_TYPES.task;
}
