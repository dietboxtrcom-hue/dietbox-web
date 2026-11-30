// src/components/admin/PopupManager.tsx
'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Save, Megaphone, RefreshCw } from 'lucide-react'

const TARGET_OPTIONS = [
  { key: 'all', label: 'Tüm Sayfalar' },
  { key: '/', label: 'Sadece Anasayfa' },
  { key: '/paketler', label: 'Paketler Sayfası' },
  { key: '/fiyatlarimiz', label: 'Fiyatlarımız' },
  { key: '/odeme', label: 'Ödeme Sayfası' },
  { key: '/hesabim', label: 'Hesabım' },
]

export default function PopupManager() {
  const [saving, setSaving] = useState(false)
  const [config, setConfig] = useState({
    is_active: false,
    version_id: 'v1',
    title: '',
    content: '',
    image_url: '',
    button_text: 'Paketleri İncele',
    button_url: '/paketler',
    duration_seconds: 10,
    target_pages: ['all'] as string[],
  })

  useEffect(() => {
    const load = async () => {
      const supabase = createClient()
      const { data } = await supabase
        .from('system_settings')
        .select('value')
        .eq('key', 'site_popup_config')
        .single()
      if (data?.value) {
        setConfig((prev) => ({ ...prev, ...data.value }))
      }
    }
    load()
  }, [])

  const toggleTarget = (key: string) => {
    if (key === 'all') {
      setConfig({ ...config, target_pages: ['all'] })
      return
    }
    const filtered = config.target_pages.filter((p) => p !== 'all')
    const next = filtered.includes(key)
      ? filtered.filter((p) => p !== key)
      : [...filtered, key]
    setConfig({ ...config, target_pages: next.length > 0 ? next : ['all'] })
  }

  const handleSave = async (e: React.FormEvent, resetTimer = false) => {
    e.preventDefault()
    setSaving(true)
    const nextConfig = {
      ...config,
      version_id: resetTimer ? `v_${Date.now()}` : config.version_id || 'v1',
    }
    try {
      const res = await fetch('/api/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'save_system_setting',
          payload: { key: 'site_popup_config', value: nextConfig },
        }),
      })
      if (res.ok) {
        setConfig(nextConfig)
        alert(
          resetTimer
            ? 'Popup kaydedildi ve 24 saat sayacı sıfırlandı (tüm ziyaretçilere yeniden görünür)!'
            : 'Popup ayarları kaydedildi!'
        )
      } else {
        alert('Kaydedilemedi.')
      }
    } finally {
      setSaving(false)
    }
  }

  return (
    <form
      onSubmit={(e) => handleSave(e, false)}
      className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm space-y-5 max-w-3xl"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-2xl bg-amber-100 text-amber-800 flex items-center justify-center">
            <Megaphone className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-extrabold text-slate-900">Site İçi Popup Duyuru Yönetimi</h2>
            <p className="text-xs text-slate-500">
              Aktif edildiğinde her ziyaretçiye 24 saatte 1 kez, belirlediğiniz sayfalarda ve saniye kadar gösterilir.
            </p>
          </div>
        </div>

        <label className="flex items-center gap-2 bg-slate-100 px-3.5 py-2 rounded-xl cursor-pointer">
          <input
            type="checkbox"
            checked={config.is_active}
            onChange={(e) => setConfig({ ...config, is_active: e.target.checked })}
            className="w-4 h-4 accent-emerald-600"
          />
          <span className="text-xs font-extrabold text-slate-900">
            {config.is_active ? 'Popup Yayında (Aktif)' : 'Popup Kapalı (Pasif)'}
          </span>
        </label>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="sm:col-span-2">
          <label className="block text-xs font-bold text-slate-700 mb-1">Popup Başlığı</label>
          <input
            type="text"
            placeholder="Örn: Yılbaşı Detoks Kampanyası Başladı!"
            value={config.title}
            onChange={(e) => setConfig({ ...config, title: e.target.value })}
            className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-sm font-bold"
          />
        </div>

        <div className="sm:col-span-2">
          <label className="block text-xs font-bold text-slate-700 mb-1">Duyuru İçeriği</label>
          <textarea
            rows={4}
            placeholder="Ziyaretçilere göstermek istediğiniz duyuru metni..."
            value={config.content}
            onChange={(e) => setConfig({ ...config, content: e.target.value })}
            className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-xs"
          />
        </div>

        <div className="sm:col-span-2 space-y-1.5">
          <label className="block text-xs font-bold text-slate-700">
            Görsel (Opsiyonel — URL veya Bilgisayardan Yükle)
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              placeholder="https://..."
              value={config.image_url}
              onChange={(e) => setConfig({ ...config, image_url: e.target.value })}
              className="flex-1 border border-slate-300 rounded-xl px-3.5 py-2 text-xs"
            />
            <label className="bg-slate-900 text-white text-xs font-bold px-3.5 py-2 rounded-xl cursor-pointer shrink-0">
              Resim Yükle
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0]
                  if (!file) return
                  const fd = new FormData()
                  fd.append('file', file)
                  const res = await fetch('/api/upload', { method: 'POST', body: fd })
                  const data = await res.json()
                  if (res.ok && data.url) setConfig({ ...config, image_url: data.url })
                }}
              />
            </label>
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">Buton Metni (Opsiyonel)</label>
          <input
            type="text"
            placeholder="Örn: Kampanyayı İncele"
            value={config.button_text}
            onChange={(e) => setConfig({ ...config, button_text: e.target.value })}
            className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-xs"
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">Buton Linki (URL)</label>
          <input
            type="text"
            placeholder="/paketler"
            value={config.button_url}
            onChange={(e) => setConfig({ ...config, button_url: e.target.value })}
            className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-xs"
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">
            Ekranda Kalma Süresi (Saniye — 0 ise sadece X ile kapanır)
          </label>
          <input
            type="number"
            min={0}
            max={120}
            value={config.duration_seconds}
            onChange={(e) => setConfig({ ...config, duration_seconds: Number(e.target.value) })}
            className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-sm font-bold"
          />
        </div>

        <div className="sm:col-span-2 space-y-2">
          <label className="block text-xs font-bold text-slate-700">
            Hangi Sayfalarda Gösterilsin?
          </label>
          <div className="flex flex-wrap gap-2">
            {TARGET_OPTIONS.map((opt) => {
              const active = config.target_pages.includes(opt.key)
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => toggleTarget(opt.key)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold border cursor-pointer transition ${
                    active
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-white text-slate-700 border-slate-300 hover:border-emerald-400'
                  }`}
                >
                  {opt.label}
                </button>
              )
            })}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
        <button
          type="button"
          disabled={saving}
          onClick={(e) => handleSave(e, true)}
          className="bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 font-bold px-4 py-2.5 rounded-xl text-xs inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Yeni Duyuru Olarak Yayınla (24s Sayacını Sıfırla)
        </button>

        <button
          type="submit"
          disabled={saving}
          className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-6 py-2.5 rounded-xl text-xs inline-flex items-center gap-2 cursor-pointer"
        >
          <Save className="w-4 h-4" />
          {saving ? 'Kaydediliyor...' : 'Popup Ayarlarını Kaydet'}
        </button>
      </div>
    </form>
  )
}