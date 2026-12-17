// src/components/admin/OrderDetailModal.tsx
'use client'

import { useEffect, useState } from 'react'
import { format, parseISO } from 'date-fns'
import { formatTRY } from '@/lib/pricing-engine'
import {
  X,
  Save,
  Send,
  MapPin,
  FileText,
  MessageSquare,
  ExternalLink,
  Package,
  Activity,
} from 'lucide-react'

interface Props {
  order: any
  deliveries: any[]
  customerAge?: number | null
  adminName?: string
  onClose: () => void
  onRefresh: () => void
}

function formatDateTR(dateStr?: string | null): string {
  if (!dateStr) return '-'
  try {
    return format(parseISO(String(dateStr).slice(0, 10)), 'dd.MM.yyyy')
  } catch {
    return String(dateStr)
  }
}

function formatDateTimeTR(dateStr?: string | null): string {
  if (!dateStr) return '-'
  try {
    return new Date(dateStr).toLocaleString('tr-TR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  } catch {
    return String(dateStr)
  }
}

export default function OrderDetailModal({
  order,
  deliveries,
  customerAge = null,
  adminName = 'Admin',
  onClose,
  onRefresh,
}: Props) {
  const [status, setStatus] = useState(order.status || 'active')
  const [paymentStatus, setPaymentStatus] = useState(order.payment_status || 'paid')
  const [durationDaysInput, setDurationDaysInput] = useState(String(order.duration_days ?? 1))
  const [grandTotal, setGrandTotal] = useState(String(order.grand_total ?? 0))
  const [balanceDue, setBalanceDue] = useState(String(order.balance_due ?? 0))
  const [savingStatus, setSavingStatus] = useState(false)

  const [notes, setNotes] = useState<any[]>([])
  const [noteType, setNoteType] = useState<'internal' | 'customer'>('customer')
  const [noteContent, setNoteContent] = useState('')
  const [addingNote, setAddingNote] = useState(false)

  const invoice = order.invoice_details || {}
  const invoiceEmail = order.customer_email || invoice.email || '-'
  const hasDifferentBillingAddress = Boolean(
    invoice.billingAddressDifferent ||
      invoice.differentBillingAddress ||
      String(invoice.billingAddress || '').trim()
  )
  const tempAddressEntries = Object.entries(
    (order.temp_address_changes || {}) as Record<string, string>
  ).sort(([a], [b]) => a.localeCompare(b))

  const heightVal = Number(order.height_cm || 0)
  const weightVal = Number(order.weight_kg || 0)
  const ageVal = Number(order.age || customerAge || 0)
  const bmiVal =
    heightVal > 0 && weightVal > 0
      ? (weightVal / ((heightVal / 100) * (heightVal / 100))).toFixed(1)
      : null

  const fetchNotes = async () => {
    const res = await fetch('/api/admin/operations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'get_order_notes',
        payload: { orderId: order.id },
      }),
    })
    const data = await res.json()
    if (res.ok) setNotes(data.notes || [])
  }

  useEffect(() => {
    fetchNotes()
  }, [order.id])

  const handleSaveStatus = async () => {
    const parsedDays = parseInt(durationDaysInput, 10)
    if (!parsedDays || parsedDays < 1) {
      alert('Lütfen geçerli bir gün sayısı girin (en az 1).')
      return
    }

    setSavingStatus(true)
    try {
      if (parsedDays !== Number(order.duration_days)) {
        const dayRes = await fetch('/api/admin/operations', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'adjust_order_days',
            payload: {
              orderId: order.id,
              newDurationDays: parsedDays,
            },
          }),
        })
        const dayData = await dayRes.json().catch(() => ({}))
        if (!dayRes.ok) {
          alert(dayData.error || 'Gün sayısı güncellenemedi.')
          return
        }
      }

      const res = await fetch('/api/admin/operations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_order_ops',
          payload: {
            orderId: order.id,
            status,
            payment_status: paymentStatus,
            grand_total: Number(String(grandTotal).replace(',', '.')) || 0,
            balance_due: Number(String(balanceDue).replace(',', '.')) || 0,
          },
        }),
      })
      if (res.ok) {
        alert('Sipariş durumu, gün sayısı, tutar ve bakiye güncellendi!')
        onRefresh()
      } else {
        alert('Güncelleme başarısız.')
      }
    } finally {
      setSavingStatus(false)
    }
  }

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!noteContent.trim()) return
    setAddingNote(true)
    try {
      const res = await fetch('/api/admin/operations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'add_order_note',
          payload: {
            orderId: order.id,
            noteType,
            content: noteContent.trim(),
            createdBy: adminName,
          },
        }),
      })
      if (res.ok) {
        setNoteContent('')
        fetchNotes()
      } else {
        alert('Not eklenemedi.')
      }
    } finally {
      setAddingNote(false)
    }
  }

  const cleanPhone = String(order.customer_phone || '').replace(/\D/g, '')
  const waPhone = cleanPhone.startsWith('90')
    ? cleanPhone
    : cleanPhone.startsWith('0')
    ? `9${cleanPhone}`
    : `90${cleanPhone}`

  return (
    <div className="fixed inset-0 bg-slate-950/75 z-50 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-3xl max-w-4xl w-full p-6 sm:p-8 max-h-[92vh] overflow-y-auto shadow-2xl space-y-6">
        <div className="flex items-start justify-between border-b border-slate-200 pb-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="bg-slate-900 text-white text-xs font-extrabold px-2.5 py-1 rounded-lg">
                {order.order_number}
              </span>
              <h3 className="text-lg font-black text-slate-900">{order.customer_name}</h3>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              {order.customer_phone} • {order.customer_email || 'E-posta yok'} • Oluşturulma:{' '}
              <strong className="text-slate-800">{formatDateTimeTR(order.created_at)}</strong>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* DURUM, GÜN SAYISI, TUTAR & ÖDEME GÜNCELLEME */}
        <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 grid grid-cols-2 sm:grid-cols-6 gap-3 items-end">
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Sipariş Durumu</label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="w-full border border-slate-300 bg-white rounded-xl px-3 py-2 text-xs font-bold"
            >
              <option value="pending_payment">
                {order.payment_method === 'paytr'
                  ? 'Ödeme Tamamlanamadı (PayTR)'
                  : 'Havale Onayı Bekliyor'}
              </option>
              <option value="active">Aktif / Onaylandı</option>
              <option value="preparing">Hazırlanıyor</option>
              <option value="completed">Tamamlandı</option>
              <option value="frozen">Donduruldu</option>
              <option value="cancelled">İptal Edildi</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Ödeme Durumu</label>
            <select
              value={paymentStatus}
              onChange={(e) => setPaymentStatus(e.target.value)}
              className="w-full border border-slate-300 bg-white rounded-xl px-3 py-2 text-xs font-bold"
            >
              <option value="paid">Ödendi</option>
              <option value="pending">Ödeme Bekliyor</option>
              <option value="failed">Ödeme Tamamlanamadı</option>
              <option value="refunded">İade Edildi</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-indigo-700 mb-1">
              Gün Sayısı
            </label>
            <input
              type="number"
              min={1}
              max={180}
              value={durationDaysInput}
              onChange={(e) => setDurationDaysInput(e.target.value)}
              className="w-full border border-indigo-300 bg-white rounded-xl px-3 py-2 text-xs font-extrabold text-indigo-900"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-emerald-700 mb-1">
              Sipariş Toplamı (TL)
            </label>
            <input
              type="number"
              step="0.01"
              value={grandTotal}
              onChange={(e) => setGrandTotal(e.target.value)}
              className="w-full border border-emerald-300 bg-white rounded-xl px-3 py-2 text-xs font-extrabold text-emerald-800"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-red-700 mb-1">Kalan Bakiye (TL)</label>
            <input
              type="number"
              step="0.01"
              value={balanceDue}
              onChange={(e) => setBalanceDue(e.target.value)}
              className="w-full border border-red-300 bg-white rounded-xl px-3 py-2 text-xs font-extrabold text-red-800"
            />
          </div>

          <button
            type="button"
            onClick={handleSaveStatus}
            disabled={savingStatus}
            className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-2.5 px-4 rounded-xl text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            {savingStatus ? 'Kaydediliyor...' : 'Kaydet'}
          </button>
        </div>

        {/* ADRES & FATURA BİLGİLERİ */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
            <h4 className="font-extrabold text-slate-900 flex items-center gap-1.5">
              <MapPin className="w-4 h-4 text-emerald-600" />
              Teslimat Bilgileri
            </h4>
            <p className="font-bold text-slate-800">
              {order.city_name} / {order.district_name} / {order.neighborhood_name}
            </p>
            <p className="text-slate-600">{order.full_address}</p>
            {order.courier_note && (
              <p className="bg-sky-50 text-sky-800 border border-sky-200 rounded-lg px-2.5 py-1.5 font-semibold">
                Kurye Notu: {order.courier_note}
              </p>
            )}
            {tempAddressEntries.length > 0 && (
              <div className="bg-indigo-50 border border-indigo-200 rounded-lg p-2.5 text-indigo-950 space-y-1">
                <strong className="block text-[11px]">
                  Hafta Sonu / Özel Gün Adresleri ({tempAddressEntries.length} Gün):
                </strong>
                <div className="space-y-0.5 max-h-24 overflow-y-auto text-[11px]">
                  {tempAddressEntries.map(([dStr, addr]) => (
                    <p key={dStr}>
                      <strong>{formatDateTR(dStr)}:</strong> {addr}
                    </p>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
            <h4 className="font-extrabold text-slate-900 flex items-center gap-1.5">
              <FileText className="w-4 h-4 text-emerald-600" />
              Fatura Bilgileri ({order.invoice_type === 'corporate' ? 'Kurumsal' : 'Bireysel'})
            </h4>
            <p className="text-slate-700">
              <strong>E-Posta:</strong> {invoiceEmail}
            </p>
            {order.invoice_type === 'corporate' ? (
              <div className="space-y-0.5 text-slate-700">
                <p><strong>Ünvan:</strong> {invoice.companyName || '-'}</p>
                <p><strong>Vergi Dairesi / No:</strong> {invoice.taxOffice || '-'} / {invoice.taxNo || '-'}</p>
              </div>
            ) : (
              <div className="space-y-0.5 text-slate-700">
                {invoice.billingName && (
                  <p><strong>Fatura Alıcısı:</strong> {invoice.billingName}</p>
                )}
                <p><strong>T.C. Kimlik No:</strong> {invoice.tcNo || '-'}</p>
              </div>
            )}

            {hasDifferentBillingAddress ? (
              <div className="bg-amber-50 border border-amber-200 rounded-lg p-2.5 text-amber-950">
                <strong className="block">Farklı Fatura Adresi:</strong>
                <span>
                  {[invoice.billingCity, invoice.billingDistrict].filter(Boolean).join(' / ')}
                  {invoice.billingCity || invoice.billingDistrict ? ' — ' : ''}
                  {invoice.billingAddress || '-'}
                </span>
              </div>
            ) : (
              <p className="text-slate-500">Fatura adresi teslimat adresi ile aynı.</p>
            )}
          </div>
        </div>

        {/* DİYETİSYEN ÖLÇÜM KARTI (BOY / KİLO / VKİ / KALORİ) */}
        <div className="bg-sky-50/70 border border-sky-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 font-extrabold text-sky-950">
            <Activity className="w-4 h-4 text-sky-600" />
            Üye Ölçüm &amp; Diyetisyen Bilgileri:
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="bg-white border border-sky-200 px-3 py-1 rounded-lg font-bold text-slate-800">
              Boy: {heightVal > 0 ? `${heightVal} cm` : '-'}
            </span>
            <span className="bg-white border border-sky-200 px-3 py-1 rounded-lg font-bold text-slate-800">
              Kilo: {weightVal > 0 ? `${weightVal} kg` : '-'}
            </span>
            <span className="bg-white border border-sky-200 px-3 py-1 rounded-lg font-bold text-slate-800">
              Yaş: {ageVal > 0 ? ageVal : '-'}
            </span>
            {bmiVal && (
              <span className="bg-white border border-sky-200 px-3 py-1 rounded-lg font-bold text-emerald-700">
                VKİ: {bmiVal}
              </span>
            )}
            {order.dietitian_note && (
              <span className="bg-emerald-600 text-white px-3 py-1 rounded-lg font-bold">
                Diyetisyen / Kalori: {order.dietitian_note}
              </span>
            )}
          </div>
        </div>

        {/* PAKET & TUTAR ÖZETİ */}
        <div className="bg-emerald-50/50 border border-emerald-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4 text-xs">
          <div className="space-y-1">
            <span className="font-extrabold text-slate-900 flex items-center gap-1.5 text-sm">
              <Package className="w-4 h-4 text-emerald-600" />
              {order.package_title} ({order.duration_days} Gün)
            </span>
            {order.previous_package_title && (
              <span className="inline-block bg-purple-100 text-purple-900 font-bold px-2 py-0.5 rounded text-[11px]">
                Eski Paket: {order.previous_package_title}
              </span>
            )}
            <p className="text-slate-600">
              Başlangıç: <strong>{formatDateTR(order.start_date)}</strong> • Bitiş:{' '}
              <strong>{formatDateTR(order.estimated_end_date)}</strong> • Toplam{' '}
              <strong>{deliveries.length} Sevkiyat</strong>
            </p>
            {order.order_note && (
              <p className="text-red-700 font-bold">Mutfak / Alerjen Notu: {order.order_note}</p>
            )}
          </div>

          <div className="text-right">
            <span className="text-slate-500 block">Sipariş Toplamı ({order.payment_method?.toUpperCase()})</span>
            <strong className="text-xl font-black text-emerald-700">
              {formatTRY(Number(String(grandTotal).replace(',', '.')) || order.grand_total)}
            </strong>
          </div>
        </div>

        {/* SİPARİŞ NOTLARI (İÇ NOT + MÜŞTERİYE BİLDİRİM) */}
        <div className="space-y-4 border-t border-slate-200 pt-4">
          <h4 className="font-extrabold text-slate-900 text-sm flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-emerald-600" />
            Sipariş Notları &amp; Müşteri Bilgilendirme
          </h4>

          <form onSubmit={handleAddNote} className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-1.5 text-xs font-bold cursor-pointer">
                <input
                  type="radio"
                  checked={noteType === 'customer'}
                  onChange={() => setNoteType('customer')}
                />
                Müşteriye Bildirim Notu (Onaylandı / Bilgilendirme)
              </label>
              <label className="flex items-center gap-1.5 text-xs font-bold cursor-pointer">
                <input
                  type="radio"
                  checked={noteType === 'internal'}
                  onChange={() => setNoteType('internal')}
                />
                Özel İç Not (Sadece Admin Görür)
              </label>
            </div>

            <textarea
              rows={2}
              required
              placeholder="Örn: Ödemeniz onaylandı, paketiniz yarın sabah 06:00 - 09:30 arası teslim edilecektir."
              value={noteContent}
              onChange={(e) => setNoteContent(e.target.value)}
              className="w-full border border-slate-300 bg-white rounded-xl px-3.5 py-2 text-xs"
            />

            <div className="flex flex-wrap items-center justify-between gap-2">
              {noteType === 'customer' && noteContent.trim() && waPhone.length >= 10 ? (
                <a
                  href={`https://wa.me/${waPhone}?text=${encodeURIComponent(
                    `Merhaba ${order.customer_name}, DietBox (${order.order_number}) siparişiniz hakkında: ${noteContent.trim()}`
                  )}`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs font-bold text-emerald-700 hover:underline inline-flex items-center gap-1"
                >
                  WhatsApp&apos;tan da Gönder <ExternalLink className="w-3.5 h-3.5" />
                </a>
              ) : (
                <span />
              )}

              <button
                type="submit"
                disabled={addingNote}
                className="bg-slate-900 hover:bg-emerald-600 text-white font-bold px-4 py-2 rounded-xl text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                {addingNote ? 'Ekleniyor...' : 'Notu Kaydet'}
              </button>
            </div>
          </form>

          <div className="space-y-2 max-h-56 overflow-y-auto">
            {notes.map((n) => (
              <div
                key={n.id}
                className={`p-3 rounded-xl border text-xs ${
                  n.note_type === 'customer'
                    ? 'bg-emerald-50/60 border-emerald-200 text-emerald-950'
                    : 'bg-slate-50 border-slate-200 text-slate-800'
                }`}
              >
                <div className="flex items-center justify-between text-[10px] font-bold opacity-75 mb-1">
                  <span>
                    {n.note_type === 'customer' ? 'MÜŞTERİ NOTU' : 'İÇ NOT'} • {n.created_by}
                  </span>
                  <span>{new Date(n.created_at).toLocaleString('tr-TR')}</span>
                </div>
                <p>{n.content}</p>
              </div>
            ))}
            {notes.length === 0 && (
              <p className="text-xs text-slate-400 text-center py-3">
                Bu sipariş için henüz not eklenmedi.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}