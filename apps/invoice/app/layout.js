import './globals.css'
import { AuthProvider } from '@webfudge/auth'
import LayoutContent from '../components/LayoutContent'
import { INVOICE_SITE } from '../lib/site'

export const viewport = { themeColor: INVOICE_SITE.themeColor, width: 'device-width', initialScale: 1 }

const siteUrl = (process.env.NEXT_PUBLIC_INVOICE_APP_URL || 'http://localhost:3010').replace(/\/$/, '')
const shareImage = '/favicon/web-app-manifest-512x512.png'

export const metadata = {
  metadataBase: new URL(siteUrl),
  title: { default: INVOICE_SITE.name, template: `%s | ${INVOICE_SITE.name}` },
  description: INVOICE_SITE.description,
  applicationName: INVOICE_SITE.name,
  appleWebApp: { capable: true, statusBarStyle: 'default', title: INVOICE_SITE.name },
  formatDetection: { telephone: false },
  openGraph: {
    title: INVOICE_SITE.name,
    description: INVOICE_SITE.description,
    type: 'website',
    images: [{ url: shareImage, width: 512, height: 512, alt: INVOICE_SITE.name }],
  },
  twitter: { card: 'summary', title: INVOICE_SITE.name, description: INVOICE_SITE.description, images: [shareImage] },
  // A signed-in workspace: never indexed. The public page for Connect is on the landing site.
  robots: { index: false, follow: false, nocache: true },
  icons: {
    icon: [
      { url: '/favicon/favicon.svg', type: 'image/svg+xml' },
      { url: '/favicon/favicon-96x96.png', sizes: '96x96', type: 'image/png' },
    ],
    apple: [{ url: '/favicon/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
    shortcut: ['/favicon/favicon.svg'],
  },
  manifest: '/favicon/site.webmanifest',
}

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        <AuthProvider>
          <LayoutContent>{children}</LayoutContent>
        </AuthProvider>
      </body>
    </html>
  )
}
