// src/app/api/auth/request-reset/route.ts
import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { sendPasswordResetEmail } from '@/lib/mailer'

export async function POST(request: Request) {
  try {
    const { email, isLegacy = false } = await request.json()
    const cleanEmail = String(email || '').trim().toLowerCase()

    if (!cleanEmail) {
      return NextResponse.json(
        { error: 'Lütfen geçerli bir e-posta adresi girin.' },
        { status: 400 }
      )
    }

    const supabase = createAdminClient()

    const { data: linkData, error: linkErr } = await supabase.auth.admin.generateLink({
      type: 'recovery',
      email: cleanEmail,
    })

    if (linkErr || !linkData?.properties?.hashed_token) {
      const msg = String(linkErr?.message || '').toLowerCase()
      if (msg.includes('user not found') || msg.includes('not found')) {
        return NextResponse.json(
          { error: 'Bu e-posta adresiyle kayıtlı bir üyelik bulunamadı.' },
          { status: 404 }
        )
      }
      return NextResponse.json(
        { error: linkErr?.message || 'Şifre yenileme bağlantısı üretilemedi.' },
        { status: 400 }
      )
    }

    const { data: prof } = await supabase
      .from('profiles')
      .select('full_name, needs_password_reset')
      .ilike('email', cleanEmail)
      .maybeSingle()

    const origin =
      request.headers.get('origin') ||
      process.env.NEXT_PUBLIC_SITE_URL ||
      'https://dietbox-web.vercel.app'

    const resetUrl = `${origin.replace(/\/$/, '')}/giris?mode=reset&token_hash=${encodeURIComponent(
      linkData.properties.hashed_token
    )}`

    const sent = await sendPasswordResetEmail({
      email: cleanEmail,
      fullName: prof?.full_name || '',
      resetUrl,
      isLegacy: Boolean(isLegacy || prof?.needs_password_reset),
    })

    if (!sent) {
      return NextResponse.json(
        {
          error:
            'E-posta gönderilemedi. Sunucudaki GMAIL_USER ve GMAIL_APP_PASSWORD ayarlarını kontrol edin.',
        },
        { status: 500 }
      )
    }

    return NextResponse.json({ success: true })
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Sunucu hatası oluştu.' },
      { status: 500 }
    )
  }
}