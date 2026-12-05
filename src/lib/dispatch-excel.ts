// src/lib/dispatch-excel.ts
import ExcelJS from 'exceljs'
import { differenceInCalendarDays, parseISO } from 'date-fns'

const toUpperTR = (val: any): string => String(val ?? '').toLocaleUpperCase('tr-TR')

export function getShortPackageName(rawTitle: string): string {
  const cleaned = String(rawTitle || '')
    .replace(/\[.*?\]/g, '')
    .replace(/\(.*?\)/g, '')
    .split(' - ')[0]
    .replace(/\s+/g, ' ')
    .trim()

  const lower = cleaned.toLocaleLowerCase('tr-TR')

  // 1) 21 Günlük Diyet & Detoks
  if (
    /(^|\s)21(\s|$)/.test(lower) &&
    !lower.includes('fasting') &&
    !lower.includes('protein') &&
    !lower.includes('fit')
  ) {
    if (lower.includes('glutensiz')) return 'Glutensiz 21 Günlük'
    return '21 Günlük'
  }

  // 2) Protein+ / Fit Paket -> tek grupta birleştir ("PROTEİN+ /" hatasını bitirir)
  if (lower.startsWith('protein+')) {
    return 'Protein+'
  }

  // 3) Zayıflama ve Dengeli -> "ZAYIFLAMA VE" kesilmesini bitirir
  if (lower.startsWith('zayıflama') || lower.startsWith('zayiflama')) {
    return 'Zayıflama ve Dengeli'
  }

  // 4) Hamile / Emziren Anne -> "HAMİLE /" kesilmesini bitirir
  if (lower.includes('hamile') || lower.includes('emziren')) {
    return 'Hamile / Emziren Anne'
  }

  // 5) "5 Günlük Bahar Detoksu", "5 Günlük Katı & Sıvı Detoks Paketi" gibi gün sayısıyla başlayanları kesme
  if (/^\d+\s+(günlük|gunluk|gün|gun|days)\b/i.test(cleaned)) {
    return cleaned.replace(/\s+paketi$/i, '').trim()
  }

  const words = cleaned.split(' ').filter(Boolean)
  if (words.length <= 2) return cleaned || 'Diğer Paket'
  if (['ve', '&', '/', '-'].includes(words[1].toLocaleLowerCase('tr-TR')) && words[2]) {
    return `${words[0]} ${words[1]} ${words[2]}`
  }
  return `${words[0]} ${words[1]}`
}

function is21DayDetoxPackage(order: any): boolean {
  const title = String(order?.package_title || '').toLocaleLowerCase('tr-TR')

  // IF, Protein+, Sporcu, Ofis, Keto, Vejetaryen, Anne, Zayıflama paketleri 21 gün olsa bile 21 Günlük Detoks değildir
  const nonDetox21 =
    title.includes('fasting') ||
    title.includes('aralıklı') ||
    title.includes('aralikli') ||
    title.includes('protein') ||
    title.includes('fit') ||
    title.includes('sporcu') ||
    title.includes('ofis') ||
    title.includes('keto') ||
    title.includes('vejetaryen') ||
    title.includes('anne') ||
    title.includes('zayıflama') ||
    title.includes('zayiflama')

  if (nonDetox21) return false

  const has21 = /(^|\s|\()21(\s|günlük|gunluk|$|\))/.test(title)
  if (!has21) return false

  return (
    title.includes('detoks') ||
    title.includes('diyet') ||
    title.includes('21 günlük') ||
    title.includes('21 gunluk')
  )
}

function getMondayOfWeek(d: Date): Date {
  const copy = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()))
  const day = copy.getUTCDay() // 0=Paz, 1=Pzt..6=Cmt
  const diff = day === 0 ? -6 : 1 - day
  copy.setUTCDate(copy.getUTCDate() + diff)
  return copy
}

function get21DayPhaseInfo(
  item: any,
  selectedDate: string
): { rank: number; label: string } {
  const order = item?.orders || {}
  if (!is21DayDetoxPackage(order) || !order.start_date || !selectedDate) {
    return { rank: 0, label: '' }
  }

  const start = parseISO(String(order.start_date).slice(0, 10))
  const target = parseISO(String(selectedDate).slice(0, 10))
  const end = order.estimated_end_date
    ? parseISO(String(order.estimated_end_date).slice(0, 10))
    : null

  const combinedNotes = `${order.special_ops_note || ''} ${order.order_note || ''}`.toLocaleLowerCase('tr-TR')
  const skipJuice = combinedNotes.includes('juice yerine yemek')

  // Juice günleri kuralı:
  // Bitiş Pazartesi ise -> önceki Cumartesi-Pazar juice, Pazartesi 3. Hafta yemek.
  // Diğer günlerde -> bitişe 0 veya 1 gün kala (son 2 gün) juice.
  if (end && !skipJuice) {
    const endDow = end.getDay() // 0=Paz, 1=Pzt..6=Cmt
    const daysToEnd = differenceInCalendarDays(end, target)
    if (endDow === 1) {
      if (daysToEnd === 2 || daysToEnd === 1) {
        return { rank: 4, label: 'JUİCE' }
      }
    } else if (daysToEnd >= 0 && daysToEnd <= 1) {
      return { rank: 4, label: 'JUİCE' }
    }
  }

  // Hafta hesabı (Pazartesi bazlı):
  // Pzt(1), Sal(2), Çar(3) başlangıç -> o hafta 1. Hafta, sonraki Pzt 2. Hafta, sonraki Pzt 3. Hafta
  // Per(4), Cum(5), Cmt(6), Paz(0) başlangıç -> o hafta 3. Hafta, sonraki Pzt 1. Hafta, sonraki Pzt 2. Hafta
  const startDow = start.getDay()
  const startMon = getMondayOfWeek(start)
  const targetMon = getMondayOfWeek(target)
  const weeksDiff = Math.round((targetMon.getTime() - startMon.getTime()) / (7 * 86400000))

  const isMonToWedStart = startDow >= 1 && startDow <= 3
  let weekNum = 1
  if (isMonToWedStart) {
    weekNum = Math.min(3, Math.max(1, weeksDiff + 1))
  } else {
    weekNum = weeksDiff <= 0 ? 3 : Math.min(3, weeksDiff)
  }

  return { rank: weekNum, label: `${weekNum}. HAFTA` }
}

export function extractCustomizationNote(order: any, deliveryNote?: string | null): string {
  const parts: string[] = []
  const rawTitle = String(order?.package_title || '')

  const bracketMatch = rawTitle.match(/\[(.*?)\]/)
  if (bracketMatch?.[1]) {
    parts.push(bracketMatch[1].trim())
  }

  if (order?.special_ops_note && String(order.special_ops_note).trim()) {
    parts.push(String(order.special_ops_note).trim())
  }

  if (deliveryNote && String(deliveryNote).trim()) {
    parts.push(String(deliveryNote).trim())
  }

  return parts.length > 0 ? parts.join(' | ') : '-'
}

export function extractDietitianAndCalorieNote(order: any): string {
  const parts: string[] = []
  const rawTitle = String(order?.package_title || '')

  if (order?.dietitian_note && String(order.dietitian_note).trim()) {
    parts.push(String(order.dietitian_note).trim())
  }

  const dashSplit = rawTitle.split(' - ')
  if (dashSplit.length > 1) {
    const calPart = dashSplit[1].replace(/\[.*?\]/g, '').trim()
    if (calPart && !parts.includes(calPart)) {
      parts.push(calPart)
    }
  }

  return parts.length > 0 ? parts.join(' | ') : '-'
}

function isRecentlyChanged(
  order: any,
  field: 'package' | 'calorie' | 'address',
  targetDateStr: string
): boolean {
  const changedAt = order?.changed_fields?.[field]
  if (!changedAt || !targetDateStr) return false
  try {
    const diff = differenceInCalendarDays(
      parseISO(targetDateStr),
      parseISO(String(changedAt).slice(0, 10))
    )
    return diff >= 0 && diff <= 2
  } catch {
    return false
  }
}

function getCustomerGroupKey(order: any): string {
  const cleanPhone = String(order?.customer_phone || '').replace(/\D/g, '').slice(-10)
  const cleanName = String(order?.customer_name || '').trim().toLocaleLowerCase('tr-TR')
  return cleanPhone || cleanName || String(order?.id || Math.random())
}

export async function exportStyledDispatchExcel(
  dailyDispatchList: any[],
  selectedDate: string,
  _allDeliveries: any[] = []
) {
  if (!dailyDispatchList || dailyDispatchList.length === 0) {
    alert('Seçilen tarihte sevkiyat bulunmuyor.')
    return
  }

  const customerGroups = new Map<string, any[]>()
  dailyDispatchList.forEach((item) => {
    const key = getCustomerGroupKey(item.orders)
    const list = customerGroups.get(key) || []
    list.push(item)
    customerGroups.set(key, list)
  })

  const groupedEntries = Array.from(customerGroups.values()).map((items) => {
    items.sort((a, b) => {
      const pkgA = getShortPackageName(a.orders?.package_title || '')
      const pkgB = getShortPackageName(b.orders?.package_title || '')
      const cmp = pkgA.localeCompare(pkgB, 'tr')
      if (cmp !== 0) return cmp
      return get21DayPhaseInfo(a, selectedDate).rank - get21DayPhaseInfo(b, selectedDate).rank
    })
    return items
  })

  groupedEntries.sort((groupA, groupB) => {
    const firstA = groupA[0]
    const firstB = groupB[0]
    const pkgA = getShortPackageName(firstA?.orders?.package_title || '')
    const pkgB = getShortPackageName(firstB?.orders?.package_title || '')
    const cmpPkg = pkgA.localeCompare(pkgB, 'tr')
    if (cmpPkg !== 0) return cmpPkg

    // 21 Günlük paketlerde 1. Hafta -> 2. Hafta -> 3. Hafta -> Juice sıralaması
    const rankA = get21DayPhaseInfo(firstA, selectedDate).rank
    const rankB = get21DayPhaseInfo(firstB, selectedDate).rank
    if (rankA !== rankB) return rankA - rankB

    const nameA = firstA?.orders?.customer_name || ''
    const nameB = firstB?.orders?.customer_name || ''
    return nameA.localeCompare(nameB, 'tr')
  })

  const sorted = groupedEntries.flat()

  const wb = new ExcelJS.Workbook()
  wb.creator = 'DietBox'
  wb.created = new Date()

  const ws = wb.addWorksheet(`URETIM_${selectedDate}`, {
    pageSetup: {
      paperSize: 9,
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      horizontalCentered: true,
      margins: {
        left: 0.25,
        right: 0.25,
        top: 0.35,
        bottom: 0.35,
        header: 0.15,
        footer: 0.15,
      },
      printTitlesRow: '1:3',
    },
  })

  const headers = [
    'ADET',
    'AD SOYAD',
    'PAKET',
    'KALORİ / DİYETİSYEN',
    'ÖZELLEŞTİRME / ÖĞÜN',
    'NOTLAR (MUTFAK / ALERJEN)',
    'SİPARİŞ NO',
  ]

  ws.columns = [
    { width: 12 },
    { width: 22 },
    { width: 28 },
    { width: 20 },
    { width: 26 },
    { width: 32 },
    { width: 14 },
  ]

  const thinBorder: Partial<ExcelJS.Borders> = {
    top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  }

  ws.mergeCells(1, 1, 1, headers.length)
  const titleCell = ws.getCell('A1')
  titleCell.value = toUpperTR(`DIETBOX GÜNLÜK ÜRETİM (MUTFAK) LİSTESİ — ${selectedDate}`)
  titleCell.font = { name: 'Calibri', bold: true, size: 13, color: { argb: 'FFFFFFFF' } }
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0D1F18' } }
  titleCell.alignment = { horizontal: 'center', vertical: 'middle' }
  ws.getRow(1).height = 26

  ws.mergeCells(2, 1, 2, headers.length)
  const legendCell = ws.getCell('A2')
  legendCell.value = toUpperTR(
    'RENK BİLGİLENDİRME: SARI HÜCRE = SON 48 SAATTE PAKET / KALORİ DEĞİŞİKLİĞİ VEYA CUMARTESİ/PAZAR MENÜ DEĞİŞİKLİĞİ'
  )
  legendCell.font = { name: 'Calibri', italic: true, size: 8, color: { argb: 'FF475569' } }
  legendCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } }
  legendCell.alignment = { horizontal: 'center', vertical: 'middle' }
  ws.getRow(2).height = 16

  const headerRow = ws.getRow(3)
  headerRow.height = 24
  headers.forEach((h, i) => {
    const cell = headerRow.getCell(i + 1)
    cell.value = toUpperTR(h)
    cell.font = { name: 'Calibri', bold: true, size: 10, color: { argb: 'FFFFFFFF' } }
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF51A885' } }
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }
    cell.border = thinBorder
  })

  sorted.forEach((item) => {
    const order = item.orders || {}
    const shortPkg = getShortPackageName(order.package_title || '')
    const phaseLabel = get21DayPhaseInfo(item, selectedDate).label
    const displayPkg = phaseLabel ? `${shortPkg} (${phaseLabel})` : shortPkg

    const qty = Number(item.package_quantity || 1)
    const dietitianInfo = extractDietitianAndCalorieNote(order)
    const deliveryNote = String(item.delivery_note || '').trim()
    const customInfo = extractCustomizationNote(order, deliveryNote)
    const allergenNote = (order.order_note || '').trim() || '-'

    const pkgChanged = isRecentlyChanged(order, 'package', selectedDate)
    const calChanged = isRecentlyChanged(order, 'calorie', selectedDate)
    const isMenuOverride = deliveryNote.toLocaleUpperCase('tr-TR').includes('PAZAR MENÜSÜ')

    const row = ws.addRow([
      toUpperTR(qty > 1 ? `${qty} PAKET\n(ÇİFT)` : '1 PAKET'),
      toUpperTR(order.customer_name || '-'),
      toUpperTR(pkgChanged ? `${displayPkg}\n(PAKET DEĞİŞTİ)` : displayPkg),
      toUpperTR(calChanged ? `${dietitianInfo}\n(KALORİ DEĞİŞTİ)` : dietitianInfo),
      toUpperTR(customInfo),
      toUpperTR(allergenNote),
      toUpperTR(order.order_number || '-'),
    ])

    const lineEstimate = Math.max(
      2,
      Math.ceil(allergenNote.length / 30) + 1,
      Math.ceil(customInfo.length / 22) + 1
    )
    row.height = Math.max(26, lineEstimate * 13)

    const isDouble = qty > 1
    const hasAllergen = allergenNote !== '-'

    row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
      let fgColor = 'FFFFFFFF'
      let fontColor = 'FF0F172A'
      let isBold = colNumber === 2 || colNumber === 3

      if (colNumber === 3 && pkgChanged) {
        fgColor = 'FFFDE047'
        fontColor = 'FF713F12'
        isBold = true
      } else if (colNumber === 4 && calChanged) {
        fgColor = 'FFFDE047'
        fontColor = 'FF713F12'
        isBold = true
      } else if (colNumber === 5 && isMenuOverride) {
        fgColor = 'FFFDE047'
        fontColor = 'FF713F12'
        isBold = true
      } else if ((colNumber === 1 && isDouble) || (colNumber === 6 && hasAllergen)) {
        isBold = true
      }

      cell.font = { name: 'Calibri', bold: isBold, size: 9.5, color: { argb: fontColor } }
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fgColor } }
      cell.alignment = {
        horizontal: colNumber === 1 || colNumber === 7 ? 'center' : 'left',
        vertical: 'middle',
        wrapText: true,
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
  link.download = `DietBox_Uretim_${selectedDate}.xlsx`
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}