// scripts/import-word-members.mjs
import fs from 'fs'
import path from 'path'
import zlib from 'zlib'
import { createClient } from '@supabase/supabase-js'

function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), '.env.local')
  if (!fs.existsSync(envPath)) throw new Error('.env.local dosyası bulunamadı.')
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/)
  for (const line of lines) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const eqIdx = trimmed.indexOf('=')
    if (eqIdx === -1) continue
    const key = trimmed.slice(0, eqIdx).trim()
    const val = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, '')
    if (!process.env[key]) process.env[key] = val
  }
}

loadEnvLocal()

const args = process.argv.slice(2)
const DRY_RUN = args.includes('--dry-run')
const fileArg = args.find((a) => a.startsWith('--file='))
const DOCX_PATH = path.resolve(
  process.cwd(),
  fileArg ? fileArg.split('=')[1] : 'scripts/uye-takip.docx'
)
const TODAY_STR = '2026-12-05'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { autoRefreshToken: false, persistSession: false } }
)

function extractDocxParagraphs(filePath) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Word dosyası bulunamadı: ${filePath}`)
  }
  const buf = fs.readFileSync(filePath)
  let xmlStr = ''

  let eocdOffset = -1
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i
      break
    }
  }
  if (eocdOffset === -1) throw new Error('Geçersiz DOCX/ZIP arşivi.')

  const cdSize = buf.readUInt32LE(eocdOffset + 12)
  const cdOffset = buf.readUInt32LE(eocdOffset + 16)
  let pos = cdOffset

  while (pos < cdOffset + cdSize) {
    if (buf.readUInt32LE(pos) !== 0x02014b50) break
    const compMethod = buf.readUInt16LE(pos + 10)
    const compSize = buf.readUInt32LE(pos + 20)
    const nameLen = buf.readUInt16LE(pos + 28)
    const extraLen = buf.readUInt16LE(pos + 30)
    const commentLen = buf.readUInt16LE(pos + 32)
    const localHeaderOffset = buf.readUInt32LE(pos + 42)
    const fileName = buf.toString('utf8', pos + 46, pos + 46 + nameLen)

    if (fileName === 'word/document.xml') {
      const lhNameLen = buf.readUInt16LE(localHeaderOffset + 26)
      const lhExtraLen = buf.readUInt16LE(localHeaderOffset + 28)
      const dataStart = localHeaderOffset + 30 + lhNameLen + lhExtraLen
      const compData = buf.subarray(dataStart, dataStart + compSize)
      const rawData = compMethod === 8 ? zlib.inflateRawSync(compData) : compData
      xmlStr = rawData.toString('utf8')
      break
    }
    pos += 46 + nameLen + extraLen + commentLen
  }

  if (!xmlStr) throw new Error('word/document.xml bulunamadı.')

  const decodeXml = (s) =>
    s
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")

  const paragraphs = []
  const pMatches = xmlStr.match(/<w:p\b[\s\S]*?<\/w:p>/g) || []
  for (const pXml of pMatches) {
    const tMatches = pXml.match(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g) || []
    const text = tMatches
      .map((t) => decodeXml(t.replace(/<w:t\b[^>]*>/, '').replace(/<\/w:t>/, '')))
      .join('')
      .trim()
    if (text) paragraphs.push(text)
  }
  return paragraphs
}

function norm(s) {
  return String(s || '')
    .trim()
    .replace(/İ/g, 'i')
    .replace(/I/g, 'ı')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ı/g, 'i')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function stripParentheses(s) {
  let prev = String(s || '')
  for (let i = 0; i < 4; i++) {
    const next = prev.replace(/\([^()]*\)|\[[^\[\]]*\]/g, ' ')
    if (next === prev) break
    prev = next
  }
  return prev.replace(/\s+/g, ' ').trim()
}

function csvCell(val) {
  return `"${String(val ?? '').replace(/\r?\n/g, ' ').replace(/"/g, '""')}"`
}

const MONTHS = {
  OCAK: 1,
  SUBAT: 2,
  MART: 3,
  NISAN: 4,
  MAYIS: 5,
  HAZIRAN: 6,
  TEMMUZ: 7,
  AGUSTOS: 8,
  EYLUL: 9,
  EKIM: 10,
  KASIM: 11,
  ARALIK: 12,
}

function monthToYear(m) {
  return m <= 2 ? 2027 : 2026
}

function parseDateRange(parenText) {
  const s = String(parenText || '')
    .trim()
    .replace(/İ/g, 'I')
    .replace(/ı/g, 'I')
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/–/g, '-')

  let m = s.match(/^(\d{1,2})\s+([A-Z]+)\s*-\s*(\d{1,2})\s+([A-Z]+)$/)
  if (m) {
    const mo1 = MONTHS[m[2]]
    const mo2 = MONTHS[m[4]]
    if (mo1 && mo2) {
      return {
        start: `${monthToYear(mo1)}-${String(mo1).padStart(2, '0')}-${m[1].padStart(2, '0')}`,
        end: `${monthToYear(mo2)}-${String(mo2).padStart(2, '0')}-${m[3].padStart(2, '0')}`,
      }
    }
  }
  m = s.match(/^(\d{1,2})\s*-\s*(\d{1,2})\s+([A-Z]+)$/)
  if (m) {
    const mo = MONTHS[m[3]]
    if (mo) {
      const y = monthToYear(mo)
      return {
        start: `${y}-${String(mo).padStart(2, '0')}-${m[1].padStart(2, '0')}`,
        end: `${y}-${String(mo).padStart(2, '0')}-${m[2].padStart(2, '0')}`,
      }
    }
  }
  return { start: null, end: null }
}

function extractDuration(rest) {
  const head = stripParentheses(rest)
  const m1 = head.match(/(\d{1,2})\s*(günlük|gunluk|days|set)/i)
  if (m1) return Number(m1[1])
  if (/\b21\b/.test(head)) return 21
  if (/\b30\b/.test(head)) return 30
  if (/\b20\b/.test(head)) return 20
  if (/\b14\b/.test(head)) return 14
  if (/\b10\b/.test(head)) return 10
  if (/\b5\b/.test(head)) return 5
  return 14
}

function extractCalorie(rest) {
  const head = stripParentheses(rest)
  const m = head.match(/\b(1200|1500|1800|2000|2200)\b/)
  return m ? `${m[1]} kcal` : ''
}

function parsePackageTitle(rest, duration) {
  const cleanHead = stripParentheses(rest)
  const u = norm(cleanHead).toUpperCase()
  if (u.includes('OZEL MENU')) return `Özel Menü (${duration} Günlük)`
  if (u.includes('OFIS')) return `Ofis Beslenme Paketi (${duration} Günlük)`
  if (u.includes('3 DAYS')) return '3 Günlük Katı & Sıvı Detoks Paketi'
  if (u.includes('5 DAYS')) return '5 Günlük Katı & Sıvı Detoks Paketi'
  if (u.includes('BAHAR')) return `${duration} Günlük Bahar Detoksu`
  if (u.includes('SPORCU')) return `Sporcu Beslenme Paketi (${duration} Günlük)`
  if (u.includes('MOTHER') && u.includes('LAKTOZSUZ'))
    return `Laktozsuz Anne Beslenme Paketi (${duration} Günlük)`
  if (u.includes('MOTHER')) return `Hamile / Emziren Anne Beslenme Paketi (${duration} Günlük)`
  if (u.includes('KETO')) return `Ketojenik Diyet Paketi (${duration} Günlük)`
  if (u.includes('VEJ')) return `Vejetaryen Beslenme Paketi (${duration} Günlük)`
  if (u.includes('GLU') && (/\bIF\b/.test(u) || u.includes('FASTING')))
    return `Intermittent Fasting (Aralıklı Oruç) – Glutensiz (${duration} Günlük)`
  if (/\bIF\b/.test(u) || u.includes('FASTING'))
    return `Intermittent Fasting (Aralıklı Oruç) (${duration} Günlük)`
  if (u.includes('GLU') && /\b21\b/.test(u)) return '21 Günlük Diyet & Detoks Paketi (Glutensiz)'
  if (/\b21\b/.test(u) && !u.includes('FIT')) return '21 Günlük Diyet & Detoks Paketi'
  if (u.includes('GLU') && (u.includes('LAK') || u.includes('SUTSUZ')))
    return `Glutensiz Laktozsuz Beslenme Paketi (${duration} Günlük)`
  if (u.includes('SUTSUZ')) return `Glutensiz-Süt Ürünsüz Beslenme Paketi (${duration} Günlük)`
  if (u.includes('GLU')) return `Glutensiz Beslenme Paketi (${duration} Günlük)`
  if (u.includes('FIT')) return `Protein+ / Fit Paket (${duration} Günlük)`
  if (u.includes('SET BLACK')) return `Detox Juice Set Black (${duration} Günlük)`
  return `Zayıflama ve Dengeli Beslenme Paketi (${duration} Günlük)`
}

function detectSchedule(rest, nameNorm, pazarHaricSet, hsonuHaricSet) {
  const u = norm(rest).toUpperCase()
  const lastHsonuHaric = u.lastIndexOf('H SONU HARIC')
  const lastPazarHaric = u.lastIndexOf('PAZAR HARIC')
  const lastHsonuDahil = u.lastIndexOf('H SONU DAHIL')
  const maxPos = Math.max(lastHsonuHaric, lastPazarHaric, lastHsonuDahil)

  if (maxPos >= 0) {
    if (maxPos === lastHsonuHaric) return 'weekdays_only'
    if (maxPos === lastPazarHaric) return 'except_sunday'
    if (maxPos === lastHsonuDahil) return 'every_day_sat_double'
  }
  if (hsonuHaricSet.has(nameNorm)) return 'weekdays_only'
  if (pazarHaricSet.has(nameNorm)) return 'except_sunday'
  return 'every_day_sat_double'
}

function extractNotes(rest) {
  const kitchenParts = []
  const specialParts = []
  const matches = [...rest.matchAll(/\(([^)]+)\)|\[([^\]]+)\]/g)]

  for (const m of matches) {
    const txt = (m[1] || m[2] || '').trim()
    if (!txt) continue
    const u = norm(txt).toUpperCase()
    if (/^(1 ANA|2 ANA|1 ARA|2 ARA)/.test(u)) continue
    if (
      u.includes('ALMADI') ||
      u.includes('DONDURDU') ||
      u.includes('JUICE') ||
      u.includes('TELAF') ||
      u.includes('CEVIRDI') ||
      u.includes('BELIRLI GUN') ||
      u.includes('CUMA 3 PAKET') ||
      u.includes('CARSAMBA VE CUMA') ||
      u.includes('TATIL') ||
      u.includes('PAKET ALDI') ||
      u.includes('ITI')
    ) {
      specialParts.push(txt)
    } else {
      kitchenParts.push(txt)
    }
  }

  return {
    kitchenNote: kitchenParts.join(' | '),
    specialNote: specialParts.join(' | '),
  }
}

function buildDeliveriesBetween(
  startStr,
  endStr,
  scheduleType,
  excludedWeekdays = [],
  holidaySet = new Set(),
  isCemAbravay = false
) {
  const deliveries = []
  const [y1, m1, d1] = startStr.split('-').map(Number)
  const [y2, m2, d2] = endStr.split('-').map(Number)
  let cur = new Date(Date.UTC(y1, m1 - 1, d1))
  const end = new Date(Date.UTC(y2, m2 - 1, d2))
  let safety = 0

  while (cur <= end && safety < 180) {
    safety++
    const ds = cur.toISOString().slice(0, 10)
    const dow = cur.getUTCDay()

    if (dow !== 0 && !holidaySet.has(ds) && !excludedWeekdays.includes(dow)) {
      if (dow === 6 && scheduleType === 'weekdays_only') {
        // skip saturday
      } else {
        let qty = 1
        if (dow === 6 && scheduleType === 'every_day_sat_double' && ds < endStr) qty = 2
        if (isCemAbravay && dow === 5) qty = 3
        deliveries.push({
          delivery_date: ds,
          package_quantity: qty,
          status: ds < TODAY_STR ? 'delivered' : 'scheduled',
        })
      }
    }
    cur = new Date(cur.getTime() + 86400000)
  }
  return deliveries
}

async function fetchAllRows(table, selectStr) {
  const all = []
  let from = 0
  const step = 1000
  while (true) {
    const { data, error } = await supabase.from(table).select(selectStr).range(from, from + step - 1)
    if (error) throw error
    if (!data || data.length === 0) break
    all.push(...data)
    if (data.length < step) break
    from += step
  }
  return all
}

async function run() {
  console.log(`\n=== DIETBOX WORD ÜYE TAKİP AKTARIMI (${DRY_RUN ? 'DRY-RUN / YAZMASIZ' : 'CANLI'}) ===`)
  console.log(`Dosya: ${DOCX_PATH}\n`)

  const paragraphs = extractDocxParagraphs(DOCX_PATH)

  let sec = 'TOP'
  const topLines = []
  const wordActive = []
  const wordFrozen = []
  const wordBalances = []
  const pazarHaricSet = new Set()
  const hsonuHaricSet = new Set()

  for (const p of paragraphs) {
    const u = p.toUpperCase()
    if (u.includes('PAKET BAŞLANGIÇ TARİHLERİ')) {
      sec = 'BASLANGIC'
      continue
    }
    if (u.includes('PAKET BİTİŞ TARİHLERİ')) {
      sec = 'BITIS'
      continue
    }
    if (u.startsWith('PAZAR HARİÇ:')) {
      sec = 'PAZAR_HARIC'
      continue
    }
    if (u.startsWith('HAFTASONU HARİÇ:')) {
      sec = 'HSONU_HARIC'
      continue
    }
    if (u.includes('DONDURANLAR')) {
      sec = 'DONDURANLAR'
      continue
    }
    if (u.startsWith('BAKİYESİ KALANLAR')) {
      sec = 'BAKIYELER'
      continue
    }

    if (sec === 'TOP') {
      topLines.push(p)
    } else if (sec === 'BASLANGIC' || sec === 'BITIS') {
      const m = p.match(/^([^(]+?)\s*\(([^)]+)\)\s*(.*)$/)
      if (m) {
        const name = m[1].trim()
        const { start, end } = parseDateRange(m[2])
        if (start && end) {
          wordActive.push({ sec, name, nameNorm: norm(name), start, end, rest: m[3].trim(), raw: p })
        }
      }
    } else if (sec === 'PAZAR_HARIC') {
      pazarHaricSet.add(norm(p))
    } else if (sec === 'HSONU_HARIC') {
      hsonuHaricSet.add(norm(p.split('(')[0]))
    } else if (sec === 'DONDURANLAR') {
      const m = p.match(/^([^(]+?)\s*\(([^)]+)\)\s*(.*)$/)
      if (m) {
        const name = m[1].trim()
        const { start, end } = parseDateRange(m[2])
        wordFrozen.push({
          name,
          nameNorm: norm(name),
          start: start || '2026-11-01',
          end: end || '2026-11-30',
          rest: m[3].trim(),
          raw: p,
        })
      }
    } else if (sec === 'BAKIYELER') {
      const m = p.match(/^([^:]+):\s*([\d.]+)\s*TL/i)
      if (m) {
        const name = m[1].trim()
        const amount = Number(m[2].replace(/\./g, ''))
        wordBalances.push({ name, nameNorm: norm(name), amount })
      }
    }
  }

  const topNotesByName = new Map()
  for (const line of topLines) {
    const clean = line.replace(/^\*/, '').trim()
    const ln = norm(clean)
    const knownTopNames = [
      'atilla aydin', 'cemile aydin', 'zekiye irdam', 'isak varol', 'cem abravay',
      'eda gunal', 'aylin gulal saglam', 'ayhan sahin', 'ozge yilanci', 'elif kutlay',
      'gulsuhan kahraman', 'berfu koksal ugur', 'busra bulut', 'ebru teke', 'ayse mert',
      'emrah ozdamar', 'canan senturk', 'irena cerovic', 'besranur caliskan meric',
      'pinar damla yilmaz', 'orkun yilmaz', 'sinem hancioglu',
    ]
    for (const kn of knownTopNames) {
      if (ln.startsWith(kn)) {
        const arr = topNotesByName.get(kn) || []
        arr.push(clean)
        topNotesByName.set(kn, arr)
        break
      }
    }
  }

  const [allOrders, allProfiles, { data: blocks = [] }] = await Promise.all([
    fetchAllRows('orders', '*'),
    fetchAllRows('profiles', '*'),
    supabase.from('calendar_blocks').select('blocked_date').eq('block_type', 'holiday'),
  ])

  const holidaySet = new Set(blocks.map((b) => b.blocked_date))

  const contactByName = new Map()
  const sortedOrdersDesc = [...allOrders].sort((a, b) =>
    String(b.start_date || '').localeCompare(String(a.start_date || ''))
  )
  for (const o of sortedOrdersDesc) {
    const k = norm(o.customer_name)
    if (k && !contactByName.has(k)) {
      contactByName.set(k, {
        phone: o.customer_phone || '-',
        email: o.customer_email || null,
        district: o.district_name || 'İstanbul',
        neighborhood_id: o.neighborhood_id || null,
        neighborhood: o.neighborhood_name || '',
        address: o.full_address || '-',
      })
    }
  }
  for (const pr of allProfiles) {
    const k = norm(pr.full_name)
    if (k && !contactByName.has(k)) {
      contactByName.set(k, {
        phone: pr.phone || '-',
        email: pr.email || null,
        district: pr.district || 'İstanbul',
        neighborhood_id: pr.neighborhood_id || null,
        neighborhood: pr.neighborhood || '',
        address: pr.full_address || '-',
      })
    }
  }

  const findContact = (nameNorm) => {
    if (contactByName.has(nameNorm)) return contactByName.get(nameNorm)
    const parts = nameNorm.split(' ')
    if (parts.length >= 2) {
      for (const [k, v] of contactByName.entries()) {
        if (k.includes(parts[0]) && k.includes(parts[parts.length - 1])) return v
      }
    }
    return null
  }

  const ALIAS_WC_MAP = {
    'ayse keles': 'WC-18095',
    'pinar damla yilmaz': 'WC-18082',
  }

  const activeDbOrders = allOrders.filter((o) => o.status === 'active')
  const existingWpNumbers = new Set(
    allOrders.filter((o) => String(o.order_number || '').startsWith('WP-')).map((o) => o.order_number)
  )

  const reportRows = []
  let updatedWcCount = 0
  let insertedWpActiveCount = 0
  let insertedWpFrozenCount = 0
  let balanceUpdatedCount = 0
  let balanceInsertedCount = 0
  let skippedDupCount = 0

  let seenEceAtes = false
  let seenBusraTavukcuoglu = false
  let wpCounter = 1001

  for (const item of wordActive) {
    if (item.nameNorm === 'ece ates') {
      if (seenEceAtes) {
        skippedDupCount++
        continue
      }
      seenEceAtes = true
    }
    if (item.nameNorm === 'busra tavukcuoglu') {
      if (seenBusraTavukcuoglu) {
        skippedDupCount++
        continue
      }
      seenBusraTavukcuoglu = true
    }

    const duration = extractDuration(item.rest)
    const calorie = extractCalorie(item.rest)
    const scheduleType = detectSchedule(item.rest, item.nameNorm, pazarHaricSet, hsonuHaricSet)
    const { kitchenNote, specialNote } = extractNotes(item.rest)
    const topNotes = (topNotesByName.get(item.nameNorm) || []).join(' | ')
    const combinedSpecial = [specialNote, topNotes].filter(Boolean).join(' | ')

    const excludedWeekdays = ['atilla aydin', 'cemile aydin', 'zekiye irdam'].includes(item.nameNorm)
      ? [3, 5]
      : []

    let matchedOrder = null
    if (ALIAS_WC_MAP[item.nameNorm]) {
      matchedOrder = activeDbOrders.find((o) => o.order_number === ALIAS_WC_MAP[item.nameNorm])
    } else {
      const candidates = activeDbOrders.filter((o) => {
        const on = norm(o.customer_name)
        if (on === item.nameNorm) return true
        const parts = item.nameNorm.split(' ')
        return parts.length >= 2 && on.includes(parts[0]) && on.includes(parts[parts.length - 1])
      })

      if (candidates.length > 0) {
        const isSecondFutureSerhan = item.nameNorm === 'serhan er' && item.start === '2026-12-25'
        const isSecondEbruBahar = item.nameNorm === 'ebru teke' && norm(item.rest).includes('bahar')
        const isOrkunOwnOffice = item.nameNorm === 'orkun yilmaz'

        if (!isSecondFutureSerhan && !isSecondEbruBahar && !isOrkunOwnOffice) {
          const itemStartMs = Date.parse(item.start)
          let best = null
          let bestDiff = Infinity
          for (const cand of candidates) {
            const diffDays = Math.abs(Date.parse(cand.start_date) - itemStartMs) / 86400000
            if (diffDays < bestDiff) {
              bestDiff = diffDays
              best = cand
            }
          }
          if (best && best.start_date <= item.end && bestDiff <= 10) {
            matchedOrder = best
          }
        }
      }
    }

    if (matchedOrder) {
      const isSule = matchedOrder.order_number === 'WC-18063'
      const nextEndDate = isSule ? '2026-12-18' : item.end
      const nextSchedule = isSule ? 'weekdays_only' : scheduleType
      const mergedOrderNote = [matchedOrder.order_note, kitchenNote]
        .filter(Boolean)
        .filter((v, i, arr) => arr.indexOf(v) === i)
        .join(' | ')

      const patch = {
        estimated_end_date: nextEndDate,
        delivery_schedule_type: nextSchedule,
        dietitian_note: calorie || matchedOrder.dietitian_note || null,
        order_note: mergedOrderNote || null,
        special_ops_note: combinedSpecial || matchedOrder.special_ops_note || null,
        excluded_weekdays:
          excludedWeekdays.length > 0 ? excludedWeekdays : matchedOrder.excluded_weekdays || [],
      }

      if (!DRY_RUN) {
        await supabase.from('orders').update(patch).eq('id', matchedOrder.id)
      }
      updatedWcCount++
      reportRows.push({
        islem: 'WC_GUNCELLENDI',
        siparisNo: matchedOrder.order_number,
        musteri: item.name,
        iletisimDurumu: 'MEVCUT_WC',
        paket: matchedOrder.package_title,
        tarih: `${matchedOrder.start_date} -> ${nextEndDate}`,
        plan: nextSchedule,
        notlar: [calorie, kitchenNote, combinedSpecial].filter(Boolean).join(' // '),
      })
      continue
    }

    const wpNumber = `WP-${wpCounter++}`
    if (existingWpNumbers.has(wpNumber)) {
      skippedDupCount++
      continue
    }

    const contact = findContact(item.nameNorm)
    const pkgTitle = parsePackageTitle(item.rest, duration)
    const isCemAbravay = item.nameNorm === 'cem abravay'
    const isIsakVarol = item.nameNorm === 'isak varol'

    const deliveries = isIsakVarol
      ? ['2026-11-20', '2026-11-23', '2026-11-30', '2026-12-04', '2026-12-14'].map((ds) => ({
          delivery_date: ds,
          package_quantity: 1,
          status: ds < TODAY_STR ? 'delivered' : 'scheduled',
        }))
      : buildDeliveriesBetween(
          item.start,
          item.end,
          scheduleType,
          excludedWeekdays,
          holidaySet,
          isCemAbravay
        )

    if (!DRY_RUN) {
      const { data: created, error } = await supabase
        .from('orders')
        .insert({
          order_number: wpNumber,
          customer_name: item.name,
          customer_phone: contact?.phone || '-',
          customer_email: contact?.email || null,
          city_name: 'İstanbul',
          district_name: contact?.district || 'İstanbul',
          neighborhood_id: contact?.neighborhood_id || null,
          neighborhood_name: contact?.neighborhood || '',
          full_address: contact?.address || 'Word Listesinden Aktarıldı (Adres Girilecek)',
          package_title: pkgTitle,
          duration_days: duration,
          delivery_schedule_type: scheduleType,
          excluded_weekdays: excludedWeekdays,
          start_date: item.start,
          estimated_end_date: item.end,
          package_subtotal: 0,
          logistics_fee_total: 0,
          addons_total: 0,
          grand_total: 0,
          balance_due: 0,
          payment_method: 'eft',
          payment_status: 'paid',
          dietitian_note: calorie || null,
          order_note: kitchenNote || null,
          special_ops_note: combinedSpecial || null,
          status: 'active',
        })
        .select('id')
        .single()

      if (!error && created && deliveries.length > 0) {
        await supabase.from('order_deliveries').insert(
          deliveries.map((d) => ({ ...d, order_id: created.id }))
        )
      }
    }

    insertedWpActiveCount++
    reportRows.push({
      islem: 'WP_YENI_AKTIF',
      siparisNo: wpNumber,
      musteri: item.name,
      iletisimDurumu: contact ? `ESLESTI (${contact.phone})` : 'ADRES_YOK',
      paket: pkgTitle,
      tarih: `${item.start} -> ${item.end}`,
      plan: scheduleType,
      notlar: [calorie, kitchenNote, combinedSpecial].filter(Boolean).join(' // '),
    })
  }

  let freezeIdx = 1
  for (const fr of wordFrozen) {
    const wpNumber = `WP-DOND-${freezeIdx++}`
    if (existingWpNumbers.has(wpNumber)) continue

    const contact = findContact(fr.nameNorm)
    const duration = extractDuration(fr.rest)
    const calorie = extractCalorie(fr.rest)
    const pkgTitle = parsePackageTitle(fr.rest, duration)
    const { kitchenNote, specialNote } = extractNotes(fr.rest)

    if (!DRY_RUN) {
      await supabase.from('orders').insert({
        order_number: wpNumber,
        customer_name: fr.name,
        customer_phone: contact?.phone || '-',
        customer_email: contact?.email || null,
        city_name: 'İstanbul',
        district_name: contact?.district || 'İstanbul',
        neighborhood_id: contact?.neighborhood_id || null,
        neighborhood_name: contact?.neighborhood || '',
        full_address: contact?.address || 'Word Listesinden Aktarıldı',
        package_title: pkgTitle,
        duration_days: duration,
        delivery_schedule_type: 'every_day_sat_double',
        start_date: fr.start,
        estimated_end_date: fr.end,
        package_subtotal: 0,
        logistics_fee_total: 0,
        addons_total: 0,
        grand_total: 0,
        balance_due: 0,
        payment_method: 'eft',
        payment_status: 'paid',
        dietitian_note: calorie || null,
        order_note: kitchenNote || null,
        special_ops_note: specialNote || fr.rest,
        status: 'frozen',
      })
    }

    insertedWpFrozenCount++
    reportRows.push({
      islem: 'WP_DONDURAN',
      siparisNo: wpNumber,
      musteri: fr.name,
      iletisimDurumu: contact ? `ESLESTI (${contact.phone})` : 'ADRES_YOK',
      paket: pkgTitle,
      tarih: `${fr.start} -> ${fr.end}`,
      plan: 'frozen',
      notlar: fr.rest,
    })
  }

  let balIdx = 1
  for (const bal of wordBalances) {
    const existingOrd = sortedOrdersDesc.find((o) => {
      const on = norm(o.customer_name)
      if (on === bal.nameNorm) return true
      const parts = bal.nameNorm.split(' ')
      return parts.length >= 2 && on.includes(parts[0]) && on.includes(parts[parts.length - 1])
    })

    if (existingOrd) {
      if (!DRY_RUN) {
        await supabase.from('orders').update({ balance_due: bal.amount }).eq('id', existingOrd.id)
      }
      balanceUpdatedCount++
      reportRows.push({
        islem: 'BAKIYE_MEVCUT_SIPARISE_YAZILDI',
        siparisNo: existingOrd.order_number,
        musteri: bal.name,
        iletisimDurumu: `ESLESTI (${existingOrd.customer_phone})`,
        paket: existingOrd.package_title,
        tarih: `${existingOrd.start_date} -> ${existingOrd.estimated_end_date}`,
        plan: `Bakiye: ${bal.amount} TL`,
        notlar: `Word Bakiye: ${bal.amount} TL`,
      })
    } else {
      const wpNumber = `WP-BAK-${balIdx++}`
      if (existingWpNumbers.has(wpNumber)) continue
      const contact = findContact(bal.nameNorm)

      if (!DRY_RUN) {
        await supabase.from('orders').insert({
          order_number: wpNumber,
          customer_name: bal.name,
          customer_phone: contact?.phone || '-',
          customer_email: contact?.email || null,
          city_name: 'İstanbul',
          district_name: contact?.district || 'İstanbul',
          neighborhood_id: contact?.neighborhood_id || null,
          neighborhood_name: contact?.neighborhood || '',
          full_address: contact?.address || 'Word Bakiye Kaydı',
          package_title: 'Önceki Paket Bakiyesi',
          duration_days: 1,
          delivery_schedule_type: 'every_day_sat_double',
          start_date: TODAY_STR,
          estimated_end_date: TODAY_STR,
          package_subtotal: 0,
          logistics_fee_total: 0,
          addons_total: 0,
          grand_total: 0,
          balance_due: bal.amount,
          payment_method: 'eft',
          payment_status: 'pending',
          special_ops_note: `Word Listesinden Aktarılan Kalan Bakiye: ${bal.amount} TL`,
          status: 'completed',
        })
      }
      balanceInsertedCount++
      reportRows.push({
        islem: 'BAKIYE_YENI_KAYIT',
        siparisNo: wpNumber,
        musteri: bal.name,
        iletisimDurumu: contact ? `ESLESTI (${contact.phone})` : 'ADRES_YOK',
        paket: 'Önceki Paket Bakiyesi',
        tarih: TODAY_STR,
        plan: `Bakiye: ${bal.amount} TL`,
        notlar: `Word Bakiye: ${bal.amount} TL`,
      })
    }
  }

  const reportPath = path.resolve(process.cwd(), 'scripts/word-aktarim-raporu.csv')
  const headers = ['Islem', 'Siparis_No', 'Musteri', 'Iletisim_Durumu', 'Paket', 'Tarih', 'Plan', 'Notlar']
  const csv = [
    headers.map(csvCell).join(';'),
    ...reportRows.map((r) =>
      [r.islem, r.siparisNo, r.musteri, r.iletisimDurumu, r.paket, r.tarih, r.plan, r.notlar]
        .map(csvCell)
        .join(';')
    ),
  ]
  fs.writeFileSync(reportPath, '\uFEFF' + csv.join('\r\n'), 'utf8')

  console.log('================= WORD AKTARIM ÖZETİ =================')
  console.log(`Mevcut WC Siparişi Güncellenen : ${updatedWcCount}`)
  console.log(`Yeni WhatsApp Aktif Eklenen    : ${insertedWpActiveCount}`)
  console.log(`Donduranlar Eklenen            : ${insertedWpFrozenCount}`)
  console.log(`Bakiye Mevcut Siparişe Yazılan : ${balanceUpdatedCount}`)
  console.log(`Bakiye Yeni Kayıt Açılan       : ${balanceInsertedCount}`)
  console.log(`Atlanan Mükerrer               : ${skippedDupCount}`)
  console.log(`Kontrol Raporu                 : ${reportPath}`)
  console.log('======================================================\n')
}

run().catch((err) => {
  console.error('HATA:', err.message)
  process.exit(1)
})