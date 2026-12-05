// scripts/wc-full-migration.mjs
import fs from 'fs'
import path from 'path'
import crypto from 'crypto'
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
const SKIP_DELIVERIES = args.includes('--no-deliveries')
const limitArg = args.find((a) => a.startsWith('--limit='))
const sinceArg = args.find((a) => a.startsWith('--since='))
const checkDateArg = args.find((a) => a.startsWith('--check-date='))
const MAX_LIMIT = limitArg ? Number(limitArg.split('=')[1]) : Infinity
const SINCE_DATE = sinceArg ? sinceArg.split('=')[1] : null // Örn: --since=2025-01-01
const CHECK_DATE = checkDateArg ? checkDateArg.split('=')[1] : '2026-12-07'

const WC_URL = (process.env.WC_STORE_URL || '').replace(/\/$/, '')
const WC_KEY = process.env.WC_CONSUMER_KEY
const WC_SECRET = process.env.WC_CONSUMER_SECRET
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
})

const normalizeTR = (s) => String(s || '').trim().toLocaleLowerCase('tr-TR')

function csvCell(val) {
  const s = String(val ?? '').replace(/\r?\n/g, ' ').replace(/"/g, '""')
  return `"${s}"`
}

function getTodayIstanbulStr() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Istanbul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date())
  const get = (t) => parts.find((p) => p.type === t)?.value || '01'
  return `${get('year')}-${get('month')}-${get('day')}`
}

async function wcFetchAll(endpoint, extraParams = {}) {
  const results = []
  let page = 1
  const perPage = Math.min(100, MAX_LIMIT)

  while (results.length < MAX_LIMIT) {
    const url = new URL(`${WC_URL}/wp-json/wc/v3/${endpoint}`)
    url.searchParams.set('consumer_key', WC_KEY)
    url.searchParams.set('consumer_secret', WC_SECRET)
    url.searchParams.set('per_page', String(perPage))
    url.searchParams.set('page', String(page))
    for (const [k, v] of Object.entries(extraParams)) {
      url.searchParams.set(k, String(v))
    }

    const res = await fetch(url.toString())
    if (!res.ok) {
      const text = await res.text()
      throw new Error(
        `WooCommerce API Hatası (${endpoint} p${page} - ${res.status}): ${text.slice(0, 200)}`
      )
    }
    const batch = await res.json()
    if (!Array.isArray(batch) || batch.length === 0) break

    results.push(...batch)
    console.log(`   [${endpoint}] Sayfa ${page} çekildi (Toplam: ${results.length})`)
    if (batch.length < perPage) break
    page++
  }

  return results.slice(0, MAX_LIMIT)
}

function getMeta(metaList, key) {
  if (!Array.isArray(metaList)) return ''
  const found = metaList.find((m) => m.key === key)
  return found?.value ?? ''
}

function parseStartDate(order) {
  const ts = getMeta(order.meta_data, '_orddd_timestamp')
  if (ts && !Number.isNaN(Number(ts)) && Number(ts) > 1000000000) {
    const d = new Date(Number(ts) * 1000)
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Istanbul',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(d)
    const get = (t) => parts.find((p) => p.type === t)?.value || '01'
    return { date: `${get('year')}-${get('month')}-${get('day')}`, source: 'timestamp' }
  }

  const rawStr = String(
    getMeta(order.meta_data, '_orddd_delivery_date') ||
      getMeta(order.meta_data, 'Paket Başlangıç Tarihi : ') ||
      ''
  ).trim()

  if (rawStr) {
    const trMatch = rawStr.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})/)
    if (trMatch) {
      const dd = trMatch[1].padStart(2, '0')
      const mm = trMatch[2].padStart(2, '0')
      const yyyy = trMatch[3]
      return { date: `${yyyy}-${mm}-${dd}`, source: 'meta_tr' }
    }
    const isoMatch = rawStr.match(/^(\d{4})-(\d{2})-(\d{2})/)
    if (isoMatch) {
      return { date: `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`, source: 'meta_iso' }
    }
    const parsed = new Date(rawStr)
    if (!Number.isNaN(parsed.getTime())) {
      const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Europe/Istanbul',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).formatToParts(parsed)
      const get = (t) => parts.find((p) => p.type === t)?.value || '01'
      return { date: `${get('year')}-${get('month')}-${get('day')}`, source: 'meta_parsed' }
    }
  }

  return {
    date: String(order.date_created || new Date().toISOString()).slice(0, 10),
    source: 'order_created_fallback',
  }
}

function parseScheduleType(raw) {
  const s = normalizeTR(raw)
  if (s.includes('hafta içi') || s.includes('hafta ici') || s.includes('pazartesi - cuma')) {
    return 'weekdays_only'
  }
  if (s.includes('pazar hariç') || s.includes('pazar haric')) {
    return 'except_sunday'
  }
  return 'every_day_sat_double'
}

function scheduleLabelTR(type) {
  if (type === 'weekdays_only') return 'Sadece Hafta İçi'
  if (type === 'except_sunday') return 'Pazar Hariç'
  return 'Her Gün (Cmt 2 Paket)'
}

function parseTmEpoData(lineItems = []) {
  const entries = []
  for (const item of lineItems) {
    const tmMeta = (item.meta_data || []).find((m) => m.key === '_tmcartepo_data')
    if (Array.isArray(tmMeta?.value)) {
      for (const opt of tmMeta.value) {
        if (opt && (opt.name || opt.value)) {
          entries.push({
            name: String(opt.name || opt.section_label || '').trim(),
            value: String(opt.value || '').trim(),
          })
        }
      }
    }
  }
  return entries
}

function extractDurationDays(title, tmEntries = [], lineItems = []) {
  const items =
    Array.isArray(lineItems) && lineItems.length > 0 ? lineItems : [{ name: title, meta_data: [] }]
  const itemDays = []
  let anyFallback = false

  for (const item of items) {
    const itemName = String(item.name || '')
    const tmMeta = (item.meta_data || []).find((m) => m.key === '_tmcartepo_data')
    const itemTmText = Array.isArray(tmMeta?.value)
      ? tmMeta.value.map((opt) => `${opt?.name || ''} ${opt?.value || ''}`).join(' ')
      : ''
    const otherMetaText = (item.meta_data || [])
      .filter((m) => m && !String(m.key || '').startsWith('_') && typeof m.display_value === 'string')
      .map((m) => `${m.display_key || m.key} ${m.display_value}`)
      .join(' ')

    const hay = `${itemName} ${itemTmText} ${otherMetaText}`
    const m = hay.match(/(\d{1,2})\s*(günlük|gunluk|gün|gun)/i)

    if (m) {
      itemDays.push(Number(m[1]))
    } else if (/juice|detox|detoks|shot|salata|tatlı|tatli|₺\s*\/\s*günlük/i.test(hay)) {
      itemDays.push(Math.max(1, Number(item.quantity || 1)))
    } else {
      itemDays.push(14)
      anyFallback = true
    }
  }

  let totalDays = 14
  if (itemDays.length === 1) {
    totalDays = itemDays[0]
  } else if (itemDays.length > 1) {
    const allEqual = itemDays.every((d) => d === itemDays[0])
    totalDays = allEqual ? itemDays[0] : itemDays.reduce((s, d) => s + d, 0)
  }

  return { days: totalDays || 14, isFallback: anyFallback }
}

function matchDistrict(candidates, districts) {
  for (const raw of candidates) {
    const hay = normalizeTR(raw)
    if (!hay) continue
    const exact = districts.find((d) => hay === normalizeTR(d.name))
    if (exact) return exact
    const partial = districts.find((d) => hay.includes(normalizeTR(d.name)))
    if (partial) return partial
  }
  return null
}

function matchNeighborhood(candidates, districtId, neighborhoods) {
  const pool = districtId
    ? neighborhoods.filter((n) => Number(n.district_id) === Number(districtId))
    : neighborhoods

  for (const raw of candidates) {
    const hay = normalizeTR(raw).replace(/\s*(mah\.|mahallesi|mh\.)\s*/gi, ' ').trim()
    if (!hay) continue
    const exact = pool.find((n) => {
      const nClean = normalizeTR(n.name).replace(/\s*(mah\.|mahallesi|mh\.)\s*/gi, ' ').trim()
      return hay === nClean || hay.includes(nClean) || nClean.includes(hay)
    })
    if (exact) return exact
  }
  return null
}

function buildDeliveries(startDateStr, totalDays, scheduleType, holidaySet) {
  const deliveries = []
  let remaining = Math.max(1, Number(totalDays) || 1)
  const [y, m, d] = startDateStr.split('-').map(Number)
  let cur = new Date(Date.UTC(y, m - 1, d))
  let safety = 0

  const toStr = (dt) => dt.toISOString().slice(0, 10)
  const addDay = (dt, n) => new Date(dt.getTime() + n * 86400000)

  if (cur.getUTCDay() === 0 && scheduleType === 'every_day_sat_double' && remaining > 0) {
    const prevSat = toStr(addDay(cur, -1))
    if (!holidaySet.has(prevSat)) {
      deliveries.push({ delivery_date: prevSat, package_quantity: 1 })
      remaining -= 1
    }
    cur = addDay(cur, 1)
  }

  while (remaining > 0 && safety < 365) {
    safety++
    const dateStr = toStr(cur)
    const dow = cur.getUTCDay()

    if (holidaySet.has(dateStr) || dow === 0) {
      cur = addDay(cur, 1)
      continue
    }
    if (dow === 6) {
      if (scheduleType === 'weekdays_only') {
        cur = addDay(cur, 1)
        continue
      }
      if (scheduleType === 'every_day_sat_double') {
        const qty = remaining >= 2 ? 2 : 1
        deliveries.push({ delivery_date: dateStr, package_quantity: qty })
        remaining -= qty
        cur = addDay(cur, 1)
        continue
      }
    }

    deliveries.push({ delivery_date: dateStr, package_quantity: 1 })
    remaining -= 1
    cur = addDay(cur, 1)
  }

  const estimatedEndDate =
    deliveries.length > 0 ? deliveries[deliveries.length - 1].delivery_date : startDateStr

  return { deliveries, estimatedEndDate }
}

async function listAllSupabaseUsers() {
  const emailToId = new Map()
  let page = 1
  while (true) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 1000 })
    if (error) throw error
    const users = data?.users || []
    for (const u of users) {
      if (u.email) emailToId.set(normalizeTR(u.email), u.id)
    }
    if (users.length < 1000) break
    page++
  }
  return emailToId
}

async function listExistingWcOrderNumbers() {
  const existing = new Set()
  let from = 0
  const step = 1000
  while (true) {
    const { data, error } = await supabase
      .from('orders')
      .select('order_number')
      .like('order_number', 'WC-%')
      .range(from, from + step - 1)
    if (error) throw error
    const rows = data || []
    for (const r of rows) existing.add(r.order_number)
    if (rows.length < step) break
    from += step
  }
  return existing
}

async function run() {
  const todayStr = getTodayIstanbulStr()
  console.log(
    `\n=== DIETBOX TAM AKTARIM (${DRY_RUN ? 'DRY-RUN / YAZMASIZ' : 'CANLI'}) | Bugün: ${todayStr} | Kontrol Günü: ${CHECK_DATE}${
      SINCE_DATE ? ` | Başlangıç Filtresi: ${SINCE_DATE}` : ''
    } ===\n`
  )

  const [
    { data: districts = [] },
    { data: neighborhoods = [] },
    { data: blocks = [] },
    existingUsers,
    existingWcOrders,
  ] = await Promise.all([
    supabase.from('districts').select('id, city_id, name').eq('is_active', true),
    supabase.from('neighborhoods').select('id, district_id, name').eq('is_active', true).limit(3000),
    supabase.from('calendar_blocks').select('blocked_date').eq('block_type', 'holiday'),
    listAllSupabaseUsers(),
    listExistingWcOrderNumbers(),
  ])

  const holidaySet = new Set(blocks.map((b) => b.blocked_date))
  console.log(
    `Supabase mevcut üye: ${existingUsers.size} | Mevcut WC-* sipariş: ${existingWcOrders.size}`
  )

  // 1) MÜŞTERİLER
  console.log('\n1) WooCommerce müşterileri çekiliyor...')
  const wcCustomers = await wcFetchAll('customers', {
    orderby: 'registered_date',
    order: 'desc',
    role: 'all',
  })

  let createdUsers = 0
  let skippedUsers = 0

  for (const c of wcCustomers) {
    const email = normalizeTR(c.email)
    if (!email || existingUsers.has(email)) {
      skippedUsers++
      continue
    }

    const fullName =
      `${c.first_name || c.billing?.first_name || ''} ${
        c.last_name || c.billing?.last_name || ''
      }`.trim() ||
      c.username ||
      'DietBox Üyesi'
    const phone = String(c.billing?.phone || '').trim()
    const rawAddress = [c.billing?.address_1, c.billing?.address_2].filter(Boolean).join(' ').trim()
    const dist = matchDistrict([c.billing?.city, c.billing?.address_2, rawAddress], districts)

    if (DRY_RUN) {
      createdUsers++
      continue
    }

    const randomPass = `DbLegacy!${crypto.randomBytes(8).toString('hex')}`
    const { data: created, error: createErr } = await supabase.auth.admin.createUser({
      email,
      password: randomPass,
      email_confirm: true,
      user_metadata: { full_name: fullName, phone, wc_customer_id: c.id },
    })

    if (createErr || !created?.user) {
      skippedUsers++
      continue
    }

    await supabase.from('profiles').upsert(
      {
        id: created.user.id,
        full_name: fullName,
        email,
        phone,
        city: 'İstanbul',
        city_id: dist?.city_id || 1,
        district: dist?.name || '',
        district_id: dist?.id || null,
        full_address: rawAddress,
        company_name: c.billing?.company || '',
        invoice_type: c.billing?.company ? 'corporate' : 'individual',
        needs_password_reset: true,
      },
      { onConflict: 'id' }
    )

    existingUsers.set(email, created.user.id)
    createdUsers++
  }

  // 2) SİPARİŞLER
  console.log('\n2) WooCommerce siparişleri çekiliyor...')
  const orderParams = { orderby: 'date', order: 'desc' }
  if (SINCE_DATE) orderParams.after = `${SINCE_DATE}T00:00:00`

  const wcOrders = await wcFetchAll('orders', orderParams)

  let importedOrders = 0
  let activeOrdersCount = 0
  let pendingPaymentCount = 0
  let completedArchiveCount = 0
  let skippedOrders = 0
  let checkDateActiveCount = 0
  let warningCount = 0
  const profileEnriched = new Set()
  const activeReportRows = []

  for (const o of wcOrders) {
    if (
      ['pending', 'cancelled', 'failed', 'refunded', 'trash', 'checkout-draft'].includes(o.status)
    ) {
      skippedOrders++
      continue
    }

    const orderNumber = `WC-${o.id}`
    if (existingWcOrders.has(orderNumber)) {
      skippedOrders++
      continue
    }

    const fullName =
      `${o.billing?.first_name || ''} ${o.billing?.last_name || ''}`.trim() || 'Misafir Müşteri'
    const email = normalizeTR(o.billing?.email) || null
    const phone = String(o.billing?.phone || '').trim() || '-'
    const rawAddress = [o.billing?.address_1, o.billing?.address_2].filter(Boolean).join(' ').trim()

    const tmEntries = parseTmEpoData(o.line_items || [])
    const tmValues = tmEntries.map((e) => e.value)

    let dist = matchDistrict([o.billing?.city, ...tmValues, rawAddress], districts)
    const neigh = matchNeighborhood([...tmValues, rawAddress], dist?.id, neighborhoods)

    if (!dist && neigh?.district_id) {
      dist = districts.find((d) => Number(d.id) === Number(neigh.district_id)) || null
    }

    const pkgBaseTitle =
      (o.line_items || []).map((i) => i.name).filter(Boolean).join(' + ') || 'DietBox Paketi'
    const { days: durationDays, isFallback: isDurationFallback } = extractDurationDays(
      pkgBaseTitle,
      tmEntries,
      o.line_items || []
    )
    const { date: startDate, source: startDateSource } = parseStartDate(o)
    const scheduleType = parseScheduleType(getMeta(o.meta_data, '_billing_wooccm20'))

    const { deliveries, estimatedEndDate } = buildDeliveries(
      startDate,
      durationDays,
      scheduleType,
      holidaySet
    )

    // KRİTİK KURAL: Bitiş tarihi bugünden önceyse WC durumu processing/on-hold olsa bile COMPLETED olur
    const isFutureOrToday = estimatedEndDate >= todayStr
    const isActiveOnHold = isFutureOrToday && o.status === 'on-hold'
    const isStillActive =
      isFutureOrToday && ['processing', 'completed'].includes(o.status)

    const mappedStatus = isActiveOnHold
      ? 'pending_payment'
      : isStillActive
      ? 'active'
      : 'completed'

    if (isStillActive || isActiveOnHold) {
      const hasCheckDate = deliveries.some((del) => del.delivery_date === CHECK_DATE)
      if (isStillActive && hasCheckDate) checkDateActiveCount++

      const remainingDays = deliveries.filter((del) => del.delivery_date >= todayStr).length
      const warnings = []
      if (isDurationFallback) warnings.push('GUN_VARSAYILAN_14')
      if (startDateSource === 'order_created_fallback') warnings.push('BASLANGIC_SIPARIS_TARIHI')
      if (!dist) warnings.push('ILCE_ESLESMEDI')
      if (!neigh) warnings.push('MAHALLE_ESLESMEDI')
      if ((o.line_items || []).some((i) => Number(i.quantity || 1) > 1)) {
        warnings.push('ADET_1DEN_FAZLA')
      }
      if (warnings.length > 0) warningCount++

      activeReportRows.push({
        orderNumber,
        wcStatus: o.status,
        mappedStatus,
        fullName,
        phone,
        district: dist?.name || o.billing?.city || '-',
        neighborhood: neigh?.name || '-',
        packageTitle: pkgBaseTitle,
        durationDays,
        scheduleLabel: scheduleLabelTR(scheduleType),
        startDate,
        estimatedEndDate,
        remainingDays,
        hasCheckDate: hasCheckDate ? 'EVET' : 'HAYIR',
        grandTotal: Number(o.total || 0),
        tmSummary: tmEntries.map((e) => `${e.name}: ${e.value}`).join(' | '),
        customerNote: o.customer_note || '',
        warnings: warnings.join(', '),
      })
    }

    const invoiceTypeRaw = normalizeTR(getMeta(o.meta_data, '_billing_wooccm11'))
    const invoiceType =
      invoiceTypeRaw.includes('kurumsal') || o.billing?.company ? 'corporate' : 'individual'
    const tcNo = String(getMeta(o.meta_data, '_billing_wooccm12') || '').trim()
    const genderRaw = normalizeTR(getMeta(o.meta_data, '_billing_wooccm17'))
    const gender = genderRaw.includes('erkek')
      ? 'male'
      : genderRaw.includes('kadın') || genderRaw.includes('kadin')
      ? 'female'
      : null
    const heightCm = Number(getMeta(o.meta_data, '_billing_wooccm18')) || null
    const weightKg =
      Number(String(getMeta(o.meta_data, '_billing_wooccm19')).replace(',', '.')) || null

    const grandTotal = Number(o.total || 0)

    if (DRY_RUN) {
      importedOrders++
      if (isStillActive) activeOrdersCount++
      else if (isActiveOnHold) pendingPaymentCount++
      else completedArchiveCount++
      continue
    }

    const { data: createdOrder, error: ordErr } = await supabase
      .from('orders')
      .insert({
        order_number: orderNumber,
        customer_name: fullName,
        customer_phone: phone,
        customer_email: email,
        city_name: 'İstanbul',
        district_name: dist?.name || o.billing?.city || 'İstanbul',
        neighborhood_id: neigh?.id || null,
        neighborhood_name: neigh?.name || '',
        full_address: rawAddress || '-',
        package_title: pkgBaseTitle.slice(0, 220),
        duration_days: durationDays,
        delivery_schedule_type: scheduleType,
        start_date: startDate,
        estimated_end_date: estimatedEndDate,
        package_subtotal: grandTotal,
        logistics_fee_total: Number(o.shipping_total || 0),
        addons_total: 0,
        grand_total: grandTotal,
        payment_method: o.payment_method === 'bacs' ? 'eft' : 'paytr',
        payment_status: isActiveOnHold ? 'pending' : 'paid',
        height_cm: heightCm,
        weight_kg: weightKg,
        order_note: o.customer_note || null,
        invoice_type: invoiceType,
        invoice_details: {
          ...(invoiceType === 'individual' ? { tcNo } : { companyName: o.billing?.company || '' }),
          wc_order_id: o.id,
          wc_status: o.status,
        },
        status: mappedStatus,
      })
      .select('id')
      .single()

    if (ordErr || !createdOrder) {
      skippedOrders++
      continue
    }

    existingWcOrders.add(orderNumber)

    if ((isStillActive || isActiveOnHold) && !SKIP_DELIVERIES && deliveries.length > 0) {
      const rows = deliveries.map((del) => ({
        order_id: createdOrder.id,
        delivery_date: del.delivery_date,
        package_quantity: del.package_quantity,
        status: isActiveOnHold
          ? 'pending_payment'
          : del.delivery_date < todayStr
          ? 'delivered'
          : 'scheduled',
      }))
      await supabase.from('order_deliveries').insert(rows)
    }

    if (isStillActive) activeOrdersCount++
    else if (isActiveOnHold) pendingPaymentCount++
    else completedArchiveCount++

    const uid = email ? existingUsers.get(email) : null
    if (uid && !profileEnriched.has(uid)) {
      profileEnriched.add(uid)
      const patch = {}
      if (dist) {
        patch.district = dist.name
        patch.district_id = dist.id
      }
      if (neigh) {
        patch.neighborhood = neigh.name
        patch.neighborhood_id = neigh.id
      }
      if (tcNo) patch.tc_no = tcNo
      if (heightCm) patch.height_cm = heightCm
      if (weightKg) patch.weight_kg = weightKg
      if (gender) patch.gender = gender
      if (Object.keys(patch).length > 0) {
        await supabase.from('profiles').update(patch).eq('id', uid)
      }
    }

    importedOrders++
  }

  // AKTİF + ÖDEME BEKLEYEN KONTROL RAPORUNU CSV OLARAK YAZ
  const reportPath = path.resolve(process.cwd(), 'scripts/aktif-paket-kontrol.csv')
  const headers = [
    'WC_Siparis_No',
    'WC_Durum',
    'Yeni_Durum',
    'Musteri',
    'Telefon',
    'Ilce',
    'Mahalle',
    'Paket',
    'Gun',
    'Teslimat_Plani',
    'Baslangic',
    'Hesaplanan_Bitis',
    'Kalan_Sevkiyat',
    `Sevkiyat_${CHECK_DATE}`,
    'Tutar',
    'Uyarilar',
    'Secenekler_TM',
    'Musteri_Notu',
  ]
  const csvLines = [
    headers.map(csvCell).join(';'),
    ...activeReportRows.map((r) =>
      [
        r.orderNumber,
        r.wcStatus,
        r.mappedStatus,
        r.fullName,
        r.phone,
        r.district,
        r.neighborhood,
        r.packageTitle,
        r.durationDays,
        r.scheduleLabel,
        r.startDate,
        r.estimatedEndDate,
        r.remainingDays,
        r.hasCheckDate,
        r.grandTotal,
        r.warnings,
        r.tmSummary,
        r.customerNote,
      ]
        .map(csvCell)
        .join(';')
    ),
  ]
  fs.writeFileSync(reportPath, '\uFEFF' + csvLines.join('\r\n'), 'utf8')

  console.log('\n================= TAM AKTARIM ÖZETİ =================')
  console.log(`Yeni Müşteri              : ${createdUsers} (Atlanan: ${skippedUsers})`)
  console.log(`Toplam Sipariş            : ${importedOrders} (Atlanan: ${skippedOrders})`)
  console.log(`  - Aktif Takvim          : ${activeOrdersCount}`)
  console.log(`  - Ödeme Bekl.           : ${pendingPaymentCount}`)
  console.log(`  - Geçmiş Arşiv          : ${completedArchiveCount}`)
  console.log(`  - ${CHECK_DATE} Sevkiyatı : ${checkDateActiveCount} aktif paket`)
  console.log(`  - Kontrol Uyarılı Kayıt : ${warningCount} kayıt (CSV'de "Uyarilar" sütununa bak)`)
  console.log(`Kontrol Raporu Yazıldı    : ${reportPath}`)
  console.log('=====================================================\n')
}

run().catch((err) => {
  console.error('HATA:', err.message)
  process.exit(1)
})