'use client'

import { InlineNotice, Select, UpgradePrompt, planErrorDetails } from '@webfudge/ui'
import { aiErrorMessage } from '../../lib/api/smartTriageService'

export const PRIORITIES = [
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
]
export const LANGUAGES = [
  { value: 'en', label: 'English' },
  { value: 'hi', label: 'हिन्दी' },
  { value: 'mr', label: 'मराठी' },
]

export { plural, dayMonth as fmtDate } from '../shared'

export const toError = (e) => {
  const plan = planErrorDetails(e)
  return plan ? { plan } : { message: aiErrorMessage(e) }
}

export function ErrorNotice({ error }) {
  if (!error) return null
  return error.plan ? <UpgradePrompt {...error.plan} compact /> : <InlineNotice tone="error">{error.message}</InlineNotice>
}

/** The language Nexa writes its reasons and task titles in. */
export function LanguageField({ value, onChange }) {
  return (
    <div className="flex items-center gap-2">
      <span className="whitespace-nowrap text-xs text-ink-2">Nexa writes in</span>
      <Select aria-label="Language Nexa writes in" containerClassName="w-32" allowEmpty={false} value={value} onChange={onChange} options={LANGUAGES} />
    </div>
  )
}
