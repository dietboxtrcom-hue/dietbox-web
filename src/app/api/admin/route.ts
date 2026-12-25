// src/app/api/admin/route.ts
import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { sendFreezeEmails } from '@/lib/mailer'
import { getEffectiveDeliveryEndDate, getFreezeEligibility } from '@/lib/calendar-engine'
import {
  ADMIN_COOKIE_NAME,
  createAdminToken,
  getAdminSessionFromRequest,
} from '@/lib/admin-auth'
import { addDays, format, isSunday, isSaturday, parseISO, subDays } from 'date-fns'

function getNextValidDeliveryDate(
  lastDateStr: string,
  scheduleType: string,
  blockedDates: Set<string>,
  excludedWeekdays: number[] = []
): string {
  let candidate = addDays(parseISO(lastDateStr), 1)
  let safety = 0
  while (safety < 90) {
    safety++
    const dStr = format(candidate, 'yyyy-MM-dd')
    const dow = candidate.getDay()
    if (blockedDates.has(dStr) || isSunday(candidate)) {
      candidate = addDays(candidate, 1)
      continue
    }
    if (isSaturday(candidate) && scheduleType === 'weekdays_only') {
      candidate = addDays(candidate, 1)
      continue
    }
    if (excludedWeekdays.includes(dow)) {
      candidate = addDays(candidate, 1)
      continue
    }
    return dStr
  }
  return format(candidate, 'yyyy-MM-dd')
}

async function appendPackagesToOrder({
  supabase,
  orderId,
  scheduleType,
  blockedSet,
  excludedDays,
  packagesToAdd,
  skipMergeDate,
  dailyBatchSize = 1,
}: {
  supabase: ReturnType<typeof createAdminClient>
  orderId: string
  scheduleType: string
  blockedSet: Set<string>
  excludedDays: number[]
  packagesToAdd: number
  skipMergeDate?: string
  dailyBatchSize?: number
}): Promise<string | null> {
  let remainingQty = Math.max(0, Number(packagesToAdd || 0))
  if (remainingQty <= 0) return null

  const { data: lastRows, error: lastErr } = await supabase
    .from('order_deliveries')
    .select('id, delivery_date, package_quantity, status, delivery_note')
    .eq('order_id', orderId)
    .in('status', ['scheduled', 'preparing', 'delivered'])
    .order('delivery_date', { ascending: false })
    .limit(1)

  if (lastErr) throw lastErr

  const lastRow = lastRows?.[0]
  let cursorDate = lastRow?.delivery_date || format(new Date(), 'yyyy-MM-dd')
  if (skipMergeDate && skipMergeDate > cursorDate) {
    cursorDate = skipMergeDate
  }
  let finalEndDate = cursorDate

  // Bu siparişte daha önce dondurulmuş / kaydırılmış tarihlerin üstüne tekrar gün eklenmesin
  const { data: frozenRows } = await supabase
    .from('order_deliveries')
    .select('delivery_date')
    .eq('order_id', orderId)
    .in('status', ['frozen', 'holiday_shifted'])

  const effectiveBlockedSet = new Set(blockedSet)
  if (skipMergeDate) effectiveBlockedSet.add(skipMergeDate)
  for (const fr of frozenRows || []) {
    if (fr.delivery_date) {
      effectiveBlockedSet.add(fr.delivery_date)
      if (fr.delivery_date > cursorDate) {
        cursorDate = fr.delivery_date
      }
    }
  }

  // Son aktif satır zaten Cumartesi ve 1 paketse (ve özel bir dondurma notu yoksa),
  // Pazartesiye yeni satır açmak yerine Pazar menüsünü o Cumartesiye 2. paket olarak birleştir.
  if (
    lastRow &&
    lastRow.status === 'scheduled' &&
    scheduleType === 'every_day_sat_double' &&
    isSaturday(parseISO(lastRow.delivery_date)) &&
    Number(lastRow.package_quantity || 1) === 1 &&
    !lastRow.delivery_note &&
    lastRow.delivery_date !== skipMergeDate
  ) {
    const { error: mergeErr } = await supabase
      .from('order_deliveries')
      .update({ package_quantity: 2 })
      .eq('id', lastRow.id)
    if (mergeErr) throw mergeErr

    remainingQty -= 1
    finalEndDate = getEffectiveDeliveryEndDate(
      { delivery_date: lastRow.delivery_date, package_quantity: 2, delivery_note: null },
      scheduleType
    )
  }

  while (remainingQty > 0) {
    const nextDate = getNextValidDeliveryDate(
      cursorDate,
      scheduleType,
      effectiveBlockedSet,
      excludedDays
    )
    const nextIsSat = isSaturday(parseISO(nextDate))
    const safeBatch = Math.max(1, Number(dailyBatchSize || 1))
    const putQty =
      nextIsSat && scheduleType === 'every_day_sat_double'
        ? Math.min(safeBatch * 2, remainingQty)
        : Math.min(safeBatch, remainingQty)

    const { error: insErr } = await supabase.from('order_deliveries').insert({
      order_id: orderId,
      delivery_date: nextDate,
      package_quantity: putQty,
      status: 'scheduled',
    })
    if (insErr) throw insErr

    cursorDate = nextDate
    finalEndDate = getEffectiveDeliveryEndDate(
      { delivery_date: nextDate, package_quantity: putQty, delivery_note: null },
      scheduleType
    )
    remainingQty -= putQty
  }

  return finalEndDate
}

export async function POST(request: Request) {
  try {
    const body = await request.json()
    const { action, payload } = body
    const supabase = createAdminClient()

    // 0. OTURUM KONTROLÜ & ÇIKIŞ
    if (action === 'check_admin_session') {
      const session = await getAdminSessionFromRequest(request)
      if (!session) {
        return NextResponse.json({ authenticated: false }, { status: 401 })
      }
      return NextResponse.json({
        authenticated: true,
        adminUser: {
          id: session.id,
          full_name: session.full_name,
          email: session.email,
          role: session.role,
        },
      })
    }

    if (action === 'admin_logout') {
      const res = NextResponse.json({ success: true })
      res.cookies.set(ADMIN_COOKIE_NAME, '', {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
        path: '/',
        maxAge: 0,
      })
      return res
    }

    // 1. ADMİN GİRİŞ DOĞRULAMA (HttpOnly İmzalı Cookie)
    if (action === 'admin_login') {
      const { email, password } = payload
      const { data: user, error } = await supabase
        .from('admin_users')
        .select('*')
        .eq('email', (email || '').trim())
        .eq('password_plain', password)
        .eq('is_active', true)
        .single()

      if (error || !user) {
        return NextResponse.json(
          { error: 'E-posta veya şifre hatalı ya da yetkiniz bulunmuyor.' },
          { status: 401 }
        )
      }

      const adminUser = {
        id: user.id,
        full_name: user.full_name,
        email: user.email,
        role: user.role,
      }
      const token = await createAdminToken(adminUser)
      const res = NextResponse.json({ success: true, adminUser })
      res.cookies.set(ADMIN_COOKIE_NAME, token, {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
        path: '/',
        maxAge: 60 * 60 * 24 * 7,
      })
      return res
    }

    // Admin oturumunu kontrol et
    const adminSession = await getAdminSessionFromRequest(request)
    const isAdmin = Boolean(adminSession)

    // Müşteri panelinden de erişilebilen işlemler dışındakiler admin oturumu gerektirir
    const customerAllowedActions = new Set([
      'lookup_customer_orders',
      'freeze_delivery_day',
      'unfreeze_delivery_day',
      'freeze_from_date',
      'unfreeze_from_date',
    ])

    if (!customerAllowedActions.has(action) && !isAdmin) {
      return NextResponse.json({ error: 'Yetkisiz erişim. Admin girişi gerekli.' }, { status: 401 })
    }

    // 2. YENİ ADMİN YETKİLİ KULLANICI EKLEME / SİLME
    if (action === 'save_admin_user') {
      const { full_name, email, password_plain, role } = payload
      const { error } = await supabase.from('admin_users').upsert(
        {
          full_name,
          email: (email || '').trim(),
          password_plain,
          role: role || 'editor',
          is_active: true,
        },
        { onConflict: 'email' }
      )
      if (error) throw error
      return NextResponse.json({ success: true })
    }

    if (action === 'delete_admin_user') {
      const { error } = await supabase.from('admin_users').delete().eq('id', payload.id)
      if (error) throw error
      return NextResponse.json({ success: true })
    }

    // 3. SLIDER EKLEME / DÜZENLEME / SİLME
    if (action === 'save_slider') {
      const {
        id,
        badge_text,
        title,
        subtitle,
        price_highlight,
        button_text,
        button_url,
        media_type,
        media_url,
        sort_order,
        is_active,
      } = payload

      const rec = {
        badge_text: badge_text || '',
        title,
        subtitle: subtitle || '',
        price_highlight: price_highlight || '',
        button_text: button_text || 'Paketi İncele',
        button_url: button_url || '/paketler',
        media_type: media_type || 'image',
        media_url,
        sort_order: Number(sort_order || 1),
        is_active: is_active ?? true,
      }

      if (id) {
        const { error } = await supabase.from('sliders').update(rec).eq('id', id)
        if (error) throw error
      } else {
        const { error } = await supabase.from('sliders').insert(rec)
        if (error) throw error
      }
      return NextResponse.json({ success: true })
    }

    if (action === 'delete_slider') {
      const { error } = await supabase.from('sliders').delete().eq('id', payload.id)
      if (error) throw error
      return NextResponse.json({ success: true })
    }

    // 4. MÜŞTERİ SİPARİŞ SORGULAMA (/hesabim)
    if (action === 'lookup_customer_orders') {
      const queryText = (payload?.query || '').trim()
      if (!queryText) {
        return NextResponse.json({ error: 'Sorgu boş olamaz' }, { status: 400 })
      }
      const isOrderNo = queryText.toUpperCase().startsWith('DB-')
      let q = supabase
        .from('orders')
        .select('*, order_deliveries(*)')
        .order('created_at', { ascending: false })
      if (isOrderNo) {
        q = q.ilike('order_number', queryText)
      } else {
        const cleanDigits = queryText.replace(/\D/g, '').slice(-10)
        q = q.ilike('customer_phone', `%${cleanDigits}%`)
      }
      const { data: orders, error } = await q
      if (error) throw error
      return NextResponse.json({ orders: orders || [] })
    }

    // 5. ÜRÜN / PAKET TAM KAPSAMLI KAYDETME & YENİ EKLEME
    if (action === 'save_package_full') {
      const {
        id,
        slug,
        title,
        category,
        daily_base_price,
        short_description,
        full_description,
        calories_range,
        protein_info,
        meal_count_text,
        cover_image,
        custom_duration_prices,
        sample_menu_table,
        meta_title,
        meta_description,
        sort_order,
        is_popular,
        is_active,
      } = payload

      const record = {
        slug,
        title,
        category: category || 'Diyet Paketleri',
        daily_base_price: Number(daily_base_price),
        short_description,
        full_description,
        calories_range,
        protein_info,
        meal_count_text,
        cover_image,
        custom_duration_prices: custom_duration_prices || [],
        sample_menu_table: sample_menu_table || [],
        meta_title: (meta_title || '').trim(),
        meta_description: (meta_description || '').trim(),
        sort_order: Number(sort_order ?? 1),
        is_popular: Boolean(is_popular ?? false),
        is_active: is_active ?? true,
      }

      if (id) {
        const { error } = await supabase.from('packages').update(record).eq('id', id)
        if (error) throw error
      } else {
        const { error } = await supabase.from('packages').insert(record)
        if (error) throw error
      }
      return NextResponse.json({ success: true })
    }

    if (action === 'reorder_packages') {
      const items: { id: string; sort_order: number }[] = Array.isArray(payload?.items)
        ? payload.items
        : []
      for (const item of items) {
        const { error } = await supabase
          .from('packages')
          .update({ sort_order: Number(item.sort_order) })
          .eq('id', item.id)
        if (error) throw error
      }
      return NextResponse.json({ success: true })
    }

    if (action === 'toggle_package_popular') {
      const { id, is_popular } = payload
      const { error } = await supabase
        .from('packages')
        .update({ is_popular: Boolean(is_popular) })
        .eq('id', id)
      if (error) throw error
      return NextResponse.json({ success: true })
    }

    if (action === 'delete_package') {
      const { error } = await supabase.from('packages').delete().eq('id', payload.id)
      if (error) throw error
      return NextResponse.json({ success: true })
    }

    // 6. İL, İLÇE VE MAHALLE YÖNETİMİ
    if (action === 'save_city') {
      const { id, name, is_active } = payload
      if (id) {
        const { error } = await supabase.from('cities').update({ name, is_active }).eq('id', id)
        if (error) throw error
      } else {
        const { error } = await supabase
          .from('cities')
          .insert({ name, is_active: is_active ?? true })
        if (error) throw error
      }
      return NextResponse.json({ success: true })
    }

    if (action === 'save_district') {
      const { id, city_id, side, name, is_active, default_daily_fee } = payload
      const rec = {
        city_id: Number(city_id),
        side: side || 'Anadolu Yakası',
        name,
        is_active: is_active ?? true,
        default_daily_fee: Number(default_daily_fee || 0),
      }
      if (id) {
        const { error } = await supabase.from('districts').update(rec).eq('id', id)
        if (error) throw error
      } else {
        const { error } = await supabase.from('districts').insert(rec)
        if (error) throw error
      }
      return NextResponse.json({ success: true })
    }

    if (action === 'save_neighborhood_full') {
      const {
        id,
        district_id,
        name,
        is_active,
        custom_daily_fee,
        delivery_time_note,
        period_fees,
      } = payload
      const rec = {
        district_id: Number(district_id),
        name: name.toUpperCase().trim(),
        is_active: is_active ?? true,
        custom_daily_fee:
          custom_daily_fee === '' || custom_daily_fee === null ? 0 : Number(custom_daily_fee),
        delivery_time_note: delivery_time_note || '06:30 - 09:00',
        period_fees: period_fees || {},
      }
      if (id) {
        const { error } = await supabase.from('neighborhoods').update(rec).eq('id', id)
        if (error) throw error
      } else {
        const { error } = await supabase.from('neighborhoods').insert(rec)
        if (error) throw error
      }
      return NextResponse.json({ success: true })
    }

    if (action === 'delete_neighborhood') {
      const { error } = await supabase.from('neighborhoods').delete().eq('id', payload.id)
      if (error) throw error
      return NextResponse.json({ success: true })
    }

    // 7. MENÜ YÖNETİCİSİ
    if (action === 'save_menu_item') {
      const { id, parent_id, title, url, sort_order, is_active } = payload
      const rec = {
        parent_id: parent_id && String(parent_id).trim() !== '' ? Number(parent_id) : null,
        title: (title || '').trim(),
        url: (url || '').trim(),
        sort_order: Number(sort_order || 1),
        is_active: is_active ?? true,
      }

      if (id) {
        const { error } = await supabase.from('navigation_menus').update(rec).eq('id', id)
        if (error) throw error
      } else {
        const { data: maxRow } = await supabase
          .from('navigation_menus')
          .select('id')
          .order('id', { ascending: false })
          .limit(1)
          .single()
        const nextId = (maxRow?.id || 0) + 1
        const { error } = await supabase
          .from('navigation_menus')
          .insert({ id: nextId, ...rec })
        if (error) throw error
      }
      return NextResponse.json({ success: true })
    }

    if (action === 'delete_menu_item') {
      const { error } = await supabase.from('navigation_menus').delete().eq('id', payload.id)
      if (error) throw error
      return NextResponse.json({ success: true })
    }

    // 8. GENEL SİTE, WHATSAPP VE SANAL POS AYARLARI
    if (action === 'save_system_setting') {
      const { key, value } = payload
      const { error } = await supabase
        .from('system_settings')
        .upsert({ key, value, updated_at: new Date().toISOString() })
      if (error) throw error
      return NextResponse.json({ success: true })
    }

    // 9. PAKET DONDURMA (Admin İçin Süresiz, Üye İçin 12:00 Kuralı)
    if (action === 'freeze_delivery_day') {
      const { deliveryId, orderId, freezePart = 'full' } = payload as {
        deliveryId: string
        orderId: string
        freezePart?: 'full' | 'saturday' | 'sunday'
      }

      const { data: targetDelivery } = await supabase
        .from('order_deliveries')
        .select('*')
        .eq('id', deliveryId)
        .single()

      if (!targetDelivery || targetDelivery.status !== 'scheduled') {
        throw new Error('Sadece bekleyen teslimat günleri dondurulabilir.')
      }

      // Admin panelinde süre kısıtı yok; sadece üye panelinde 12:00 kuralı uygulanır
      if (!isAdmin) {
        const freezeCheck = getFreezeEligibility(targetDelivery.delivery_date, new Date())
        if (!freezeCheck.canFreeze) {
          return NextResponse.json({ error: freezeCheck.reason }, { status: 400 })
        }
      }

      const { data: order } = await supabase.from('orders').select('*').eq('id', orderId).single()
      const { data: blocks } = await supabase.from('calendar_blocks').select('blocked_date')

      const blockedSet = new Set((blocks || []).map((b) => b.blocked_date))
      const excludedDays = Array.isArray(order.excluded_weekdays)
        ? order.excluded_weekdays.map(Number)
        : []
      const scheduleType = order.delivery_schedule_type || 'every_day_sat_double'

      const isSatDouble =
        isSaturday(parseISO(targetDelivery.delivery_date)) &&
        Number(targetDelivery.package_quantity || 1) === 2

      const targetNoteUpper = String(targetDelivery.delivery_note || '').toLocaleUpperCase('tr-TR')
      const isSundayStartOnly =
        isSaturday(parseISO(targetDelivery.delivery_date)) &&
        Number(targetDelivery.package_quantity || 1) === 1 &&
        targetNoteUpper.includes('PAZAR BAŞLANGIÇ')

      const isRemainingSundayOnly =
        isSaturday(parseISO(targetDelivery.delivery_date)) &&
        Number(targetDelivery.package_quantity || 1) === 1 &&
        !isSundayStartOnly &&
        targetNoteUpper.includes('CMT DONDURULDU')

      const sundayDateStr = format(addDays(parseISO(targetDelivery.delivery_date), 1), 'yyyy-MM-dd')

      let frozenDateForMail = isSundayStartOnly ? sundayDateStr : targetDelivery.delivery_date
      let packagesToAppend = 1

      if (isSatDouble && freezePart === 'sunday') {
        const { error: uErr } = await supabase
          .from('order_deliveries')
          .update({
            package_quantity: 1,
            delivery_note: 'Sadece Cumartesi Menüsü (Pazar Donduruldu)',
          })
          .eq('id', deliveryId)
        if (uErr) throw uErr

        const { error: iErr } = await supabase.from('order_deliveries').insert({
          order_id: orderId,
          delivery_date: sundayDateStr,
          package_quantity: 1,
          status: 'frozen',
          delivery_note: 'Pazar Donduruldu',
        })
        if (iErr) throw iErr

        frozenDateForMail = sundayDateStr
        packagesToAppend = 1
      } else if (isSatDouble && freezePart === 'saturday') {
        const { error: uErr } = await supabase
          .from('order_deliveries')
          .update({
            package_quantity: 1,
            delivery_note: 'SADECE PAZAR MENÜSÜ (CMT DONDURULDU)',
          })
          .eq('id', deliveryId)
        if (uErr) throw uErr

        frozenDateForMail = targetDelivery.delivery_date
        packagesToAppend = 1
      } else if (isRemainingSundayOnly && freezePart === 'sunday') {
        const { error: uErr } = await supabase
          .from('order_deliveries')
          .update({
            status: 'frozen',
            delivery_note: 'Cumartesi & Pazar Donduruldu',
          })
          .eq('id', deliveryId)
        if (uErr) throw uErr

        const { error: iErr } = await supabase.from('order_deliveries').insert({
          order_id: orderId,
          delivery_date: sundayDateStr,
          package_quantity: 1,
          status: 'frozen',
          delivery_note: 'Pazar Donduruldu',
        })
        if (iErr) throw iErr

        frozenDateForMail = sundayDateStr
        packagesToAppend = 1
      } else {
        const { data: updatedRows, error: uErr } = await supabase
          .from('order_deliveries')
          .update({ status: 'frozen' })
          .eq('id', deliveryId)
          .eq('status', 'scheduled')
          .select('id')
        if (uErr) throw uErr
        if (!updatedRows || updatedRows.length === 0) {
          return NextResponse.json(
            { error: 'Bu gün az önce donduruldu, lütfen sayfayı yenileyin.' },
            { status: 409 }
          )
        }

        packagesToAppend = Math.max(1, Number(targetDelivery.package_quantity || 1))
      }

      const targetIsSat = isSaturday(parseISO(targetDelivery.delivery_date))
      const inferredDailyBatch = !targetIsSat
        ? Math.max(1, Number(targetDelivery.package_quantity || 1))
        : 1

      const newEndDate =
        (await appendPackagesToOrder({
          supabase,
          orderId,
          scheduleType,
          blockedSet,
          excludedDays,
          packagesToAdd: packagesToAppend,
          skipMergeDate: targetDelivery.delivery_date,
          dailyBatchSize: inferredDailyBatch,
        })) || order.estimated_end_date

      await supabase.from('orders').update({ estimated_end_date: newEndDate }).eq('id', orderId)

      if (!isAdmin) {
        await sendFreezeEmails({
          orderNumber: order.order_number,
          customerName: order.customer_name,
          customerEmail: order.customer_email,
          customerPhone: order.customer_phone,
          frozenDate: frozenDateForMail,
          newEndDate,
        })
      }

      return NextResponse.json({ success: true, newEndDate })
    }

    // 9.1 DONDURMAYI GERİ AL (Admin Süresiz, Üye İçin 12:00 Kuralı)
    if (action === 'unfreeze_delivery_day') {
      const { deliveryId, orderId, freezePart = 'full' } = payload as {
        deliveryId: string
        orderId: string
        freezePart?: 'full' | 'saturday' | 'sunday'
      }

      const { data: targetDelivery } = await supabase
        .from('order_deliveries')
        .select('*')
        .eq('id', deliveryId)
        .single()

      if (!targetDelivery) {
        return NextResponse.json({ error: 'Teslimat kaydı bulunamadı.' }, { status: 404 })
      }

      const targetDateObj = parseISO(targetDelivery.delivery_date)
      const eligibilityDate = isSunday(targetDateObj)
        ? format(subDays(targetDateObj, 1), 'yyyy-MM-dd')
        : targetDelivery.delivery_date

      if (!isAdmin) {
        const check = getFreezeEligibility(eligibilityDate, new Date())
        if (!check.canFreeze) {
          return NextResponse.json(
            { error: `Bu gün için geri alma süresi dolmuştur (${check.reason})` },
            { status: 400 }
          )
        }
      }

      const noteUpper = String(targetDelivery.delivery_note || '').toLocaleUpperCase('tr-TR')
      const isSundayStartOnly =
        isSaturday(targetDateObj) &&
        Number(targetDelivery.package_quantity || 1) === 1 &&
        noteUpper.includes('PAZAR BAŞLANGIÇ')

      const isSatOnlyFrozen =
        isSaturday(targetDateObj) &&
        targetDelivery.status === 'scheduled' &&
        Number(targetDelivery.package_quantity || 1) === 1 &&
        !isSundayStartOnly &&
        noteUpper.includes('CMT DONDURULDU') &&
        freezePart === 'saturday'

      const isSundayFrozenRow = isSunday(targetDateObj) && targetDelivery.status === 'frozen'
      const isBulkFrozen = noteUpper.includes('KALICI DONDURULDU')

      let packagesToRemove = 0

      if (isSatOnlyFrozen) {
        await supabase
          .from('order_deliveries')
          .update({ package_quantity: 2, delivery_note: null })
          .eq('id', deliveryId)
        packagesToRemove = 1
      } else if (isSundayFrozenRow) {
        const satStr = format(subDays(targetDateObj, 1), 'yyyy-MM-dd')
        const { data: satRow } = await supabase
          .from('order_deliveries')
          .select('*')
          .eq('order_id', orderId)
          .eq('delivery_date', satStr)
          .single()

        if (satRow) {
          if (satRow.status === 'scheduled' && Number(satRow.package_quantity || 1) === 1) {
            await supabase
              .from('order_deliveries')
              .update({ package_quantity: 2, delivery_note: null })
              .eq('id', satRow.id)
          } else if (satRow.status === 'frozen') {
            await supabase
              .from('order_deliveries')
              .update({
                status: 'scheduled',
                package_quantity: 1,
                delivery_note: 'SADECE PAZAR MENÜSÜ (CMT DONDURULDU)',
              })
              .eq('id', satRow.id)
          }
        }
        await supabase.from('order_deliveries').delete().eq('id', deliveryId)
        packagesToRemove = 1
      } else if (targetDelivery.status === 'frozen') {
        await supabase
          .from('order_deliveries')
          .update({
            status: 'scheduled',
            delivery_note: isSundayStartOnly
              ? 'Sadece Pazar Menüsü (Pazar Başlangıç - Cmt Teslim)'
              : null,
          })
          .eq('id', deliveryId)
        // Kalıcı toplu dondurmada sona gün eklenmediği için sondan silme yapma
        packagesToRemove = isBulkFrozen ? 0 : Math.max(1, Number(targetDelivery.package_quantity || 1))
      } else {
        return NextResponse.json({ error: 'Bu gün zaten aktif durumda.' }, { status: 400 })
      }

      // Tek gün dondurmada paket sonuna eklenen +1 günü geri çek (önceki günlere asla dokunma)
      if (packagesToRemove > 0) {
        const { data: tailRows } = await supabase
          .from('order_deliveries')
          .select('*')
          .eq('order_id', orderId)
          .eq('status', 'scheduled')
          .gt('delivery_date', targetDelivery.delivery_date)
          .neq('id', deliveryId)
          .order('delivery_date', { ascending: false })

        for (const row of tailRows || []) {
          if (packagesToRemove <= 0) break
          const rowQty = Math.max(1, Number(row.package_quantity || 1))
          if (rowQty > packagesToRemove) {
            await supabase
              .from('order_deliveries')
              .update({ package_quantity: rowQty - packagesToRemove })
              .eq('id', row.id)
            packagesToRemove = 0
          } else {
            await supabase.from('order_deliveries').delete().eq('id', row.id)
            packagesToRemove -= rowQty
          }
        }
      }

      // Bitiş tarihini ve sipariş durumunu tazele
      const [{ data: orderMeta }, { data: remainingActive }] = await Promise.all([
        supabase.from('orders').select('delivery_schedule_type').eq('id', orderId).single(),
        supabase
          .from('order_deliveries')
          .select('delivery_date, package_quantity, delivery_note')
          .eq('order_id', orderId)
          .in('status', ['scheduled', 'preparing', 'delivered'])
          .order('delivery_date', { ascending: false })
          .limit(1),
      ])

      const newEndDate =
        getEffectiveDeliveryEndDate(remainingActive?.[0], orderMeta?.delivery_schedule_type) ||
        targetDelivery.delivery_date
      await supabase
        .from('orders')
        .update({ estimated_end_date: newEndDate, status: 'active' })
        .eq('id', orderId)

      return NextResponse.json({ success: true, newEndDate })
    }

    // 9.2 BU TARİHTEN İTİBAREN TAMAMEN DONDUR (Admin Süresiz, Üye İçin 12:00 Kuralı)
    if (action === 'freeze_from_date') {
      const { orderId, fromDate } = payload as { orderId: string; fromDate: string }
      if (!orderId || !fromDate) {
        return NextResponse.json({ error: 'Sipariş ID ve başlangıç tarihi zorunlu.' }, { status: 400 })
      }

      if (!isAdmin) {
        const freezeCheck = getFreezeEligibility(fromDate, new Date())
        if (!freezeCheck.canFreeze) {
          return NextResponse.json({ error: freezeCheck.reason }, { status: 400 })
        }
      }

      const { data: toFreeze, error: fetchErr } = await supabase
        .from('order_deliveries')
        .select('id')
        .eq('order_id', orderId)
        .eq('status', 'scheduled')
        .gte('delivery_date', fromDate)

      if (fetchErr) throw fetchErr
      const ids = (toFreeze || []).map((r) => r.id)

      if (ids.length === 0) {
        return NextResponse.json(
          { error: 'Seçilen tarihten itibaren dondurulacak aktif gün bulunamadı.' },
          { status: 400 }
        )
      }

      const { error: updErr } = await supabase
        .from('order_deliveries')
        .update({
          status: 'frozen',
          delivery_note: `Kalıcı Donduruldu (${fromDate} itibarıyla)`,
        })
        .in('id', ids)

      if (updErr) throw updErr

      await supabase.from('orders').update({ status: 'frozen' }).eq('id', orderId)

      return NextResponse.json({ success: true, frozenCount: ids.length })
    }

    // 9.3 BU TARİHTEN İTİBAREN TOPLU GERİ AL (Admin Süresiz, Üye İçin 12:00 Kuralı)
    if (action === 'unfreeze_from_date') {
      const { orderId, fromDate } = payload as { orderId: string; fromDate: string }
      if (!orderId || !fromDate) {
        return NextResponse.json({ error: 'Sipariş ID ve başlangıç tarihi zorunlu.' }, { status: 400 })
      }

      if (!isAdmin) {
        const freezeCheck = getFreezeEligibility(fromDate, new Date())
        if (!freezeCheck.canFreeze) {
          return NextResponse.json(
            { error: `Bu tarih için geri alma süresi dolmuştur (${freezeCheck.reason})` },
            { status: 400 }
          )
        }
      }

      const { data: toUnfreeze, error: fetchErr } = await supabase
        .from('order_deliveries')
        .select('*')
        .eq('order_id', orderId)
        .eq('status', 'frozen')
        .gte('delivery_date', fromDate)
        .order('delivery_date', { ascending: true })

      if (fetchErr) throw fetchErr
      if (!toUnfreeze || toUnfreeze.length === 0) {
        return NextResponse.json(
          { error: 'Seçilen tarihten itibaren geri alınacak dondurulmuş gün bulunamadı.' },
          { status: 400 }
        )
      }

      const unfrozenIds = new Set<string>()
      let packagesToRemove = 0

      for (const row of toUnfreeze) {
        const noteUpper = String(row.delivery_note || '').toLocaleUpperCase('tr-TR')
        const isBulkFrozen = noteUpper.includes('KALICI DONDURULDU')
        const rowDateObj = parseISO(row.delivery_date)

        if (isSunday(rowDateObj)) {
          const satStr = format(subDays(rowDateObj, 1), 'yyyy-MM-dd')
          const { data: satRow } = await supabase
            .from('order_deliveries')
            .select('*')
            .eq('order_id', orderId)
            .eq('delivery_date', satStr)
            .single()

          if (satRow) {
            await supabase
              .from('order_deliveries')
              .update({ status: 'scheduled', package_quantity: 2, delivery_note: null })
              .eq('id', satRow.id)
            unfrozenIds.add(satRow.id)
          }
          await supabase.from('order_deliveries').delete().eq('id', row.id)
          if (!isBulkFrozen) packagesToRemove += 1
        } else {
          await supabase
            .from('order_deliveries')
            .update({ status: 'scheduled', delivery_note: null })
            .eq('id', row.id)
          unfrozenIds.add(row.id)
          if (!isBulkFrozen) {
            packagesToRemove += Math.max(1, Number(row.package_quantity || 1))
          }
        }
      }

      if (packagesToRemove > 0) {
        const { data: tailRows } = await supabase
          .from('order_deliveries')
          .select('*')
          .eq('order_id', orderId)
          .eq('status', 'scheduled')
          .gt('delivery_date', fromDate)
          .order('delivery_date', { ascending: false })

        for (const row of tailRows || []) {
          if (packagesToRemove <= 0) break
          const rowQty = Math.max(1, Number(row.package_quantity || 1))
          if (rowQty > packagesToRemove) {
            await supabase
              .from('order_deliveries')
              .update({ package_quantity: rowQty - packagesToRemove })
              .eq('id', row.id)
            packagesToRemove = 0
          } else {
            await supabase.from('order_deliveries').delete().eq('id', row.id)
            packagesToRemove -= rowQty
          }
        }
      }

      const [{ data: orderMeta }, { data: remainingActive }] = await Promise.all([
        supabase.from('orders').select('delivery_schedule_type').eq('id', orderId).single(),
        supabase
          .from('order_deliveries')
          .select('delivery_date, package_quantity, delivery_note')
          .eq('order_id', orderId)
          .in('status', ['scheduled', 'preparing', 'delivered'])
          .order('delivery_date', { ascending: false })
          .limit(1),
      ])

      const newEndDate =
        getEffectiveDeliveryEndDate(remainingActive?.[0], orderMeta?.delivery_schedule_type) ||
        fromDate
      await supabase
        .from('orders')
        .update({ estimated_end_date: newEndDate, status: 'active' })
        .eq('id', orderId)

      return NextResponse.json({
        success: true,
        unfrozenCount: toUnfreeze.length,
        newEndDate,
      })
    }

    // 10. RESMİ TATİL / KOTA KAPATMA
    if (action === 'add_calendar_block') {
      const { blockedDate, reason, blockType } = payload
      const { error } = await supabase.from('calendar_blocks').insert({
        blocked_date: blockedDate,
        reason,
        block_type: blockType,
      })
      if (error) throw error

      let shiftedCount = 0
      if (blockType === 'holiday') {
        const { data: affectedDeliveries, error: affErr } = await supabase
          .from('order_deliveries')
          .select('*')
          .eq('delivery_date', blockedDate)
          .eq('status', 'scheduled')

        if (affErr) throw affErr

        const { data: blocks } = await supabase.from('calendar_blocks').select('blocked_date')
        const blockedSet = new Set((blocks || []).map((b) => b.blocked_date))
        blockedSet.add(blockedDate)

        for (const item of affectedDeliveries || []) {
          const { data: order } = await supabase
            .from('orders')
            .select('*')
            .eq('id', item.order_id)
            .single()

          if (!order || order.status !== 'active' || order.is_archived) continue

          const excludedDays = Array.isArray(order.excluded_weekdays)
            ? order.excluded_weekdays.map(Number)
            : []
          const scheduleType = order.delivery_schedule_type || 'every_day_sat_double'

          const { error: shiftErr } = await supabase
            .from('order_deliveries')
            .update({ status: 'holiday_shifted' })
            .eq('id', item.id)

          if (shiftErr) throw shiftErr

          const finalEndDate = await appendPackagesToOrder({
            supabase,
            orderId: item.order_id,
            scheduleType,
            blockedSet,
            excludedDays,
            packagesToAdd: Math.max(1, Number(item.package_quantity || 1)),
            skipMergeDate: blockedDate,
          })

          if (finalEndDate) {
            const { error: endErr } = await supabase
              .from('orders')
              .update({ estimated_end_date: finalEndDate })
              .eq('id', item.order_id)
            if (endErr) throw endErr
          }

          shiftedCount++
        }
      }
      return NextResponse.json({ success: true, shiftedCount })
    }

    if (action === 'delete_calendar_block') {
      const { data: blockToDelete } = await supabase
        .from('calendar_blocks')
        .select('*')
        .eq('id', payload.id)
        .single()

      await supabase.from('calendar_blocks').delete().eq('id', payload.id)

      let restoredCount = 0
      const reopenedDate = blockToDelete?.blocked_date
        ? String(blockToDelete.blocked_date).slice(0, 10)
        : ''
      const todayStr = format(new Date(), 'yyyy-MM-dd')

      // Sadece gelecekteki bir resmi tatil (holiday) silindiyse aktif siparişleri bu güne geri çek
      if (
        blockToDelete?.block_type === 'holiday' &&
        reopenedDate &&
        reopenedDate >= todayStr
      ) {
        const reopenedObj = parseISO(reopenedDate)
        const isReopenedSun = isSunday(reopenedObj)
        const isReopenedSat = isSaturday(reopenedObj)
        const reopenedDow = reopenedObj.getDay()

        if (!isReopenedSun) {
          const handledOrderIds = new Set<string>()

          const pullFromTail = async (orderId: string, qtyToRemove: number) => {
            let remaining = qtyToRemove
            const { data: tailRows } = await supabase
              .from('order_deliveries')
              .select('id, package_quantity, delivery_date')
              .eq('order_id', orderId)
              .eq('status', 'scheduled')
              .gt('delivery_date', reopenedDate)
              .order('delivery_date', { ascending: false })

            for (const row of tailRows || []) {
              if (remaining <= 0) break
              const rowQty = Math.max(1, Number(row.package_quantity || 1))
              if (rowQty > remaining) {
                await supabase
                  .from('order_deliveries')
                  .update({ package_quantity: rowQty - remaining })
                  .eq('id', row.id)
                remaining = 0
              } else {
                await supabase.from('order_deliveries').delete().eq('id', row.id)
                remaining -= rowQty
              }
            }
          }

          const syncOrderEndDate = async (orderId: string) => {
            const { data: maxRow } = await supabase
              .from('order_deliveries')
              .select('delivery_date')
              .eq('order_id', orderId)
              .in('status', ['scheduled', 'preparing', 'delivered'])
              .order('delivery_date', { ascending: false })
              .limit(1)
            const newEnd = maxRow?.[0]?.delivery_date
            if (newEnd) {
              await supabase
                .from('orders')
                .update({ estimated_end_date: newEnd })
                .eq('id', orderId)
            }
          }

          // 1) Tatil eklenirken 'holiday_shifted' yapılan kayıtları geri aç
          const { data: shiftedRows } = await supabase
            .from('order_deliveries')
            .select('id, order_id, package_quantity')
            .eq('delivery_date', reopenedDate)
            .eq('status', 'holiday_shifted')

          for (const item of shiftedRows || []) {
            const { data: ord } = await supabase
              .from('orders')
              .select('id, status, is_archived')
              .eq('id', item.order_id)
              .single()

            if (!ord || ord.status !== 'active' || ord.is_archived) continue

            const qty = Math.max(1, Number(item.package_quantity || 1))
            await supabase
              .from('order_deliveries')
              .update({ status: 'scheduled' })
              .eq('id', item.id)

            await pullFromTail(item.order_id, qty)
            await syncOrderEndDate(item.order_id)
            handledOrderIds.add(item.order_id)
            restoredCount++
          }

          // 2) Tatil kapalıyken oluşturulan / dondurularak bu günü atlayan aktif siparişleri geri çek
          const { data: candidateOrders } = await supabase
            .from('orders')
            .select('id, delivery_schedule_type, excluded_weekdays')
            .eq('status', 'active')
            .or('is_archived.is.null,is_archived.eq.false')
            .lte('start_date', reopenedDate)
            .gt('estimated_end_date', reopenedDate)

          for (const ord of candidateOrders || []) {
            if (handledOrderIds.has(ord.id)) continue
            if (isReopenedSat && ord.delivery_schedule_type === 'weekdays_only') continue
            if (
              Array.isArray(ord.excluded_weekdays) &&
              ord.excluded_weekdays.map(Number).includes(reopenedDow)
            ) {
              continue
            }

            const { data: existingOnDate } = await supabase
              .from('order_deliveries')
              .select('id')
              .eq('order_id', ord.id)
              .eq('delivery_date', reopenedDate)
              .limit(1)

            if (existingOnDate && existingOnDate.length > 0) continue

            const { data: futureScheduled } = await supabase
              .from('order_deliveries')
              .select('id, package_quantity')
              .eq('order_id', ord.id)
              .eq('status', 'scheduled')
              .gt('delivery_date', reopenedDate)

            const availableQty = (futureScheduled || []).reduce(
              (sum, r) => sum + Math.max(1, Number(r.package_quantity || 1)),
              0
            )
            if (availableQty <= 0) continue

            const desiredQty =
              isReopenedSat && ord.delivery_schedule_type === 'every_day_sat_double' ? 2 : 1
            const pullQty = Math.min(desiredQty, availableQty)

            await pullFromTail(ord.id, pullQty)
            await supabase.from('order_deliveries').insert({
              order_id: ord.id,
              delivery_date: reopenedDate,
              package_quantity: pullQty,
              status: 'scheduled',
            })
            await syncOrderEndDate(ord.id)
            restoredCount++
          }
        }
      }

      return NextResponse.json({ success: true, restoredCount })
    }

    if (action === 'update_delivery_status') {
      const { deliveryId, status } = payload
      await supabase
        .from('order_deliveries')
        .update({
          status,
          delivered_at: status === 'delivered' ? new Date().toISOString() : null,
        })
        .eq('id', deliveryId)
      return NextResponse.json({ success: true })
    }

    // 11. KURUMSAL SAYFA EKLEME / DÜZENLEME / SİLME
    if (action === 'save_corporate_page') {
      const {
        id,
        slug,
        title,
        subtitle,
        content,
        meta_title,
        meta_description,
        sort_order,
        is_active,
      } = payload
      const rec = {
        slug: (slug || '').trim().toLowerCase(),
        title: (title || '').trim(),
        subtitle: subtitle || '',
        content: content || '',
        meta_title: (meta_title || '').trim(),
        meta_description: (meta_description || '').trim(),
        sort_order: Number(sort_order || 1),
        is_active: is_active ?? true,
        updated_at: new Date().toISOString(),
      }
      if (id) {
        const { error } = await supabase.from('corporate_pages').update(rec).eq('id', id)
        if (error) throw error
      } else {
        const { error } = await supabase.from('corporate_pages').insert(rec)
        if (error) throw error
      }
      return NextResponse.json({ success: true })
    }

    if (action === 'delete_corporate_page') {
      const { error } = await supabase.from('corporate_pages').delete().eq('id', payload.id)
      if (error) throw error
      return NextResponse.json({ success: true })
    }

    // 12. SIKÇA SORULAN SORULAR (FAQ)
    if (action === 'save_faq') {
      const { id, category, question, answer, sort_order, is_active } = payload
      const rec = {
        category: (category || 'Genel').trim(),
        question: (question || '').trim(),
        answer: (answer || '').trim(),
        sort_order: Number(sort_order || 1),
        is_active: is_active ?? true,
      }
      if (id) {
        const { error } = await supabase.from('faqs').update(rec).eq('id', id)
        if (error) throw error
      } else {
        const { error } = await supabase.from('faqs').insert(rec)
        if (error) throw error
      }
      return NextResponse.json({ success: true })
    }

    if (action === 'delete_faq') {
      const { error } = await supabase.from('faqs').delete().eq('id', payload.id)
      if (error) throw error
      return NextResponse.json({ success: true })
    }

    // 13. KUPON KODLARI YÖNETİMİ
    if (action === 'list_coupons') {
      const { data, error } = await supabase
        .from('coupons')
        .select('*')
        .order('created_at', { ascending: false })
      if (error) throw error
      return NextResponse.json({ coupons: data || [] })
    }

    if (action === 'save_coupon') {
      const {
        id,
        code,
        description,
        discount_type,
        discount_value,
        min_order_amount,
        max_discount_amount,
        usage_limit,
        usage_limit_per_user,
        starts_at,
        expires_at,
        included_package_ids,
        excluded_package_ids,
        excluded_keywords,
        is_active,
      } = payload

      const rec = {
        code: String(code || '').trim().toLocaleUpperCase('tr-TR'),
        description: (description || '').trim(),
        discount_type: discount_type === 'fixed' ? 'fixed' : 'percent',
        discount_value: Number(discount_value || 0),
        min_order_amount: Number(min_order_amount || 0),
        max_discount_amount:
          max_discount_amount !== '' && max_discount_amount != null
            ? Number(max_discount_amount)
            : null,
        usage_limit: usage_limit !== '' && usage_limit != null ? Number(usage_limit) : null,
        usage_limit_per_user:
          usage_limit_per_user !== '' && usage_limit_per_user != null
            ? Number(usage_limit_per_user)
            : null,
        starts_at: starts_at || null,
        expires_at: expires_at || null,
        included_package_ids: Array.isArray(included_package_ids) ? included_package_ids : [],
        excluded_package_ids: Array.isArray(excluded_package_ids) ? excluded_package_ids : [],
        excluded_keywords: Array.isArray(excluded_keywords) ? excluded_keywords : [],
        is_active: is_active ?? true,
        updated_at: new Date().toISOString(),
      }

      if (!rec.code) {
        return NextResponse.json({ error: 'Kupon kodu boş olamaz.' }, { status: 400 })
      }

      if (id) {
        const { error } = await supabase.from('coupons').update(rec).eq('id', id)
        if (error) throw error
      } else {
        const { error } = await supabase.from('coupons').insert(rec)
        if (error) throw error
      }
      return NextResponse.json({ success: true })
    }

    if (action === 'delete_coupon') {
      const { error } = await supabase.from('coupons').delete().eq('id', payload.id)
      if (error) throw error
      return NextResponse.json({ success: true })
    }

    return NextResponse.json({ error: 'Geçersiz işlem' }, { status: 400 })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Sunucu hatası' }, { status: 500 })
  }
}