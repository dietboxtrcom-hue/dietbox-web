// src/app/api/paytr/callback/route.ts
import { NextResponse } from 'next/server'
import crypto from 'crypto'
import { createAdminClient } from '@/lib/supabase/server'

export async function POST(request: Request) {
  try {
    const rawBody = await request.text()
    const params = new URLSearchParams(rawBody)

    const merchant_oid = params.get('merchant_oid') || ''
    const status = params.get('status') || ''
    const total_amount = params.get('total_amount') || ''
    const hash = params.get('hash') || ''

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

    // Ana siparişi bul
    const { data: primaryOrders } = await supabase
      .from('orders')
      .select('id, order_number, customer_phone, customer_email, grand_total, created_at')
      .or(`order_number.eq.${formattedOrderNo},order_number.eq.${merchant_oid}`)

    const targetOrderIds = new Set<string>((primaryOrders || []).map((o) => o.id))
    const primary = primaryOrders?.[0]
    const paidTotalTL = Number(total_amount || 0) / 100

    // Çoklu sepet kontrolü: PayTR'den çekilen toplam tutar tek siparişten büyükse
    // aynı müşterinin ±2 dakika içinde açılmış diğer bekleyen PayTR siparişlerini de dahil et
    if (primary && paidTotalTL > Number(primary.grand_total || 0) + 0.5) {
      const baseTime = new Date(primary.created_at).getTime()
      const fromIso = new Date(baseTime - 2 * 60 * 1000).toISOString()
      const toIso = new Date(baseTime + 2 * 60 * 1000).toISOString()

      let siblingQuery = supabase
        .from('orders')
        .select('id, grand_total')
        .eq('payment_method', 'paytr')
        .eq('status', 'pending_payment')
        .gte('created_at', fromIso)
        .lte('created_at', toIso)

      if (primary.customer_phone) {
        siblingQuery = siblingQuery.eq('customer_phone', primary.customer_phone)
      } else if (primary.customer_email) {
        siblingQuery = siblingQuery.eq('customer_email', primary.customer_email)
      }

      const { data: siblings } = await siblingQuery
      for (const s of siblings || []) {
        targetOrderIds.add(s.id)
      }
    }

    const orderIds = Array.from(targetOrderIds)

    if (status === 'success') {
      if (orderIds.length > 0) {
        await supabase
          .from('orders')
          .update({ payment_status: 'paid', status: 'active', balance_due: 0 })
          .in('id', orderIds)

        await supabase
          .from('order_deliveries')
          .update({ status: 'scheduled' })
          .in('order_id', orderIds)
          .eq('status', 'pending_payment')
      }
    } else {
      if (orderIds.length > 0) {
        await supabase
          .from('orders')
          .update({ payment_status: 'failed' })
          .in('id', orderIds)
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