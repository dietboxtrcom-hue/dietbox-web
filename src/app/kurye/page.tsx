// src/app/kurye/page.tsx
'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import ExcelJS from 'exceljs'
import { addDays, differenceInCalendarDays, format, parseISO } from 'date-fns'
import { createClient } from '@/lib/supabase/client'
import { getIstanbulNow } from '@/lib/calendar-engine'
import {
  Truck,
  FileSpreadsheet,
  Calendar,
  Search,
  RefreshCw,
  ArrowLeft,
  Clock,
} from 'lucide-react'

interface BlueCabRow {
  id: string
  orderId: string
  deliveryId: string
  sira: number
  semt: string
  saat: string
  adSoyad: string
  tel: string
  adres: string
  not: string
  firma: string
  isTempAddress: boolean
  isPermanentAddressChanged: boolean
  isAddressChanged: boolean
  packageQuantity: number
}

interface CourierSnapshotRow {
  orderId: string
  adSoyad: string
  semt: string
  saat: string
  tel: string
  adres: string
  not: string
  qty: number
}

interface CourierStoredSnapshot {
  savedAt: string
  rows: CourierSnapshotRow[]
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

function formatDateTR(dateStr: string): string {
  try {
    return format(parseISO(dateStr), 'dd.MM.yyyy')
  } catch {
    return dateStr
  }
}

function extractDeliveryTimeFromNotes(...notes: (string | null | undefined)[]): string {
  const combined = notes
    .map((n) => String(n || '').trim())
    .filter(Boolean)
    .join(' | ')

  if (!combined) return ''

  // 1) Saat aralığı: 09:00-11:00, 08.00 - 09.30, 07:30-08:30 arası
  const rangeMatch = combined.match(
    /(?:en\s+geç|en\s+gec|en\s+erken)?\s*\b([01]?\d|2[0-3])[:.]([0-5]\d)\s*[-–]\s*([01]?\d|2[0-3])[:.]([0-5]\d)\b/i
  )
  if (rangeMatch) {
    const startH = rangeMatch[1].padStart(2, '0')
    const startM = rangeMatch[2]
    const endH = rangeMatch[3].padStart(2, '0')
    const endM = rangeMatch[4]
    return `${startH}:${startM}-${endH}:${endM}`
  }

  // 2) Ön ekli tek saat: EN GEÇ 08.30, EN ERKEN 07:30
  const prefixMatch = combined.match(
    /\b(en\s+geç|en\s+gec|en\s+erken)\s*(?:saat\s*)?([01]?\d|2[0-3])[:.]([0-5]\d)\b/i
  )
  if (prefixMatch) {
    const prefix = prefixMatch[1]
      .replace(/gec/i, 'geç')
      .replace(/\s+/g, ' ')
      .toLocaleUpperCase('tr-TR')
    const h = prefixMatch[2].padStart(2, '0')
    const m = prefixMatch[3]
    return `${prefix} ${h}:${m}`
  }

  // 3) Son ekli tek saat: 08:30'a kadar, 08.00 öncesi, 09:00 sonrası
  const suffixMatch = combined.match(
    /\b([01]?\d|2[0-3])[:.]([0-5]\d)(?:['’]?[a-zğüşöçı]{1,3})?\s*(kadar|öncesi|oncesi|sonrası|sonrasi|gibi)\b/i
  )
  if (suffixMatch) {
    const h = suffixMatch[1].padStart(2, '0')
    const m = suffixMatch[2]
    const suf = suffixMatch[3]
      .replace(/oncesi/i, 'öncesi')
      .replace(/sonrasi/i, 'sonrası')
      .toLocaleUpperCase('tr-TR')
    return `${h}:${m} ${suf}`
  }

  // 4) Tekil saat (tarihlerle karışmaması için dd.mm.yyyy desenlerini dışla)
  const singleMatch = combined.match(/(?<!\d[.,])\b(0[5-9]|1\d|2[0-3])[:.]([0-5]\d)\b(?!\.\d{2,4})/)
  if (singleMatch) {
    const h = singleMatch[1].padStart(2, '0')
    const m = singleMatch[2]
    return `${h}:${m}`
  }

  return ''
}

// Kalıcı adres değişikliği sadece değişikliğin geçerli olduğu ilk günde (1 seferlik) yanar
function isPermanentAddressChangedForDate(order: any, targetDateStr: string): boolean {
  const changedAt = order?.changed_fields?.address
  if (!changedAt || !targetDateStr) return false
  try {
    const changedDateStr = String(changedAt).slice(0, 10)
    const changedDate = parseISO(changedDateStr)
    const diff = differenceInCalendarDays(parseISO(targetDateStr), changedDate)
    const isSaturdayChange = changedDate.getDay() === 6
    if (isSaturdayChange) {
      return diff === 0 || diff === 2
    }
    return diff === 0 || diff === 1
  } catch {
    return false
  }
}

export default function KuryeBlueCabExportPage() {
  const [selectedDate, setSelectedDate] = useState<string>('')
  const [deliveries, setDeliveries] = useState<any[]>([])
  const [prevSnapshot, setPrevSnapshot] = useState<CourierStoredSnapshot | null>(null)
  const [loading, setLoading] = useState<boolean>(true)
  const [exporting, setExporting] = useState<boolean>(false)
  const [search, setSearch] = useState<string>('')
  const [overrides, setOverrides] = useState<Record<string, { saat?: string; not?: string }>>({})

  useEffect(() => {
    const todayStr = format(getIstanbulNow().istanbulDayStart, 'yyyy-MM-dd')
    setSelectedDate(todayStr)
  }, [])

  const fetchDeliveries = async (dateStr: string) => {
    if (!dateStr) return
    setLoading(true)
    try {
      const supabase = createClient()
      const snapshotKey = `courier_excel_snapshot_${dateStr}`

      const [{ data, error }, snapRes] = await Promise.all([
        supabase
          .from('order_deliveries')
          .select('*, orders(*)')
          .eq('delivery_date', dateStr)
          .in('status', ['scheduled', 'preparing', 'delivered']),
        supabase.from('system_settings').select('value').eq('key', snapshotKey).single(),
      ])

      if (!error) {
        setDeliveries((data || []).filter((d: any) => !d.orders?.is_archived))
        setOverrides({})
      }

      if (snapRes?.data?.value && Array.isArray(snapRes.data.value.rows)) {
        setPrevSnapshot(snapRes.data.value as CourierStoredSnapshot)
      } else {
        setPrevSnapshot(null)
      }
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (selectedDate) {
      fetchDeliveries(selectedDate)
    }
  }, [selectedDate])

  const prevMap = useMemo(() => {
    const map = new Map<string, CourierSnapshotRow>()
    if (prevSnapshot) {
      prevSnapshot.rows.forEach((r) => map.set(r.orderId, r))
    }
    return map
  }, [prevSnapshot])

  const rows: BlueCabRow[] = useMemo(() => {
    const sorted = [...deliveries].sort((a, b) => {
      const distA = String(a.orders?.district_name || '')
      const distB = String(b.orders?.district_name || '')
      if (distA !== distB) return distA.localeCompare(distB, 'tr')
      return String(a.orders?.customer_name || '').localeCompare(
        String(b.orders?.customer_name || ''),
        'tr'
      )
    })

    const expanded: BlueCabRow[] = []
    let rowCounter = 1

    for (const item of sorted) {
      const order = item.orders || {}
      const orderId = String(order.id || item.order_id || '')
      const tempChanges = order.temp_address_changes || {}
      const tempNotes = order.temp_address_notes || {}

      const tempAddr =
        typeof tempChanges === 'object' && tempChanges[selectedDate]
          ? String(tempChanges[selectedDate]).trim()
          : ''
      const tempNote =
        typeof tempNotes === 'object' && tempNotes[selectedDate]
          ? String(tempNotes[selectedDate]).trim()
          : ''

      const neigh = String(order.neighborhood_name || '').trim()
      const baseAddr = String(order.full_address || '').trim()
      const combinedAddr = tempAddr
        ? tempAddr
        : neigh && !baseAddr.toLocaleLowerCase('tr-TR').includes(neigh.toLocaleLowerCase('tr-TR'))
        ? `${neigh} ${baseAddr}`.trim()
        : baseAddr

      const prevRow = prevMap.get(orderId)
      const addrChangedSinceLastExport = Boolean(prevRow) && prevRow!.adres !== combinedAddr
      const isTempAddress = Boolean(tempAddr)
      const isPermanentAddressChanged = !isTempAddress && isPermanentAddressChangedForDate(order, selectedDate)

      // Aynı gün önceden Excel indirildiyse: sadece önceki indirmeden sonra adresi değişenler sarı kalır
      // İlk indirmede: 1 günlük özel adres veya yeni kalıcı adres değişikliği sarı yanar
      const isAddressChanged = prevSnapshot
        ? addrChangedSinceLastExport
        : isTempAddress || isPermanentAddressChanged

      const noteParts: string[] = []
      if (tempNote) {
        noteParts.push(tempNote)
      }
      if (order.courier_note && String(order.courier_note).trim()) {
        const baseCourierNote = String(order.courier_note).trim()
        if (!tempNote || baseCourierNote !== tempNote) {
          noteParts.push(baseCourierNote)
        }
      }

      const defaultNot = noteParts.join(' • ')
      const defaultSaat = extractDeliveryTimeFromNotes(
        tempNote,
        order.courier_note,
        order.order_note
      )
      const qty = Math.max(1, Number(item.package_quantity || 1))

      for (let copyIdx = 0; copyIdx < qty; copyIdx++) {
        const rowId = qty > 1 ? `${item.id}-${copyIdx + 1}` : String(item.id)
        const ov = overrides[rowId] || {}

        expanded.push({
          id: rowId,
          orderId,
          deliveryId: String(item.id),
          sira: rowCounter++,
          semt: String(order.district_name || '').trim().toLocaleUpperCase('tr-TR'),
          saat: ov.saat !== undefined ? ov.saat : defaultSaat,
          adSoyad: String(order.customer_name || '').trim().toLocaleUpperCase('tr-TR'),
          tel: String(order.customer_phone || '').trim(),
          adres: combinedAddr,
          not: ov.not !== undefined ? ov.not : defaultNot,
          firma: 'DİETBOX',
          isTempAddress,
          isPermanentAddressChanged,
          isAddressChanged,
          packageQuantity: 1,
        })
      }
    }

    return expanded
  }, [deliveries, selectedDate, overrides, prevSnapshot, prevMap])

  const filteredRows = useMemo(() => {
    const q = normalizeSearchTR(search)
    if (!q) return rows
    return rows.filter(
      (r) =>
        normalizeSearchTR(r.semt).includes(q) ||
        normalizeSearchTR(r.saat).includes(q) ||
        normalizeSearchTR(r.adSoyad).includes(q) ||
        normalizeSearchTR(r.tel).includes(q) ||
        normalizeSearchTR(r.adres).includes(q) ||
        normalizeSearchTR(r.not).includes(q)
    )
  }, [rows, search])

  const uniqueDeliveryCount = useMemo(
    () => new Set(rows.map((r) => r.deliveryId)).size,
    [rows]
  )

  const changedAddressCount = useMemo(
    () => new Set(rows.filter((r) => r.isAddressChanged).map((r) => r.deliveryId)).size,
    [rows]
  )

  const handleSetQuickDate = (offsetDays: number) => {
    const base = getIstanbulNow().istanbulDayStart
    setSelectedDate(format(addDays(base, offsetDays), 'yyyy-MM-dd'))
  }

  const handleDownloadBlueCabExcel = async () => {
    if (rows.length === 0) return
    setExporting(true)
    try {
      const snapshotKey = `courier_excel_snapshot_${selectedDate}`
      let latestPrevSnap: CourierStoredSnapshot | null = prevSnapshot
      try {
        const supabase = createClient()
        const { data } = await supabase
          .from('system_settings')
          .select('value')
          .eq('key', snapshotKey)
          .single()
        if (data?.value && Array.isArray(data.value.rows)) {
          latestPrevSnap = data.value as CourierStoredSnapshot
        }
      } catch {}

      const snapPrevMap = new Map<string, CourierSnapshotRow>()
      if (latestPrevSnap) {
        latestPrevSnap.rows.forEach((r) => snapPrevMap.set(r.orderId, r))
      }

      // Mevcut günün özet snapshot listesini (orderId bazlı) hazırla
      const currentOrderMap = new Map<string, CourierSnapshotRow>()
      rows.forEach((r) => {
        const existing = currentOrderMap.get(r.orderId)
        if (!existing) {
          currentOrderMap.set(r.orderId, {
            orderId: r.orderId,
            adSoyad: r.adSoyad,
            semt: r.semt,
            saat: r.saat,
            tel: r.tel,
            adres: r.adres,
            not: r.not,
            qty: 1,
          })
        } else {
          existing.qty += 1
        }
      })

      const currentSnapshotRows = Array.from(currentOrderMap.values())
      const removedRows: (CourierSnapshotRow & { removedQty: number })[] = []
      if (latestPrevSnap) {
        latestPrevSnap.rows.forEach((r) => {
          const prevQty = Math.max(1, Number(r.qty || 1))
          const curQty = currentOrderMap.get(r.orderId)?.qty || 0
          if (curQty < prevQty) {
            removedRows.push({ ...r, removedQty: prevQty - curQty })
          }
        })
      }

      const wb = new ExcelJS.Workbook()
      wb.creator = 'DietBox'
      wb.created = new Date()

      const ws = wb.addWorksheet('Sayfa2', {
        pageSetup: {
          paperSize: 9,
          orientation: 'landscape',
          fitToPage: true,
          fitToWidth: 1,
          fitToHeight: 0,
        },
      })

      ws.columns = [
        { width: 6 },  // A: SIRA
        { width: 16 }, // B: SEMT
        { width: 14 }, // C: SAAT
        { width: 30 }, // D: AD SOYAD
        { width: 16 }, // E: TEL
        { width: 88 }, // F: ADRES
        { width: 28 }, // G: NOT
        { width: 20 }, // H: FİRMA
      ]

      const thinBorder: Partial<ExcelJS.Borders> = {
        top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      }

      const headers = ['SIRA', 'SEMT', 'SAAT', 'AD SOYAD', 'TEL', 'ADRES', 'NOT', 'FİRMA']
      const headerRow = ws.getRow(1)
      headerRow.height = 22
      headers.forEach((h, i) => {
        const cell = headerRow.getCell(i + 1)
        cell.value = h
        cell.font = { name: 'Calibri', bold: true, size: 11, color: { argb: 'FF000000' } }
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFF00' } }
        cell.alignment = {
          horizontal: i === 0 || i === 2 || i === 4 || i === 7 ? 'center' : 'left',
          vertical: 'middle',
        }
        cell.border = thinBorder
      })

      const seenCopyCount = new Map<string, number>()

      rows.forEach((r, idx) => {
        const copyIdx = seenCopyCount.get(r.orderId) || 0
        seenCopyCount.set(r.orderId, copyIdx + 1)

        const prevRow = snapPrevMap.get(r.orderId)
        const isNewlyAdded = Boolean(latestPrevSnap) && (!prevRow || copyIdx >= prevRow.qty)
        const addrChangedSinceLastExport = Boolean(prevRow) && prevRow!.adres !== r.adres
        const highlightAddress = latestPrevSnap
          ? addrChangedSinceLastExport
          : r.isTempAddress || r.isPermanentAddressChanged

        const row = ws.addRow([
          idx + 1,
          r.semt,
          r.saat || '',
          isNewlyAdded ? `${r.adSoyad} (YENİ)` : r.adSoyad,
          r.tel,
          highlightAddress ? `${r.adres}${r.isTempAddress ? ' (ÖZEL GÜN ADRESİ)' : ' (ADRES DEĞİŞTİ)'}` : r.adres,
          r.not || '',
          r.firma,
        ])
        row.height = 22

        row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
          let fgColor = isNewlyAdded ? 'FFDCFCE7' : ''
          let fontColor = isNewlyAdded ? 'FF14532D' : 'FF000000'
          let isBold = isNewlyAdded && (colNumber === 2 || colNumber === 4)

          if (highlightAddress && (colNumber === 2 || colNumber === 4 || colNumber === 6)) {
            fgColor = 'FFFDE047'
            fontColor = 'FF713F12'
            isBold = true
          }

          cell.font = {
            name: 'Calibri',
            bold: isBold,
            size: 10,
            color: { argb: fontColor },
          }
          if (fgColor) {
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fgColor } }
          }
          cell.alignment = {
            horizontal:
              colNumber === 1 || colNumber === 3 || colNumber === 5 || colNumber === 8
                ? 'center'
                : 'left',
            vertical: 'middle',
            wrapText: colNumber === 6 || colNumber === 7,
          }
          cell.border = thinBorder
        })
      })

      // Önceki indirmeden sonra çıkan / iptal edilen üyeleri paket adedi kadar en altta kırmızı belirt
      if (removedRows.length > 0) {
        const totalRemovedPackages = removedRows.reduce((s, r) => s + r.removedQty, 0)
        const sepRow = ws.addRow([
          `ÖNCEKİ İNDİRMEDEN SONRA ÇIKANLAR / İPTAL EDİLENLER (${removedRows.length} ÜYE • ${totalRemovedPackages} PAKET)`,
        ])
        ws.mergeCells(sepRow.number, 1, sepRow.number, headers.length)
        sepRow.height = 22
        const sepCell = sepRow.getCell(1)
        sepCell.font = { name: 'Calibri', bold: true, size: 10, color: { argb: 'FFFFFFFF' } }
        sepCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFB91C1C' } }
        sepCell.alignment = { horizontal: 'center', vertical: 'middle' }

        removedRows.forEach((rem) => {
          for (let i = 0; i < rem.removedQty; i++) {
            const row = ws.addRow([
              'İPTAL',
              rem.semt,
              rem.saat || '',
              rem.adSoyad,
              rem.tel,
              rem.adres,
              rem.not || '',
              'DİETBOX',
            ])
            row.height = 22
            row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
              cell.font = { name: 'Calibri', bold: colNumber <= 4, size: 10, color: { argb: 'FF991B1B' } }
              cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEE2E2' } }
              cell.alignment = {
                horizontal:
                  colNumber === 1 || colNumber === 3 || colNumber === 5 || colNumber === 8
                    ? 'center'
                    : 'left',
                vertical: 'middle',
                wrapText: colNumber === 6 || colNumber === 7,
              }
              cell.border = thinBorder
            })
          }
        })
      }

      const nextSnapshot: CourierStoredSnapshot = {
        savedAt: new Date().toISOString(),
        rows: currentSnapshotRows,
      }

      fetch('/api/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'save_system_setting',
          payload: {
            key: snapshotKey,
            value: nextSnapshot,
          },
        }),
      })
        .then(() => setPrevSnapshot(nextSnapshot))
        .catch(() => {})

      const buffer = await wb.xlsx.writeBuffer()
      const blob = new Blob([buffer], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `İSTANBUL - ${formatDateTR(selectedDate)}.xlsx`
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      URL.revokeObjectURL(url)
    } finally {
      setExporting(false)
    }
  }

  return (
    <main className="min-h-screen bg-slate-100 text-slate-900 p-4 sm:p-8">
      <div className="max-w-[1440px] mx-auto space-y-5">
        <div className="bg-[#0d1f18] text-white rounded-3xl p-5 sm:p-6 shadow-lg flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center text-[#eab130] shrink-0">
              <Truck className="w-6 h-6" />
            </div>
            <div>
              <span className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-emerald-300 block">
                DIETBOX • BLUE CAB KURYE AKTARIM LİSTESİ
              </span>
              <h1 className="text-lg sm:text-xl font-black">
                Kurye Dağıtım Excel Hazırlama Ekranı
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href="/admin"
              className="bg-white/10 hover:bg-white/20 text-white text-xs font-bold px-3.5 py-2.5 rounded-xl inline-flex items-center gap-1.5 transition"
            >
              <ArrowLeft className="w-4 h-4" />
              Admin Panele Dön
            </Link>
            <button
              type="button"
              onClick={handleDownloadBlueCabExcel}
              disabled={exporting || rows.length === 0}
              className="bg-[#eab130] hover:bg-[#d49b1a] disabled:opacity-50 text-slate-950 text-xs sm:text-sm font-black px-5 py-2.5 rounded-xl inline-flex items-center gap-2 shadow-md cursor-pointer transition"
            >
              <FileSpreadsheet className="w-4 h-4" />
              {exporting
                ? 'Excel Hazırlanıyor...'
                : `Kurye Listesini İndir (İSTANBUL - ${formatDateTR(selectedDate)}.xlsx)`}
            </button>
          </div>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-2 bg-slate-50 border border-slate-300 rounded-xl px-3 py-2">
              <Calendar className="w-4 h-4 text-emerald-600" />
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="bg-transparent text-sm font-extrabold text-slate-900 focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={() => handleSetQuickDate(0)}
              className="bg-slate-100 hover:bg-emerald-100 text-slate-800 text-xs font-bold px-3 py-2.5 rounded-xl cursor-pointer transition"
            >
              Bugün
            </button>
            <button
              type="button"
              onClick={() => handleSetQuickDate(1)}
              className="bg-slate-100 hover:bg-emerald-100 text-slate-800 text-xs font-bold px-3 py-2.5 rounded-xl cursor-pointer transition"
            >
              Yarın
            </button>
            <button
              type="button"
              onClick={() => fetchDeliveries(selectedDate)}
              title="Listeyi Yenile"
              className="bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold px-3 py-2.5 rounded-xl inline-flex items-center gap-1.5 cursor-pointer transition"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Yenile
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="bg-emerald-50 border border-emerald-200 px-3.5 py-2 rounded-xl text-xs font-bold text-emerald-900">
              {uniqueDeliveryCount} Adres • {rows.length} Paket (DİETBOX)
            </div>

            {changedAddressCount > 0 && (
              <div className="bg-yellow-200 border border-yellow-400 px-3.5 py-2 rounded-xl text-xs font-extrabold text-yellow-950">
                {changedAddressCount} Adres Değişikliği (Sarı Vurgulu)
              </div>
            )}

            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder="Semt, isim, tel, adres ara..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full border border-slate-300 rounded-xl pl-9 pr-3 py-2 text-xs focus:outline-none focus:border-emerald-600"
              />
            </div>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-x-auto">
          {loading ? (
            <div className="p-12 text-center text-sm text-slate-500 font-semibold">
              {formatDateTR(selectedDate)} sevkiyat listesi yükleniyor...
            </div>
          ) : filteredRows.length === 0 ? (
            <div className="p-12 text-center text-sm text-slate-500">
              <strong>{formatDateTR(selectedDate)}</strong> tarihinde kuryeye aktarılacak aktif DİETBOX teslimatı bulunmuyor.
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-yellow-300 text-slate-950 font-black border-b border-slate-300">
                  <th className="p-2.5 w-12 text-center">SIRA</th>
                  <th className="p-2.5 w-32">SEMT</th>
                  <th className="p-2.5 w-36">SAAT</th>
                  <th className="p-2.5 w-48">AD SOYAD</th>
                  <th className="p-2.5 w-32">TEL</th>
                  <th className="p-2.5 min-w-[320px]">ADRES</th>
                  <th className="p-2.5 w-56">NOT</th>
                  <th className="p-2.5 w-24 text-center">FİRMA</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredRows.map((row) => (
                  <tr
                    key={row.id}
                    className={
                      row.isAddressChanged
                        ? 'bg-yellow-100/90 hover:bg-yellow-100'
                        : 'hover:bg-slate-50'
                    }
                  >
                    <td className="p-2.5 text-center font-bold text-slate-500">{row.sira}</td>
                    <td className="p-2.5 font-extrabold text-slate-900">{row.semt}</td>
                    <td className="p-2">
                      <div className="relative flex items-center">
                        <Clock className="w-3 h-3 text-slate-400 absolute left-2 pointer-events-none" />
                        <input
                          type="text"
                          placeholder="Opsiyonel"
                          value={row.saat}
                          onChange={(e) =>
                            setOverrides((prev) => ({
                              ...prev,
                              [row.id]: { ...prev[row.id], saat: e.target.value },
                            }))
                          }
                          className={`w-full border rounded-lg pl-6 pr-2 py-1 text-[11px] font-bold focus:outline-none ${
                            row.saat
                              ? 'border-amber-300 bg-amber-50 text-amber-950 focus:border-emerald-500'
                              : 'border-slate-200 bg-white/80 focus:bg-white focus:border-emerald-500'
                          }`}
                        />
                      </div>
                    </td>
                    <td className="p-2.5 font-bold text-slate-900">{row.adSoyad}</td>
                    <td className="p-2.5 font-mono text-[11px] whitespace-nowrap">{row.tel}</td>
                    <td className="p-2.5 text-slate-800 font-medium">
                      {row.isTempAddress && row.isAddressChanged ? (
                        <span className="inline-block mr-1.5 bg-indigo-600 text-white text-[10px] font-extrabold px-1.5 py-0.5 rounded">
                          Özel Gün Adresi
                        </span>
                      ) : row.isAddressChanged ? (
                        <span className="inline-block mr-1.5 bg-amber-600 text-white text-[10px] font-extrabold px-1.5 py-0.5 rounded">
                          Adres Değişti
                        </span>
                      ) : null}
                      {row.adres}
                    </td>
                    <td className="p-2">
                      <input
                        type="text"
                        placeholder="Kurye notu..."
                        value={row.not}
                        onChange={(e) =>
                          setOverrides((prev) => ({
                            ...prev,
                            [row.id]: { ...prev[row.id], not: e.target.value },
                          }))
                        }
                        className="w-full border border-slate-200 focus:border-emerald-500 rounded-lg px-2 py-1 text-[11px] font-semibold text-red-700 bg-white/80 focus:bg-white focus:outline-none"
                      />
                    </td>
                    <td className="p-2.5 text-center">
                      <span className="bg-emerald-100 text-emerald-900 font-black text-[10px] px-2 py-1 rounded">
                        {row.firma}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </main>
  )
}