'use client'

import { useState } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { Input } from './Input'

/** `Input` for a password, with an eye button to show what was typed. */
export function PasswordInput({ label = 'Password', ...props }) {
  const [show, setShow] = useState(false)
  const Icon = show ? EyeOff : Eye
  return (
    <Input
      {...props}
      label={label}
      type={show ? 'text' : 'password'}
      trailing={(
        <button type="button" onClick={() => setShow((v) => !v)} aria-label={show ? 'Hide password' : 'Show password'} className="grid h-8 w-8 place-items-center rounded-full text-ink-3 transition-colors hover:bg-canvas hover:text-ink">
          <Icon className="h-4 w-4" />
        </button>
      )}
    />
  )
}

export default PasswordInput
