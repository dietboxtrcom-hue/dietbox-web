// src/components/admin/WeeklyMenusManager.tsx
'use client'

import { useEffect, useMemo, useState } from 'react'
import { addDays, format, nextMonday, isMonday } from 'date-fns'
import {
  Upload,
  Send,
  Trash2,
  Eye,
  EyeOff,
  CheckCircle2,
  FileText,
  Calendar,
  Users,
  Search,
  X,
  Clock,
  AlertCircle,
} from 'lucide-react'

const PROGRAM_OPTIONS = [
  { key: 'zayiflama', label: 'Zayıflama ve Dengeli Beslenme (Standart)' },
  { key: 'glutensiz', label: 'Glutensiz Beslenme' },
  { key: 'protein_plus', label: 'Protein+' },
  { key: 'hamile_emziren', label: 'Hamile / Emziren Anne' },
  { key: 'ofis', label: 'Ofis Beslenme' },
  { key: 'if', label: 'Aralıklı Oruç (IF)' },
  { key: '21_hafta_1', label: '21 Günlük — 1. Hafta' },
  { key: '21_hafta_2', label: '21 Günlük — 2. Hafta' },
  { key: '21_hafta_3', label: '21 Günlük — 3. Hafta' },
  { key: 'vejetaryen', label: 'Vejetaryen / Vegan' },
  { key: 'ketojenik', label: 'Ketojenik Diyet' },
  { key: 'sporcu', label: 'Sporcu Beslenme' },
  { key: 'kati_sivi_detoks', label: 'Katı Sıvı Detoks (3 / 5 / 7 Gün)' },
  { key: 'sivi_detoks', label: 'Sıvı Detoks / Juice' },
  { key: 'bahar_detoks', label: 'Bahar / Yaz / Hafifleme Detoksu' },
  { key: 'corba_detoks', label: 'Çorba Detoks' },
  { key: 'detoks_genel', label: 'Detoks (Genel)' },
]

interface RecipientRow {
  recipientKey: string
  orderId: string
  orderNumber: string
  customerName: string
  email: string
  hasValidEmail: boolean
  packageTitle: string
  programKey: string
  programLabel: string
  alreadySent: boolean
  sentAt: string | null
}

function getDefaultMondayStr(): string {
  const now = new Date()
  const target = isMonday(now) ? now : nextMonday(now)
  return format(target, 'yyyy-MM-dd')
}

function normalizeSearchTR(val?: string | null): string {
  return String(val || '')
    .replace(/İ/g, 'i')
    .replace(/I/g, 'i')
    .replace(/ı/g, 'i')
    .toLocaleLowerCase('tr-TR')
    .replace(/\u0307/g, '')
    .trim()
}

function formatSentTimeTR(isoStr?: string | null): string {
  if (!isoStr) return ''
  try {
    return new Date(isoStr).toLocaleString('tr-TR', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    })
  } catch {
    return ''
  }
}

export default function WeeklyMenusManager() {
  const [weekStartDate, setWeekStartDate] = useState<string>(getDefaultMondayStr)
  const [savedWeeks, setSavedWeeks] = useState<string[]>([])
  const [menus, setMenus] = useState<any[]>([])
  const [recipients, setRecipients] = useState<RecipientRow[]>([])
  const [loading, setLoading] = useState(true)
  const [uploading, setUploading] = useState(false)
  const [sendingAction, setSendingAction] = useState<string | null>(null)
  const [expandedMenuId, setExpandedMenuId] = useState<number | null>(null)

  // Üye Seçim Modalı State'leri
  const [pickerOpen, setPickerOpen] = useState(false)
  const [pickerProgram, setPickerProgram] = useState<string>('all')
  const [pickerStatusFilter, setPickerStatusFilter] = useState<
    'all' | 'unsent' | 'sent' | 'no_email'
  >('all')
  const [pickerSearch, setPickerSearch] = useState('')
  const [selectedKeys, setSelectedKeys] = useState<string[]>([])

  const fetchMenus = async (targetWeek?: string) => {
    setLoading(true)
    try {
      const q = targetWeek ? `?weekStart=${encodeURIComponent(targetWeek)}` : ''
      const res = await fetch(`/api/admin/weekly-menus${q}`, { cache: 'no-store' })
      const data = await res.json()
      if (res.ok) {
        setSavedWeeks(data.weeks || [])
        setMenus(data.menus || [])
        setRecipients(data.recipients || [])
        if (!targetWeek && data.activeWeek) {
          setWeekStartDate(data.activeWeek)
        }
      }
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchMenus()
  }, [])

  const unsentRecipients = useMemo(
    () => recipients.filter((r) => r.hasValidEmail && !r.alreadySent),
    [recipients]
  )

  const sentRecipientsCount = useMemo(
    () => recipients.filter((r) => r.hasValidEmail && r.alreadySent).length,
    [recipients]
  )

  const unsentCountByProgram = useMemo(() => {
    const map = new Map<string, number>()
    unsentRecipients.forEach((r) => {
      map.set(r.programKey, (map.get(r.programKey) || 0) + 1)
    })
    return map
  }, [unsentRecipients])

  const openRecipientPicker = (programKey = 'all') => {
    setPickerProgram(programKey)
    setPickerStatusFilter('all')
    setPickerSearch('')
    // Varsayılan olarak gönderilmemişleri (yeni eklenenleri) otomatik seçili aç
    const initialSelected = recipients
      .filter(
        (r) =>
          r.hasValidEmail &&
          !r.alreadySent &&
          (programKey === 'all' || r.programKey === programKey)
      )
      .map((r) => r.recipientKey)
    setSelectedKeys(initialSelected)
    setPickerOpen(true)
  }

  const filteredPickerRecipients = useMemo(() => {
    const q = normalizeSearchTR(pickerSearch)
    return recipients.filter((r) => {
      if (pickerProgram !== 'all' && r.programKey !== pickerProgram) return false
      if (pickerStatusFilter === 'unsent' && (!r.hasValidEmail || r.alreadySent)) return false
      if (pickerStatusFilter === 'sent' && !r.alreadySent) return false
      if (pickerStatusFilter === 'no_email' && r.hasValidEmail) return false
      if (!q) return true
      return (
        normalizeSearchTR(r.customerName).includes(q) ||
        normalizeSearchTR(r.email).includes(q) ||
        normalizeSearchTR(r.orderNumber).includes(q) ||
        normalizeSearchTR(r.programLabel).includes(q) ||
        normalizeSearchTR(r.packageTitle).includes(q)
      )
    })
  }, [recipients, pickerProgram, pickerStatusFilter, pickerSearch])

  const handleUploadFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files
    if (!fileList || fileList.length === 0) return

    setUploading(true)
    try {
      const fd = new FormData()
      fd.append('weekStartDate', weekStartDate)
      Array.from(fileList).forEach((f) => fd.append('files', f))

      const res = await fetch('/api/admin/weekly-menus', {
        method: 'POST',
        body: fd,
      })
      const data = await res.json()

      if (!res.ok) {
        alert(data.error || 'Dosyalar yüklenemedi.')
        return
      }

      const okCount = data.uploaded?.length || 0
      const errList: string[] = data.errors || []
      if (errList.length > 0) {
        alert(
          `${okCount} menü yüklendi.\n\nOkunamayan dosyalar:\n${errList.join('\n')}`
        )
      } else {
        alert(`${okCount} haftalık menü başarıyla yüklendi ve programlara eşleştirildi!`)
      }

      fetchMenus(weekStartDate)
    } finally {
      setUploading(false)
      e.target.value = ''
    }
  }

  const handleChangeProgram = async (menuId: number, programKey: string) => {
    const res = await fetch('/api/admin/weekly-menus', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'update_program_key',
        payload: { id: menuId, programKey },
      }),
    })
    if (res.ok) {
      fetchMenus(weekStartDate)
    } else {
      const data = await res.json().catch(() => ({}))
      alert(data.error || 'Program güncellenemedi (bu haftada aynı program zaten olabilir).')
    }
  }

  const handleDeleteMenu = async (menu: any) => {
    if (!confirm(`"${menu.program_label}" menüsünü silmek istediğinize emin misiniz?`)) return
    const res = await fetch('/api/admin/weekly-menus', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'delete_menu',
        payload: { id: menu.id },
      }),
    })
    if (res.ok) fetchMenus(weekStartDate)
  }

  const executeSendEmails = async (opts: {
    mode: 'unsent_only' | 'selected' | 'all'
    programKey?: string | null
    selectedKeys?: string[]
    actionTag: string
    confirmMsg: string
  }) => {
    if (!confirm(opts.confirmMsg)) return

    setSendingAction(opts.actionTag)
    try {
      const res = await fetch('/api/admin/weekly-menus', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'send_weekly_emails',
          payload: {
            weekStartDate,
            programKey: opts.programKey || null,
            mode: opts.mode,
            selectedKeys: opts.selectedKeys || [],
          },
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        alert(data.error || 'E-posta gönderimi başarısız.')
        return
      }
      alert(
        `Gönderim tamamlandı!\n\nBaşarılı E-Posta: ${data.sentCount}\nBaşarısız: ${data.failedCount}\nDaha Önce Gönderildiği İçin Atlanan: ${data.skippedAlreadySent || 0}\nE-Postası Eksik Üye: ${data.skippedNoEmail}`
      )
      setPickerOpen(false)
      fetchMenus(weekStartDate)
    } finally {
      setSendingAction(null)
    }
  }

  const toggleSelectKey = (key: string) => {
    setSelectedKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    )
  }

  const selectAllVisibleUnsent = () => {
    const keys = filteredPickerRecipients
      .filter((r) => r.hasValidEmail && !r.alreadySent)
      .map((r) => r.recipientKey)
    setSelectedKeys(keys)
  }

  const selectAllVisibleValid = () => {
    const keys = filteredPickerRecipients
      .filter((r) => r.hasValidEmail)
      .map((r) => r.recipientKey)
    setSelectedKeys(keys)
  }

  const weekEndLabel = (() => {
    try {
      const d = new Date(`${weekStartDate}T12:00:00`)
      return format(addDays(d, 6), 'dd.MM.yyyy')
    } catch {
      return ''
    }
  })()

  return (
    <div className="space-y-6">
      {/* ÜST YÜKLEME VE HAFTA SEÇİM KARTI */}
      <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-lg font-extrabold text-slate-900">
              Haftalık Menü Yönetimi (Word / .docx Yükleme &amp; Akıllı Mail Gönderimi)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Gönderilen üyeler otomatik kaydedilir. Sonradan yeni üye eklendiğinde tek tıkla sadece{' '}
              <strong>gönderilmemiş üyelere</strong> veya <strong>seçtiğiniz kişilere</strong> mail
              atabilirsiniz.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={
                Boolean(sendingAction) || menus.length === 0 || unsentRecipients.length === 0
              }
              onClick={() =>
                executeSendEmails({
                  mode: 'unsent_only',
                  actionTag: 'unsent_all',
                  confirmMsg: `${weekStartDate} haftasının menüsünü henüz mail gitmemiş ${unsentRecipients.length} yeni/bekleyen üyeye göndermek istiyor musunuz?\n(Daha önce mail gönderilen ${sentRecipientsCount} üyeye tekrar gitmeyecektir.)`,
                })
              }
              className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 text-white text-xs font-extrabold px-4 py-2.5 rounded-xl inline-flex items-center gap-2 cursor-pointer transition"
            >
              <Send className="w-4 h-4" />
              {sendingAction === 'unsent_all'
                ? 'Gönderiliyor...'
                : `Yeni / Gönderilmemişlere Gönder (${unsentRecipients.length})`}
            </button>

            <button
              type="button"
              disabled={Boolean(sendingAction) || menus.length === 0}
              onClick={() => openRecipientPicker('all')}
              className="bg-slate-900 hover:bg-slate-800 disabled:opacity-45 text-white text-xs font-extrabold px-4 py-2.5 rounded-xl inline-flex items-center gap-2 cursor-pointer transition"
            >
              <Users className="w-4 h-4" />
              Üye Seç &amp; Gönder ({recipients.length})
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          <div className="md:col-span-4">
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Hafta Başlangıcı (Pazartesi)
            </label>
            <div className="flex items-center gap-2">
              <input
                type="date"
                value={weekStartDate}
                onChange={(e) => {
                  const val = e.target.value
                  setWeekStartDate(val)
                  if (val) fetchMenus(val)
                }}
                className="flex-1 border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm font-bold"
              />
            </div>
            {weekEndLabel && (
              <span className="text-[11px] text-slate-400 block mt-1">
                Hafta aralığı: {weekStartDate.split('-').reverse().join('.')} – {weekEndLabel}
              </span>
            )}
          </div>

          <div className="md:col-span-4">
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Kayıtlı Haftalara Hızlı Geçiş
            </label>
            <select
              value={savedWeeks.includes(weekStartDate) ? weekStartDate : ''}
              onChange={(e) => {
                if (!e.target.value) return
                setWeekStartDate(e.target.value)
                fetchMenus(e.target.value)
              }}
              className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs font-bold bg-white"
            >
              <option value="">-- Yeni / Seçili Hafta ({weekStartDate}) --</option>
              {savedWeeks.map((w) => (
                <option key={w} value={w}>
                  {w.split('-').reverse().join('.')} Haftası
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-4">
            <label className="w-full bg-slate-900 hover:bg-emerald-600 text-white text-xs font-extrabold py-3 px-4 rounded-xl flex items-center justify-center gap-2 cursor-pointer transition">
              <Upload className="w-4 h-4" />
              {uploading ? 'Word Dosyaları Okunuyor...' : 'Word (.docx) Menüleri Seç & Yükle'}
              <input
                type="file"
                accept=".docx"
                multiple
                disabled={uploading}
                onChange={handleUploadFiles}
                className="hidden"
              />
            </label>
          </div>
        </div>
      </div>

      {/* YÜKLENMİŞ MENÜ LİSTESİ */}
      <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
            <Calendar className="w-4 h-4 text-emerald-600" />
            {weekStartDate.split('-').reverse().join('.')} Haftası Yüklenen Menüler ({menus.length})
          </h3>
          {recipients.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
              <span className="bg-emerald-50 text-emerald-800 border border-emerald-200 px-2.5 py-1 rounded-full">
                Gönderildi: {sentRecipientsCount}
              </span>
              <span className="bg-amber-50 text-amber-900 border border-amber-200 px-2.5 py-1 rounded-full">
                Bekleyen / Yeni: {unsentRecipients.length}
              </span>
            </div>
          )}
        </div>

        {loading ? (
          <p className="text-xs text-slate-400 py-6">Menüler yükleniyor...</p>
        ) : menus.length === 0 ? (
          <div className="text-center py-10 border border-dashed border-slate-200 rounded-2xl space-y-1">
            <FileText className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-xs text-slate-500">
              Bu hafta için henüz yüklenmiş Word menüsü bulunmuyor. Yukarıdan tüm{' '}
              <strong>.docx</strong> dosyalarını topluca seçip yükleyebilirsiniz.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {menus.map((m) => {
              const isOpen = expandedMenuId === m.id
              const cols: string[] = Array.isArray(m.columns) ? m.columns : []
              const rows: { day: string; meals: string[] }[] = Array.isArray(m.rows) ? m.rows : []
              const progUnsent = unsentCountByProgram.get(m.program_key) || 0

              return (
                <div
                  key={m.id}
                  className="border border-slate-200 rounded-2xl p-4 bg-slate-50/40 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          value={m.program_key}
                          onChange={(e) => handleChangeProgram(m.id, e.target.value)}
                          className="border border-slate-300 bg-white rounded-lg px-2.5 py-1 text-xs font-extrabold text-slate-900"
                        >
                          {PROGRAM_OPTIONS.map((opt) => (
                            <option key={opt.key} value={opt.key}>
                              {opt.label}
                            </option>
                          ))}
                        </select>

                        <span className="text-[11px] text-slate-500 font-mono bg-white border border-slate-200 px-2 py-0.5 rounded">
                          {m.source_filename || 'word.docx'}
                        </span>

                        {m.sent_at && (
                          <span className="inline-flex items-center gap-1 bg-emerald-100 text-emerald-800 text-[10px] font-extrabold px-2.5 py-0.5 rounded-full">
                            <CheckCircle2 className="w-3 h-3" />
                            Mail Gönderildi ({m.sent_count || 0} üye)
                          </span>
                        )}

                        {progUnsent > 0 && (
                          <span className="inline-flex items-center gap-1 bg-amber-100 text-amber-900 border border-amber-300 text-[10px] font-extrabold px-2.5 py-0.5 rounded-full">
                            +{progUnsent} Yeni / Bekleyen Üye
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500">
                        {rows.length} Gün • Sütunlar: <strong>{cols.join(' / ')}</strong>
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setExpandedMenuId(isOpen ? null : m.id)}
                        className="bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 text-xs font-bold px-3 py-1.5 rounded-xl inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        {isOpen ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        {isOpen ? 'Önizlemeyi Gizle' : 'Önizle'}
                      </button>

                      {progUnsent > 0 && (
                        <button
                          type="button"
                          disabled={Boolean(sendingAction)}
                          onClick={() =>
                            executeSendEmails({
                              mode: 'unsent_only',
                              programKey: m.program_key,
                              actionTag: `unsent_${m.program_key}`,
                              confirmMsg: `"${m.program_label}" menüsünü henüz mail gitmemiş ${progUnsent} üyeye göndermek istiyor musunuz?`,
                            })
                          }
                          className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold px-3 py-1.5 rounded-xl inline-flex items-center gap-1.5 cursor-pointer transition"
                        >
                          <Send className="w-3.5 h-3.5" />
                          {sendingAction === `unsent_${m.program_key}`
                            ? 'Gönderiliyor...'
                            : `Yeni Üyelere Gönder (${progUnsent})`}
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={Boolean(sendingAction)}
                        onClick={() => openRecipientPicker(m.program_key)}
                        className="bg-slate-900 hover:bg-emerald-600 disabled:opacity-50 text-white text-xs font-bold px-3 py-1.5 rounded-xl inline-flex items-center gap-1.5 cursor-pointer transition"
                      >
                        <Users className="w-3.5 h-3.5" />
                        Üye Seç / Gönder
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDeleteMenu(m)}
                        className="text-red-500 hover:bg-red-50 p-1.5 rounded-xl cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {isOpen && (
                    <div className="overflow-x-auto bg-white border border-slate-200 rounded-xl">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-slate-900 text-white">
                            <th className="p-2.5 font-bold">Gün</th>
                            {cols.map((c, idx) => (
                              <th key={idx} className="p-2.5 font-bold">
                                {c}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {rows.map((r, rIdx) => (
                            <tr key={rIdx} className="hover:bg-slate-50 align-top">
                              <td className="p-2.5 font-extrabold text-slate-900 whitespace-nowrap">
                                {r.day}
                              </td>
                              {r.meals.map((meal, mIdx) => (
                                <td
                                  key={mIdx}
                                  className="p-2.5 text-slate-700 whitespace-pre-line leading-snug"
                                >
                                  {meal || '-'}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* ÜYE SEÇEREK MAİL GÖNDERME MODALI */}
      {pickerOpen && (
        <div className="fixed inset-0 bg-slate-950/75 z-50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-4xl w-full p-6 max-h-[90vh] flex flex-col gap-4 shadow-2xl">
            <div className="flex items-start justify-between border-b border-slate-200 pb-3">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  Menü Gönderilecek Üyeleri Seç — {weekStartDate.split('-').reverse().join('.')} Haftası
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Yeni eklenen / gönderilmemiş üyeler otomatik seçili gelir. Dilediğiniz üyeleri
                  ekleyip çıkararak mail atabilirsiniz.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPickerOpen(false)}
                className="p-1.5 rounded-full hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* FİLTRE VE HIZLI SEÇİM ÇUBUĞU */}
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={pickerProgram}
                  onChange={(e) => setPickerProgram(e.target.value)}
                  className="border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold bg-white"
                >
                  <option value="all">Tüm Programlar ({recipients.length})</option>
                  {menus.map((m) => (
                    <option key={m.program_key} value={m.program_key}>
                      {m.program_label}
                    </option>
                  ))}
                </select>

                <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl">
                  {[
                    { key: 'all', label: 'Tümü' },
                    { key: 'unsent', label: 'Gönderilmemiş' },
                    { key: 'sent', label: 'Gönderilmiş' },
                    { key: 'no_email', label: 'E-Postasız' },
                  ].map((st) => (
                    <button
                      key={st.key}
                      type="button"
                      onClick={() => setPickerStatusFilter(st.key as any)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition ${
                        pickerStatusFilter === st.key
                          ? 'bg-slate-900 text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  placeholder="Üye adı, e-posta, sipariş no..."
                  value={pickerSearch}
                  onChange={(e) => setPickerSearch(e.target.value)}
                  className="w-full border border-slate-300 rounded-xl pl-8 pr-3 py-2 text-xs"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={selectAllVisibleUnsent}
                  className="bg-amber-100 hover:bg-amber-200 text-amber-950 font-bold px-2.5 py-1 rounded-lg cursor-pointer"
                >
                  Gönderilmemişleri Seç
                </button>
                <button
                  type="button"
                  onClick={selectAllVisibleValid}
                  className="bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 font-bold px-2.5 py-1 rounded-lg cursor-pointer"
                >
                  Görünen Tümünü Seç
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedKeys([])}
                  className="text-red-600 hover:underline font-bold px-2 py-1 cursor-pointer"
                >
                  Seçimi Temizle
                </button>
              </div>
              <span className="font-extrabold text-emerald-800">
                {selectedKeys.length} üye seçili
              </span>
            </div>

            {/* ÜYE LİSTESİ */}
            <div className="flex-1 overflow-y-auto border border-slate-200 rounded-2xl divide-y divide-slate-100">
              {filteredPickerRecipients.map((r) => {
                const checked = selectedKeys.includes(r.recipientKey)
                return (
                  <label
                    key={r.recipientKey}
                    className={`flex items-center justify-between gap-3 px-4 py-2.5 text-xs ${
                      !r.hasValidEmail
                        ? 'bg-slate-50 opacity-60 cursor-not-allowed'
                        : checked
                        ? 'bg-emerald-50/60 cursor-pointer'
                        : 'hover:bg-slate-50 cursor-pointer'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <input
                        type="checkbox"
                        disabled={!r.hasValidEmail}
                        checked={checked}
                        onChange={() => toggleSelectKey(r.recipientKey)}
                        className="w-4 h-4 accent-emerald-600 shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <strong className="text-slate-900">{r.customerName}</strong>
                          <span className="text-[10px] font-bold bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded">
                            {r.orderNumber}
                          </span>
                          <span className="text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200 px-1.5 py-0.5 rounded">
                            {r.programLabel}
                          </span>
                        </div>
                        <span className="text-[11px] text-slate-500 block truncate">
                          {r.hasValidEmail ? r.email : 'E-posta adresi kayıtlı değil'}
                        </span>
                      </div>
                    </div>

                    <div className="shrink-0">
                      {!r.hasValidEmail ? (
                        <span className="inline-flex items-center gap-1 bg-red-50 text-red-700 border border-red-200 text-[10px] font-bold px-2 py-0.5 rounded-full">
                          <AlertCircle className="w-3 h-3" /> E-Posta Yok
                        </span>
                      ) : r.alreadySent ? (
                        <span className="inline-flex items-center gap-1 bg-emerald-100 text-emerald-800 text-[10px] font-extrabold px-2.5 py-0.5 rounded-full">
                          <CheckCircle2 className="w-3 h-3" />
                          Gönderildi ({formatSentTimeTR(r.sentAt)})
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 bg-amber-100 text-amber-900 border border-amber-300 text-[10px] font-extrabold px-2.5 py-0.5 rounded-full">
                          <Clock className="w-3 h-3" />
                          Gönderilmedi (Yeni)
                        </span>
                      )}
                    </div>
                  </label>
                )
              })}

              {filteredPickerRecipients.length === 0 && (
                <div className="p-8 text-center text-xs text-slate-400">
                  Bu filtrede eşleşen aktif üye bulunmuyor.
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setPickerOpen(false)}
                className="px-4 py-2.5 rounded-xl border border-slate-300 text-xs font-bold cursor-pointer"
              >
                Vazgeç
              </button>
              <button
                type="button"
                disabled={Boolean(sendingAction) || selectedKeys.length === 0}
                onClick={() =>
                  executeSendEmails({
                    mode: 'selected',
                    programKey: pickerProgram === 'all' ? null : pickerProgram,
                    selectedKeys,
                    actionTag: 'selected_send',
                    confirmMsg: `Seçtiğiniz ${selectedKeys.length} üyeye haftalık menü e-postasını göndermek istiyor musunuz?`,
                  })
                }
                className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 text-white text-xs font-extrabold px-5 py-2.5 rounded-xl inline-flex items-center gap-2 cursor-pointer transition"
              >
                <Send className="w-4 h-4" />
                {sendingAction === 'selected_send'
                  ? 'Gönderiliyor...'
                  : `Seçili ${selectedKeys.length} Üyeye Mail Gönder`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}