// src/app/api/admin/operations/route.ts
import { NextResponse } from 'next/server'
import { addDays, format, getDay, isSaturday, isSunday, parseISO, subDays } from 'date-fns'
import { createAdminClient } from '@/lib/supabase/server'

function buildScheduleWithExclusions(
  startDateStr: string,
  totalPackageDays: number,
  scheduleType: string,
  excludedWeekdays: number[] = [],
  holidayDates: string[] = []
) {
  const holidaySet = new Set(holidayDates)
  const excludedSet = new Set(excludedWeekdays.map(Number))
  const deliveries: { delivery_date: string; package_quantity: number }[] = []

  let remaining = Math.max(1, Number(totalPackageDays) || 1)
  let current = parseISO(startDateStr)
  let safety = 0

  if (isSunday(current) && scheduleType === 'every_day_sat_double' && remaining > 0) {
    const prevSatStr = format(subDays(current, 1), 'yyyy-MM-dd')
    if (!holidaySet.has(prevSatStr)) {
      deliveries.push({ delivery_date: prevSatStr, package_quantity: 1 })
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
    deliveries.length > 0 ? deliveries[deliveries.length - 1].delivery_date : startDateStr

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
          height_cm: heightCm ? Number(heightCm) : null,
          weight_kg: weightKg ? Number(weightKg) : null,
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
        package_title,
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
          'customer_name, customer_phone, package_title, previous_package_title, full_address, district_name, neighborhood_name, dietitian_note, changed_fields, temp_address_changes, temp_address_notes'
        )
        .eq('id', orderId)
        .single()

      const todayStr = format(new Date(), 'yyyy-MM-dd')
      const nextChanged: Record<string, string> = { ...(existing?.changed_fields || {}) }
      const updateFields: Record<string, any> = {}

      if (customer_name !== undefined && String(customer_name).trim()) {
        updateFields.customer_name = String(customer_name).trim()
      }

      if (customer_phone !== undefined && String(customer_phone).trim()) {
        updateFields.customer_phone = String(customer_phone).trim()
      }

      if (package_title !== undefined) {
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

      if (order_note !== undefined) updateFields.order_note = String(order_note).trim()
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

    return NextResponse.json({ error: 'Geçersiz işlem' }, { status: 400 })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Sunucu hatası' }, { status: 500 })
  }
}