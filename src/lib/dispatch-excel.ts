// src/lib/dispatch-excel.ts
import ExcelJS from 'exceljs'
import { addDays, differenceInCalendarDays, format, isSaturday, parseISO } from 'date-fns'
import { createClient } from '@/lib/supabase/client'

const toUpperTR = (val: any): string => String(val ?? '').toLocaleUpperCase('tr-TR')

export function getShortPackageName(rawTitle: string): string {
  // Parantez içindeki ( Glutensiz ) / ( Laktozsuz ) / ( Süt Ürünsüz ) bilgisini silmeden önce yakala
  const withoutBracketsLower = String(rawTitle || '')
    .replace(/\[.*?\]/g, '')
    .toLocaleLowerCase('tr-TR')

  const cleaned = String(rawTitle || '')
    .replace(/\[.*?\]/g, '')
    .replace(/\(.*?\)/g, '')
    .replace(/\s+/g, ' ')
    .trim()

  const lower = cleaned.toLocaleLowerCase('tr-TR')
  const hasGlutenFree = withoutBracketsLower.includes('glutensiz')
  const hasDairyFree =
    withoutBracketsLower.includes('süt ürünsüz') || withoutBracketsLower.includes('sut urunsuz')
  const hasLactoseFree = withoutBracketsLower.includes('laktozsuz')

  const sensitivitySuffix = () => {
    if (hasGlutenFree && hasDairyFree) return 'Glutensiz Süt Ürünsüz'
    if (hasGlutenFree && hasLactoseFree) return 'Glutensiz Laktozsuz'
    if (hasGlutenFree) return 'Glutensiz'
    if (hasDairyFree) return 'Süt Ürünsüz'
    if (hasLactoseFree) return 'Laktozsuz'
    return ''
  }

  // 1) 21 Günlük Diyet & Detoks
  if (
    /(^|\s)21(\s|$)/.test(lower) &&
    !lower.includes('fasting') &&
    !lower.includes('aralıklı') &&
    !lower.includes('protein') &&
    !lower.includes('fit')
  ) {
    return hasGlutenFree ? 'Glutensiz 21 Günlük' : '21 Günlük'
  }

  // 2) Aralıklı Oruç / Intermittent Fasting (Glutensiz / Laktozsuz / Süt Ürünsüz korunur)
  if (
    lower.includes('intermittent') ||
    lower.includes('fasting') ||
    lower.includes('aralıklı oruç') ||
    lower.includes('aralikli oruc')
  ) {
    const suf = sensitivitySuffix()
    return suf ? `Aralıklı Oruç (${suf})` : 'Aralıklı Oruç'
  }

  // 3) Ofis Beslenme (Glutensiz / Laktozsuz / Süt Ürünsüz korunur)
  if (lower.includes('ofis') || lower.includes('office')) {
    const suf = sensitivitySuffix()
    return suf ? `Ofis Beslenme (${suf})` : 'Ofis Beslenme'
  }

  // 4) Saf Glutensiz Beslenme Paketleri
  if (
    hasGlutenFree &&
    !lower.includes('zayıflama') &&
    !lower.includes('zayiflama') &&
    !lower.includes('hamile') &&
    !lower.includes('emziren') &&
    !lower.includes('sporcu') &&
    !lower.includes('ketojenik') &&
    !lower.includes('protein')
  ) {
    if (hasDairyFree) return 'Glutensiz Süt Ürünsüz'
    if (hasLactoseFree) return 'Glutensiz Laktozsuz'
    return 'Glutensiz Beslenme'
  }

  // 5) Zayıflama ve Dengeli
  if (lower.includes('zayıflama') || lower.includes('zayiflama')) {
    return 'Zayıflama ve Dengeli'
  }

  // 6) Hamile / Emziren Anne
  if (lower.includes('hamile') || lower.includes('emziren')) {
    return 'Hamile / Emziren Anne'
  }

  // 7) Özel Menü
  if (lower.includes('özel menü') || lower.includes('ozel menu') || lower.startsWith('özel')) {
    return 'Özel Menü'
  }

  // 8) Sporcu / Protein+ / Ketojenik
  if (lower.includes('sporcu')) return 'Sporcu Beslenme'
  if (lower.includes('ketojenik') || lower.includes('keto')) return 'Ketojenik Diyet'
  if (lower.startsWith('protein+')) return 'Protein+'

  // 9) Gün sayısıyla başlayan detoks paketleri (3, 5, 7 Günlük Katı Sıvı / Bahar / Çorba Detoks)
  const basePart = cleaned.split(' - ')[0].trim()
  if (/^\d+\s+(günlük|gunluk|gün|gun|days)\b/i.test(basePart)) {
    return basePart.replace(/\s+paketi$/i, '').trim()
  }

  const words = basePart.split(' ').filter(Boolean)
  if (words.length <= 2) return basePart || 'Diğer Paket'
  if (['ve', '&', '/', '-'].includes(words[1].toLocaleLowerCase('tr-TR')) && words[2]) {
    return `${words[0]} ${words[1]} ${words[2]}`
  }
  return `${words[0]} ${words[1]}`
}

// Kübra Hanım'ın üretim sıralaması (Vejetaryen en üstte, Fit Kavanoz / yeni eklenenler en altta)
function getProductionGroupRank(shortPkg: string, rawTitle: string): number {
  const s = `${shortPkg} ${rawTitle}`.toLocaleLowerCase('tr-TR')
  const isGF = s.includes('glutensiz')
  const isDF = s.includes('süt ürünsüz') || s.includes('sut urunsuz')
  const isLF = s.includes('laktozsuz')
  const is21 = /(^|\s|\()21(\s|günlük|gunluk|$|\))/.test(s) && !s.includes('fasting') && !s.includes('aralıklı')
  const isOfis = s.includes('ofis') || s.includes('office')
  const isFasting = s.includes('aralıklı') || s.includes('aralikli') || s.includes('fasting') || s.includes('intermittent')

  // 0: Vejetaryen / Vegan Paket (En Üstte — Ofis Vejetaryen hariç)
  if (!isOfis && (s.includes('vejetaryen') || s.includes('vegetarian') || s.includes('vegan'))) {
    return 0
  }
  // 1-3: Glutensiz (Normal -> Süt Ürünsüz -> Laktozsuz)
  if (isGF && !is21 && !isOfis && !isFasting && !s.includes('zayıflama') && !s.includes('hamile') && !s.includes('sporcu') && !s.includes('keto')) {
    if (isDF) return 2
    if (isLF) return 3
    return 1
  }
  // 4: Zayıflama ve Dengeli (tek başına "Süt Ürünsüz" / "Laktozsuz" olarak geçen eski Zayıflama kayıtları dahil)
  const isStandaloneDairyOrLactose =
    (isDF || isLF) &&
    !isGF &&
    !is21 &&
    !isOfis &&
    !isFasting &&
    !s.includes('hamile') &&
    !s.includes('emziren') &&
    !/\banne\b/.test(s) &&
    !s.includes('sporcu') &&
    !s.includes('keto') &&
    !s.includes('protein+') &&
    !s.includes('detoks') &&
    !s.includes('detox') &&
    !s.includes('hafifleme') &&
    !s.includes('bahar') &&
    !s.includes('katı') &&
    !s.includes('kati') &&
    !s.includes('sıvı') &&
    !s.includes('sivi') &&
    !s.includes('juice') &&
    !s.includes('çorba') &&
    !s.includes('corba') &&
    !s.includes('kavanoz') &&
    !s.includes('tatlı') &&
    !s.includes('tatli') &&
    !s.includes('shot') &&
    !s.includes('salata') &&
    !s.includes('kahvaltı') &&
    !s.includes('kahvalti') &&
    !s.includes('özel') &&
    !s.includes('ozel')

  if (s.includes('zayıflama') || s.includes('zayiflama') || isStandaloneDairyOrLactose) return 4
  // 5: Protein+ (Zayıflama paketinin hemen altında)
  if (s.includes('protein+')) return 5
  // 6: Hamile / Emziren Anne (eski "Laktozsuz Anne" / "Süt Ürünsüz Anne" kayıtları dahil)
  if (s.includes('hamile') || s.includes('emziren') || /\banne\b/.test(s)) return 6
  // 7: 21 Günlük
  if (is21) return 7
  // 8: Ofis
  if (isOfis) return 8
  // 9: Özel
  if (s.includes('özel menü') || s.includes('ozel menu') || shortPkg.toLocaleLowerCase('tr-TR').startsWith('özel')) return 9
  // 10: Aralıklı Oruç
  if (isFasting) return 10
  // 11: Sporcu
  if (s.includes('sporcu')) return 11
  // 12: Ketojenik
  if (s.includes('ketojenik') || s.includes('keto')) return 12
  // 13: 3, 5, 7 günlük katı sıvı detoks
  if (s.includes('katı') || s.includes('kati')) return 13
  // 14: Bahar detoksu (ve Yaz/Hafifleme)
  if (s.includes('bahar') || s.includes('yaz detoks') || s.includes('hafifleme')) return 14
  // 15: Sıvı detoks / Juice / Çorba Detoks
  if (s.includes('sıvı detoks') || s.includes('sivi detoks') || s.includes('juice') || s.includes('çorba detoks') || s.includes('corba detoks')) return 15
  // 16: Fit Kavanoz, Tatlı, Shot, Salata, Kahvaltı vb. yeni eklenen diğer paketler (En Altta)
  return 16
}

// Ofis grubu içi sıralama: Tek Ana Öğün (0) -> 1 Ana + 1 Ara (1) -> 1 Ana + 2 Ara (2)
function getOfficeMealSortRank(order: any): number {
  const s = `${order?.package_title || ''} ${order?.special_ops_note || ''} ${order?.order_note || ''}`.toLocaleLowerCase('tr-TR')
  if (/tek\s*(ana\s*)?öğün|tek\s*(ana\s*)?ogun|sadece\s*öğle|sadece\s*ogle/i.test(s)) return 0
  if (/1\s*ana\s*\+?\s*1\s*ara|1\s*ara\s*öğün|1\s*ara\s*ogun|öğle\s*\+\s*ara|ogle\s*\+\s*ara/i.test(s)) return 1
  if (/1\s*ana\s*\+?\s*2\s*ara|2\s*ara\s*öğün|2\s*ara\s*ogun/i.test(s)) return 2
  return 3
}

function stripPricingParentheses(rawTitle: string): string {
  return String(rawTitle || '')
    .replace(/\([^)]*(?:tl|₺|günlük|gunluk)[^)]*\)/gi, '')
    .replace(/\[.*?\]/g, '')
}

function extractCalorieNumber(order: any): number {
  const calRegex = /\b(1000|1100|1200|1300|1400|1500|1600|1700|1800|2000|2200|2500|3000)\b/
  const dietitianNote = String(order?.dietitian_note || '')
  const noteMatch = dietitianNote.match(calRegex)
  if (noteMatch) return Number(noteMatch[1])

  const cleanedTitle = stripPricingParentheses(order?.package_title || '')
  const explicitMatch = cleanedTitle.match(
    /\b(1000|1100|1200|1300|1400|1500|1600|1700|1800|2000|2200|2500|3000)\s*(kcal|kalori)\b/i
  )
  if (explicitMatch) return Number(explicitMatch[1])

  const fallbackMatch = cleanedTitle.match(calRegex)
  return fallbackMatch ? Number(fallbackMatch[1]) : 9999
}

function getSensitivitySortRank(order: any): number {
  const text = `${order?.package_title || ''} ${order?.special_ops_note || ''} ${order?.order_note || ''}`.toLocaleLowerCase('tr-TR')
  if (text.includes('süt ürünsüz') || text.includes('sut urunsuz')) return 0
  if (text.includes('laktozsuz')) return 1
  return 2
}

function is21DayDetoxPackage(order: any): boolean {
  const title = String(order?.package_title || '').toLocaleLowerCase('tr-TR')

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

function get21DayPhaseInfo(
  item: any,
  selectedDate: string
): { rank: number; label: string } {
  const order = item?.orders || {}
  if (!is21DayDetoxPackage(order) || !order.start_date || !selectedDate) {
    return { rank: 0, label: '' }
  }

  const start = parseYMDToUTC(order.start_date)
  const target = parseYMDToUTC(selectedDate)
  const end = order.estimated_end_date ? parseYMDToUTC(order.estimated_end_date) : null

  const combinedNotes = `${order.special_ops_note || ''} ${order.order_note || ''}`.toLocaleLowerCase('tr-TR')
  const skipJuice = combinedNotes.includes('juice yerine yemek')

  if (end && !skipJuice) {
    const endDow = end.getUTCDay()
    const daysToEnd = Math.round((end.getTime() - target.getTime()) / 86400000)
    if (endDow === 1) {
      if (daysToEnd === 2 || daysToEnd === 1) {
        return { rank: 4, label: 'JUİCE' }
      }
    } else if (daysToEnd >= 0 && daysToEnd <= 1) {
      return { rank: 4, label: 'JUİCE' }
    }
  }

  const startDow = start.getUTCDay()
  const startMon = getMondayOfWeekUTC(start)
  const targetMon = getMondayOfWeekUTC(target)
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

// Eski Word aktarımlarından gelen "14-15 Aralık almadı", "7 Aralık iptal 8 Aralık devam" gibi tarih notlarını temizler
function isOperationalDateNote(segment: string): boolean {
  const s = segment.toLocaleLowerCase('tr-TR').trim()
  if (!s) return true
  if (/\b(almadı|almadi|iptal|devam|dondurdu)\b/.test(s) && /\d/.test(s)) return true
  if (/^\d{1,2}(\s*[-,]\s*\d{1,2})*\s*(ocak|şubat|subat|mart|nisan|mayıs|mayis|haziran|temmuz|ağustos|agustos|eylül|eylul|ekim|kasım|kasim|aralık|aralik)/i.test(s)) {
    return true
  }
  return false
}

// Kurye / teslimat saati / nezaket cümlelerini ayıklayıp sadece mutfak/alerjen notunu bırakır
function cleanAllergenNoteForKitchen(rawNote?: string | null): string {
  if (!rawNote || !String(rawNote).trim()) return '-'

  const chunks = String(rawNote)
    .split(/\r?\n|\|/)
    .map((c) => c.trim())
    .filter(Boolean)

  const foodChunks: string[] = []

  chunks.forEach((chunk) => {
    if (isOperationalDateNote(chunk)) return

    const lower = chunk.toLocaleLowerCase('tr-TR')
    // Sadece kurye / teslimat saati / teşekkür / üye adı satırlarını atla
    const isPureLogistics =
      (lower.includes('teslimat') ||
        lower.includes('güvenliğe') ||
        lower.includes('guvenlige') ||
        lower.includes('08:00') ||
        lower.includes('07:30') ||
        lower.includes('erken çıktığım') ||
        lower.includes('erken gitt') ||
        lower.includes('iş yerime') ||
        lower.includes('hafta sonu istemiyorum') ||
        lower.includes('üye adı:') ||
        lower.includes('uye adi:') ||
        /^teşekkürler|^tesekkurler|^merhaba\.?$/i.test(lower)) &&
      !(
        lower.includes('yemiyorum') ||
        lower.includes('alerji') ||
        lower.includes('olmasın') ||
        lower.includes('olmasin') ||
        lower.includes('eklenmesin') ||
        lower.includes('laktozsuz') ||
        lower.includes('glutensiz') ||
        lower.includes('süt ürünsüz') ||
        lower.includes('tuzsuz') ||
        lower.includes('az tuzlu') ||
        lower.includes('salata') ||
        lower.includes('balık') ||
        lower.includes('tavuk') ||
        lower.includes('mantar') ||
        lower.includes('domates') ||
        lower.includes('soğan') ||
        lower.includes('peynir') ||
        lower.includes('ekmek') ||
        lower.includes('yumurta') ||
        lower.includes('zeytin')
      )

    if (!isPureLogistics) {
      foodChunks.push(chunk)
    }
  })

  return foodChunks.length > 0 ? foodChunks.join(' | ') : '-'
}

// Seçilen tarihten önce bu sipariş için teslim edilmiş / planlanmış aktif paket sayısını bulur
function getPriorPackageCountForOrder(
  order: any,
  selectedDate: string,
  allDeliveries: any[] = []
): number {
  const orderId = String(order?.id || '')
  const targetDateStr = String(selectedDate || '').slice(0, 10)
  if (!orderId || !targetDateStr) return 0

  if (Array.isArray(allDeliveries) && allDeliveries.length > 0) {
    const orderRows = allDeliveries.filter(
      (d) => String(d?.order_id || d?.orders?.id || '') === orderId
    )
    if (orderRows.length > 0) {
      const activeStatuses = new Set(['scheduled', 'preparing', 'delivered'])
      return orderRows.reduce((sum, d) => {
        const dDate = String(d?.delivery_date || '').slice(0, 10)
        const st = String(d?.status || '').toLowerCase()
        if (dDate && dDate < targetDateStr && activeStatuses.has(st)) {
          return sum + Math.max(1, Number(d?.package_quantity || 1))
        }
        return sum
      }, 0)
    }
  }

  // Fallback: allDeliveries boş geldiyse start_date üzerinden gün farkı
  if (order?.start_date) {
    const startStr = String(order.start_date).slice(0, 10)
    if (targetDateStr <= startStr) return 0
    try {
      const diff = differenceInCalendarDays(parseISO(targetDateStr), parseISO(startStr))
      return Math.max(0, diff)
    } catch {
      return 0
    }
  }

  return 0
}

export function extractCustomizationNote(
  order: any,
  deliveryNote?: string | null,
  options?: { packageDayIndex?: number }
): string {
  const parts: string[] = []
  const rawTitle = String(order?.package_title || '')
  const titleLower = rawTitle.toLocaleLowerCase('tr-TR')
  const lowerAll = `${rawTitle} ${order?.special_ops_note || ''} ${order?.order_note || ''}`.toLocaleLowerCase('tr-TR')
  const packageDayIndex = options?.packageDayIndex

  // Tek günlük siparişlerde veya Shot Paketi / Fit Kavanoz Tatlı paketlerinde adetleri 1x'e bölmeden aynen koru
  const isSingleDayOrCustomMix =
    Number(order?.duration_days || 1) <= 1 ||
    titleLower.includes('shot paketi') ||
    titleLower.includes('kavanoz tatlı') ||
    titleLower.includes('kavanoz tatli')

  const bracketMatches = Array.from(rawTitle.matchAll(/\[(.*?)\]/g))
  const bracketTokens: string[] = []
  bracketMatches.forEach((m) => {
    if (m[1]) {
      m[1]
        .split(/[•|]/)
        .map((t) => t.trim())
        .filter(Boolean)
        .forEach((t) => bracketTokens.push(t))
    }
  })

  if (bracketTokens.length > 0) {
    const resolvedTokens: string[] = []
    bracketTokens.forEach((token) => {
      const addonMatch = !isSingleDayOrCustomMix ? token.match(/^(\d+)\s*[xX×]\s*(.+)$/) : null
      if (addonMatch && typeof packageDayIndex === 'number' && packageDayIndex >= 1) {
        const totalCount = Number(addonMatch[1]) || 0
        const addonName = addonMatch[2].trim()
        if (packageDayIndex <= totalCount) {
          resolvedTokens.push(`1x ${addonName}`)
        }
      } else {
        resolvedTokens.push(token)
      }
    })
    if (resolvedTokens.length > 0) {
      parts.push(resolvedTokens.join(' • '))
    }
  }

  // Ofis paketi öğün detayı (gerçekten belirtilmişse yaz, yoksa uydurma)
  const isOfis = titleLower.includes('ofis')
  if (isOfis && parts.length === 0) {
    const isVeg = lowerAll.includes('vejetaryen')
    const has2Ara = /1\s*ana\s*\+?\s*2\s*ara|2\s*ara\s*öğün|2\s*ara\s*ogun/i.test(lowerAll)
    const has1Ara = /1\s*ana\s*\+?\s*1\s*ara|1\s*ara\s*öğün|1\s*ara\s*ogun|öğle\s*\+\s*ara|ogle\s*\+\s*ara/i.test(lowerAll)
    const isSingleMeal = /tek\s*(ana\s*)?öğün|tek\s*(ana\s*)?ogun|sadece\s*öğle|sadece\s*ogle/i.test(lowerAll)

    if (has2Ara) {
      parts.push(isVeg ? '1 Ana + 2 Ara (Vejetaryen)' : '1 Ana + 2 Ara')
    } else if (has1Ara) {
      parts.push(isVeg ? '1 Ana + 1 Ara (Vejetaryen)' : '1 Ana + 1 Ara')
    } else if (isSingleMeal) {
      parts.push(isVeg ? 'Tek Ana Öğün (Vejetaryen)' : 'Tek Ana Öğün')
    } else if (isVeg) {
      parts.push('Vejetaryen Ofis')
    }
  }

  // Özel operasyon notlarından sadece tarih atlama olmayan gerçek mutfak/öğün notlarını al
  if (order?.special_ops_note && String(order.special_ops_note).trim()) {
    const cleanOps = String(order.special_ops_note)
      .split('|')
      .map((s) => s.trim())
      .filter((s) => s && !isOperationalDateNote(s))
    cleanOps.forEach((c) => {
      if (!parts.some((p) => p.toLocaleLowerCase('tr-TR') === c.toLocaleLowerCase('tr-TR'))) {
        parts.push(c)
      }
    })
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
    for (const seg of dashSplit.slice(1)) {
      const calPart = seg.replace(/\[.*?\]/g, '').trim()
      if (
        calPart &&
        !/^(glutensiz|laktozsuz|süt ürünsüz|sut urunsuz)$/i.test(calPart) &&
        !parts.includes(calPart)
      ) {
        parts.push(calPart)
      }
    }
  }

  // Başlıkta ' - ' olmadan yazıyorsa fiyat parantezlerini temizleyip yakala
  if (parts.length === 0) {
    const cleanedTitle = stripPricingParentheses(rawTitle)
    const calMatch = cleanedTitle.match(
      /\b(1000|1100|1200|1300|1400|1500|1600|1700|1800|2000|2200|2500|3000)\s*(kcal|kalori)\b/i
    )
    if (calMatch) {
      parts.push(`${calMatch[1]} Kalori`)
    }
  }

  return parts.length > 0 ? parts.join(' | ') : '-'
}

function getScheduledPackageTransitions(order: any): { target_title: string; effective_date: string }[] {
  const arr = order?.changed_fields?.scheduled_packages
  if (Array.isArray(arr) && arr.length > 0) {
    return arr
      .filter((x: any) => x?.target_title && x?.effective_date)
      .map((x: any) => ({
        target_title: String(x.target_title),
        effective_date: String(x.effective_date).slice(0, 10),
      }))
      .sort((a, b) => a.effective_date.localeCompare(b.effective_date))
  }
  const single = order?.changed_fields?.scheduled_package
  if (single?.target_title && single?.effective_date) {
    return [
      {
        target_title: String(single.target_title),
        effective_date: String(single.effective_date).slice(0, 10),
      },
    ]
  }
  return []
}

function resolveOrderForTargetDate(order: any, targetDateStr: string): any {
  const transitions = getScheduledPackageTransitions(order)
  let activeTransition: { target_title: string; effective_date: string } | null = null
  for (const t of transitions) {
    if (targetDateStr >= t.effective_date) {
      activeTransition = t
    }
  }
  if (activeTransition) {
    return {
      ...order,
      previous_package_title: order.package_title,
      package_title: activeTransition.target_title,
    }
  }
  return order
}

function isRecentlyChanged(
  order: any,
  field: 'package' | 'calorie' | 'address',
  targetDateStr: string,
  allDeliveries: any[] = []
): boolean {
  if (field === 'package') {
    const transitions = getScheduledPackageTransitions(order)
    const candidateDates = transitions.map((t) => t.effective_date)
    const explicitEff = order?.changed_fields?.package_effective_date
    if (explicitEff) candidateDates.push(String(explicitEff).slice(0, 10))

    if (candidateDates.length > 0) {
      const orderId = String(order?.id || '')
      for (const effDateStr of candidateDates) {
        if (orderId && Array.isArray(allDeliveries) && allDeliveries.length > 0) {
          const firstActiveFromEff = allDeliveries
            .filter((d) => {
              const dOrderId = String(d?.order_id || d?.orders?.id || '')
              const dDate = String(d?.delivery_date || '').slice(0, 10)
              const status = String(d?.status || '').toLowerCase()
              return (
                dOrderId === orderId &&
                dDate >= effDateStr &&
                status !== 'frozen' &&
                status !== 'cancelled'
              )
            })
            .map((d) => String(d.delivery_date).slice(0, 10))
            .sort()

          if (firstActiveFromEff.length > 0 && targetDateStr === firstActiveFromEff[0]) {
            return true
          }
        } else if (targetDateStr === effDateStr) {
          return true
        }
      }
      return false
    }
  }

  const changedAt = order?.changed_fields?.[field]
  if (!changedAt || !targetDateStr) return false
  try {
    const changedDateStr = String(changedAt).slice(0, 10)
    const orderId = String(order?.id || '')

    // 1) Tüm sevkiyatlar varsa: değişiklikten sonraki İLK aktif sevkiyat gününü bul (1 seferlik)
    if (orderId && Array.isArray(allDeliveries) && allDeliveries.length > 0) {
      const nextDeliveries = allDeliveries
        .filter((d) => {
          const dOrderId = String(d?.order_id || d?.orders?.id || '')
          const dDate = String(d?.delivery_date || '').slice(0, 10)
          const status = String(d?.status || '').toLowerCase()
          return (
            dOrderId === orderId &&
            dDate > changedDateStr &&
            status !== 'frozen' &&
            status !== 'cancelled'
          )
        })
        .map((d) => String(d.delivery_date).slice(0, 10))
        .sort()

      if (nextDeliveries.length > 0) {
        return targetDateStr === nextDeliveries[0]
      }
    }

    // 2) Fallback (allDeliveries boş gelirse): sadece ertesi gün (Cumartesi değişikliğinde Pazartesi)
    const changedDate = parseISO(changedDateStr)
    const diff = differenceInCalendarDays(parseISO(targetDateStr), changedDate)
    const isSaturdayChange = changedDate.getDay() === 6
    return isSaturdayChange ? diff === 2 : diff === 1
  } catch {
    return false
  }
}

function getWeekendFreezeStatus(
  orderId: string,
  deliveryNote: string,
  selectedDate: string,
  allDeliveries: any[] = []
): 'none' | 'saturday_frozen' | 'sunday_frozen' {
  if (!selectedDate) return 'none'
  try {
    const selObj = parseISO(selectedDate)
    if (!isSaturday(selObj)) return 'none'

    const noteUpper = String(deliveryNote || '').toLocaleUpperCase('tr-TR')
    if (noteUpper.includes('PAZAR MENÜSÜ') || noteUpper.includes('CMT DONDURULDU')) {
      return 'saturday_frozen'
    }
    if (noteUpper.includes('CUMARTESİ MENÜSÜ') || noteUpper.includes('PAZAR DONDURULDU')) {
      return 'sunday_frozen'
    }

    if (orderId && Array.isArray(allDeliveries) && allDeliveries.length > 0) {
      const sundayStr = format(addDays(selObj, 1), 'yyyy-MM-dd')
      const hasFrozenSunday = allDeliveries.some((d) => {
        const dOrderId = String(d?.order_id || d?.orders?.id || '')
        const dDate = String(d?.delivery_date || '').slice(0, 10)
        return dOrderId === orderId && dDate === sundayStr && String(d?.status || '') === 'frozen'
      })
      if (hasFrozenSunday) return 'sunday_frozen'
    }
  } catch {
    return 'none'
  }
  return 'none'
}

function buildEffectiveDeliveryNote(
  rawDeliveryNote: string,
  weekendStatus: 'none' | 'saturday_frozen' | 'sunday_frozen'
): string {
  const note = String(rawDeliveryNote || '').trim()
  const upper = note.toLocaleUpperCase('tr-TR')
  if (
    weekendStatus === 'sunday_frozen' &&
    !upper.includes('PAZAR DONDURULDU') &&
    !upper.includes('CUMARTESİ MENÜSÜ')
  ) {
    return note
      ? `${note} | Sadece Cumartesi Menüsü (Pazar Donduruldu)`
      : 'Sadece Cumartesi Menüsü (Pazar Donduruldu)'
  }
  return note
}

interface SnapshotRow {
  orderId: string
  orderNumber: string
  customerName: string
  displayPkg: string
  dietitianInfo: string
  customInfo: string
  allergenNote: string
  qty: number
}

interface StoredSnapshot {
  savedAt: string
  rows: SnapshotRow[]
}

export async function exportStyledDispatchExcel(
  dailyDispatchList: any[],
  selectedDate: string,
  allDeliveries: any[] = []
) {
  if (!dailyDispatchList || dailyDispatchList.length === 0) {
    alert('Seçilen tarihte sevkiyat bulunmuyor.')
    return
  }

  // 1) Önceki Excel indirme kaydını (snapshot) Supabase'den çek (Gelen / Giden farkı için)
  const snapshotKey = `production_excel_snapshot_${selectedDate}`
  let prevSnapshot: StoredSnapshot | null = null
  try {
    const supabase = createClient()
    const { data } = await supabase
      .from('system_settings')
      .select('value')
      .eq('key', snapshotKey)
      .single()
    if (data?.value && Array.isArray(data.value.rows)) {
      prevSnapshot = data.value as StoredSnapshot
    }
  } catch {
    // İlk indirme: önceki snapshot yok
  }

  const prevMap = new Map<string, SnapshotRow>()
  if (prevSnapshot) {
    prevSnapshot.rows.forEach((r) => prevMap.set(r.orderId, r))
  }

  // 2) Kübra Hanım'ın 15'li paket sırası -> Ofis öğün sırası -> Kalori (1200-1500-1800) -> 21 Günlük Hafta -> Ad Soyad
  const sorted = [...dailyDispatchList].sort((a, b) => {
    const ordA = resolveOrderForTargetDate(a?.orders || {}, selectedDate)
    const ordB = resolveOrderForTargetDate(b?.orders || {}, selectedDate)
    const shortA = getShortPackageName(ordA.package_title || '')
    const shortB = getShortPackageName(ordB.package_title || '')

    const rankA = getProductionGroupRank(shortA, ordA.package_title || '')
    const rankB = getProductionGroupRank(shortB, ordB.package_title || '')
    if (rankA !== rankB) return rankA - rankB

    // Aynı grup içinde Süt Ürünsüz ve Laktozsuz olanlar alfabetik sıradan önce en üste gelsin
    const sensA = getSensitivitySortRank(ordA)
    const sensB = getSensitivitySortRank(ordB)
    if (sensA !== sensB) return sensA - sensB

    const pkgCmp = shortA.localeCompare(shortB, 'tr')
    if (pkgCmp !== 0) return pkgCmp

    // Ofis paketlerinde: Tek Ana Öğün -> 1 Ana + 1 Ara -> 1 Ana + 2 Ara
    if (rankA === 8 && rankB === 8) {
      const ofisA = getOfficeMealSortRank(ordA)
      const ofisB = getOfficeMealSortRank(ordB)
      if (ofisA !== ofisB) return ofisA - ofisB
    }

    // 21 Günlük paketlerde 1. Hafta -> 2. Hafta -> 3. Hafta -> Juice
    const phaseA = get21DayPhaseInfo({ ...a, orders: ordA }, selectedDate).rank
    const phaseB = get21DayPhaseInfo({ ...b, orders: ordB }, selectedDate).rank
    if (phaseA !== phaseB) return phaseA - phaseB

    // Grup içi kalori sıralaması (1200 -> 1500 -> 1800)
    const calA = extractCalorieNumber(ordA)
    const calB = extractCalorieNumber(ordB)
    if (calA !== calB) return calA - calB

    return String(ordA.customer_name || '').localeCompare(String(ordB.customer_name || ''), 'tr')
  })

  // Mevcut günün snapshot verisini hazırla ve gidenleri (iptal/dondurulanları) adet bazlı bul
  const currentQtyMap = new Map<string, number>()
  const currentSnapshotRows: SnapshotRow[] = sorted.map((item) => {
    const order = resolveOrderForTargetDate(item.orders || {}, selectedDate)
    const orderId = String(order.id || item.order_id || '')
    const qty = Math.max(1, Number(item.package_quantity || 1))
    currentQtyMap.set(orderId, (currentQtyMap.get(orderId) || 0) + qty)

    const shortPkg = getShortPackageName(order.package_title || '')
    const phaseLabel = get21DayPhaseInfo({ ...item, orders: order }, selectedDate).label
    const displayPkg = phaseLabel ? `${shortPkg} (${phaseLabel})` : shortPkg
    const deliveryNote = String(item.delivery_note || '').trim()
    const rawDeliveryNote = String(item.delivery_note || '').trim()
    const weekendStatus = getWeekendFreezeStatus(orderId, rawDeliveryNote, selectedDate, allDeliveries)
    const effectiveDeliveryNote = buildEffectiveDeliveryNote(rawDeliveryNote, weekendStatus)
    const priorPackageCount = getPriorPackageCountForOrder(order, selectedDate, allDeliveries)

    return {
      orderId,
      orderNumber: String(order.order_number || '-'),
      customerName: String(order.customer_name || '-'),
      displayPkg,
      dietitianInfo: extractDietitianAndCalorieNote(order),
      customInfo: extractCustomizationNote(order, effectiveDeliveryNote, {
        packageDayIndex: priorPackageCount + 1,
      }),
      allergenNote: cleanAllergenNoteForKitchen(order.order_note),
      qty,
    }
  })

  const isSelectedSaturday = (() => {
    try {
      return isSaturday(parseISO(selectedDate))
    } catch {
      return false
    }
  })()

  const removedRows: (SnapshotRow & { removedQty: number; removedDayTags: string[] })[] = []
  if (prevSnapshot) {
    prevSnapshot.rows.forEach((r) => {
      const prevQty = Math.max(1, Number(r.qty || 1))
      const curQty = currentQtyMap.get(r.orderId) || 0
      if (curQty < prevQty) {
        const removedQty = prevQty - curQty
        const removedDayTags: string[] = []

        if (isSelectedSaturday) {
          const activeItem = sorted.find(
            (it) => String(it?.orders?.id || it?.order_id || '') === r.orderId
          )
          const activeNote = String(activeItem?.delivery_note || '')
          const wStatus = getWeekendFreezeStatus(r.orderId, activeNote, selectedDate, allDeliveries)

          if (removedQty === 1) {
            if (wStatus === 'saturday_frozen') removedDayTags.push('CMT')
            else if (wStatus === 'sunday_frozen') removedDayTags.push('PAZAR')
          } else if (removedQty === 2 && curQty === 0) {
            removedDayTags.push('CMT', 'PAZAR')
          }
        }

        removedRows.push({ ...r, removedQty, removedDayTags })
      }
    })
  }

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
    { width: 14 },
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
    'RENK BİLGİLENDİRME: AÇIK YEŞİL = ÖNCEKİ İNDİRMEDEN SONRA YENİ EKLENEN | KIRMIZI = İPTAL / GİDEN | SARI = PAKET / KALORİ / PAZAR MENÜSÜ DEĞİŞİKLİĞİ'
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

  let anyHighlightShown = false

  // 3) Satırları yaz (2 veya daha fazla paket alanları alt alta 1 PAKET olarak ayrı satırlara aç)
  sorted.forEach((item) => {
    const order = resolveOrderForTargetDate(item.orders || {}, selectedDate)
    const orderId = String(order.id || item.order_id || '')
    const shortPkg = getShortPackageName(order.package_title || '')
    const phaseLabel = get21DayPhaseInfo({ ...item, orders: order }, selectedDate).label
    const displayPkg = phaseLabel ? `${shortPkg} (${phaseLabel})` : shortPkg

    const qty = Math.max(1, Number(item.package_quantity || 1))
    const dietitianInfo = extractDietitianAndCalorieNote(order)
    const rawDeliveryNote = String(item.delivery_note || '').trim()
    const weekendStatus = getWeekendFreezeStatus(orderId, rawDeliveryNote, selectedDate, allDeliveries)
    const deliveryNote = buildEffectiveDeliveryNote(rawDeliveryNote, weekendStatus)
    const allergenNote = cleanAllergenNoteForKitchen(order.order_note)
    const priorPackageCount = getPriorPackageCountForOrder(order, selectedDate, allDeliveries)

    const prevRow = prevMap.get(orderId)
    const alreadyShownSamePkg = Boolean(prevRow && prevRow.displayPkg === displayPkg)
    const alreadyShownSameCal = Boolean(prevRow && prevRow.dietitianInfo === dietitianInfo)

    const pkgChanged =
      !alreadyShownSamePkg &&
      (isRecentlyChanged(order, 'package', selectedDate, allDeliveries) ||
        Boolean(prevRow && prevRow.displayPkg !== displayPkg))
    const calChanged =
      !alreadyShownSameCal &&
      (isRecentlyChanged(order, 'calorie', selectedDate, allDeliveries) ||
        Boolean(prevRow && prevRow.dietitianInfo !== dietitianInfo))

    if (pkgChanged || calChanged) anyHighlightShown = true

    const deliveryNoteUpper = deliveryNote.toLocaleUpperCase('tr-TR')
    const isMenuOverride =
      deliveryNoteUpper.includes('PAZAR MENÜSÜ') ||
      deliveryNoteUpper.includes('CUMARTESİ MENÜSÜ') ||
      deliveryNoteUpper.includes('PAZAR DONDURULDU') ||
      deliveryNoteUpper.includes('CMT DONDURULDU')
    const isNewlyAdded = Boolean(prevSnapshot) && (!prevRow || qty > prevRow.qty)

    for (let copyIdx = 0; copyIdx < qty; copyIdx++) {
      const isThisCopyNew = Boolean(prevSnapshot) && (!prevRow || copyIdx >= prevRow.qty)
      const packageDayIndex = priorPackageCount + copyIdx + 1
      const customInfo = extractCustomizationNote(order, deliveryNote, { packageDayIndex })

      const row = ws.addRow([
        toUpperTR(isThisCopyNew ? '1 PAKET\n(YENİ)' : '1 PAKET'),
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

      const hasAllergen = allergenNote !== '-'

      row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
        let fgColor = isThisCopyNew || isNewlyAdded ? 'FFDCFCE7' : 'FFFFFFFF'
        let fontColor = isThisCopyNew || isNewlyAdded ? 'FF14532D' : 'FF0F172A'
        let isBold = colNumber === 2 || colNumber === 3 || (colNumber === 6 && hasAllergen)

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
    }
  })

  // 4) Önceki indirmeden sonra listeden çıkan (iptal/dondurulan) üyeleri adet kadar en altta KIRMIZI göster
  if (removedRows.length > 0) {
    const totalRemovedPackages = removedRows.reduce((s, r) => s + r.removedQty, 0)
    const sepRow = ws.addRow([
      toUpperTR(
        `ÖNCEKİ İNDİRMEDEN SONRA ÇIKANLAR / İPTAL EDİLENLER (${removedRows.length} ÜYE • ${totalRemovedPackages} PAKET)`
      ),
    ])
    ws.mergeCells(sepRow.number, 1, sepRow.number, headers.length)
    sepRow.height = 22
    const sepCell = sepRow.getCell(1)
    sepCell.font = { name: 'Calibri', bold: true, size: 10, color: { argb: 'FFFFFFFF' } }
    sepCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFB91C1C' } }
    sepCell.alignment = { horizontal: 'center', vertical: 'middle' }

    removedRows.forEach((rem) => {
      for (let i = 0; i < rem.removedQty; i++) {
        const dayTag = rem.removedDayTags[i] || ''
        const qtyLabel = dayTag
          ? `1 PAKET\n(İPTAL / GİDEN - ${dayTag})`
          : '1 PAKET\n(İPTAL / GİDEN)'
        const dayDetailNote =
          dayTag === 'CMT'
            ? 'CUMARTESİ MENÜSÜ DONDURULDU / GİTTİ'
            : dayTag === 'PAZAR'
            ? 'PAZAR MENÜSÜ DONDURULDU / GİTTİ'
            : ''
        const remCustomInfo = dayDetailNote
          ? rem.customInfo && rem.customInfo !== '-'
            ? `${rem.customInfo} | ${dayDetailNote}`
            : dayDetailNote
          : rem.customInfo

        const row = ws.addRow([
          toUpperTR(qtyLabel),
          toUpperTR(rem.customerName),
          toUpperTR(rem.displayPkg),
          toUpperTR(rem.dietitianInfo),
          toUpperTR(remCustomInfo),
          toUpperTR(rem.allergenNote),
          toUpperTR(rem.orderNumber),
        ])
        row.height = 26
        row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
          cell.font = { name: 'Calibri', bold: colNumber <= 3, size: 9.5, color: { argb: 'FF991B1B' } }
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEE2E2' } }
          cell.alignment = {
            horizontal: colNumber === 1 || colNumber === 7 ? 'center' : 'left',
            vertical: 'middle',
            wrapText: true,
          }
          cell.border = thinBorder
        })
      }
    })
  }

  // 5) Yeni snapshot'ı kaydet (ilk indirmede, sarı değişiklik gösterildiğinde veya 10 dk geçtiyse güncelle)
  const shouldSaveSnapshot =
    !prevSnapshot ||
    anyHighlightShown ||
    Date.now() - new Date(prevSnapshot.savedAt || 0).getTime() > 10 * 60 * 1000

  if (shouldSaveSnapshot) {
    fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'save_system_setting',
        payload: {
          key: snapshotKey,
          value: {
            savedAt: new Date().toISOString(),
            rows: currentSnapshotRows,
          },
        },
      }),
    }).catch(() => {})
  }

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