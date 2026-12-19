'use client'

import { Children, Fragment, isValidElement, useMemo, useState } from 'react'
import { Select } from './Select'

function textOf(node) {
  if (node == null || typeof node === 'boolean') return ''
  if (Array.isArray(node)) return node.map(textOf).join('')
  if (isValidElement(node)) return textOf(node.props.children)
  return String(node)
}

/** Flatten <option>, <optgroup> and fragments (any nesting, conditionals, arrays) into option rows. */
function collect(children, out = []) {
  Children.forEach(children, (child) => {
    if (!isValidElement(child)) return
    if (child.type === Fragment || child.type === 'optgroup') return collect(child.props.children, out)
    if (child.type === 'option') {
      const label = textOf(child.props.children)
      out.push({
        value: child.props.value != null ? String(child.props.value) : label,
        label,
        disabled: !!child.props.disabled,
      })
    }
  })
  return out
}

const LAYOUT_CLASS = /^(?:[a-z]+:)*(?:w|min-w|max-w|flex|flex-1|flex-shrink-0|shrink-0|grow)(?:-|$)/

/**
 * Drop-in for a native <select>: keeps <option> children and an onChange(e) that reads
 * e.target.value, but renders the shared custom Select. Use <Select options=…/> in new code.
 */
export function SelectField({
  children,
  className = '',
  value,
  defaultValue,
  onChange,
  disabled,
  required,
  id,
  name,
  'aria-label': ariaLabel,
  label,
  placeholder,
  error,
}) {
  const [inner, setInner] = useState(defaultValue != null ? String(defaultValue) : '')
  const controlled = value !== undefined
  const current = controlled ? (value == null ? '' : String(value)) : inner

  const rows = useMemo(() => collect(children), [children])
  const emptyRow = rows.find((r) => r.value === '')
  const options = rows.filter((r) => r.value !== '')
  const containerClassName = String(className)
    .split(/\s+/)
    .filter((c) => LAYOUT_CLASS.test(c))
    .join(' ')

  return (
    <Select
      id={id}
      name={name}
      aria-label={ariaLabel}
      label={label}
      error={error}
      required={required}
      disabled={disabled}
      options={options}
      value={current}
      placeholder={placeholder ?? emptyRow?.label ?? 'Select'}
      allowEmpty={!!emptyRow}
      containerClassName={containerClassName}
      onChange={(v) => {
        if (!controlled) setInner(v)
        onChange?.({ target: { value: v, name, id }, currentTarget: { value: v, name, id } })
      }}
    />
  )
}

export default SelectField
