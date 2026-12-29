/** value → [label, Badge variant] */
export const EMPLOYEE_STATUS = { onboarding: ['Joining', 'info'], active: ['Active', 'success'], notice: ['On notice', 'warning'], exited: ['Left', 'default'] }
export const REQUEST_STATUS = { pending: ['Waiting', 'warning'], approved: ['Approved', 'success'], rejected: ['Declined', 'danger'], cancelled: ['Cancelled', 'default'], paid: ['Paid', 'success'] }
export const RUN_STATUS = { draft: ['Draft', 'warning'], approved: ['Approved', 'info'], paid: ['Paid', 'success'] }
export const TICKET_STATUS = { open: ['Open', 'warning'], in_progress: ['In progress', 'info'], resolved: ['Resolved', 'success'] }
export const PRIORITY = { low: ['Low', 'default'], normal: ['Normal', 'info'], high: ['High', 'danger'] }
export const ASSET_STATUS = { available: ['Available', 'success'], assigned: ['Assigned', 'info'], repair: ['In repair', 'warning'], retired: ['Retired', 'default'] }
export const REVIEW_STATUS = { self: ['Self review', 'warning'], manager: ['Manager review', 'info'], shared: ['Shared', 'success'] }
export const POLICY_STATUS = { draft: ['Draft', 'warning'], published: ['Published', 'success'] }
export const CHECK_LEVEL = { error: ['Fix first', 'danger'], warning: ['Check', 'warning'], info: ['Note', 'info'] }
export const DAY_STATE = { present: ['Present', 'success'], half_day: ['Half day', 'warning'], absent: ['Absent', 'danger'], leave: ['Leave', 'info'], holiday: ['Holiday', 'default'], off: ['Day off', 'default'], missing: ['No record', 'danger'], pending: ['Not in yet', 'default'] }

/** Option lists for forms: [value, label] */
export const EMPLOYMENT = [['full_time', 'Full time'], ['part_time', 'Part time'], ['contract', 'Contract'], ['intern', 'Intern']]
export const GENDER = [['female', 'Female'], ['male', 'Male'], ['other', 'Other']]
export const REGIME = [['new', 'New regime'], ['old', 'Old regime']]
export const ASSET_CATEGORY = [['laptop', 'Laptop'], ['phone', 'Phone'], ['vehicle', 'Vehicle'], ['tools', 'Tools'], ['access_card', 'Access card'], ['other', 'Other']]
export const EXPENSE_CATEGORY = [['travel', 'Travel'], ['fuel', 'Fuel'], ['food', 'Food'], ['stay', 'Stay'], ['supplies', 'Supplies'], ['software', 'Software'], ['other', 'Other']]
export const TICKET_CATEGORY = [['payroll', 'Payroll'], ['leave', 'Leave'], ['documents', 'Documents'], ['assets', 'Assets'], ['policy', 'Policy'], ['grievance', 'Confidential concern'], ['other', 'Other']]
export const DOCUMENT_KIND = [['id_proof', 'ID proof'], ['address_proof', 'Address proof'], ['education', 'Education'], ['experience', 'Experience'], ['contract', 'Contract'], ['tax', 'Tax'], ['other', 'Other']]
export const LETTER_TYPE = [['offer', 'Offer'], ['appointment', 'Appointment'], ['experience', 'Experience'], ['relieving', 'Relieving'], ['salary_certificate', 'Salary certificate'], ['other', 'Other']]
export const KUDOS_BADGE = [['Team player', 'Team player'], ['Above and beyond', 'Above and beyond'], ['Problem solver', 'Problem solver'], ['Customer hero', 'Customer hero']]
export const WEEKDAYS = [[1, 'Mon'], [2, 'Tue'], [3, 'Wed'], [4, 'Thu'], [5, 'Fri'], [6, 'Sat'], [0, 'Sun']]

export const labelOf = (options, value) => options.find(([v]) => v === value)?.[1] || value || '–'
export const statusOptions = (map) => Object.entries(map).map(([value, [label]]) => [value, label])
