'use client'

import { listDepartments, peopleApi } from '../lib/api'
import { EMPLOYMENT, GENDER, REGIME } from '../lib/constants'
import { today } from '../lib/format'
import { useLoad } from '../lib/useLoad'
import { FormModal } from './shared'

const SELF = ['phone', 'personalEmail', 'address', 'emergencyContact', 'skills']

/** This tax year, keyed by its first month, and the saved one when that is older. */
function taxYears(saved) {
  const [y, m] = today().split('-').map(Number)
  const now = `${m >= 4 ? y : y - 1}-04`
  return [...new Set([now, saved].filter(Boolean))].map((fy) => [fy, `April ${fy.slice(0, 4)} to March ${Number(fy.slice(0, 4)) + 1}`])
}

/** Add or edit an employee. `self` limits it to what a person may change on their own record. */
export default function EmployeeForm({ open, self, onClose, onDone }) {
  const { data: departments } = useLoad(() => (open && !self ? listDepartments().catch(() => []) : Promise.resolve([])), [Boolean(open), self])
  const { data: shifts } = useLoad(() => (open && !self ? peopleApi.shifts.list() : Promise.resolve([])), [Boolean(open), self])
  const isNew = !open?.id
  const refs = (rows) => (rows || []).map((r) => [r.id, r.name])
  const fields = [
    { name: 'firstName', label: 'First name', required: true, maxLength: 80 },
    { name: 'lastName', label: 'Last name', maxLength: 80 },
    { name: 'workEmail', label: 'Work e-mail', type: 'email', hint: isNew ? 'Links to their Fudge OS login if they already have one.' : undefined },
    { name: 'phone', label: 'Phone' },
    { name: 'designation', label: 'Job title' },
    { name: 'department', label: 'Department', type: 'select', numeric: true, placeholder: 'None', options: refs(departments) },
    { name: 'manager', label: 'Reports to', type: 'person', placeholder: 'Nobody', exclude: open?.id },
    { name: 'shift', label: 'Shift', type: 'select', numeric: true, placeholder: 'Default work week', options: refs(shifts) },
    { name: 'joinedOn', label: 'Joined on', type: 'date', default: isNew ? today() : null },
    { name: 'employmentType', label: 'Employment', type: 'select', options: EMPLOYMENT, default: 'full_time' },
    { name: 'location', label: 'Office or location', hint: 'Used for location-specific holidays.' },
    ...(isNew ? [{ name: 'startOnboarding', label: 'Start the joining checklist', type: 'checkbox', hint: 'Documents, bank details, login, laptop and policies.', default: true }] : [
      { name: 'code', label: 'Employee code' },
      { name: 'confirmedOn', label: 'Confirmed on', type: 'date' },
      { name: 'dateOfBirth', label: 'Date of birth', type: 'date', max: today() },
      { name: 'gender', label: 'Gender', type: 'select', placeholder: 'Not set', options: GENDER },
      { name: 'personalEmail', label: 'Personal e-mail', type: 'email' },
      { name: 'emergencyContact', label: 'Emergency contact' },
      { name: 'address', label: 'Address', type: 'textarea', rows: 2 },
      { name: 'skills', label: 'Skills', wide: true, hint: 'Separate with commas.' },
      { name: 'taxRegime', label: 'Tax regime', type: 'select', options: REGIME, default: 'new' },
      { name: 'declaredDeductions', label: 'Declared tax deductions a year (₹)', type: 'number', min: 0, hint: 'Counts under the old regime.', show: (v) => v.taxRegime === 'old' },
      { name: 'priorFy', label: 'Salary paid before Fudge People', type: 'select', placeholder: 'None', options: taxYears(open?.priorFy), hint: 'From your old payroll or a previous employer. Needed for the right income tax.', wide: true },
      { name: 'priorGross', label: 'Gross salary paid that year (₹)', type: 'number', min: 0, show: (v) => Boolean(v.priorFy) },
      { name: 'priorTds', label: 'Income tax already withheld (₹)', type: 'number', min: 0, show: (v) => Boolean(v.priorFy) },
      { name: 'pfEnabled', label: 'Provident fund applies', type: 'checkbox' },
    ]),
  ].filter((f) => !self || SELF.includes(f.name))

  return (
    <FormModal
      open={open && { ...open, skills: (open.skills || []).join(', ') }}
      title={isNew ? 'Add employee' : self ? 'Edit your details' : `Edit ${open?.name}`}
      size="xl"
      fields={fields}
      submitLabel={isNew ? 'Add employee' : 'Save'}
      onClose={onClose}
      onDone={onDone}
      onSubmit={(b) => peopleApi.employees.save(open?.id, b)}
    />
  )
}
