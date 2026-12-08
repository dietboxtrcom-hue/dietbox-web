// src/app/api/meta-event/route.ts
import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { sendMetaCapiEvent } from '@/lib/meta-capi'

const ALLOWED_EVENTS = new Set([
  'PageView',
  'ViewContent',
  'AddToCart',
  'InitiateCheckout',
  'AddPaymentInfo',
  'Purchase',
  'Lead',
  'Contact',
])

function extractClientIp(request: Request): string | undefined {
  const forwarded = request.headers.get('x-forwarded-for')
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim()
    if (first) return first
  }
  return (
    request.headers.get('x-real-ip')?.trim() ||
    request.headers.get('cf-connecting-ip')?.trim() ||
    undefined
  )
}

export async function POST(request: Request) {
  try {
    const body = await request.json()
    const eventName = String(body?.event_name || '')
    const eventId = String(body?.event_id || '')
    const eventSourceUrl = String(body?.event_source_url || '')

    if (!ALLOWED_EVENTS.has(eventName) || !eventId || !eventSourceUrl) {
      return NextResponse.json({ error: 'Geçersiz Meta CAPI olayı.' }, { status: 400 })
    }

    let externalId: string | undefined = body?.user_data?.external_id
    if (!externalId) {
      try {
        const supabase = await createClient()
        const {
          data: { user },
        } = await supabase.auth.getUser()
        if (user?.id) externalId = user.id
      } catch {
        // Oturum yoksa sessizce devam et
      }
    }

    const result = await sendMetaCapiEvent({
      event_name: eventName,
      event_id: eventId,
      event_source_url: eventSourceUrl,
      user_data: {
        ...(body?.user_data || {}),
        fbp: body?.fbp || body?.user_data?.fbp,
        fbc: body?.fbc || body?.user_data?.fbc,
        external_id: externalId,
        client_ip_address: extractClientIp(request),
        client_user_agent: request.headers.get('user-agent') || undefined,
      },
      custom_data: body?.custom_data,
    })

    return NextResponse.json({ success: true, result })
  } catch (err: any) {
    console.error('/api/meta-event hatası:', err)
    return NextResponse.json({ success: false }, { status: 200 })
  }
}