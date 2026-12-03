import './globals.css'
import { AuthProvider } from '@webfudge/auth'
import LayoutContent from '../components/LayoutContent'
import { CONNECT_SITE } from '../lib/site'
import { THEME_INIT_SCRIPT } from '../lib/theme'

export const viewport = { themeColor: CONNECT_SITE.themeColor, width: 'device-width', initialScale: 1 }

export const metadata = {
  title: { default: CONNECT_SITE.name, template: `%s | ${CONNECT_SITE.name}` },
  description: CONNECT_SITE.description,
  applicationName: CONNECT_SITE.name,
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
