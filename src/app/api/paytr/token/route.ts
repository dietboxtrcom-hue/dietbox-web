// src/app/api/paytr/token/route.ts
import { NextResponse } from 'next/server'
import crypto from 'crypto'
import { createAdminClient } from '@/lib/supabase/server'

async function recordPaytrStage(
  supabase: ReturnType<typeof createAdminClient>,
  orderNumber: string | undefined,
  reasonText: string,
  addInternalNote = false
) {
  if (!orderNumber) return
  try {
    const { data: ord } = await supabase
      .from('orders')
      .select('id, status')
      .eq('order_number', orderNumber)
      .single()

    if (!ord || ord.status === 'active') return

    await supabase
      .from('orders')
      .update({ payment_fail_reason: reasonText })
      .eq('id', ord.id)

    if (addInternalNote) {
      await supabase.from('order_notes').insert({
        order_id: ord.id,
        note_type: 'internal',
        content: reasonText,
        created_by: 'PayTR Sistem',
      })
    }
  } catch {
    // Log kaydı hatası ödeme akışını kesmesin
  }
}

export async function POST(request: Request) {
  const supabase = createAdminClient()
  let currentOrderNumber: string | undefined

  try {
    const body = await request.json()
    const {
      orderNumber,
      email,
      grandTotal,
      customerName,
      fullAddress,
      phone,
      packageTitle,
    } = body

    currentOrderNumber = orderNumber ? String(orderNumber).trim() : undefined

    const { data: posRow } = await supabase
      .from('system_settings')
      .select('value')
      .eq('key', 'pos_config')
      .single()

    const pos = posRow?.value || {}
    const merchant_id = process.env.PAYTR_MERCHANT_ID || pos.paytr_merchant_id || ''
    const merchant_key = process.env.PAYTR_MERCHANT_KEY || pos.paytr_merchant_key || ''
    const merchant_salt = process.env.PAYTR_MERCHANT_SALT || pos.paytr_merchant_salt || ''
    const test_mode =
      process.env.PAYTR_TEST_MODE === '1' || pos.paytr_test_mode === true ? '1' : '0'

    if (!merchant_id || !merchant_key || !merchant_salt) {
      const msg = 'PayTR Token Hatası: Mağaza bilgileri (.env / Admin) eksik.'
      await recordPaytrStage(supabase, currentOrderNumber, msg, true)
      return NextResponse.json({ error: msg }, { status: 400 })
    }

    const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || 'https://dietbox-web.vercel.app').replace(
      /\/$/,
      ''
    )

    // PayTR format temizliği
    const merchant_oid = String(orderNumber).replace(/[^a-zA-Z0-9]/g, '')
    const totalNum = Number(grandTotal || 0)
    const payment_amount = String(Math.round(totalNum * 100)) // Kuruş cinsinden
    const rawIp = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || ''
    // PayTR IPv6 adreslerini reddedebildiği için sadece geçerli IPv4 gönder
    const user_ip = /^\d{1,3}(\.\d{1,3}){3}$/.test(rawIp) ? rawIp : '127.0.0.1'

    const rawEmail = String(email || '').trim().toLowerCase()
    const cleanEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)
      ? rawEmail
      : 'info@dietboxtr.com'
    const cleanPhone =
      String(phone || '05000000000')
        .replace(/\D/g, '')
        .slice(0, 15) || '05000000000'
    const cleanName = String(customerName || 'DietBox Üyesi').trim().slice(0, 60)
    const cleanAddress = String(fullAddress || 'İstanbul').trim().slice(0, 400)
    const cleanTitle = String(packageTitle || 'DietBox Diyet Paketi').trim().slice(0, 120)

    // Toplam tutar her zaman 1 kalem olarak gönderilir (adet x birim fiyat uyuşmazlığını önler)
    const basket = [[cleanTitle, totalNum.toFixed(2), 1]]
    const user_basket = Buffer.from(JSON.stringify(basket)).toString('base64')

    const no_installment = '0'
    const max_installment = '0'
    const currency = 'TL'

    const hash_str =
      merchant_id +
      user_ip +
      merchant_oid +
      cleanEmail +
      payment_amount +
      user_basket +
      no_installment +
      max_installment +
      currency +
      test_mode

    const paytr_token = crypto
      .createHmac('sha256', merchant_key)
      .update(hash_str + merchant_salt)
      .digest('base64')

    const formData = new URLSearchParams({
      merchant_id,
      user_ip,
      merchant_oid,
      email: cleanEmail,
      payment_amount,
      paytr_token,
      user_basket,
      debug_on: test_mode,
      no_installment,
      max_installment,
      user_name: cleanName,
      user_address: cleanAddress,
      user_phone: cleanPhone,
      merchant_ok_url: `${siteUrl}/odeme?paytr=ok&order=${encodeURIComponent(orderNumber)}`,
      merchant_fail_url: `${siteUrl}/odeme?paytr=fail&order=${encodeURIComponent(orderNumber)}`,
      timeout_limit: '30',
      currency,
      test_mode,
      lang: 'tr',
    })

    const paytrRes = await fetch('https://www.paytr.com/odeme/api/get-token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: formData.toString(),
    })

    const paytrData = await paytrRes.json()

    if (paytrData.status !== 'success') {
      const failReason = `PayTR Token Hatası: ${paytrData.reason || 'Ödeme oturumu başlatılamadı'}`
      await recordPaytrStage(supabase, currentOrderNumber, failReason, true)
      return NextResponse.json(
        { error: paytrData.reason || 'PayTR ödeme oturumu başlatılamadı.' },
        { status: 400 }
      )
    }

    // Ekran başarıyla açıldıysa ama müşteri kart girmeden çıkarsa panelde bu bilgi görünür
    await recordPaytrStage(
      supabase,
      currentOrderNumber,
      'Ödeme ekranı açıldı, kart işlemi tamamlanmadı (terk edildi veya bekleniyor)',
      false
    )

    return NextResponse.json({ token: paytrData.token })
  } catch (err: any) {
    const errMsg = `PayTR Bağlantı Hatası: ${err?.message || 'Bilinmeyen hata'}`
    await recordPaytrStage(supabase, currentOrderNumber, errMsg, true)
    return NextResponse.json(
      { error: err?.message || 'PayTR bağlantı hatası' },
      { status: 500 }
    )
  }
}