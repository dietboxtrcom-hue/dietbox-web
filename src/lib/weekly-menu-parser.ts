// src/lib/weekly-menu-parser.ts
import JSZip from 'jszip'

export interface WeeklyMenuOption {
  key: string
  label: string
}

export const WEEKLY_MENU_PROGRAMS: WeeklyMenuOption[] = [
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

export interface ParsedMenuRow {
  day: string
  meals: string[]
}

export interface ParsedDocxMenu {
  programKey: string
  programLabel: string
  columns: string[]
  rows: ParsedMenuRow[]
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, num) => String.fromCharCode(Number(num)))
}

function normalizeTR(val: string): string {
  return String(val || '')
    .replace(/İ/g, 'i')
    .replace(/I/g, 'i')
    .replace(/ı/g, 'i')
    .toLocaleLowerCase('tr-TR')
    .replace(/\u0307/g, '')
    .trim()
}

export function detectProgramKeyFromFilename(filename: string): string {
  const s = normalizeTR(filename).replace(/\.docx$/i, '')

  // 21 Günlük 1 / 2 / 3. Hafta ("21 ARALIK 2026" gibi tarih adlarıyla karışmasın)
  const isDate21 =
    /\b21\s*(ocak|subat|mart|nisan|mayis|haziran|temmuz|agustos|eylul|ekim|kasim|aralik)\b/.test(s)
  if (s.includes('21') && !isDate21) {
    if (/2\s*\.?\s*hafta|,\s*2\b/.test(s)) return '21_hafta_2'
    if (/3\s*\.?\s*hafta|,\s*3\b/.test(s)) return '21_hafta_3'
    return '21_hafta_1'
  }

  // Detoks menüleri
  if (s.includes('kati') && (s.includes('sivi') || s.includes('detoks') || s.includes('detox'))) {
    return 'kati_sivi_detoks'
  }
  if (s.includes('corba')) return 'corba_detoks'
  if (s.includes('bahar') || s.includes('yaz detoks') || s.includes('hafifleme')) {
    return 'bahar_detoks'
  }
  if (s.includes('juice') || (s.includes('sivi') && (s.includes('detoks') || s.includes('detox')))) {
    return 'sivi_detoks'
  }
  if (s.includes('detoks') || s.includes('detox')) {
    return 'detoks_genel'
  }

  if (s.includes('glutensiz')) return 'glutensiz'
  if (s.includes('hamile') || s.includes('emziren')) return 'hamile_emziren'
  if (s.includes('protein')) return 'protein_plus'
  if (s.includes('ofis') || s.includes('office')) return 'ofis'
  if (s.includes('vejetaryen') || s.includes('vegan')) return 'vejetaryen'
  if (s.includes('keto')) return 'ketojenik'
  if (s.includes('sporcu')) return 'sporcu'
  if (/(^|[\s_-])if($|[\s_-])/.test(s) || s.includes('fasting') || s.includes('aralikli')) {
    return 'if'
  }

  // Tarihli ana dosya (Örn: "7 ARALIK 2026.docx") -> Standart Zayıflama Menüsü
  return 'zayiflama'
}

export function getProgramLabel(programKey: string): string {
  return WEEKLY_MENU_PROGRAMS.find((p) => p.key === programKey)?.label || programKey
}

export async function parseWeeklyMenuDocx(
  buffer: ArrayBuffer | Buffer,
  filename: string,
  overrideProgramKey?: string
): Promise<ParsedDocxMenu> {
  const zip = await JSZip.loadAsync(buffer)
  const docFile = zip.file('word/document.xml')
  if (!docFile) {
    throw new Error('Geçersiz Word (.docx) dosyası: word/document.xml bulunamadı.')
  }

  const xml = await docFile.async('string')
  const tableMatch = xml.match(/<w:tbl\b[\s\S]*?<\/w:tbl>/)
  if (!tableMatch) {
    throw new Error(`"${filename}" dosyasında menü tablosu bulunamadı.`)
  }

  const rowMatches = tableMatch[0].match(/<w:tr\b[\s\S]*?<\/w:tr>/g) || []
  const matrix: string[][] = rowMatches.map((trXml) => {
    const cellMatches = trXml.match(/<w:tc\b[\s\S]*?<\/w:tc>/g) || []
    return cellMatches.map((tcXml) => {
      const pMatches = tcXml.match(/<w:p\b[\s\S]*?<\/w:p>/g) || []
      const lines = pMatches
        .map((pXml) => {
          const texts = Array.from(pXml.matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g)).map((m) =>
            decodeXmlEntities(m[1])
          )
          return texts.join('').replace(/\s+/g, ' ').trim()
        })
        .filter(Boolean)
      return lines.join('\n')
    })
  })

  if (matrix.length < 2) {
    throw new Error(`"${filename}" tablosu boş veya eksik.`)
  }

  // İlk satır başlıklar (0. hücre genellikle boş, 1..N arası öğün başlıkları)
  const headerRow = matrix[0]
  const columns = headerRow.slice(1).map((c, idx) => c.trim() || `Öğün ${idx + 1}`)

  const rows: ParsedMenuRow[] = []
  for (let i = 1; i < matrix.length; i++) {
    const cells = matrix[i]
    const dayLabel = (cells[0] || '').trim()
    if (!dayLabel) continue
    const meals = columns.map((_, colIdx) => (cells[colIdx + 1] || '').trim())
    if (meals.every((m) => !m)) continue
    rows.push({ day: dayLabel, meals })
  }

  if (rows.length === 0) {
    throw new Error(`"${filename}" tablosunda gün satırları okunamadı.`)
  }

  const programKey = overrideProgramKey || detectProgramKeyFromFilename(filename)

  return {
    programKey,
    programLabel: getProgramLabel(programKey),
    columns,
    rows,
  }
}

function parseYMDToUTC(dateStr: string): Date {
  const [y, m, d] = String(dateStr).slice(0, 10).split('-').map(Number)
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1))
}

function getMondayOfWeekUTC(d: Date): Date {
  const copy = new Date(d.getTime())
  const day = copy.getUTCDay()
  const diff = day === 0 ? -6 : 1 - day
  copy.setUTCDate(copy.getUTCDate() + diff)
  return copy
}

// Bir siparişi (ve 21 Günlük ise hangi haftasında olduğunu) ilgili program_key ile eşleştirir
export function resolveOrderProgramKey(order: any, weekStartDate: string): string | null {
  const rawTitle = String(order?.package_title || '')
  // [Süt Ürünsüz • 1x Ginger Shot] gibi ek ürün parantezini temizleyip ana pakete bak
  const title = normalizeTR(rawTitle.replace(/\[.*?\]/g, ''))
  if (!title) return null

  // Ek ürün / tekil kavanoz / shot siparişlerine haftalık menü gönderme
  if (
    title.includes('fit kavanoz') ||
    title.includes('kavanoz tatli') ||
    title.includes('shot') ||
    title.includes('tek ogun')
  ) {
    return null
  }

  // 21 Günlük Diyet & Detoks -> başlangıç tarihine göre 1., 2. veya 3. hafta
  const is21 =
    /(^|\s|\()21(\s|gunluk|$|\))/.test(title) &&
    !title.includes('fasting') &&
    !title.includes('aralikli') &&
    !title.includes('protein') &&
    !title.includes('ofis') &&
    !title.includes('zayiflama') &&
    !title.includes('hamile')

  if (is21) {
    if (!order?.start_date || !weekStartDate) return '21_hafta_1'
    const start = parseYMDToUTC(order.start_date)
    const targetMon = getMondayOfWeekUTC(parseYMDToUTC(weekStartDate))
    const startMon = getMondayOfWeekUTC(start)
    const startDow = start.getUTCDay()
    const weeksDiff = Math.round((targetMon.getTime() - startMon.getTime()) / (7 * 86400000))

    let weekNum = 1
    if (startDow >= 1 && startDow <= 3) {
      weekNum = Math.min(3, Math.max(1, weeksDiff + 1))
    } else {
      weekNum = weeksDiff <= 0 ? 3 : Math.min(3, Math.max(1, weeksDiff))
    }
    return `21_hafta_${weekNum}`
  }

  // Detoks paketleri
  if (title.includes('kati') && (title.includes('sivi') || title.includes('detoks') || title.includes('detox'))) {
    return 'kati_sivi_detoks'
  }
  if (title.includes('corba')) return 'corba_detoks'
  if (title.includes('bahar') || title.includes('yaz detoks') || title.includes('hafifleme')) {
    return 'bahar_detoks'
  }
  if (title.includes('juice') || (title.includes('sivi') && (title.includes('detoks') || title.includes('detox')))) {
    return 'sivi_detoks'
  }
  if (title.includes('detoks') || title.includes('detox')) {
    return 'detoks_genel'
  }

  if (title.includes('ofis') || title.includes('office')) return 'ofis'
  if (title.includes('fasting') || title.includes('intermittent') || title.includes('aralikli')) {
    return 'if'
  }
  if (title.includes('hamile') || title.includes('emziren')) return 'hamile_emziren'
  if (title.includes('protein+')) return 'protein_plus'
  if (title.includes('vejetaryen') || title.includes('vegan')) return 'vejetaryen'
  if (title.includes('keto')) return 'ketojenik'
  if (title.includes('sporcu')) return 'sporcu'
  if (title.includes('glutensiz')) return 'glutensiz'
  if (title.includes('zayiflama') || title.includes('dengeli') || title.includes('sut urunsuz') || title.includes('laktozsuz')) {
    return 'zayiflama'
  }

  return 'zayiflama'
}