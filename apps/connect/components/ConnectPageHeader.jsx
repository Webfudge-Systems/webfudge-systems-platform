'use client'

import { AppPageHeader } from '@webfudge/ui'
import notificationService from '../lib/notificationService'

/** The same page header Grow and Projects use. */
export default function ConnectPageHeader(props) {
  return <AppPageHeader {...props} notificationService={notificationService} />
}
