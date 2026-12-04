// src/app/api/account/update-address/route.ts
import { NextResponse } from 'next/server'
import { format, isSaturday, parseISO } from 'date-fns'
import { createAdminClient } from '@/lib/supabase/server'
import { getAddressChangeEligibility, getIstanbulNow } from '@/lib/calendar-engine'

export async function POST(request: Request) {
  try {
    const body = await request.json()
    const {
      orderId,
      districtName,
      neighborhoodId,
      neighborhoodName,
      fullAddress,
      courierNote,
      changeMode = 'permanent', // 'permanent' | 'single_day' | 'weekends_only'
      targetDate,
    } = body

    if (!orderId || !districtName || !neighborhoodName || !String(fullAddress || '').trim()) {
      return NextResponse.json(
        { error: 'İlçe, mahalle ve açık adres alanları zorunludur.' },
        { status: 400 }
      )
    }

    const supabase = createAdminClient()

    const { data: order, error: ordErr } = await supabase
      .from('orders')
      .select(
        'id, status, changed_fields, temp_address_changes, order_deliveries(id, delivery_date, status)'
      )
      .eq('id', orderId)
      .single()

    if (ordErr || !order) {
      return NextResponse.json({ error: 'Sipariş bulunamadı.' }, { status: 404 })
    }

    const { istanbulDayStart } = getIstanbulNow()
    const todayStr = format(istanbulDayStart, 'yyyy-MM-dd')

    const upcomingDeliveries = (order.order_deliveries || [])
      .filter((d: any) => d.status === 'scheduled' && d.delivery_date > todayStr)
      .sort((a: any, b: any) => a.delivery_date.localeCompare(b.delivery_date))

    if (upcomingDeliveries.length === 0) {
      return NextResponse.json(
        { error: 'Bu siparişte gelecek tarihli planlanmış teslimat bulunmuyor.' },
        { status: 400 }
      )
    }

    const nextChanged = {
      ...(order.changed_fields || {}),
      address: todayStr,
    }

    const courierUpdate =
      courierNote !== undefined ? { courier_note: String(courierNote).trim() || null } : {}

    const formattedTempAddress = `${String(districtName).trim()} / ${String(
      neighborhoodName
    ).trim()} — ${String(fullAddress).trim()}`

    // 1) SADECE HAFTA SONLARI (TÜM GELECEK CUMARTESİ TESLİMATLARI)
    if (changeMode === 'weekends_only') {
      const eligibleSaturdays = upcomingDeliveries.filter(
        (d: any) =>
          isSaturday(parseISO(d.delivery_date)) &&
          getAddressChangeEligibility(d.delivery_date).canChange
      )

      if (eligibleSaturdays.length === 0) {
        return NextResponse.json(
          {
            error:
              'Bu siparişte adres değişikliği süresine uygun gelecek Cumartesi teslimatı bulunmuyor.',
          },
          { status: 400 }
        )
      }

      const nextTemp = { ...(order.temp_address_changes || {}) }
      for (const sat of eligibleSaturdays) {
        nextTemp[sat.delivery_date] = formattedTempAddress
      }

      const { error: updErr } = await supabase
        .from('orders')
        .update({
          temp_address_changes: nextTemp,
          changed_fields: nextChanged,
          ...courierUpdate,
        })
        .eq('id', orderId)

      if (updErr) {
        return NextResponse.json({ error: updErr.message }, { status: 500 })
      }

      return NextResponse.json({
        success: true,
        changeMode: 'weekends_only',
        updatedCount: eligibleSaturdays.length,
        nextDeliveryDate: eligibleSaturdays[0].delivery_date,
      })
    }

    // 2) 1 GÜNLÜK GEÇİCİ ADRES DEĞİŞİKLİĞİ
    if (changeMode === 'single_day') {
      if (!targetDate) {
        return NextResponse.json(
          { error: '1 günlük adres değişikliği için teslimat tarihi seçmelisiniz.' },
          { status: 400 }
        )
      }

      const matchedDelivery = upcomingDeliveries.find((d: any) => d.delivery_date === targetDate)
      if (!matchedDelivery) {
        return NextResponse.json(
          { error: 'Seçilen tarih bu siparişin aktif gelecek teslimat günleri arasında değil.' },
          { status: 400 }
        )
      }

      const eligibility = getAddressChangeEligibility(targetDate)
      if (!eligibility.canChange) {
        return NextResponse.json({ error: eligibility.reason }, { status: 400 })
      }

      const nextTemp = {
        ...(order.temp_address_changes || {}),
        [targetDate]: formattedTempAddress,
      }

      const { error: updErr } = await supabase
        .from('orders')
        .update({
          temp_address_changes: nextTemp,
          changed_fields: nextChanged,
          ...courierUpdate,
        })
        .eq('id', orderId)

      if (updErr) {
        return NextResponse.json({ error: updErr.message }, { status: 500 })
      }

      return NextResponse.json({
        success: true,
        changeMode: 'single_day',
        nextDeliveryDate: targetDate,
      })
    }

    // 3) KALICI ADRES DEĞİŞİKLİĞİ (KALAN TÜM GÜNLER)
    const nextDeliveryDate = upcomingDeliveries[0].delivery_date
    const eligibility = getAddressChangeEligibility(nextDeliveryDate)

    if (!eligibility.canChange) {
      return NextResponse.json({ error: eligibility.reason }, { status: 400 })
    }

    const { error: updErr } = await supabase
      .from('orders')
      .update({
        district_name: String(districtName).trim(),
        neighborhood_id: neighborhoodId ? Number(neighborhoodId) : null,
        neighborhood_name: String(neighborhoodName).trim(),
        full_address: String(fullAddress).trim(),
        changed_fields: nextChanged,
        ...courierUpdate,
      })
      .eq('id', orderId)

    if (updErr) {
      return NextResponse.json({ error: updErr.message }, { status: 500 })
    }

    return NextResponse.json({
      success: true,
      changeMode: 'permanent',
      nextDeliveryDate,
    })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Sunucu hatası' }, { status: 500 })
  }
}