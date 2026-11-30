// src/components/SitePopup.tsx
'use client'

import { useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'
import Link from 'next/link'
import { X, Clock, ArrowRight } from 'lucide-react'

export interface SitePopupConfig {
  is_active: boolean
  version_id?: string
  title?: string
  content?: string
  image_url?: string
  button_text?: string
  button_url?: string
  duration_seconds?: number
  target_pages?: string[]
}

const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000

export default function SitePopup({ config }: { config: SitePopupConfig | null }) {
  const pathname = usePathname()
  const [visible, setVisible] = useState(false)
  const [secondsLeft, setSecondsLeft] = useState<number>(0)

  useEffect(() => {
    if (!config || !config.is_active) return
    if (!pathname || pathname.startsWith('/admin') || pathname.startsWith('/kurye')) return

    const targets =
      Array.isArray(config.target_pages) && config.target_pages.length > 0
        ? config.target_pages
        : ['all']

    const pageMatches =
      targets.includes('all') ||
      targets.some((t) => {
        if (t === '/') return pathname === '/'
        return pathname === t || pathname.startsWith(`${t}/`)
      })

    if (!pageMatches) return

    const storageKey = `dietbox_popup_seen_${config.version_id || 'v1'}`
    try {
      const lastSeen = localStorage.getItem(storageKey)
      if (lastSeen && Date.now() - Number(lastSeen) < TWENTY_FOUR_HOURS_MS) {
        return
      }
      localStorage.setItem(storageKey, String(Date.now()))
    } catch {
      // localStorage erişilemezse yine göster
    }

    const dur = Math.max(0, Number(config.duration_seconds || 0))
    setSecondsLeft(dur)
    setVisible(true)
  }, [config, pathname])

  useEffect(() => {
    if (!visible || secondsLeft <= 0) return
    const timer = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer)
          setVisible(false)
          return 0
        }
        return prev - 1
      })
    }, 1000)
    return () => clearInterval(timer)
  }, [visible, secondsLeft])

  if (!visible || !config) return null

  return (
    <div
      onClick={() => setVisible(false)}
      className="fixed inset-0 z-[90] bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative bg-white rounded-3xl max-w-lg w-full overflow-hidden shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 duration-200"
      >
        {/* Sağ Üst Kolay Kapatma Tuşu */}
        <button
          type="button"
          onClick={() => setVisible(false)}
          aria-label="Kapat"
          className="absolute top-3.5 right-3.5 z-10 w-10 h-10 rounded-full bg-slate-900/85 hover:bg-red-600 text-white flex items-center justify-center shadow-lg transition cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        {config.image_url && (
          <div className="aspect-[16/9] w-full bg-slate-100 overflow-hidden">
            <img
              src={config.image_url}
              alt={config.title || 'DietBox Duyuru'}
              className="w-full h-full object-cover"
            />
          </div>
        )}

        <div className="p-6 sm:p-7 space-y-4">
          {config.title && (
            <h3 className="text-xl font-black text-slate-900 pr-8 leading-snug">
              {config.title}
            </h3>
          )}

          {config.content && (
            <p className="text-sm text-slate-600 leading-relaxed whitespace-pre-line">
              {config.content}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            {config.button_text && config.button_url ? (
              <Link
                href={config.button_url}
                onClick={() => setVisible(false)}
                className="bg-[#51a885] hover:bg-[#3f8d6d] text-white font-bold text-xs px-5 py-3 rounded-xl inline-flex items-center gap-2 transition"
              >
                <span>{config.button_text}</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => setVisible(false)}
                className="bg-[#0d1f18] hover:bg-slate-800 text-white font-bold text-xs px-5 py-3 rounded-xl cursor-pointer transition"
              >
                Tamam, Anladım
              </button>
            )}

            {secondsLeft > 0 && (
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-400">
                <Clock className="w-3.5 h-3.5" />
                {secondsLeft} sn içinde kapanır
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}