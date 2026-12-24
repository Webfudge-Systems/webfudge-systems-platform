export const OBJECTIVES = [
  { value: 'leads', label: 'Leads', help: 'Collect enquiries with an instant form.', result: 'Leads' },
  { value: 'sales', label: 'Sales', help: 'Drive purchases on your website.', result: 'Purchases' },
  { value: 'traffic', label: 'Traffic', help: 'Send people to a page or landing page.', result: 'Link clicks' },
  { value: 'awareness', label: 'Awareness', help: 'Reach as many people as possible.', result: 'Engaged reach' },
  { value: 'engagement', label: 'Engagement', help: 'Get likes, comments and messages.', result: 'Engagements' },
]
export const OBJECTIVE_LABEL = Object.fromEntries(OBJECTIVES.map((o) => [o.value, o.label]))
export const RESULT_LABEL = Object.fromEntries(OBJECTIVES.map((o) => [o.value, o.result]))

/** [label, Badge variant] */
export const CAMPAIGN_STATUS = {
  draft: ['Draft', 'default'],
  scheduled: ['Scheduled', 'info'],
  active: ['Active', 'success'],
  paused: ['Paused', 'warning'],
  completed: ['Completed', 'default'],
  error: ['Needs attention', 'danger'],
  archived: ['Archived', 'default'],
}
export const AD_STATUS = { ...CAMPAIGN_STATUS, in_review: ['In review', 'info'], rejected: ['Rejected', 'danger'] }
export const ACCOUNT_STATUS = {
  connected: ['Connected', 'success'],
  needs_reauth: ['Reconnect needed', 'warning'],
  error: ['Error', 'danger'],
  disconnected: ['Disconnected', 'default'],
}
export const CREATIVE_STATUS = { ready: ['Ready', 'success'], processing: ['Processing', 'info'], rejected: ['Rejected', 'danger'] }
export const AUDIENCE_STATUS = { ready: ['Ready', 'success'], populating: ['Populating', 'info'], too_small: ['Too small', 'warning'], error: ['Error', 'danger'] }
export const LEAD_STATUS = { new: ['New', 'info'], pushed: ['In Grow', 'success'], merged: ['Matched in Grow', 'success'], failed: ['Failed', 'danger'] }

export const AUDIENCE_TYPE = { saved: 'Saved', custom_list: 'Customer list', website: 'Website visitors', lookalike: 'Lookalike' }

export const COUNTRIES = [['IN', 'India'], ['AE', 'United Arab Emirates'], ['US', 'United States'], ['GB', 'United Kingdom'], ['SG', 'Singapore'], ['AU', 'Australia']]
export const ASPECTS = ['1:1', '4:5', '9:16', '1.91:1', '16:9']
export const BREAKDOWNS = [
  { value: 'none', label: 'No breakdown' }, { value: 'age', label: 'Age' }, { value: 'gender', label: 'Gender' },
  { value: 'placement', label: 'Placement or network' }, { value: 'device', label: 'Device' },
]

/** Where to create what Fudge Ads needs, per platform. Change a link here, not in the pages. */
export const ACCOUNT_LINKS = {
  meta: {
    businessManager: { label: 'Open Meta Business Suite', href: 'https://business.facebook.com/' },
    adsManager: { label: 'Open Meta Ads Manager', href: 'https://adsmanager.facebook.com/' },
    billing: { label: 'Add a payment method', href: 'https://business.facebook.com/billing_hub/' },
  },
  google: {
    signUp: { label: 'Open Google Ads', href: 'https://ads.google.com/' },
    billing: { label: 'Add a payment method', href: 'https://ads.google.com/aw/billing/summary' },
    manager: { label: 'Open Google Ads manager accounts', href: 'https://ads.google.com/home/tools/manager-accounts/' },
  },
}
