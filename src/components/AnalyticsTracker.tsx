// src/components/AnalyticsTracker.tsx
'use client'

import { useEffect, useRef } from 'react'
import { usePathname, useSearchParams } from 'next/navigation'
import { captureFbclidFromUrl, trackContact, trackPageView } from '@/lib/tracking'

export default function AnalyticsTracker() {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const lastUrlRef = useRef<string>('')

  // 1. SPA Route değişiminde page_view gönder (title güncellendikten sonra)
  useEffect(() => {
    captureFbclidFromUrl()
    const currentUrl = `${pathname}${searchParams?.toString() ? `?${searchParams.toString()}` : ''}`
    if (lastUrlRef.current === currentUrl) return
    lastUrlRef.current = currentUrl

    const timer = window.setTimeout(() => {
      trackPageView()
    }, 100)

    return () => window.clearTimeout(timer)
  }, [pathname, searchParams])

  // 2. Sitedeki tüm WhatsApp ve Instagram link tıklamalarını otomatik yakala
  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null
      const anchor = target?.closest('a[href]') as HTMLAnchorElement | null
      if (!anchor) return

      const href = (anchor.getAttribute('href') || '').toLowerCase()
      if (
        href.includes('wa.me') ||
        href.includes('api.whatsapp.com') ||
        href.includes('whatsapp.com')
      ) {
        trackContact('whatsapp')
      } else if (href.includes('instagram.com')) {
        trackContact('instagram')
      }
    }

    document.addEventListener('click', handleClick, { capture: true })
    return () => document.removeEventListener('click', handleClick, { capture: true })
  }, [])

  return null
}