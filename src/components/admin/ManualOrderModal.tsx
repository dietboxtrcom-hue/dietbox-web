// src/components/admin/ManualOrderModal.tsx
'use client'

import { useEffect, useMemo, useState } from 'react'
import { format } from 'date-fns'
import { X, Save, UserCheck, MessageSquarePlus } from 'lucide-react'

interface Props {
  packages: any[]
  districts: any[]
  neighborhoods: any[]
  existingCustomers: any[]
  onClose: () => void
  onSuccess: () => void
}

const CUSTOM_MENU_VALUE = '__CUSTOM_MENU__'

const WEEKDAY_OPTIONS = [
  { day: 1, label: 'Pzt' },
  { day: 2, label: 'Sal' },
  { day: 3, label: 'Çar' },
  { day: 4, label: 'Per' },
  { day: 5, label: 'Cum' },
  { day: 6, label: 'Cmt' },
]

function extractDefaultPackageInfo(pkg: any): {
  tiers: { days: number; label: string; total_price: number }[]
  defaultDays: number
  defaultPrice: number
} {
  if (!pkg) {
    return { tiers: [], defaultDays: 14, defaultPrice: 0 }
  }

  const rawTiers = Array.isArray(pkg.custom_duration_prices) ? pkg.custom_duration_prices : []
  if (rawTiers.length > 0) {
    const tiers = rawTiers.map((t: any) => ({
      days: Number(t.days) || 1,
      label: t.label || `${t.days} Günlük`,
      total_price: Number(t.total_price) || 0,
    }))
    const chosen = tiers[0]
    return {
      tiers,
      defaultDays: chosen.days,
      defaultPrice: chosen.total_price,
    }
  }

  const titleMatch = String(pkg.title || '').match(/(\d+)\s*(günlük|gunluk|gün|gun|days)/i)
  const fallbackDays = titleMatch ? Number(titleMatch[1]) : 14
  const basePrice = Number(pkg.daily_base_price || 0)
  return {
    tiers: [],
    defaultDays: fallbackDays,
    defaultPrice: basePrice > 0 ? basePrice * fallbackDays : 0,
  }
}

export default function ManualOrderModal({
  packages,
  districts,
  neighborhoods,
  existingCustomers,
  onClose,
  onSuccess,
}: Props) {
  const [saving, setSaving] = useState(false)
  const [matchedBadge, setMatchedBadge] = useState(false)

  // Müşteri Bilgileri
  const [customerPhone, setCustomerPhone] = useState('')
  const [customerName, setCustomerName] = useState('')
  const [customerEmail, setCustomerEmail] = useState('')
  const activeDistricts = useMemo(() => districts.filter((d) => d.is_active), [districts])
  const [districtId, setDistrictId] = useState<number>(activeDistricts[0]?.id || 0)
  const [neighborhoodId, setNeighborhoodId] = useState<number>(0)
  const [fullAddress, setFullAddress] = useState('')
  const [courierNote, setCourierNote] = useState('')
  const [heightCm, setHeightCm] = useState('')
  const [weightKg, setWeightKg] = useState('')

  // Paket & Takvim Bilgileri
  const initialPkg = packages[0] || null
  const initialPkgInfo = extractDefaultPackageInfo(initialPkg)

  const [packageId, setPackageId] = useState<string>(
    initialPkg ? String(initialPkg.id) : CUSTOM_MENU_VALUE
  )
  const [durationDays, setDurationDays] = useState<number>(initialPkgInfo.defaultDays)
  const [startDate, setStartDate] = useState<string>(format(new Date(), 'yyyy-MM-dd'))
  const [deliveryScheduleType, setDeliveryScheduleType] = useState<string>('every_day_sat_double')
  const [excludedWeekdays, setExcludedWeekdays] = useState<number[]>([])

  // Diyetisyen, Operasyon & Ödeme
  const [dietitianNote, setDietitianNote] = useState('')
  const [orderNote, setOrderNote] = useState('')
  const [specialOpsNote, setSpecialOpsNote] = useState('')
  const [grandTotal, setGrandTotal] = useState<string>(String(initialPkgInfo.defaultPrice))
  const [balanceDue, setBalanceDue] = useState<string>('0')
  const [paymentMethod, setPaymentMethod] = useState<string>('eft')

  const isCustomMenu = packageId === CUSTOM_MENU_VALUE

  const selectedPkg = useMemo(
    () =>
      isCustomMenu
        ? null
        : packages.find((p) => String(p.id) === String(packageId)) || null,
    [packages, packageId, isCustomMenu]
  )

  const selectedPkgInfo = useMemo(() => extractDefaultPackageInfo(selectedPkg), [selectedPkg])

  const filteredNeighborhoods = useMemo(
    () => neighborhoods.filter((n) => n.district_id === districtId && n.is_active),
    [neighborhoods, districtId]
  )

  useEffect(() => {
    if (
      filteredNeighborhoods.length > 0 &&
      !filteredNeighborhoods.some((n) => n.id === neighborhoodId)
    ) {
      setNeighborhoodId(filteredNeighborhoods[0].id)
    }
  }, [filteredNeighborhoods, neighborhoodId])

  // Paket değiştiğinde gün sayısını ve toplam fiyatı otomatik güncelle
  const handlePackageChange = (nextPkgId: string) => {
    setPackageId(nextPkgId)
    if (nextPkgId === CUSTOM_MENU_VALUE) {
      setGrandTotal('0')
      return
    }
    const nextPkg = packages.find((p) => String(p.id) === nextPkgId)
    const info = extractDefaultPackageInfo(nextPkg)
    setDurationDays(info.defaultDays)
    setGrandTotal(String(info.defaultPrice))
  }

  // Hazır periyot butonuna tıklanınca gün + tutarı otomatik doldur
  const handleSelectTier = (tier: { days: number; total_price: number }) => {
    setDurationDays(tier.days)
    setGrandTotal(String(tier.total_price))
  }

  // Gün sayısı elle değiştirildiğinde ilgili periyodu bul veya günlük fiyattan hesapla
  const handleDurationChange = (nextDays: number) => {
    const safeDays = Math.max(1, Number(nextDays) || 1)
    setDurationDays(safeDays)
    if (isCustomMenu || !selectedPkg) return

    const exactTier = selectedPkgInfo.tiers.find((t) => t.days === safeDays)
    if (exactTier) {
      setGrandTotal(String(exactTier.total_price))
      return
    }

    const dailyUnit =
      Number(selectedPkg.daily_base_price || 0) ||
      (selectedPkgInfo.tiers[0]
        ? Math.round(
            selectedPkgInfo.tiers[0].total_price / Math.max(1, selectedPkgInfo.tiers[0].days)
          )
        : 0)

    if (dailyUnit > 0) {
      setGrandTotal(String(dailyUnit * safeDays))
    }
  }

  const handlePhoneBlur = () => {
    const clean = customerPhone.replace(/\D/g, '').slice(-10)
    if (clean.length < 7) return
    const found = existingCustomers.find((c) =>
      String(c.phone || '')
        .replace(/\D/g, '')
        .endsWith(clean)
    )
    if (found) {
      setCustomerName(found.name || '')
      setCustomerEmail(found.email || '')
      setFullAddress(found.address || '')
      if (found.courier_note) setCourierNote(found.courier_note)
      if (found.height) setHeightCm(String(found.height))
      if (found.weight) setWeightKg(String(found.weight))
      if (found.notes) setOrderNote(found.notes)

      const normTR = (v: any) =>
        String(v || '')
          .replace(/İ/g, 'i')
          .replace(/I/g, 'i')
          .replace(/ı/g, 'i')
          .toLocaleLowerCase('tr-TR')
          .replace(/\u0307/g, '')
          .replace(/\bmahallesi\b|\bmah\.?\b/g, '')
          .trim()

      const dMatch = districts.find((d) => normTR(d.name) === normTR(found.district))
      if (dMatch) {
        setDistrictId(dMatch.id)
        const targetN = normTR(found.neighborhood)
        const nMatch = targetN
          ? neighborhoods.find(
              (n) =>
                n.district_id === dMatch.id &&
                (normTR(n.name) === targetN ||
                  normTR(n.name).includes(targetN) ||
                  targetN.includes(normTR(n.name)))
            )
          : null
        if (nMatch) setNeighborhoodId(nMatch.id)
      }
      setMatchedBadge(true)
    } else {
      setMatchedBadge(false)
    }
  }

  const toggleExcludedDay = (d: number) => {
    setExcludedWeekdays((prev) => (prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d]))
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const selDist = districts.find((d) => d.id === districtId)
    const selNeigh =
      filteredNeighborhoods.find((n) => n.id === neighborhoodId) || filteredNeighborhoods[0]

    setSaving(true)
    try {
      const res = await fetch('/api/admin/operations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create_manual_order',
          payload: {
            customerName,
            customerPhone,
            customerEmail,
            cityName: 'İstanbul',
            districtName: selDist?.name || '',
            neighborhoodId: selNeigh?.id || null,
            neighborhoodName: selNeigh?.name || '',
            fullAddress,
            courierNote,
            packageId: isCustomMenu ? null : selectedPkg?.id || null,
            packageTitle: isCustomMenu
              ? 'Özel Menü'
              : selectedPkg
              ? selectedPkg.title
              : 'Özel Menü',
            durationDays,
            deliveryScheduleType,
            excludedWeekdays,
            startDate,
            grandTotal: Number(grandTotal) || 0,
            balanceDue: Number(balanceDue) || 0,
            paymentMethod,
            heightCm,
            weightKg,
            dietitianNote,
            orderNote,
            specialOpsNote,
            source: 'whatsapp',
          },
        }),
      })

      const data = await res.json()
      if (!res.ok) {
        alert(data.error || 'Sipariş oluşturulamadı.')
        return
      }
      alert(
        `WhatsApp siparişi oluşturuldu!\nSipariş No: ${data.orderNumber}\nBitiş Tarihi: ${data.estimatedEndDate} (${data.totalDeliveryDays} Sevkiyat Günü)`
      )
      onSuccess()
      onClose()
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 bg-slate-950/75 z-50 flex items-center justify-center p-4 overflow-y-auto">
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-3xl max-w-4xl w-full p-6 sm:p-8 max-h-[92vh] overflow-y-auto shadow-2xl space-y-5"
      >
        <div className="flex items-center justify-between border-b border-slate-200 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
              <MessageSquarePlus className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-lg font-extrabold text-slate-900">
                WhatsApp / Manuel Sipariş &amp; Üye Ekle
              </h3>
              <p className="text-xs text-slate-500">
                Tek ekrandan hem müşteri kaydı hem teslimat takvimi otomatik oluşturulur.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 1. MÜŞTERİ & ADRES */}
        <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold text-slate-800 uppercase">
              1. Müşteri &amp; Adres Bilgileri
            </span>
            {matchedBadge && (
              <span className="inline-flex items-center gap-1 text-[11px] font-bold bg-emerald-100 text-emerald-800 px-2.5 py-0.5 rounded-full">
                <UserCheck className="w-3.5 h-3.5" /> Kayıtlı üye bulundu, bilgiler dolduruldu
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                Telefon * (Yazınca eski üyeyi arar)
              </label>
              <input
                type="tel"
                required
                placeholder="05XX XXX XX XX"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                onBlur={handlePhoneBlur}
                className="w-full border border-slate-300 bg-white rounded-xl px-3 py-2 text-xs font-bold"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Ad Soyad *</label>
              <input
                type="text"
                required
                placeholder="Örn: Atilla Aydın"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                className="w-full border border-slate-300 bg-white rounded-xl px-3 py-2 text-xs font-bold"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                E-Posta (Opsiyonel)
              </label>
              <input
                type="email"
                placeholder="opsiyonel@mail.com"
                value={customerEmail}
                onChange={(e) => setCustomerEmail(e.target.value)}
                className="w-full border border-slate-300 bg-white rounded-xl px-3 py-2 text-xs"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">İlçe *</label>
              <select
                value={districtId}
                onChange={(e) => {
                  const id = Number(e.target.value)
                  setDistrictId(id)
                  const firstN = neighborhoods.find((n) => n.district_id === id && n.is_active)
                  setNeighborhoodId(firstN?.id || 0)
                }}
                className="w-full border border-slate-300 bg-white rounded-xl px-3 py-2 text-xs"
              >
                {activeDistricts.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.side})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Mahalle *</label>
              <select
                value={neighborhoodId}
                onChange={(e) => setNeighborhoodId(Number(e.target.value))}
                className="w-full border border-slate-300 bg-white rounded-xl px-3 py-2 text-xs"
              >
                {filteredNeighborhoods.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  Boy (cm) <span className="font-normal text-slate-400">(Opsiyonel)</span>
                </label>
                <input
                  type="number"
                  placeholder="170"
                  value={heightCm}
                  onChange={(e) => setHeightCm(e.target.value)}
                  className="w-full border border-slate-300 bg-white rounded-xl px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  Kilo (kg) <span className="font-normal text-slate-400">(Opsiyonel)</span>
                </label>
                <input
                  type="number"
                  step="0.1"
                  placeholder="72"
                  value={weightKg}
                  onChange={(e) => setWeightKg(e.target.value)}
                  className="w-full border border-slate-300 bg-white rounded-xl px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div className="sm:col-span-3">
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                Açık Teslimat Adresi *
              </label>
              <input
                type="text"
                required
                placeholder="Cadde, sokak, bina ve daire bilgileri..."
                value={fullAddress}
                onChange={(e) => setFullAddress(e.target.value)}
                className="w-full border border-slate-300 bg-white rounded-xl px-3 py-2 text-xs"
              />
            </div>

            <div className="sm:col-span-3">
              <label className="block text-[11px] font-bold text-sky-800 mb-1">
                Kurye Notu <span className="font-normal text-slate-400">(Opsiyonel)</span>
              </label>
              <input
                type="text"
                placeholder="Örn: Zile basmayın, güvenliğe bırakın..."
                value={courierNote}
                onChange={(e) => setCourierNote(e.target.value)}
                className="w-full border border-sky-200 bg-white rounded-xl px-3 py-2 text-xs"
              />
            </div>
          </div>
        </div>

        {/* 2. PAKET, TAKVİM VE HARİÇ GÜNLER */}
        <div className="bg-emerald-50/50 border border-emerald-200 rounded-2xl p-4 space-y-3">
          <span className="text-xs font-extrabold text-emerald-950 uppercase block">
            2. Paket &amp; Teslimat Takvimi
          </span>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-bold text-slate-700 mb-1">Paket *</label>
              <select
                value={packageId}
                onChange={(e) => handlePackageChange(e.target.value)}
                className="w-full border border-slate-300 bg-white rounded-xl px-3 py-2 text-xs font-bold"
              >
                {packages.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
                <option value={CUSTOM_MENU_VALUE}>Özel Menü (Kişiye Özel)</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Gün Sayısı * {isCustomMenu ? '(Manuel)' : '(Otomatik)'}
              </label>
              <input
                type="number"
                min={1}
                max={90}
                required
                value={durationDays}
                onChange={(e) => handleDurationChange(Number(e.target.value))}
                className="w-full border border-emerald-400 bg-white rounded-xl px-3 py-2 text-xs font-extrabold text-emerald-900"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Başlangıç Tarihi *
              </label>
              <input
                type="date"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full border border-slate-300 bg-white rounded-xl px-3 py-2 text-xs font-bold"
              />
            </div>

            {isCustomMenu && (
              <div className="sm:col-span-4 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 text-[11px] font-semibold text-amber-900">
                Özel Menü seçildi: Gün sayısını, anlaşılan toplam tutarı ve üyeye özel menü / diyetisyen notlarını aşağıdan girebilirsiniz.
              </div>
            )}

            {/* Paketin tanımlı periyotları varsa hızlı seçim butonları */}
            {!isCustomMenu && selectedPkgInfo.tiers.length > 1 && (
              <div className="sm:col-span-4 space-y-1">
                <span className="block text-[11px] font-bold text-emerald-900">
                  Bu Paketin Tanımlı Süreleri (Tıklayınca gün ve tutar otomatik dolar):
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {selectedPkgInfo.tiers.map((t, idx) => {
                    const active = durationDays === t.days
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => handleSelectTier(t)}
                        className={`px-3 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer transition ${
                          active
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-white text-slate-700 border-emerald-200 hover:border-emerald-500'
                        }`}
                      >
                        {t.days} Gün — {t.total_price.toLocaleString('tr-TR')} ₺
                      </button>
                    )
                  })}
                </div>
              </div>
            )}

            <div className="sm:col-span-2">
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Teslimat Planı
              </label>
              <select
                value={deliveryScheduleType}
                onChange={(e) => setDeliveryScheduleType(e.target.value)}
                className="w-full border border-slate-300 bg-white rounded-xl px-3 py-2 text-xs"
              >
                <option value="every_day_sat_double">Her Gün (H.Sonu Dahil • C.tesi 2 Paket)</option>
                <option value="except_sunday">Pazar Hariç (Pzt - Cmt 1 Paket)</option>
                <option value="weekdays_only">Hafta Sonu Hariç (Pzt - Cuma)</option>
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Özel Hariç Günler (Varsa İşaretleyin — Örn: Çar/Cum Hariç)
              </label>
              <div className="flex flex-wrap gap-1.5">
                {WEEKDAY_OPTIONS.map((w) => {
                  const active = excludedWeekdays.includes(w.day)
                  return (
                    <button
                      key={w.day}
                      type="button"
                      onClick={() => toggleExcludedDay(w.day)}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer transition ${
                        active
                          ? 'bg-red-600 text-white border-red-600'
                          : 'bg-white text-slate-700 border-slate-300 hover:border-red-400'
                      }`}
                    >
                      {w.label}
                    </button>
                  )
                })}
              </div>
            </div>
          </div>
        </div>

        {/* 3. DİYETİSYEN NOTU, MUTFAK NOTU & BAKİYE */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              Kalori / Diyetisyen Notu
            </label>
            <input
              type="text"
              placeholder="Örn: 1500 Kcal / Diyetisyen Belirlesin"
              value={dietitianNote}
              onChange={(e) => setDietitianNote(e.target.value)}
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-red-700 mb-1">
              Notlar (Mutfak / Alerjen)
            </label>
            <input
              type="text"
              placeholder="Örn: Domates, kılçıklı balık yemez, tuzsuz"
              value={orderNote}
              onChange={(e) => setOrderNote(e.target.value)}
              className="w-full border border-red-200 rounded-xl px-3 py-2 text-xs"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              Özel Not (Juice / Telafi Öğün / Özel Menü)
            </label>
            <input
              type="text"
              placeholder="Örn: 12-13 Aralık Juice / +1 Telafi Öğle"
              value={specialOpsNote}
              onChange={(e) => setSpecialOpsNote(e.target.value)}
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              Toplam Sipariş Tutarı (TL)
            </label>
            <input
              type="number"
              value={grandTotal}
              onChange={(e) => setGrandTotal(e.target.value)}
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-red-700 mb-1">
              Kalan Bakiye (TL) — Ödendiyse 0 bırakın
            </label>
            <input
              type="number"
              value={balanceDue}
              onChange={(e) => setBalanceDue(e.target.value)}
              className="w-full border border-red-300 bg-red-50/40 rounded-xl px-3 py-2 text-xs font-extrabold text-red-800"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">Ödeme Türü</label>
            <select
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value)}
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs"
            >
              <option value="eft">Havale / EFT</option>
              <option value="paytr">Kredi Kartı (PayTR / Link)</option>
              <option value="cash">Nakit / Kapıda</option>
            </select>
          </div>
        </div>

        <div className="flex justify-end gap-3 pt-3 border-t border-slate-200">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2.5 rounded-xl border border-slate-300 text-xs font-bold cursor-pointer"
          >
            Vazgeç
          </button>
          <button
            type="submit"
            disabled={saving}
            className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold px-6 py-2.5 rounded-xl text-xs inline-flex items-center gap-2 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Oluşturuluyor...' : 'Üye & Siparişi Kaydet'}
          </button>
        </div>
      </form>
    </div>
  )
}