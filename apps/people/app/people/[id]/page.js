'use client'

import { use } from 'react'
import Profile from '../../../components/Profile'
import { screen } from '../../../components/shared'

const Screen = screen('directory', 'Employee', Profile)

export default function EmployeePage({ params }) {
  // Next 14 passes params as a plain object, Next 15 as a promise.
  const { id } = typeof params?.then === 'function' ? use(params) : params
  return <Screen id={id} />
}
