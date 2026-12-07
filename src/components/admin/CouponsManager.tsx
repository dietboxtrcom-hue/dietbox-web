// src/components/admin/CouponsManager.tsx
'use client'

import { useEffect, useState } from 'react'
import { Plus, Save, Trash2, Tag, Edit3, CheckCircle2, XCircle } from 'lucide-react'

interface CouponsManagerProps {
  packages: any[]
}

const emptyForm = {
  id: null as number | null,
  code: '',
  description: '',
  discount_type: 'percent' as 'percent' | 'fixed',
  discount_value: 10,
  min_order_amount: 0,
  max_discount_amount: '',
  usage_limit: '',
  usage_limit_per_user: '',
  starts_at: '',
  expires_at: '',
  included_package_ids: [] as string[],
  excluded_package_ids: [] as string[],
  excluded_keywords_text: '',
  is_active: true,
}

export default function CouponsManager({ packages }: CouponsManagerProps) {
  const [coupons, setCoupons] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState({ ...emptyForm })

  const fetchCoupons = async () => {
    setLoading(true)
    try {
      const res = await fetch('/api/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'list_coupons', payload: {} }),
      })
      const data = await res.json()
      if (res.ok) setCoupons(data.coupons || [])
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchCoupons()
  }, [])

  const togglePackageSelection = (field: 'included_package_ids' | 'excluded_package_ids', pkgId: string) => {
    setForm((prev) => {
      const current = prev[field]
      const next = current.includes(pkgId)
        ? current.filter((id) => id !== pkgId)
        : [...current, pkgId]
      return { ...prev, [field]: next }
    })
  }

  const handleEdit = (c: any) => {
    setForm({
      id: c.id,
      code: c.code || '',
      description: c.description || '',
      discount_type: c.discount_type === 'fixed' ? 'fixed' : 'percent',
      discount_value: Number(c.discount_value || 0),
      min_order_amount: Number(c.min_order_amount || 0),
      max_discount_amount: c.max_discount_amount != null ? String(c.max_discount_amount) : '',
      usage_limit: c.usage_limit != null ? String(c.usage_limit) : '',
      usage_limit_per_user: c.usage_limit_per_user != null ? String(c.usage_limit_per_user) : '',
      starts_at: c.starts_at ? String(c.starts_at).slice(0, 16) : '',
      expires_at: c.expires_at ? String(c.expires_at).slice(0, 16) : '',
      included_package_ids: Array.isArray(c.included_package_ids) ? c.included_package_ids.map(String) : [],
      excluded_package_ids: Array.isArray(c.excluded_package_ids) ? c.excluded_package_ids.map(String) : [],
      excluded_keywords_text: Array.isArray(c.excluded_keywords) ? c.excluded_keywords.join(', ') : '',
      is_active: c.is_active ?? true,
    })
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    try {
      const excluded_keywords = form.excluded_keywords_text
        .split(',')
        .map((s) => s.trim().toLocaleLowerCase('tr-TR'))
        .filter(Boolean)

      const res = await fetch('/api/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'save_coupon',
          payload: {
            ...form,
            starts_at: form.starts_at ? new Date(form.starts_at).toISOString() : null,
            expires_at: form.expires_at ? new Date(form.expires_at).toISOString() : null,
            excluded_keywords,
          },
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        alert(data.error || 'Kupon kaydedilemedi.')
        return
      }
      alert('Kupon kodu kaydedildi!')
      setForm({ ...emptyForm })
      fetchCoupons()
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (c: any) => {
    if (!confirm(`"${c.code}" kuponunu silmek istediğinize emin misiniz?`)) return
    const res = await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'delete_coupon', payload: { id: c.id } }),
    })
    if (res.ok) fetchCoupons()
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* FORM */}
      <form
        onSubmit={handleSave}
        className="lg:col-span-5 bg-white rounded-2xl p-6 border border-slate-200 shadow-sm space-y-4 h-fit"
      >
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
            <Tag className="w-4 h-4 text-emerald-600" />
            {form.id ? `Kupon Düzenle: ${form.code}` : 'Yeni Kupon Kodu Oluştur'}
          </h3>
          {form.id && (
            <button
              type="button"
              onClick={() => setForm({ ...emptyForm })}
              className="text-xs font-bold text-slate-500 hover:text-slate-900 cursor-pointer"
            >
              + Yeni Kupon
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2">
            <label className="block text-xs font-bold text-slate-700 mb-1">Kupon Kodu *</label>
            <input
              type="text"
              required
              placeholder="Örn: BORSA8"
              value={form.code}
              onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
              className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-sm font-black uppercase tracking-wider"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">İndirim Türü</label>
            <select
              value={form.discount_type}
              onChange={(e) => setForm({ ...form, discount_type: e.target.value as any })}
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold bg-white"
            >
              <option value="percent">Yüzde (%)</option>
              <option value="fixed">Sabit Tutar (TL)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              İndirim Değeri ({form.discount_type === 'percent' ? '%' : 'TL'}) *
            </label>
            <input
              type="number"
              required
              min={1}
              step="0.01"
              value={form.discount_value}
              onChange={(e) => setForm({ ...form, discount_value: Number(e.target.value) })}
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm font-extrabold"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Min. Sepet (TL)</label>
            <input
              type="number"
              min={0}
              value={form.min_order_amount}
              onChange={(e) => setForm({ ...form, min_order_amount: Number(e.target.value) })}
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Maks. İndirim (TL)</label>
            <input
              type="number"
              min={0}
              placeholder="Sınırsız"
              value={form.max_discount_amount}
              onChange={(e) => setForm({ ...form, max_discount_amount: e.target.value })}
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Toplam Kullanım Limiti</label>
            <input
              type="number"
              min={1}
              placeholder="Sınırsız"
              value={form.usage_limit}
              onChange={(e) => setForm({ ...form, usage_limit: e.target.value })}
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Kişi Başı Limit</label>
            <input
              type="number"
              min={1}
              placeholder="Sınırsız"
              value={form.usage_limit_per_user}
              onChange={(e) => setForm({ ...form, usage_limit_per_user: e.target.value })}
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Başlangıç (Opsiyonel)</label>
            <input
              type="datetime-local"
              value={form.starts_at}
              onChange={(e) => setForm({ ...form, starts_at: e.target.value })}
              className="w-full border border-slate-300 rounded-xl px-2.5 py-2 text-xs"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Bitiş (Boş = Süresiz)</label>
            <input
              type="datetime-local"
              value={form.expires_at}
              onChange={(e) => setForm({ ...form, expires_at: e.target.value })}
              className="w-full border border-slate-300 rounded-xl px-2.5 py-2 text-xs"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">Açıklama</label>
          <input
            type="text"
            placeholder="Örn: Borsa çalışanlarına özel indirim"
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs"
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">
            Hariç Tutulan Kelimeler (Virgülle ayırın)
          </label>
          <input
            type="text"
            placeholder="hafifleme, ofis, fit kavanoz, salata, kahvaltı"
            value={form.excluded_keywords_text}
            onChange={(e) => setForm({ ...form, excluded_keywords_text: e.target.value })}
            className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs"
          />
        </div>

        <div className="bg-red-50/60 border border-red-200 rounded-xl p-3 space-y-2">
          <span className="block text-xs font-extrabold text-red-900">
            Hariç Tutulan Paketler ({form.excluded_package_ids.length} seçili)
          </span>
          <div className="max-h-36 overflow-y-auto space-y-1 pr-1">
            {packages.map((p) => (
              <label key={p.id} className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.excluded_package_ids.includes(String(p.id))}
                  onChange={() => togglePackageSelection('excluded_package_ids', String(p.id))}
                  className="accent-red-600"
                />
                <span className="truncate">{p.title}</span>
              </label>
            ))}
          </div>
        </div>

        <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={form.is_active}
            onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
            className="w-4 h-4 accent-emerald-600"
          />
          Kupon Aktif
        </label>

        <button
          type="submit"
          disabled={saving}
          className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-3 rounded-xl text-xs flex items-center justify-center gap-2 cursor-pointer"
        >
          {form.id ? <Save className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
          {saving ? 'Kaydediliyor...' : form.id ? 'Kuponu Güncelle' : 'Kuponu Oluştur'}
        </button>
      </form>

      {/* LİSTE */}
      <div className="lg:col-span-7 bg-white rounded-2xl p-6 border border-slate-200 shadow-sm space-y-4">
        <h3 className="text-base font-extrabold text-slate-900">
          Tanımlı Kupon Kodları ({coupons.length})
        </h3>

        {loading ? (
          <p className="text-xs text-slate-400">Yükleniyor...</p>
        ) : coupons.length === 0 ? (
          <p className="text-xs text-slate-400 py-8 text-center">Henüz kupon kodu tanımlanmadı.</p>
        ) : (
          <div className="space-y-3">
            {coupons.map((c) => (
              <div
                key={c.id}
                className="border border-slate-200 rounded-2xl p-4 bg-slate-50/50 flex flex-wrap items-start justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-black bg-slate-900 text-white px-2.5 py-0.5 rounded">
                      {c.code}
                    </span>
                    <span className="bg-emerald-100 text-emerald-800 text-xs font-extrabold px-2.5 py-0.5 rounded-full">
                      {c.discount_type === 'percent'
                        ? `%${c.discount_value} İndirim`
                        : `${c.discount_value} TL İndirim`}
                    </span>
                    {c.is_active ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Aktif
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-400">
                        <XCircle className="w-3.5 h-3.5" /> Pasif
                      </span>
                    )}
                  </div>
                  {c.description && <p className="text-xs text-slate-600">{c.description}</p>}
                  <p className="text-[11px] text-slate-500">
                    Kullanım: <strong>{c.used_count || 0}</strong>
                    {c.usage_limit ? ` / ${c.usage_limit}` : ' / Sınırsız'} •{' '}
                    {c.expires_at
                      ? `Bitiş: ${new Date(c.expires_at).toLocaleDateString('tr-TR')}`
                      : 'Süresiz'}
                  </p>
                  {Array.isArray(c.excluded_keywords) && c.excluded_keywords.length > 0 && (
                    <p className="text-[11px] text-red-600">
                      Hariç: {c.excluded_keywords.join(', ')}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleEdit(c)}
                    className="bg-slate-900 hover:bg-emerald-600 text-white text-xs font-bold px-3 py-1.5 rounded-lg inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" /> Düzenle
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(c)}
                    className="text-red-500 hover:bg-red-50 p-1.5 rounded-lg cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}