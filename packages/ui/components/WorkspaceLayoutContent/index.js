'use client'

import { AppShell } from '../../layouts'
import { PwaInstallPrompt } from '../PwaInstallPrompt'
import { AccessDeniedPanel } from '../AccessDeniedPanel'
import { SaasAccessGate } from '../SaasAccessGate'
import { FudgeAssistant } from '../FudgeAssistant'

/**
 * Shared layout shell used by PM, CRM, and Accounts `LayoutContent` files.
 *
 * Each app passes its app-specific sidebar, PWA name/key, and the result of
 * its own RBAC check as `canView`.  App-specific extras (e.g. PM's FAB) can
 * be passed via `extras`.  To fully customise the denied state, pass
 * `deniedContent` — otherwise `AccessDeniedPanel` renders with the given
 * `deniedTitle`/`deniedDescription`/`deniedVariant` props.
 *
 * @param {{
 *   sidebar: React.ComponentType,
 *   appName?: string,
 *   pwaStorageKey?: string,
 *   showPwa?: boolean,
 *   canView: boolean,
 *   deniedTitle?: string,
 *   deniedDescription?: string,
 *   deniedVariant?: 'centered' | 'card',
 *   deniedContent?: React.ReactNode,
 *   extras?: React.ReactNode,
 *   sidebarBehavior?: 'collapse' | 'hide',
 *   sidebarBranding?: {
 *     logoPath: string,
 *     productName?: string,
 *     companyName?: string,
 *     brandName?: string,
 *     homeHref?: string,
 *   },
 *   sidebarTone?: 'light' | 'dark',
 *   saasApp?: 'crm' | 'pm' | 'connect' | 'invoice' | 'ads' | 'people',
 *   assistant?: boolean,
 *   children: React.ReactNode,
 * }} props
 */
export function WorkspaceLayoutContent({
  sidebar,
  appName,
  pwaStorageKey,
  showPwa = true,
  canView,
  deniedTitle,
  deniedDescription,
  deniedVariant = 'centered',
  deniedContent,
  extras,
  sidebarBehavior = 'collapse',
  sidebarBranding,
  sidebarTone,
  /** SaaS only: app key whose trial / plan state is checked (banner or lock screen). */
  saasApp,
  /** Fudge Nexa chat launcher (SaaS only, and only when the backend has AI on). Off with assistant={false}. */
  assistant = true,
  children,
}) {
  return (
    <AppShell
      sidebar={sidebar}
      sidebarBehavior={sidebarBehavior}
      sidebarBranding={sidebarBranding}
      sidebarTone={sidebarTone}
    >
      {showPwa && appName && pwaStorageKey && (
        <PwaInstallPrompt appName={appName} storageKey={pwaStorageKey} />
      )}
      {canView ? (
        <SaasAccessGate app={saasApp}>
          {children}
          {extras}
          {assistant && <FudgeAssistant app={saasApp || 'crm'} />}
        </SaasAccessGate>
      ) : (
        deniedContent ?? (
          <AccessDeniedPanel
            title={deniedTitle}
            description={deniedDescription}
            variant={deniedVariant}
          />
        )
      )}
    </AppShell>
  )
}

export default WorkspaceLayoutContent
