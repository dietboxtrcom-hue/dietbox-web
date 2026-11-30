// src/components/admin/AddonsManager.tsx
'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { formatTRY } from '@/lib/pricing-engine'
import { Plus, Save, Trash2, Edit3, ChevronDown, ChevronUp, Package } from 'lucide-react'

export default function AddonsManager() {
  const [addons, setAddons] = useState<any[]>([])
  const [packages, setPackages] = useState<any[]>([])
  const [pkgDropdownOpen, setPkgDropdownOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState<{
    id?: string
    title: string
    description: string
    price: string
    is_active: boolean
    target_package_ids: string[]
  }>({
    title: '',
    description: '',
    price: '',
    is_active: true,
    target_package_ids: [],
  })

  const fetchData = async () => {
    const supabase = createClient()
    const [addonRes, pkgRes] = await Promise.all([
      supabase.from('addon_products').select('*').order('title'),
      supabase.from('packages').select('id, title, is_active').order('sort_order'),
    ])
    setAddons(addonRes.data || [])
    setPackages(pkgRes.data || [])
  }

  useEffect(() => {
    fetchData()
  }, [])

  const togglePackageId = (pkgId: string) => {
    setForm((prev) => {
      const exists = prev.target_package_ids.includes(pkgId)
      return {
        ...prev,
        target_package_ids: exists
          ? prev.target_package_ids.filter((id) => id !== pkgId)
          : [...prev.target_package_ids, pkgId],
      }
    })
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    try {
      const res = await fetch('/api/admin/operations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'save_addon_product',
          payload: {
            id: form.id,
            title: form.title,
            description: form.description,
            price: Number(form.price) || 0,
            is_active: form.is_active,
            target_package_ids: form.target_package_ids,
          },
        }),
      })
      if (res.ok) {
        setForm({
          title: '',
          description: '',
          price: '',
          is_active: true,
          target_package_ids: [],
        })
        setPkgDropdownOpen(false)
        fetchData()
      } else {
        alert('Ek ürün kaydedilemedi.')
      }
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (id: string) => {
    if (!confirm('Bu ek ürünü silmek istediğinize emin misiniz?')) return
    await fetch('/api/admin/operations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'delete_addon_product', payload: { id } }),
    })
    fetchData()
  }

  const getPackageTitle = (id: string) =>
    packages.find((p) => String(p.id) === String(id))?.title || 'Paket'

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <form
        onSubmit={handleSave}
        className="lg:col-span-5 bg-white rounded-2xl p-6 border border-slate-200 shadow-sm space-y-4 h-fit"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-base font-extrabold text-slate-900">
            {form.id ? 'Ek Ürünü Düzenle' : 'Yeni Ek Ürün (Add-on) Ekle'}
          </h3>
          {form.id && (
            <button
              type="button"
              onClick={() => {
                setForm({
                  title: '',
                  description: '',
                  price: '',
                  is_active: true,
                  target_package_ids: [],
                })
                setPkgDropdownOpen(false)
              }}
              className="text-xs font-bold text-slate-500 hover:text-slate-900 cursor-pointer"
            >
              + Yeni Ekle
            </button>
          )}
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">Ürün Adı *</label>
          <input
            type="text"
            required
            placeholder="Örn: Yeşil Detoks İçecek Paketi (5 Şişe)"
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-xs font-bold"
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">Kısa Açıklama</label>
          <input
            type="text"
            placeholder="Örn: Soğuk sıkım kereviz sapı, yeşil elma, zencefil..."
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-xs"
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">Satış Fiyatı (TL) *</label>
          <input
            type="number"
            required
            placeholder="450"
            value={form.price}
            onChange={(e) => setForm({ ...form, price: e.target.value })}
            className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-sm font-extrabold"
          />
        </div>

        {/* GÖSTERİLECEĞİ PAKETLER AÇILIR MENÜSÜ */}
        <div className="space-y-1.5">
          <label className="block text-xs font-bold text-slate-700">
            Gösterileceği Paketler
          </label>
          <div className="border border-slate-300 rounded-xl overflow-hidden bg-white">
            <button
              type="button"
              onClick={() => setPkgDropdownOpen((prev) => !prev)}
              className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-bold text-slate-800 hover:bg-slate-50 cursor-pointer transition"
            >
              <span className="flex items-center gap-2 truncate">
                <Package className="w-4 h-4 text-emerald-600 shrink-0" />
                {form.target_package_ids.length === 0
                  ? 'Tüm Paketlerde Göster (Varsayılan)'
                  : `${form.target_package_ids.length} Paket Seçildi`}
              </span>
              {pkgDropdownOpen ? (
                <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
              )}
            </button>

            {pkgDropdownOpen && (
              <div className="border-t border-slate-200 bg-slate-50/60 p-2.5 space-y-2">
                <div className="flex items-center justify-between px-1 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, target_package_ids: [] })}
                    className="font-bold text-emerald-700 hover:underline cursor-pointer"
                  >
                    Tüm Paketlerde Göster
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setForm({
                        ...form,
                        target_package_ids: packages.map((p) => String(p.id)),
                      })
                    }
                    className="font-bold text-slate-600 hover:underline cursor-pointer"
                  >
                    Hepsini İşaretle
                  </button>
                </div>

                <div className="max-h-52 overflow-y-auto space-y-1 pr-1">
                  {packages.map((pkg) => {
                    const pid = String(pkg.id)
                    const checked = form.target_package_ids.includes(pid)
                    return (
                      <label
                        key={pid}
                        className={`flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs cursor-pointer transition ${
                          checked
                            ? 'bg-emerald-50 border border-emerald-200 font-bold text-emerald-950'
                            : 'bg-white border border-slate-200/80 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => togglePackageId(pid)}
                          className="w-4 h-4 accent-emerald-600 shrink-0 cursor-pointer"
                        />
                        <span className="truncate">{pkg.title}</span>
                      </label>
                    )
                  })}
                </div>
              </div>
            )}
          </div>
          <p className="text-[11px] text-slate-400">
            Hiçbir paket işaretlemezseniz tüm paket detay sayfalarında görünür.
          </p>
        </div>

        <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={form.is_active}
            onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
            className="w-4 h-4 accent-emerald-600"
          />
          Paket Detayında Göster (Aktif)
        </label>

        <button
          type="submit"
          disabled={saving}
          className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-2.5 rounded-xl text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
        >
          {form.id ? <Save className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
          {saving ? 'Kaydediliyor...' : form.id ? 'Ek Ürünü Güncelle' : 'Ek Ürünü Kaydet'}
        </button>
      </form>

      <div className="lg:col-span-7 bg-white rounded-2xl p-6 border border-slate-200 shadow-sm space-y-3">
        <h3 className="text-base font-extrabold text-slate-900">
          Kayıtlı Ek Ürünler ({addons.length})
        </h3>
        <div className="divide-y divide-slate-100">
          {addons.map((a) => {
            const targetIds: string[] = Array.isArray(a.target_package_ids)
              ? a.target_package_ids
              : []
            return (
              <div key={a.id} className="py-3.5 flex items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <strong className="text-sm text-slate-900">{a.title}</strong>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        a.is_active
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {a.is_active ? 'Aktif' : 'Pasif'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500">{a.description}</p>

                  {/* BAĞLI PAKETLER ROZETLERİ */}
                  <div className="flex flex-wrap gap-1 pt-1">
                    {targetIds.length === 0 ? (
                      <span className="text-[10px] font-bold bg-slate-100 text-slate-600 px-2 py-0.5 rounded-md">
                        Tüm Paketlerde Gösteriliyor
                      </span>
                    ) : (
                      targetIds.map((pid) => (
                        <span
                          key={pid}
                          className="text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200 px-2 py-0.5 rounded-md"
                        >
                          {getPackageTitle(pid)}
                        </span>
                      ))
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <strong className="text-sm font-extrabold text-emerald-700">
                    +{formatTRY(a.price)}
                  </strong>
                  <button
                    type="button"
                    onClick={() => {
                      setForm({
                        id: a.id,
                        title: a.title || '',
                        description: a.description || '',
                        price: String(a.price ?? 0),
                        is_active: a.is_active ?? true,
                        target_package_ids: targetIds.map(String),
                      })
                      setPkgDropdownOpen(true)
                    }}
                    className="bg-slate-900 text-white p-1.5 rounded-lg cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(a.id)}
                    className="text-red-500 hover:bg-red-50 p-1.5 rounded-lg cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )
          })}
          {addons.length === 0 && (
            <p className="text-xs text-slate-400 py-6 text-center">Kayıtlı ek ürün bulunmuyor.</p>
          )}
        </div>
      </div>
    </div>
  )
}