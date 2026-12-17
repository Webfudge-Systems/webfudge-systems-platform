import './globals.css'
import { AuthProvider } from '@webfudge/auth'
import LayoutContent from '../components/LayoutContent'
import { INVOICE_SITE } from '../lib/site'
import { THEME_INIT_SCRIPT } from '../lib/theme'

export const viewport = { themeColor: INVOICE_SITE.themeColor, width: 'device-width', initialScale: 1 }

export const metadata = {
  title: { default: INVOICE_SITE.name, template: `%s | ${INVOICE_SITE.name}` },
  description: INVOICE_SITE.description,
  applicationName: INVOICE_SITE.name,
  robots: { index: false, follow: false },
  icons: { icon: [{ url: '/favicon/favicon.svg', type: 'image/svg+xml' }] },
}

export default function RootLayout({ children }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body>
        <AuthProvider>
          <LayoutContent>{children}</LayoutContent>
        </AuthProvider>
      </body>
    </html>
  )
}
