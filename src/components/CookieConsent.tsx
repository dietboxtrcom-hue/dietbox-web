// src/components/CookieConsent.tsx
'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Cookie, Settings2, Check } from 'lucide-react'
import { getStoredConsent, saveConsentPreferences } from '@/lib/tracking'

export default function CookieConsent() {
  const pathname = usePathname()
  const isInternalRoute =
    pathname?.startsWith('/admin') || pathname?.startsWith('/kurye')

  const [visible, setVisible] = useState(false)
  const [showDetails, setShowDetails] = useState(false)
  const [analytics, setAnalytics] = useState(true)
  const [marketing, setMarketing] = useState(true)

  useEffect(() => {
    if (isInternalRoute) {
      setVisible(false)
      return
    }
    const existing = getStoredConsent()
    if (!existing) {
      setVisible(true)
    }
  }, [isInternalRoute])

  if (isInternalRoute || !visible) return null

  const handleAcceptAll = () => {
    saveConsentPreferences({ analytics: true, marketing: true })
    setVisible(false)
  }

  const handleRejectAll = () => {
    saveConsentPreferences({ analytics: false, marketing: false })
    setVisible(false)
  }

  const handleSaveCustom = () => {
    saveConsentPreferences({ analytics, marketing })
    setVisible(false)
  }

  return (
    <div className="fixed bottom-4 left-4 right-4 sm:left-6 sm:right-auto sm:max-w-lg z-50">
      <div className="bg-slate-950 text-white rounded-2xl p-5 shadow-2xl border border-white/10 space-y-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0 mt-0.5">
            <Cookie className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <h3 className="text-sm font-extrabold">Çerez Tercihleriniz</h3>
            <p className="text-xs text-slate-300 leading-relaxed">
              DietBox olarak deneyiminizi geliştirmek, site trafiğini analiz etmek ve size özel
              kampanyalar sunmak için çerezler kullanıyoruz. Detaylar için{' '}
              <Link
                href="/kurumsal/kvkk"
                className="underline text-emerald-400 hover:text-emerald-300"
              >
                KVKK &amp; Çerez Politikamızı
              </Link>{' '}
              inceleyebilirsiniz.
            </p>
          </div>
        </div>

        {showDetails && (
          <div className="bg-white/5 border border-white/10 rounded-xl p-3.5 space-y-3 text-xs">
            <div className="flex items-center justify-between gap-3">
              <div>
                <strong className="block text-white">Zorunlu Çerezler</strong>
                <span className="text-[11px] text-slate-400">
                  Sepet, oturum ve güvenlik için her zaman aktiftir.
                </span>
              </div>
              <span className="text-[10px] font-extrabold uppercase bg-emerald-500/20 text-emerald-300 px-2 py-0.5 rounded-full">
                Aktif
              </span>
            </div>

            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <div>
                <strong className="block text-white">Analitik Çerezler</strong>
                <span className="text-[11px] text-slate-400">
                  Ziyaretçi ve performans ölçümü (Google Analytics 4).
                </span>
              </div>
              <input
                type="checkbox"
                checked={analytics}
                onChange={(e) => setAnalytics(e.target.checked)}
                className="w-4 h-4 accent-emerald-500 cursor-pointer"
              />
            </label>

            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <div>
                <strong className="block text-white">Pazarlama ve Reklam Çerezleri</strong>
                <span className="text-[11px] text-slate-400">
                  Kişiselleştirilmiş reklam ve dönüşüm ölçümü (Google Ads, Meta).
                </span>
              </div>
              <input
                type="checkbox"
                checked={marketing}
                onChange={(e) => setMarketing(e.target.checked)}
                className="w-4 h-4 accent-emerald-500 cursor-pointer"
              />
            </label>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleAcceptAll}
            className="flex-1 bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-extrabold text-xs px-4 py-2.5 rounded-xl transition inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Check className="w-3.5 h-3.5" />
            Tümünü Kabul Et
          </button>

          {showDetails ? (
            <button
              type="button"
              onClick={handleSaveCustom}
              className="bg-white/15 hover:bg-white/25 text-white font-bold text-xs px-3.5 py-2.5 rounded-xl transition cursor-pointer"
            >
              Seçimi Kaydet
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setShowDetails(true)}
              className="bg-white/10 hover:bg-white/20 text-white font-bold text-xs px-3.5 py-2.5 rounded-xl transition inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Settings2 className="w-3.5 h-3.5" />
              Tercihler
            </button>
          )}

          <button
            type="button"
            onClick={handleRejectAll}
            className="bg-transparent hover:bg-white/10 border border-white/20 text-slate-300 font-bold text-xs px-3.5 py-2.5 rounded-xl transition cursor-pointer"
          >
            Reddet
          </button>
        </div>
      </div>
    </div>
  )
}