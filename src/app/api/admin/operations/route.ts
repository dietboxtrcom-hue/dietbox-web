// src/app/api/admin/operations/route.ts
import { NextResponse } from 'next/server'
import { addDays, format, getDay, isSaturday, isSunday, parseISO, subDays } from 'date-fns'
import { createAdminClient } from '@/lib/supabase/server'
import { getEffectiveDeliveryEndDate, getFreezeEligibility } from '@/lib/calendar-engine'
import { getAdminSessionFromRequest } from '@/lib/admin-auth'

function buildScheduleWithExclusions(
  startDateStr: string,
  totalPackageDays: number,
  scheduleType: string,
  excludedWeekdays: number[] = [],
  holidayDates: string[] = []
) {
  const holidaySet = new Set(holidayDates)
  const excludedSet = new Set(excludedWeekdays.map(Number))
  const deliveries: { delivery_date: string; package_quantity: number; delivery_note?: string }[] = []

  let remaining = Math.max(1, Number(totalPackageDays) || 1)
  let current = parseISO(startDateStr)
  let safety = 0

  if (isSunday(current) && scheduleType === 'every_day_sat_double' && remaining > 0) {
    const prevSatStr = format(subDays(current, 1), 'yyyy-MM-dd')
    if (!holidaySet.has(prevSatStr)) {
      deliveries.push({
        delivery_date: prevSatStr,
        package_quantity: 1,
        delivery_note: 'Sadece Pazar Menüsü (Pazar Başlangıç - Cmt Teslim)',
      })
      remaining -= 1
    }
    current = addDays(current, 1)
  }

  while (remaining > 0 && safety < 365) {
    safety++
    const dateStr = format(current, 'yyyy-MM-dd')
    const dow = getDay(current)

    if (holidaySet.has(dateStr) || isSunday(current) || excludedSet.has(dow)) {
      current = addDays(current, 1)
      continue
    }

    if (isSaturday(current)) {
      if (scheduleType === 'weekdays_only') {
        current = addDays(current, 1)
        continue
      }
      if (scheduleType === 'every_day_sat_double') {
        const qty = remaining >= 2 ? 2 : 1
        deliveries.push({ delivery_date: dateStr, package_quantity: qty })
        remaining -= qty
        current = addDays(current, 1)
        continue
      }
    }

    deliveries.push({ delivery_date: dateStr, package_quantity: 1 })
    remaining -= 1
    current = addDays(current, 1)
  }

  const estimatedEndDate =
    deliveries.length > 0
      ? getEffectiveDeliveryEndDate(deliveries[deliveries.length - 1], scheduleType)
      : startDateStr

  return { deliveries, estimatedEndDate }
}

function stripCalorieSuffixForCompare(title?: string | null): string {
  return String(title || '')
    .replace(/\s*-\s*diyetisyen\s+belirlesin/gi, '')
    .replace(/\s*-\s*\d{3,4}\s*(kcal|kalori)?/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLocaleLowerCase('tr-TR')
}

async function generateSequentialOrderNumber(supabase: ReturnType<typeof createAdminClient>) {
  let prefix = 'DB-'
  try {
    const { data: cfg } = await supabase
      .from('system_settings')
      .select('value')
      .eq('key', 'order_number_config')
      .single()
    if (cfg?.value?.prefix) prefix = String(cfg.value.prefix)
  } catch {
    // Varsayılan ön ek kullanılır
  }

  try {
    const { data: seqNum, error } = await supabase.rpc('next_dietbox_order_number')
    if (!error && seqNum) {
      return `${prefix}${seqNum}`
    }
  } catch {
    // Sequence henüz çalıştırılmadıysa fallback
  }

  return `${prefix}${Math.floor(100000 + Math.random() * 900000)}`
}

export async function POST(request: Request) {
  try {
    const body = await request.json()
    const { action, payload } = body
    const supabase = createAdminClient()

    // 1. TEK EKRANDAN WHATSAPP / MANUEL SİPARİŞ & ÜYE KAYDI
    if (action === 'create_manual_order') {
      const {
        customerName,
        customerPhone,
        customerEmail,
        cityName = 'İstanbul',
        districtName,
        neighborhoodId,
        neighborhoodName,
        fullAddress,
        packageId,
        packageTitle,
        durationDays,
        deliveryScheduleType = 'every_day_sat_double',
        excludedWeekdays = [],
        startDate,
        grandTotal = 0,
        balanceDue = 0,
        paymentMethod = 'eft',
        heightCm,
        weightKg,
        age,
        dietitianNote = '',
        orderNote = '',
        courierNote = '',
        specialOpsNote = '',
        invoiceType = 'individual',
        invoiceDetails = null,
        source = 'whatsapp',
      } = payload

      if (!customerName || !customerPhone || !startDate || !packageTitle) {
        return NextResponse.json(
          { error: 'Müşteri adı, telefon, paket ve başlangıç tarihi zorunludur.' },
          { status: 400 }
        )
      }

      const { data: blocks } = await supabase.from('calendar_blocks').select('blocked_date')
      const holidayDates = (blocks || []).map((b) => b.blocked_date)

      const { deliveries, estimatedEndDate } = buildScheduleWithExclusions(
        startDate,
        Number(durationDays),
        deliveryScheduleType,
        excludedWeekdays,
        holidayDates
      )

      const orderNumber = await generateSequentialOrderNumber(supabase)
      const safeTotal = Number(grandTotal) || 0
      const safeBalance = Number(balanceDue) || 0
      const safeInvoiceType = invoiceType === 'corporate' ? 'corporate' : 'individual'
      const safeInvoiceDetails =
        invoiceDetails &&
        typeof invoiceDetails === 'object' &&
        Object.keys(invoiceDetails).length > 0
          ? invoiceDetails
          : null

      const { data: createdOrder, error: ordErr } = await supabase
        .from('orders')
        .insert({
          order_number: orderNumber,
          customer_name: customerName.trim(),
          customer_phone: customerPhone.trim(),
          customer_email: (customerEmail || '').trim() || null,
          city_name: cityName,
          district_name: districtName || '',
          neighborhood_id: neighborhoodId ? Number(neighborhoodId) : null,
          neighborhood_name: neighborhoodName || '',
          full_address: (fullAddress || '').trim(),
          package_id: packageId || null,
          package_title: packageTitle,
          duration_days: Number(durationDays),
          delivery_schedule_type: deliveryScheduleType,
          start_date: startDate,
          estimated_end_date: estimatedEndDate,
          package_subtotal: safeTotal,
          logistics_fee_total: 0,
          addons_total: 0,
          grand_total: safeTotal,
          payment_method: paymentMethod,
          payment_status: safeBalance > 0 ? 'pending' : 'paid',
          status: 'active',
          height_cm: (() => {
            if (!heightCm) return null
            const n = Number(String(heightCm).trim().replace(',', '.').replace(/[^\d.]/g, ''))
            if (!Number.isFinite(n) || n <= 0) return null
            return n < 3 ? Math.round(n * 100) : Math.round(n)
          })(),
          weight_kg: (() => {
            if (!weightKg) return null
            const n = Number(String(weightKg).trim().replace(',', '.').replace(/[^\d.]/g, ''))
            return Number.isFinite(n) && n > 0 ? Math.round(n * 10) / 10 : null
          })(),
          age: (() => {
            if (!age) return null
            const n = Math.round(Number(String(age).trim().replace(/[^\d]/g, '')))
            return Number.isFinite(n) && n >= 1 && n <= 120 ? n : null
          })(),
          order_note: orderNote.trim() || null,
          courier_note: courierNote.trim() || null,
          dietitian_note: dietitianNote.trim(),
          special_ops_note: specialOpsNote.trim(),
          invoice_type: safeInvoiceType,
          invoice_details: safeInvoiceDetails,
          balance_due: safeBalance,
          excluded_weekdays: excludedWeekdays,
          changed_fields: {},
          temp_address_changes: {},
          temp_address_notes: {},
          source,
        })
        .select('*')
        .single()

      if (ordErr) {
        return NextResponse.json({ error: ordErr.message }, { status: 500 })
      }

      if (deliveries.length > 0) {
        const deliveryRows = deliveries.map((d) => ({
          order_id: createdOrder.id,
          delivery_date: d.delivery_date,
          package_quantity: d.package_quantity,
          status: 'scheduled',
          ...(d.delivery_note ? { delivery_note: d.delivery_note } : {}),
        }))
        const { error: delErr } = await supabase.from('order_deliveries').insert(deliveryRows)
        if (delErr) {
          return NextResponse.json({ error: delErr.message }, { status: 500 })
        }
      }

      return NextResponse.json({
        success: true,
        orderNumber,
        estimatedEndDate,
        totalDeliveryDays: deliveries.length,
      })
    }

    // 2. ÜYE TAKİP PANOSUNDAN & ETİKETTEN HIZLI GÜNCELLEME
    if (action === 'update_order_ops') {
      const {
        orderId,
        customer_name,
        customer_phone,
        customer_email,
        package_title,
        scheduled_package_title,
        package_effective_date,
        convert_days,
        cancel_scheduled_package,
        full_address,
        district_name,
        neighborhood_name,
        dietitian_note,
        order_note,
        courier_note,
        special_ops_note,
        invoice_type,
        invoice_details,
        grand_total,
        balance_due,
        status,
        payment_status,
        temp_address_date,
        temp_address_text,
        temp_address_note,
      } = payload

      if (!orderId) {
        return NextResponse.json({ error: 'Sipariş ID eksik.' }, { status: 400 })
      }

      const { data: existing } = await supabase
        .from('orders')
        .select(
          'customer_name, customer_phone, customer_email, order_note, package_title, previous_package_title, full_address, district_name, neighborhood_name, dietitian_note, changed_fields, temp_address_changes, temp_address_notes, delivery_schedule_type, excluded_weekdays'
        )
        .eq('id', orderId)
        .single()

      const todayStr = format(new Date(), 'yyyy-MM-dd')
      const nextChanged: Record<string, any> = { ...(existing?.changed_fields || {}) }
      const updateFields: Record<string, any> = {}

      if (customer_name !== undefined && String(customer_name).trim()) {
        updateFields.customer_name = String(customer_name).trim()
      }

      if (customer_phone !== undefined && String(customer_phone).trim()) {
        updateFields.customer_phone = String(customer_phone).trim()
      }

      if (customer_email !== undefined) {
        const cleanEmail = String(customer_email).trim().toLowerCase()
        updateFields.customer_email = cleanEmail || null
      }

      if (cancel_scheduled_package) {
        delete nextChanged.scheduled_package
        delete nextChanged.scheduled_packages
      }

      if (scheduled_package_title !== undefined && String(scheduled_package_title).trim()) {
        const nextTitle = String(scheduled_package_title).trim()
        const effDate = String(package_effective_date || todayStr).slice(0, 10)
        const prevTitle = String(existing?.package_title || '').trim()

        // Seçilen tarihten önce aktif sevkiyat varsa ileri tarihli planlı geçiş yap
        const { data: earlierDeliveries } = await supabase
          .from('order_deliveries')
          .select('delivery_date')
          .eq('order_id', orderId)
          .in('status', ['scheduled', 'preparing'])
          .gte('delivery_date', todayStr)
          .lt('delivery_date', effDate)
          .limit(1)

        if (earlierDeliveries && earlierDeliveries.length > 0) {
          const existingList: any[] = Array.isArray(nextChanged.scheduled_packages)
            ? [...nextChanged.scheduled_packages]
            : nextChanged.scheduled_package?.target_title
            ? [nextChanged.scheduled_package]
            : []

          const filtered = existingList.filter(
            (item) => String(item?.effective_date || '').slice(0, 10) !== effDate
          )
          filtered.push({
            target_title: nextTitle,
            effective_date: effDate,
            set_at: todayStr,
          })
          filtered.sort((a, b) =>
            String(a.effective_date || '').localeCompare(String(b.effective_date || ''))
          )

          nextChanged.scheduled_packages = filtered
          nextChanged.scheduled_package = filtered[filtered.length - 1]
        } else {
          updateFields.package_title = nextTitle
          delete nextChanged.scheduled_package
          delete nextChanged.scheduled_packages
          const isRealPackageChange =
            existing &&
            nextTitle !== prevTitle &&
            stripCalorieSuffixForCompare(nextTitle) !== stripCalorieSuffixForCompare(prevTitle)
          if (isRealPackageChange) {
            updateFields.previous_package_title = existing.package_title
            nextChanged.package = todayStr
            nextChanged.package_effective_date = effDate
          }
        }

        // Seçilen tarih itibariyle yeni gün sayısı girildiyse takvimi o tarihten itibaren yeniden oluştur
        const targetConvertDays = Math.round(Number(convert_days) || 0)
        if (targetConvertDays > 0) {
          const scheduleType = existing?.delivery_schedule_type || 'every_day_sat_double'
          const excludedDays = Array.isArray(existing?.excluded_weekdays)
            ? existing.excluded_weekdays.map(Number)
            : []

          const [{ data: existingFromEff }, { data: priorActive }, { data: blocks }, { data: frozenFromEff }] =
            await Promise.all([
              supabase
                .from('order_deliveries')
                .select('id, delivery_date, package_quantity')
                .eq('order_id', orderId)
                .eq('status', 'scheduled')
                .gte('delivery_date', effDate),
              supabase
                .from('order_deliveries')
                .select('package_quantity')
                .eq('order_id', orderId)
                .in('status', ['scheduled', 'preparing', 'delivered'])
                .lt('delivery_date', effDate),
              supabase
                .from('calendar_blocks')
                .select('blocked_date')
                .eq('block_type', 'holiday'),
              supabase
                .from('order_deliveries')
                .select('delivery_date')
                .eq('order_id', orderId)
                .in('status', ['frozen', 'holiday_shifted'])
                .gte('delivery_date', effDate),
            ])

          // Çoklu kişilik siparişlerde (örn. hafta içi 2 paket) kişi çarpanını koru
          const weekdayQtys = (existingFromEff || [])
            .filter((r) => !isSaturday(parseISO(r.delivery_date)))
            .map((r) => Math.max(1, Number(r.package_quantity || 1)))
          const dailyMultiplier = weekdayQtys.length > 0 ? Math.min(...weekdayQtys) : 1

          const holidayDates = Array.from(
            new Set([
              ...(blocks || []).map((b) => b.blocked_date),
              ...(frozenFromEff || []).map((f) => f.delivery_date),
            ])
          )

          const delIds = (existingFromEff || []).map((r) => r.id)
          if (delIds.length > 0) {
            await supabase.from('order_deliveries').delete().in('id', delIds)
          }

          const { deliveries: rebuilt, estimatedEndDate: newEndDate } =
            buildScheduleWithExclusions(
              effDate,
              targetConvertDays,
              scheduleType,
              excludedDays,
              holidayDates
            )

          if (rebuilt.length > 0) {
            const { error: insErr } = await supabase.from('order_deliveries').insert(
              rebuilt.map((d) => ({
                order_id: orderId,
                delivery_date: d.delivery_date,
                package_quantity: d.package_quantity * dailyMultiplier,
                status: 'scheduled',
                ...(d.delivery_note ? { delivery_note: d.delivery_note } : {}),
              }))
            )
            if (insErr) {
              return NextResponse.json({ error: insErr.message }, { status: 500 })
            }
          }

          const priorDaysTotal = (priorActive || []).reduce(
            (sum, r) => sum + Math.max(1, Number(r.package_quantity || 1)),
            0
          )
          const priorPersonDays = Math.round(priorDaysTotal / dailyMultiplier)

          updateFields.duration_days = priorPersonDays + targetConvertDays
          updateFields.estimated_end_date = newEndDate
        }
      } else if (package_title !== undefined) {
        const val = String(package_title).trim()
        updateFields.package_title = val
        const prevTitle = String(existing?.package_title || '').trim()
        const isRealPackageChange =
          existing &&
          val &&
          val !== prevTitle &&
          stripCalorieSuffixForCompare(val) !== stripCalorieSuffixForCompare(prevTitle)

        if (isRealPackageChange) {
          updateFields.previous_package_title = existing.package_title
          nextChanged.package = todayStr
          if (package_effective_date) {
            nextChanged.package_effective_date = String(package_effective_date).slice(0, 10)
          }
          delete nextChanged.scheduled_package
        }
      }

      if (dietitian_note !== undefined) {
        const val = String(dietitian_note).trim()
        updateFields.dietitian_note = val
        const prevNote = String(existing?.dietitian_note || '').trim()
        const prevTitle = String(existing?.package_title || '')
        const wasPendingDietitian =
          (!prevNote && /diyetisyen\s+belirlesin/i.test(prevTitle)) ||
          /diyetisyen\s+belirlesin/i.test(prevNote)

        if (existing && val !== prevNote && !wasPendingDietitian) {
          nextChanged.calorie = todayStr
        }

        const currentTitle = String(updateFields.package_title ?? existing?.package_title ?? '')
        if (val && /diyetisyen\s+belirlesin/i.test(currentTitle)) {
          updateFields.package_title = currentTitle.replace(/diyetisyen\s+belirlesin/gi, val)
        }
      }

      let addressChanged = false
      if (full_address !== undefined) {
        const val = String(full_address).trim()
        updateFields.full_address = val
        if (existing && val !== String(existing.full_address || '').trim()) addressChanged = true
      }
      if (district_name !== undefined) {
        const val = String(district_name).trim()
        updateFields.district_name = val
        if (existing && val !== String(existing.district_name || '').trim()) addressChanged = true
      }
      if (neighborhood_name !== undefined) {
        const val = String(neighborhood_name).trim()
        updateFields.neighborhood_name = val
        if (existing && val !== String(existing.neighborhood_name || '').trim()) addressChanged = true
      }
      if (addressChanged) {
        nextChanged.address = todayStr
      }

      if (temp_address_date) {
        const nextTemp = { ...(existing?.temp_address_changes || {}) }
        const nextTempNotes = { ...(existing?.temp_address_notes || {}) }

        if (temp_address_text !== undefined) {
          const cleanAddr = String(temp_address_text).trim()
          if (cleanAddr) {
            nextTemp[temp_address_date] = cleanAddr
            nextChanged.address = todayStr
          } else {
            delete nextTemp[temp_address_date]
            delete nextTempNotes[temp_address_date]
          }
        }

        if (temp_address_note !== undefined) {
          const cleanNote = String(temp_address_note).trim()
          if (cleanNote && nextTemp[temp_address_date]) {
            nextTempNotes[temp_address_date] = cleanNote
          } else if (!cleanNote) {
            delete nextTempNotes[temp_address_date]
          }
        }

        updateFields.temp_address_changes = nextTemp
        updateFields.temp_address_notes = nextTempNotes
      }

      if (order_note !== undefined) {
        const cleanOrderNote = String(order_note).trim()
        updateFields.order_note = cleanOrderNote || null

        // Admin mutfak notunu sildiyse ve üye profilindeki alerji alanı aynı metinse onu da temizle
        const prevOrderNote = String(existing?.order_note || '').trim()
        if (!cleanOrderNote && prevOrderNote) {
          const em = String(existing?.customer_email || '').trim().toLowerCase()
          const ph10 = String(existing?.customer_phone || '').replace(/\D/g, '').slice(-10)
          const profFilters: string[] = []
          if (em) profFilters.push(`email.ilike.${em}`)
          if (ph10.length >= 7) profFilters.push(`phone.ilike.%${ph10}%`)
          if (profFilters.length > 0) {
            const { data: matchedProfs } = await supabase
              .from('profiles')
              .select('id, allergies')
              .or(profFilters.join(','))
            for (const mp of matchedProfs || []) {
              if (String(mp.allergies || '').trim() === prevOrderNote) {
                await supabase.from('profiles').update({ allergies: null }).eq('id', mp.id)
              }
            }
          }
        }
      }
      if (courier_note !== undefined) updateFields.courier_note = String(courier_note).trim()
      if (special_ops_note !== undefined)
        updateFields.special_ops_note = String(special_ops_note).trim()
      if (invoice_type !== undefined) {
        updateFields.invoice_type = invoice_type === 'corporate' ? 'corporate' : 'individual'
      }
      if (invoice_details !== undefined) {
        updateFields.invoice_details =
          invoice_details &&
          typeof invoice_details === 'object' &&
          Object.keys(invoice_details).length > 0
            ? invoice_details
            : null
      }

      if (grand_total !== undefined) {
        const gt = Number(grand_total)
        if (!Number.isNaN(gt) && gt >= 0) {
          updateFields.grand_total = gt
          updateFields.package_subtotal = gt
        }
      }

      if (balance_due !== undefined) {
        const bal = Number(balance_due) || 0
        updateFields.balance_due = bal
        if (bal === 0 && payment_status === undefined) {
          updateFields.payment_status = 'paid'
        }
      }
      if (status !== undefined) updateFields.status = status
      if (payment_status !== undefined) updateFields.payment_status = payment_status

      updateFields.changed_fields = nextChanged

      const { data: updatedRow, error } = await supabase
        .from('orders')
        .update(updateFields)
        .eq('id', orderId)
        .select('*')
        .single()

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 })
      }

      if (status === 'active' || payment_status === 'paid') {
        await supabase
          .from('order_deliveries')
          .update({ status: 'scheduled' })
          .eq('order_id', orderId)
          .eq('status', 'pending_payment')
      }

      if (
        status === 'cancelled' ||
        payment_status === 'failed' ||
        payment_status === 'refunded'
      ) {
        await supabase
          .from('order_deliveries')
          .update({ status: 'cancelled' })
          .eq('order_id', orderId)
          .in('status', ['scheduled', 'preparing', 'pending_payment'])
      }

      return NextResponse.json({ success: true, changed_fields: nextChanged, order: updatedRow })
    }

    // 2.5 SİPARİŞ ARŞİVLE / ARŞİVDEN ÇIKAR (GERİ ALINABİLİR)
    if (action === 'toggle_archive_order') {
      const { orderId, isArchived } = payload
      if (!orderId) {
        return NextResponse.json({ error: 'Sipariş ID eksik.' }, { status: 400 })
      }
      const { error } = await supabase
        .from('orders')
        .update({ is_archived: Boolean(isArchived) })
        .eq('id', orderId)

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 })
      }
      return NextResponse.json({ success: true, is_archived: Boolean(isArchived) })
    }

    // 3. SİPARİŞ NOTLARINI GETİR & EKLE
    if (action === 'get_order_notes') {
      const { orderId } = payload
      const { data, error } = await supabase
        .from('order_notes')
        .select('*')
        .eq('order_id', orderId)
        .order('created_at', { ascending: false })
      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
      return NextResponse.json({ notes: data || [] })
    }

    if (action === 'add_order_note') {
      const { orderId, noteType = 'internal', content, createdBy = 'Admin' } = payload
      if (!orderId || !String(content || '').trim()) {
        return NextResponse.json({ error: 'Sipariş ID ve not içeriği zorunludur.' }, { status: 400 })
      }

      const { data: inserted, error } = await supabase
        .from('order_notes')
        .insert({
          order_id: orderId,
          note_type: noteType,
          content: String(content).trim(),
          created_by: createdBy,
        })
        .select('*')
        .single()

      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
      return NextResponse.json({ success: true, note: inserted })
    }

    // 3.5 MÜŞTERİ KARTI (CRM) MESAJLARI & NOTLARI
    if (action === 'get_customer_messages') {
      const email = String(payload?.customerEmail || '').trim().toLowerCase()
      const cleanPhone = String(payload?.customerPhone || '').replace(/\D/g, '').slice(-10)

      const filters: string[] = []
      if (email) filters.push(`customer_email.ilike.${email}`)
      if (cleanPhone.length >= 7) filters.push(`customer_phone.ilike.%${cleanPhone}%`)

      if (filters.length === 0) {
        return NextResponse.json({ messages: [] })
      }

      const { data, error } = await supabase
        .from('customer_messages')
        .select('*')
        .or(filters.join(','))
        .order('created_at', { ascending: false })

      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
      return NextResponse.json({ messages: data || [] })
    }

    if (action === 'add_customer_message') {
      const {
        customerEmail,
        customerPhone,
        customerName,
        noteType = 'customer',
        content,
        createdBy = 'DietBox',
      } = payload

      if (!String(content || '').trim()) {
        return NextResponse.json({ error: 'Mesaj içeriği zorunludur.' }, { status: 400 })
      }

      const { data: inserted, error } = await supabase
        .from('customer_messages')
        .insert({
          customer_email: String(customerEmail || '').trim().toLowerCase() || null,
          customer_phone: String(customerPhone || '').trim() || null,
          customer_name: String(customerName || '').trim() || null,
          note_type: noteType,
          content: String(content).trim(),
          created_by: createdBy,
        })
        .select('*')
        .single()

      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
      return NextResponse.json({ success: true, message: inserted })
    }

    if (action === 'delete_customer_message') {
      const { messageId } = payload
      if (!messageId) {
        return NextResponse.json({ error: 'Mesaj ID zorunludur.' }, { status: 400 })
      }
      const { error } = await supabase.from('customer_messages').delete().eq('id', messageId)
      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
      return NextResponse.json({ success: true })
    }

    // 4. EK ÜRÜNLER (ADD-ONS) YÖNETİMİ
    if (action === 'save_addon_product') {
      const { id, title, description, price, is_active = true, target_package_ids = [] } = payload
      if (!title || price === undefined) {
        return NextResponse.json({ error: 'Ürün adı ve fiyat zorunludur.' }, { status: 400 })
      }
      const row = {
        title: String(title).trim(),
        description: String(description || '').trim(),
        price: Number(price) || 0,
        is_active: Boolean(is_active),
        target_package_ids: Array.isArray(target_package_ids)
          ? target_package_ids.map((x: any) => String(x))
          : [],
      }
      const { error } = id
        ? await supabase.from('addon_products').update(row).eq('id', id)
        : await supabase.from('addon_products').insert(row)

      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
      return NextResponse.json({ success: true })
    }

    if (action === 'delete_addon_product') {
      const { id } = payload
      const { error } = await supabase.from('addon_products').delete().eq('id', id)
      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
      return NextResponse.json({ success: true })
    }

    // 5. KALICI DONDURAN ÜYEYİ YENİ TARİHTEN GERİ BAŞLAT (Sadece Admin)
    if (action === 'resume_frozen_order') {
      const adminSession = await getAdminSessionFromRequest(request)
      if (!adminSession) {
        return NextResponse.json({ error: 'Yetkisiz erişim.' }, { status: 401 })
      }

      const {
        orderId,
        startDate,
        remainingDays,
        deliveryScheduleType,
      } = payload as {
        orderId: string
        startDate: string
        remainingDays: number
        deliveryScheduleType?: string
      }

      const daysNum = Math.max(1, Number(remainingDays) || 0)
      if (!orderId || !startDate || daysNum < 1) {
        return NextResponse.json(
          { error: 'Sipariş ID, yeni başlangıç tarihi ve kalan gün sayısı zorunludur.' },
          { status: 400 }
        )
      }

      const { data: order, error: ordFetchErr } = await supabase
        .from('orders')
        .select('*')
        .eq('id', orderId)
        .single()

      if (ordFetchErr || !order) {
        return NextResponse.json({ error: 'Sipariş bulunamadı.' }, { status: 404 })
      }

      const scheduleType =
        deliveryScheduleType || order.delivery_schedule_type || 'every_day_sat_double'
      const excludedDays = Array.isArray(order.excluded_weekdays)
        ? order.excluded_weekdays.map(Number)
        : []

      const { data: blocks } = await supabase
        .from('calendar_blocks')
        .select('blocked_date')
        .eq('block_type', 'holiday')
      const holidayDates = (blocks || []).map((b) => b.blocked_date)

      // Aynı tarihten itibaren daha önce bırakılmış eski frozen/scheduled satır varsa çakışmasın
      await supabase
        .from('order_deliveries')
        .delete()
        .eq('order_id', orderId)
        .in('status', ['frozen', 'scheduled'])
        .gte('delivery_date', startDate)

      const { deliveries: newDeliveries, estimatedEndDate } = buildScheduleWithExclusions(
        startDate,
        daysNum,
        scheduleType,
        excludedDays,
        holidayDates
      )

      if (newDeliveries.length > 0) {
        const { error: insErr } = await supabase.from('order_deliveries').insert(
          newDeliveries.map((d) => ({
            order_id: orderId,
            delivery_date: d.delivery_date,
            package_quantity: d.package_quantity,
            status: 'scheduled',
            ...(d.delivery_note ? { delivery_note: d.delivery_note } : {}),
          }))
        )
        if (insErr) {
          return NextResponse.json({ error: insErr.message }, { status: 500 })
        }
      }

      const { error: updErr } = await supabase
        .from('orders')
        .update({
          status: 'active',
          delivery_schedule_type: scheduleType,
          estimated_end_date: estimatedEndDate,
        })
        .eq('id', orderId)

      if (updErr) {
        return NextResponse.json({ error: updErr.message }, { status: 500 })
      }

      return NextResponse.json({
        success: true,
        estimatedEndDate,
        totalDeliveryDays: newDeliveries.length,
      })
    }

    // 6. TESLİMAT PLANINI DEĞİŞTİR (Hafta Sonu Hariç <-> Dahil / Pazar Hariç)
    if (action === 'change_delivery_schedule') {
      const { orderId, newScheduleType } = payload as {
        orderId: string
        newScheduleType: 'every_day_sat_double' | 'except_sunday' | 'weekdays_only'
      }

      if (
        !orderId ||
        !['every_day_sat_double', 'except_sunday', 'weekdays_only'].includes(newScheduleType)
      ) {
        return NextResponse.json(
          { error: 'Geçerli bir sipariş ve teslimat planı seçin.' },
          { status: 400 }
        )
      }

      const adminSession = await getAdminSessionFromRequest(request)
      const isAdmin = Boolean(adminSession)

      const { data: order, error: ordErr } = await supabase
        .from('orders')
        .select('*')
        .eq('id', orderId)
        .single()

      if (ordErr || !order) {
        return NextResponse.json({ error: 'Sipariş bulunamadı.' }, { status: 404 })
      }

      const todayStr = format(new Date(), 'yyyy-MM-dd')
      const { data: futureScheduled, error: delFetchErr } = await supabase
        .from('order_deliveries')
        .select('*')
        .eq('order_id', orderId)
        .eq('status', 'scheduled')
        .gte('delivery_date', todayStr)
        .order('delivery_date', { ascending: true })

      if (delFetchErr) {
        return NextResponse.json({ error: delFetchErr.message }, { status: 500 })
      }

      // Admin için bugünden itibaren tüm scheduled günler; üye için sadece 12:00 kuralı açık günler
      const movableRows = (futureScheduled || []).filter((d) => {
        if (isAdmin) return true
        return d.delivery_date > todayStr && getFreezeEligibility(d.delivery_date, new Date()).canFreeze
      })

      if (movableRows.length === 0) {
        return NextResponse.json(
          { error: 'Plan değişikliği yapılabilecek açık gelecek teslimat günü bulunamadı.' },
          { status: 400 }
        )
      }

      // Çoklu kişilik siparişlerde (örn. hafta içi 2 paket) kişi başı çarpanı koru
      const weekdayQtys = movableRows
        .filter((r) => !isSaturday(parseISO(r.delivery_date)))
        .map((r) => Math.max(1, Number(r.package_quantity || 1)))
      const dailyMultiplier = weekdayQtys.length > 0 ? Math.min(...weekdayQtys) : 1

      const totalPackages = movableRows.reduce(
        (sum, r) => sum + Math.max(1, Number(r.package_quantity || 1)),
        0
      )
      const totalDaysToRebuild = Math.max(1, Math.round(totalPackages / dailyMultiplier))

      // Yeni planın başlayacağı en erken tarih: dokunulmayan son günün ertesi (veya ilk taşınabilir gün)
      const firstMovableDate = movableRows[0].delivery_date
      const lockedFuture = (futureScheduled || []).filter(
        (r) => !movableRows.some((m) => m.id === r.id)
      )
      const lastLockedDate =
        lockedFuture.length > 0 ? lockedFuture[lockedFuture.length - 1].delivery_date : null

      let rebuildStartDate = firstMovableDate
      if (lastLockedDate && lastLockedDate >= rebuildStartDate) {
        rebuildStartDate = format(addDays(parseISO(lastLockedDate), 1), 'yyyy-MM-dd')
      } else if (newScheduleType !== 'weekdays_only') {
        // Hafta sonu dahil/Pazar hariç yapıldığında, ilk taşınabilir gün Pazartesi ise
        // aradaki Cumartesi (eğer yarından sonrası / uygunsa) açıksa oradan başlasın
        const firstObj = parseISO(firstMovableDate)
        if (firstObj.getDay() === 1) {
          const prevSatStr = format(subDays(firstObj, 2), 'yyyy-MM-dd')
          const satAllowed = isAdmin
            ? prevSatStr >= todayStr
            : prevSatStr > todayStr && getFreezeEligibility(prevSatStr, new Date()).canFreeze
          if (satAllowed && (!lastLockedDate || prevSatStr > lastLockedDate)) {
            rebuildStartDate = prevSatStr
          }
        }
      }

      const { data: blocks } = await supabase
        .from('calendar_blocks')
        .select('blocked_date')
        .eq('block_type', 'holiday')
      const holidayDates = (blocks || []).map((b) => b.blocked_date)
      const excludedDays = Array.isArray(order.excluded_weekdays)
        ? order.excluded_weekdays.map(Number)
        : []

      const { deliveries: rebuilt, estimatedEndDate } = buildScheduleWithExclusions(
        rebuildStartDate,
        totalDaysToRebuild,
        newScheduleType,
        excludedDays,
        holidayDates
      )

      const movableIds = movableRows.map((r) => r.id)
      const { error: delErr } = await supabase
        .from('order_deliveries')
        .delete()
        .in('id', movableIds)
      if (delErr) {
        return NextResponse.json({ error: delErr.message }, { status: 500 })
      }

      if (rebuilt.length > 0) {
        const { error: insErr } = await supabase.from('order_deliveries').insert(
          rebuilt.map((d) => ({
            order_id: orderId,
            delivery_date: d.delivery_date,
            package_quantity: d.package_quantity * dailyMultiplier,
            status: 'scheduled',
            ...(d.delivery_note ? { delivery_note: d.delivery_note } : {}),
          }))
        )
        if (insErr) {
          return NextResponse.json({ error: insErr.message }, { status: 500 })
        }
      }

      const { error: ordUpdErr } = await supabase
        .from('orders')
        .update({
          delivery_schedule_type: newScheduleType,
          estimated_end_date: estimatedEndDate,
        })
        .eq('id', orderId)

      if (ordUpdErr) {
        return NextResponse.json({ error: ordUpdErr.message }, { status: 500 })
      }

      return NextResponse.json({
        success: true,
        newScheduleType,
        estimatedEndDate,
        rebuiltCount: rebuilt.length,
      })
    }

    // 7. SİPARİŞ GÜN SAYISINI ARTIR / AZALT (Örn: 6 Gün -> 5 Gün)
    if (action === 'adjust_order_days') {
      const adminSession = await getAdminSessionFromRequest(request)
      if (!adminSession) {
        return NextResponse.json({ error: 'Yetkisiz erişim.' }, { status: 401 })
      }

      const { orderId, newDurationDays } = payload as {
        orderId: string
        newDurationDays: number
      }

      const targetDays = Math.max(1, Math.round(Number(newDurationDays) || 0))
      if (!orderId || targetDays < 1) {
        return NextResponse.json(
          { error: 'Geçerli bir sipariş ve gün sayısı girin.' },
          { status: 400 }
        )
      }

      const { data: order, error: ordErr } = await supabase
        .from('orders')
        .select('*')
        .eq('id', orderId)
        .single()

      if (ordErr || !order) {
        return NextResponse.json({ error: 'Sipariş bulunamadı.' }, { status: 404 })
      }

      const { data: activeRows, error: delErr } = await supabase
        .from('order_deliveries')
        .select('*')
        .eq('order_id', orderId)
        .in('status', ['scheduled', 'preparing', 'delivered'])
        .order('delivery_date', { ascending: true })

      if (delErr) {
        return NextResponse.json({ error: delErr.message }, { status: 500 })
      }

      const rows = activeRows || []
      const currentTotalQty = rows.reduce(
        (sum, r) => sum + Math.max(1, Number(r.package_quantity || 1)),
        0
      )

      const diff = targetDays - currentTotalQty

      if (diff < 0) {
        // Sondaki scheduled satırlardan fazlalığı düş
        let toRemove = Math.abs(diff)
        const scheduledDesc = [...rows]
          .filter((r) => r.status === 'scheduled')
          .sort((a, b) => String(b.delivery_date).localeCompare(String(a.delivery_date)))

        const removableTotal = scheduledDesc.reduce(
          (sum, r) => sum + Math.max(1, Number(r.package_quantity || 1)),
          0
        )

        if (removableTotal < toRemove) {
          return NextResponse.json(
            {
              error: `Teslim edilmiş günler düşülemez. En fazla ${removableTotal} bekleyen gün azaltılabilir.`,
            },
            { status: 400 }
          )
        }

        for (const row of scheduledDesc) {
          if (toRemove <= 0) break
          const rowQty = Math.max(1, Number(row.package_quantity || 1))
          if (rowQty > toRemove) {
            await supabase
              .from('order_deliveries')
              .update({ package_quantity: rowQty - toRemove })
              .eq('id', row.id)
            toRemove = 0
          } else {
            await supabase.from('order_deliveries').delete().eq('id', row.id)
            toRemove -= rowQty
          }
        }
      } else if (diff > 0) {
        // Sona yeni günler ekle
        const scheduleType = order.delivery_schedule_type || 'every_day_sat_double'
        const excludedDays = Array.isArray(order.excluded_weekdays)
          ? order.excluded_weekdays.map(Number)
          : []

        const { data: blocks } = await supabase
          .from('calendar_blocks')
          .select('blocked_date')
          .eq('block_type', 'holiday')

        const { data: frozenRows } = await supabase
          .from('order_deliveries')
          .select('delivery_date')
          .eq('order_id', orderId)
          .in('status', ['frozen', 'holiday_shifted'])

        const holidayDates = Array.from(
          new Set([
            ...(blocks || []).map((b) => b.blocked_date),
            ...(frozenRows || []).map((f) => f.delivery_date),
          ])
        )

        let remainingToAdd = diff
        const lastActive = rows[rows.length - 1]
        let cursorDate =
          lastActive?.delivery_date || order.estimated_end_date || format(new Date(), 'yyyy-MM-dd')

        // Son aktif satır 1 paketlik Cumartesi ise önce 2'ye tamamla
        if (
          lastActive &&
          lastActive.status === 'scheduled' &&
          scheduleType === 'every_day_sat_double' &&
          isSaturday(parseISO(lastActive.delivery_date)) &&
          Number(lastActive.package_quantity || 1) === 1 &&
          !lastActive.delivery_note
        ) {
          await supabase
            .from('order_deliveries')
            .update({ package_quantity: 2 })
            .eq('id', lastActive.id)
          remainingToAdd -= 1
        }

        if (remainingToAdd > 0) {
          const startFrom = format(addDays(parseISO(cursorDate), 1), 'yyyy-MM-dd')
          const { deliveries: extraDeliveries } = buildScheduleWithExclusions(
            startFrom,
            remainingToAdd,
            scheduleType,
            excludedDays,
            holidayDates
          )

          if (extraDeliveries.length > 0) {
            const { error: insErr } = await supabase.from('order_deliveries').insert(
              extraDeliveries.map((d) => ({
                order_id: orderId,
                delivery_date: d.delivery_date,
                package_quantity: d.package_quantity,
                status: 'scheduled',
                ...(d.delivery_note ? { delivery_note: d.delivery_note } : {}),
              }))
            )
            if (insErr) {
              return NextResponse.json({ error: insErr.message }, { status: 500 })
            }
          }
        }
      }

      // Güncel bitiş tarihini bul ve orders tablosunu güncelle
      const { data: finalRows } = await supabase
        .from('order_deliveries')
        .select('delivery_date, package_quantity, delivery_note')
        .eq('order_id', orderId)
        .in('status', ['scheduled', 'preparing', 'delivered'])
        .order('delivery_date', { ascending: false })
        .limit(1)

      const newEndDate =
        getEffectiveDeliveryEndDate(finalRows?.[0], order.delivery_schedule_type) ||
        order.estimated_end_date

      const { error: updErr } = await supabase
        .from('orders')
        .update({
          duration_days: targetDays,
          estimated_end_date: newEndDate,
        })
        .eq('id', orderId)

      if (updErr) {
        return NextResponse.json({ error: updErr.message }, { status: 500 })
      }

      return NextResponse.json({
        success: true,
        durationDays: targetDays,
        estimatedEndDate: newEndDate,
      })
    }

    // 8. ÜYE PROFİLİNDEN GÜNCELLENEN ALERJEN / KURYE NOTUNU AKTİF SİPARİŞLERE YANSIT
    if (action === 'sync_profile_notes_to_orders') {
      const email = String(payload?.email || '').trim().toLowerCase()
      const phoneDigits = String(payload?.phone || '').replace(/\D/g, '').slice(-10)
      const allergies = String(payload?.allergies || '').trim()
      const courierNote = String(payload?.courierNote || '').trim()

      if (!email && phoneDigits.length < 7) {
        return NextResponse.json({ success: true, updatedCount: 0 })
      }

      const filters: string[] = []
      if (email) filters.push(`customer_email.ilike.${email}`)
      if (phoneDigits.length >= 7) filters.push(`customer_phone.ilike.%${phoneDigits}%`)

      const todayStr = format(new Date(), 'yyyy-MM-dd')
      const { data: activeOrders, error: fetchErr } = await supabase
        .from('orders')
        .select('id, order_note, courier_note')
        .in('status', ['active', 'pending_payment', 'preparing'])
        .gte('estimated_end_date', todayStr)
        .or(filters.join(','))

      if (fetchErr) {
        return NextResponse.json({ error: fetchErr.message }, { status: 500 })
      }

      let updatedCount = 0
      for (const ord of activeOrders || []) {
        const patch: Record<string, any> = {}

        if (allergies) {
          const existingNote = String(ord.order_note || '').trim()
          if (existingNote !== allergies) {
            patch.order_note = allergies
          }
        }

        if (courierNote) {
          const existingCourier = String(ord.courier_note || '').trim()
          if (existingCourier !== courierNote) {
            patch.courier_note = courierNote
          }
        }

        if (Object.keys(patch).length > 0) {
          await supabase.from('orders').update(patch).eq('id', ord.id)
          updatedCount++
        }
      }

      return NextResponse.json({ success: true, updatedCount })
    }

    return NextResponse.json({ error: 'Geçersiz işlem' }, { status: 400 })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Sunucu hatası' }, { status: 500 })
  }
}