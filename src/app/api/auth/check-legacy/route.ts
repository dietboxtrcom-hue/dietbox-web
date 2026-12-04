// src/app/api/auth/check-legacy/route.ts
import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'

export async function POST(request: Request) {
  try {
    const { email } = await request.json()
    const cleanEmail = String(email || '').trim().toLowerCase()
    if (!cleanEmail) {
      return NextResponse.json({ isLegacy: false })
    }

    const supabase = createAdminClient()
    const { data: prof } = await supabase
      .from('profiles')
      .select('needs_password_reset, full_name')
      .ilike('email', cleanEmail)
      .maybeSingle()

    return NextResponse.json({
      isLegacy: Boolean(prof?.needs_password_reset),
      firstName: prof?.full_name ? String(prof.full_name).split(/\s+/)[0] : '',
    })
  } catch {
    return NextResponse.json({ isLegacy: false })
  }
}