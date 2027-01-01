'use client'

import { useMemo } from 'react'
import { Select } from '@webfudge/ui'

function getUserLabel(user) {
  const fullName = [user?.firstName, user?.lastName].filter(Boolean).join(' ').trim()
  if (fullName) return fullName
  if (user?.username) return user.username
  if (user?.email) return user.email
  return 'Unknown User'
}

function getUserOptionLabel(user) {
  const name = getUserLabel(user)
  if (user?.email && user.email !== name) {
    return `${name} (${user.email})`
  }
  return name
}

export default function TransferUserSelect({
  users = [],
  excludeUserId,
  value,
  onChange,
  disabled = false,
  label = 'Who takes over their open work?',
  helperText = 'Their leads, deals, projects and tasks move to this person.',
}) {
  const options = useMemo(() => {
    return users
      .filter((user) => {
        if (excludeUserId == null) return true
        return String(user?.id) !== String(excludeUserId)
      })
      .map((user) => ({
        value: String(user.id),
        label: getUserOptionLabel(user),
      }))
  }, [excludeUserId, users])

  return (
    <div className="space-y-1.5">
      <Select
        label={label}
        value={value}
        onChange={onChange}
        disabled={disabled || options.length === 0}
        placeholder="Choose a person"
        searchPlaceholder="Search people"
        searchable
        options={options}
      />
      {helperText ? <p className="text-xs text-ink-2">{helperText}</p> : null}
      {options.length === 0 ? (
        <p className="text-xs text-sand-ink">There is nobody else to take it over yet.</p>
      ) : null}
    </div>
  )
}
