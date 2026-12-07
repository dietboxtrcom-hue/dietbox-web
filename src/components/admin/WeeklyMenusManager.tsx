// src/components/admin/WeeklyMenusManager.tsx
'use client'

import { useEffect, useState } from 'react'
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
]

function getDefaultMondayStr(): string {
  const now = new Date()
  const target = isMonday(now) ? now : nextMonday(now)
  return format(target, 'yyyy-MM-dd')
}

export default function WeeklyMenusManager() {
  const [weekStartDate, setWeekStartDate] = useState<string>(getDefaultMondayStr)
  const [savedWeeks, setSavedWeeks] = useState<string[]>([])
  const [menus, setMenus] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [uploading, setUploading] = useState(false)
  const [sendingAll, setSendingAll] = useState(false)
  const [sendingKey, setSendingKey] = useState<string | null>(null)
  const [expandedMenuId, setExpandedMenuId] = useState<number | null>(null)

  const fetchMenus = async (targetWeek?: string) => {
    setLoading(true)
    try {
      const q = targetWeek ? `?weekStart=${encodeURIComponent(targetWeek)}` : ''
      const res = await fetch(`/api/admin/weekly-menus${q}`, { cache: 'no-store' })
      const data = await res.json()
      if (res.ok) {
        setSavedWeeks(data.weeks || [])
        setMenus(data.menus || [])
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

  const handleSendEmails = async (onlyProgramKey?: string) => {
    const confirmMsg = onlyProgramKey
      ? `Sadece seçili programın (${weekStartDate} haftası) menüsünü aktif üyelere e-posta ile göndermek istiyor musunuz?`
      : `${weekStartDate} haftasına ait yüklenmiş TÜM menüleri, aktif üyelere kendi paketlerine göre e-posta ile göndermek istiyor musunuz?`

    if (!confirm(confirmMsg)) return

    if (onlyProgramKey) setSendingKey(onlyProgramKey)
    else setSendingAll(true)

    try {
      const res = await fetch('/api/admin/weekly-menus', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'send_weekly_emails',
          payload: {
            weekStartDate,
            programKey: onlyProgramKey || null,
          },
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        alert(data.error || 'E-posta gönderimi başarısız.')
        return
      }
      alert(
        `Gönderim tamamlandı!\n\nBaşarılı E-Posta: ${data.sentCount}\nBaşarısız: ${data.failedCount}\nE-Postası Eksik Üye: ${data.skippedNoEmail}\nEşleşmeyen / Kapsam Dışı: ${data.skippedNoMenu}`
      )
      fetchMenus(weekStartDate)
    } finally {
      setSendingAll(false)
      setSendingKey(null)
    }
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
              Haftalık Menü Yönetimi (Word / .docx Yükleme &amp; Otomatik Mail)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Hafta başlangıç Pazartesi tarihini seçip tüm Word (.docx) menülerini tek seferde
              yükleyebilirsiniz. Üyeler kendi paketinin menüsünü hem <strong>Hesabım</strong>{' '}
              panelinde görür hem de e-posta ile alır.
            </p>
          </div>

          <button
            type="button"
            disabled={sendingAll || menus.length === 0}
            onClick={() => handleSendEmails()}
            className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-extrabold px-4 py-2.5 rounded-xl inline-flex items-center gap-2 cursor-pointer transition"
          >
            <Send className="w-4 h-4" />
            {sendingAll
              ? 'E-Postalar Gönderiliyor...'
              : 'Tüm Aktif Üyelere Mail Gönder'}
          </button>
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
        <div className="flex items-center justify-between">
          <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
            <Calendar className="w-4 h-4 text-emerald-600" />
            {weekStartDate.split('-').reverse().join('.')} Haftası Yüklenen Menüler ({menus.length})
          </h3>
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

                      <button
                        type="button"
                        disabled={sendingKey === m.program_key}
                        onClick={() => handleSendEmails(m.program_key)}
                        className="bg-slate-900 hover:bg-emerald-600 disabled:opacity-50 text-white text-xs font-bold px-3 py-1.5 rounded-xl inline-flex items-center gap-1.5 cursor-pointer transition"
                      >
                        <Send className="w-3.5 h-3.5" />
                        {sendingKey === m.program_key ? 'Gönderiliyor...' : 'Mail Gönder'}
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
    </div>
  )
}