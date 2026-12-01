// src/components/admin/NewsletterSubscribers.tsx
'use client'

import { useEffect, useState } from 'react'
import ExcelJS from 'exceljs'
import { createClient } from '@/lib/supabase/client'
import { Mail, Copy, Check, Trash2, FileSpreadsheet } from 'lucide-react'

export default function NewsletterSubscribers() {
  const [subscribers, setSubscribers] = useState<any[]>([])
  const [copied, setCopied] = useState(false)
  const [exporting, setExporting] = useState(false)

  const fetchSubscribers = async () => {
    const supabase = createClient()
    const { data } = await supabase
      .from('newsletter_subscribers')
      .select('*')
      .order('created_at', { ascending: false })
    setSubscribers(data || [])
  }

  useEffect(() => {
    fetchSubscribers()
  }, [])

  const handleCopyAll = async () => {
    const list = subscribers.map((s) => s.email).join(', ')
    if (!list) return
    await navigator.clipboard.writeText(list)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const handleExportExcel = async () => {
    if (subscribers.length === 0) return
    setExporting(true)
    try {
      const today = new Date()
      const dateTR = today.toLocaleDateString('tr-TR')
      const dateFile = today.toISOString().slice(0, 10)

      const wb = new ExcelJS.Workbook()
      wb.creator = 'DietBox'
      wb.created = today

      const ws = wb.addWorksheet('Bulten_Aboneleri', {
        pageSetup: {
          paperSize: 9, // A4
          orientation: 'portrait',
          fitToPage: true,
          fitToWidth: 1,
          fitToHeight: 0,
          horizontalCentered: true,
          margins: {
            left: 0.4,
            right: 0.4,
            top: 0.5,
            bottom: 0.5,
            header: 0.2,
            footer: 0.2,
          },
          printTitlesRow: '1:2',
        },
      })

      ws.columns = [
        { width: 8 },  // SIRA
        { width: 42 }, // E-POSTA ADRESİ
        { width: 18 }, // KAYIT TARİHİ
        { width: 14 }, // KAYIT SAATİ
      ]

      const thinBorder: Partial<ExcelJS.Borders> = {
        top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      }

      // 1. Satır: Üst Başlık
      ws.mergeCells('A1:D1')
      const titleCell = ws.getCell('A1')
      titleCell.value = `DIETBOX HABER BÜLTENİ ABONELERİ — ${dateTR} (TOPLAM ${subscribers.length} ABONE)`
      titleCell.font = { name: 'Calibri', bold: true, size: 12, color: { argb: 'FFFFFFFF' } }
      titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0D1F18' } }
      titleCell.alignment = { horizontal: 'center', vertical: 'middle' }
      ws.getRow(1).height = 28

      // 2. Satır: Sütun Başlıkları
      const headers = ['SIRA', 'E-POSTA ADRESİ', 'KAYIT TARİHİ', 'KAYIT SAATİ']
      const headerRow = ws.getRow(2)
      headerRow.height = 22
      headers.forEach((h, i) => {
        const cell = headerRow.getCell(i + 1)
        cell.value = h
        cell.font = { name: 'Calibri', bold: true, size: 10, color: { argb: 'FFFFFFFF' } }
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF51A885' } }
        cell.alignment = { horizontal: i === 1 ? 'left' : 'center', vertical: 'middle' }
        cell.border = thinBorder
      })

      // Veri Satırları
      subscribers.forEach((s, idx) => {
        const dt = s.created_at ? new Date(s.created_at) : null
        const row = ws.addRow([
          idx + 1,
          String(s.email || '').trim(),
          dt ? dt.toLocaleDateString('tr-TR') : '-',
          dt ? dt.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }) : '-',
        ])
        row.height = 20

        const isEven = idx % 2 === 1
        row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
          cell.font = {
            name: 'Calibri',
            bold: colNumber === 2,
            size: 10,
            color: { argb: 'FF0F172A' },
          }
          cell.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: isEven ? 'FFF8FAFC' : 'FFFFFFFF' },
          }
          cell.alignment = {
            horizontal: colNumber === 2 ? 'left' : 'center',
            vertical: 'middle',
          }
          cell.border = thinBorder
        })
      })

      const buffer = await wb.xlsx.writeBuffer()
      const blob = new Blob([buffer], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `DietBox_Bulten_Aboneleri_${dateFile}.xlsx`
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      URL.revokeObjectURL(url)
    } finally {
      setExporting(false)
    }
  }

  const handleDelete = async (id: string) => {
    if (!confirm('Bu aboneyi bülten listesinden silmek istiyor musunuz?')) return
    const supabase = createClient()
    await supabase.from('newsletter_subscribers').delete().eq('id', id)
    fetchSubscribers()
  }

  return (
    <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Mail className="w-5 h-5 text-emerald-600" />
          <h3 className="font-extrabold text-slate-900 text-base">
            Haber Bülteni Aboneleri ({subscribers.length})
          </h3>
        </div>

        {subscribers.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportExcel}
              disabled={exporting}
              className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold px-3.5 py-2 rounded-xl inline-flex items-center gap-1.5 cursor-pointer transition"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              {exporting ? 'Hazırlanıyor...' : 'Excel (.xlsx) İndir'}
            </button>

            <button
              type="button"
              onClick={handleCopyAll}
              className="bg-slate-900 hover:bg-emerald-600 text-white text-xs font-bold px-3.5 py-2 rounded-xl inline-flex items-center gap-1.5 cursor-pointer transition"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Tüm Mailler Kopyalandı!' : 'Tüm Mailleri Kopyala'}
            </button>
          </div>
        )}
      </div>

      {subscribers.length === 0 ? (
        <p className="text-xs text-slate-500">Henüz haber bültenine kayıtlı abone bulunmuyor.</p>
      ) : (
        <div className="divide-y divide-slate-100 text-xs max-h-72 overflow-y-auto">
          {subscribers.map((s) => (
            <div key={s.id} className="py-2.5 flex items-center justify-between gap-3">
              <strong className="text-slate-900">{s.email}</strong>
              <div className="flex items-center gap-3">
                <span className="text-slate-400">
                  {new Date(s.created_at).toLocaleDateString('tr-TR')}
                </span>
                <button
                  type="button"
                  onClick={() => handleDelete(s.id)}
                  className="text-red-500 hover:bg-red-50 p-1 rounded cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}