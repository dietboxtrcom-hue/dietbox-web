// src/app/api/coupons/validate/route.ts
import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { validateCouponForCart } from '@/lib/coupons'

export async function POST(request: Request) {
  try {
    const body = await request.json()
    const supabase = createAdminClient()

    const result = await validateCouponForCart(supabase, {
      code: body.code,
      items: Array.isArray(body.items) ? body.items : [],
      customerEmail: body.customerEmail || null,
      customerPhone: body.customerPhone || null,
    })

    if (!result.valid) {
      return NextResponse.json({ error: result.error || 'Kupon geçersiz.' }, { status: 400 })
    }

    return NextResponse.json(result)
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Kupon doğrulanamadı.' }, { status: 500 })
  }
}