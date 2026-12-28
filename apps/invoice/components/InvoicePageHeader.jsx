'use client'

import { AppPageHeader } from '@webfudge/ui'
import notificationService from '../lib/notificationService'

/** The same page header Grow, Projects and Connect use. */
export default function InvoicePageHeader(props) {
  return <AppPageHeader {...props} notificationService={notificationService} />
}
