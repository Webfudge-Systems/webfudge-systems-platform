/** The assistant's name in the product. One constant: rename it here and every app follows. */
export const ASSISTANT_NAME = 'Fudge Nexa'

/** Source chips: tool key -> label shown under an answer. The date tool is not worth showing. */
export const SOURCE_LABELS = {
  'grow.leads_summary': 'Leads',
  'grow.find_leads': 'Leads',
  'grow.deals_pipeline': 'Deals',
  'grow.record_details': 'Record details',
  'grow.find_contacts': 'Contacts',
  'grow.find_deals': 'Deals',
  'grow.find_clients': 'Clients',
  'grow.meetings': 'Meetings',
  'grow.automations': 'Automations',
  'work.find_tasks': 'Tasks',
  'work.team_capacity': 'Capacity',
  'work.timesheet_hours': 'Timesheets',
  'work.goals': 'Goals',
  'work.retainers': 'Retainers',
  'connect.chats': 'Chats',
  'connect.read_chat': 'Chats',
  'work.projects_status': 'Projects',
  'work.my_tasks': 'Tasks',
  'invoice.summary': 'Invoices',
  'invoice.find_invoices': 'Invoices',
  'people.my_leave': 'Leave',
  'people.who_is_away': 'Leave',
  'people.policy_search': 'Policies',
  'people.headcount': 'Employees',
}

export const sourceLabels = (sources = []) => [...new Set(sources.map((s) => SOURCE_LABELS[s]).filter(Boolean))]
