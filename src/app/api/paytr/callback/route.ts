// src/app/api/paytr/callback/route.ts
import { NextResponse } from 'next/server'
import crypto from 'crypto'
import { createAdminClient } from '@/lib/supabase/server'
import { sendOrderEmails } from '@/lib/mailer'

export async function POST(request: Request) {
  try {
    const rawBody = await request.text()
    const params = new URLSearchParams(rawBody)

    const merchant_oid = params.get('merchant_oid') || ''
    const status = params.get('status') || ''
    const total_amount = params.get('total_amount') || ''
    const hash = params.get('hash') || ''
    const failed_reason_code = params.get('failed_reason_code') || ''
    const failed_reason_msg = params.get('failed_reason_msg') || ''

    const supabase = createAdminClient()
    const { data: posRow } = await supabase
      .from('system_settings')
      .select('value')
      .eq('key', 'pos_config')
      .single()

    const pos = posRow?.value || {}
    const merchant_key = process.env.PAYTR_MERCHANT_KEY || pos.paytr_merchant_key || ''
    const merchant_salt = process.env.PAYTR_MERCHANT_SALT || pos.paytr_merchant_salt || ''

    const expectedHash = crypto
      .createHmac('sha256', merchant_key)
      .update(merchant_oid + merchant_salt + status + total_amount)
      .digest('base64')

    if (hash !== expectedHash) {
      return new NextResponse('PAYTR notification failed: bad hash', {
        status: 400,
        headers: { 'Content-Type': 'text/plain' },
      })
    }

    // DB10001 -> DB-10001 eşleştirmesi
    const formattedOrderNo =
      merchant_oid.startsWith('DB') && !merchant_oid.includes('-')
        ? `DB-${merchant_oid.slice(2)}`
        : merchant_oid

    const { data: primaryOrders } = await supabase
      .from('orders')
      .select('*')
      .or(`order_number.eq.${formattedOrderNo},order_number.eq.${merchant_oid}`)

    const matchedOrdersMap = new Map<string, any>()
    for (const o of primaryOrders || []) {
      matchedOrdersMap.set(o.id, o)
    }

    const primary = primaryOrders?.[0]
    const paidTotalTL = Number(total_amount || 0) / 100

    // Çoklu sepet kontrolü
    if (primary && paidTotalTL > Number(primary.grand_total || 0) + 0.5) {
      const baseTime = new Date(primary.created_at).getTime()
      const fromIso = new Date(baseTime - 2 * 60 * 1000).toISOString()
      const toIso = new Date(baseTime + 2 * 60 * 1000).toISOString()

      let siblingQuery = supabase
        .from('orders')
        .select('*')
        .eq('payment_method', 'paytr')
        .eq('status', 'pending_payment')
        .neq('id', primary.id)
        .gte('created_at', fromIso)
        .lte('created_at', toIso)
        .order('created_at', { ascending: true })

      if (primary.customer_phone) {
        siblingQuery = siblingQuery.eq('customer_phone', primary.customer_phone)
      } else if (primary.customer_email) {
        siblingQuery = siblingQuery.eq('customer_email', primary.customer_email)
      }

      const { data: siblings } = await siblingQuery
      let runningTotal = Number(primary.grand_total || 0)

      for (const s of siblings || []) {
        const sTotal = Number(s.grand_total || 0)
        if (runningTotal + sTotal <= paidTotalTL + 1) {
          matchedOrdersMap.set(s.id, s)
          runningTotal += sTotal
        }
        if (Math.abs(runningTotal - paidTotalTL) <= 1) break
      }
    }

    const matchedOrders = Array.from(matchedOrdersMap.values())
    const orderIds = matchedOrders.map((o) => o.id)

    if (status === 'success') {
      if (orderIds.length > 0) {
        const newlyPaidOrders = matchedOrders.filter(
          (o) => o.payment_status !== 'paid' || o.status === 'pending_payment'
        )

        await supabase
          .from('orders')
          .update({
            payment_status: 'paid',
            status: 'active',
            balance_due: 0,
            payment_fail_reason: null,
          })
          .in('id', orderIds)

        await supabase
          .from('order_deliveries')
          .update({ status: 'scheduled' })
          .in('order_id', orderIds)
          .eq('status', 'pending_payment')

        for (const ord of newlyPaidOrders) {
          try {
            await sendOrderEmails({
              orderNumber: ord.order_number,
              customerName: ord.customer_name,
              customerEmail: ord.customer_email || null,
              customerPhone: ord.customer_phone,
              packageTitle: ord.package_title,
              durationDays: Number(ord.duration_days || 1),
              startDate: ord.start_date,
              estimatedEndDate: ord.estimated_end_date,
              districtName: ord.district_name || '',
              neighborhoodName: ord.neighborhood_name || '',
              fullAddress: ord.full_address || '',
              grandTotal: Number(ord.grand_total || 0),
              orderNote: ord.order_note || null,
            })
          } catch (mailErr) {
            console.error('PayTR sonrası sipariş mail hatası:', mailErr)
          }
        }
      }
    } else {
      if (orderIds.length > 0) {
        const failReasonText = failed_reason_msg
          ? `PayTR Reddi (Kod #${failed_reason_code || '-'}): ${failed_reason_msg}`
          : `PayTR Ödeme Başarısız (Kod #${failed_reason_code || '-'})`

        await supabase
          .from('orders')
          .update({
            payment_status: 'failed',
            status: 'cancelled',
            payment_fail_reason: failReasonText,
          })
          .in('id', orderIds)
          .eq('status', 'pending_payment')

        await supabase
          .from('order_deliveries')
          .update({ status: 'cancelled' })
          .in('order_id', orderIds)
          .eq('status', 'pending_payment')

        // WooCommerce gibi sipariş notlarına da otomatik ekle
        const noteRows = orderIds.map((oid) => ({
          order_id: oid,
          note_type: 'internal',
          content: failReasonText,
          created_by: 'PayTR Sistem',
        }))
        await supabase.from('order_notes').insert(noteRows)
      }
    }

    // PayTR mutlaka düz metin "OK" cevabı bekler
    return new NextResponse('OK', {
      status: 200,
      headers: { 'Content-Type': 'text/plain' },
    })
  } catch {
    return new NextResponse('ERROR', {
      status: 500,
      headers: { 'Content-Type': 'text/plain' },
    })
  }
}