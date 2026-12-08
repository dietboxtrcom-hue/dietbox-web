// src/app/layout.tsx
import type { Metadata } from 'next'
import { Suspense } from 'react'
import { Geist, Geist_Mono } from 'next/font/google'
import './globals.css'
import CookieConsent from '@/components/CookieConsent'
import ActivityTracker from '@/components/ActivityTracker'
import AnalyticsTracker from '@/components/AnalyticsTracker'
import SitePopup, { SitePopupConfig } from '@/components/SitePopup'
import { createAdminClient } from '@/lib/supabase/server'
import { Analytics } from '@vercel/analytics/next'
import { SpeedInsights } from '@vercel/speed-insights/next'

const geistSans = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin'],
})

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
})

// Next.js 16.4+ canlı Supabase sorgularında Blocking Route uyarısını kapatır
export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'DietBox | Diyetisyen Kontrolünde Günlük Taze Diyet Yemek Paketleri',
  description:
    'Kişiye özel kalori hesaplamalı, her sabah kapınıza taze teslim edilen sağlıklı diyet yemek paketleri.',
}

const GTM_ID = 'GTM-PH4V5WJ'

const CONSENT_INIT_SCRIPT = `
  window.dataLayer = window.dataLayer || [];
  function gtag(){dataLayer.push(arguments);}
  gtag('consent', 'default', {
    ad_storage: 'denied',
    ad_user_data: 'denied',
    ad_personalization: 'denied',
    analytics_storage: 'denied',
    wait_for_update: 500
  });
  try {
    var saved = localStorage.getItem('dietbox_cookie_consent_v2');
    if (saved) {
      var prefs = JSON.parse(saved);
      gtag('consent', 'update', {
        ad_storage: prefs.marketing ? 'granted' : 'denied',
        ad_user_data: prefs.marketing ? 'granted' : 'denied',
        ad_personalization: prefs.marketing ? 'granted' : 'denied',
        analytics_storage: prefs.analytics ? 'granted' : 'denied'
      });
    }
  } catch (e) {}
`

const GTM_HEAD_SCRIPT = `(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':
new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],
j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src=
'https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);
})(window,document,'script','dataLayer','${GTM_ID}');`

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  let gscVerification: string | null = null
  let popupConfig: SitePopupConfig | null = null

  try {
    const supabase = createAdminClient()
    const [trackRes, popRes] = await Promise.all([
      supabase.from('system_settings').select('value').eq('key', 'tracking_config').single(),
      supabase.from('system_settings').select('value').eq('key', 'site_popup_config').single(),
    ])
    const tVal = trackRes.data?.value
    if (tVal?.is_enabled !== false && tVal?.gsc_verification) {
      gscVerification = tVal.gsc_verification
    }
    popupConfig = popRes.data?.value || null
  } catch {
    gscVerification = null
    popupConfig = null
  }

  return (
    <html
      lang="tr"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased scroll-smooth`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: CONSENT_INIT_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: GTM_HEAD_SCRIPT }} />
        {gscVerification && (
          <meta name="google-site-verification" content={gscVerification} />
        )}
      </head>
      <body
        suppressHydrationWarning
        className="min-h-full flex flex-col bg-slate-50 text-slate-900"
      >
        <noscript>
          <iframe
            src={`https://www.googletagmanager.com/ns.html?id=${GTM_ID}`}
            height="0"
            width="0"
            style={{ display: 'none', visibility: 'hidden' }}
          />
        </noscript>
        <Suspense fallback={null}>
          <AnalyticsTracker />
        </Suspense>
        <CookieConsent />
        <ActivityTracker />
        <SitePopup config={popupConfig} />
        {children}
        <Analytics />
        <SpeedInsights />
      </body>
    </html>
  )
}