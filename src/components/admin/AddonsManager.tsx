// src/components/admin/AddonsManager.tsx
'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { formatTRY } from '@/lib/pricing-engine'
import { Plus, Save, Trash2, Edit3 } from 'lucide-react'

export default function AddonsManager() {
  const [addons, setAddons] = useState<any[]>([])
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState<{
    id?: string
    title: string
    description: string
    price: string
    is_active: boolean
  }>({
    title: '',
    description: '',
    price: '',
    is_active: true,
  })

  const fetchAddons = async () => {
    const supabase = createClient()
    const { data } = await supabase.from('addon_products').select('*').order('title')
    setAddons(data || [])
  }

  useEffect(() => {
    fetchAddons()
  }, [])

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
          },
        }),
      })
      if (res.ok) {
        setForm({ title: '', description: '', price: '', is_active: true })
        fetchAddons()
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
    fetchAddons()
  }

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
              onClick={() => setForm({ title: '', description: '', price: '', is_active: true })}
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
          {addons.map((a) => (
            <div key={a.id} className="py-3 flex items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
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
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <strong className="text-sm font-extrabold text-emerald-700">
                  +{formatTRY(a.price)}
                </strong>
                <button
                  type="button"
                  onClick={() =>
                    setForm({
                      id: a.id,
                      title: a.title || '',
                      description: a.description || '',
                      price: String(a.price ?? 0),
                      is_active: a.is_active ?? true,
                    })
                  }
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
          ))}
          {addons.length === 0 && (
            <p className="text-xs text-slate-400 py-6 text-center">Kayıtlı ek ürün bulunmuyor.</p>
          )}
        </div>
      </div>
    </div>
  )
}