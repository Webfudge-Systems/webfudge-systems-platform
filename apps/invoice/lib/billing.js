import { createBillingService } from '@webfudge/ui'
import { request } from './api'

/** The shared billing pages (editor, details) talk to the server through this app's signed-in request. */
export const billingService = createBillingService(request)
