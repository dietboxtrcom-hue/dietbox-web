// src/app/api/account/orders/route.ts
import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'

export async function POST(request: Request) {
  try {
    const { userId, email, phone, searchQuery } = await request.json()
    const supabase = createAdminClient()

    const cleanTargetPhone = (phone || '').replace(/\D/g, '').slice(-10)
    const cleanEmail = (email || '').trim().toLowerCase()
    const cleanQuery = (searchQuery || '').trim().toLowerCase()
    const cleanQueryDigits = cleanQuery.replace(/\D/g, '').slice(-10)

    const orFilters: string[] = []

    if (cleanQuery) {
      orFilters.push(`order_number.ilike.${cleanQuery}`)
      orFilters.push(`customer_email.ilike.${cleanQuery}`)
      if (cleanQueryDigits.length >= 7) {
        orFilters.push(`customer_phone.ilike.%${cleanQueryDigits.slice(-4)}%`)
      }
    } else {
      if (userId) {
        orFilters.push(`user_id.eq.${userId}`)
      }
      if (cleanEmail) {
        orFilters.push(`customer_email.ilike.${cleanEmail}`)
      }
      if (cleanTargetPhone.length >= 10) {
        orFilters.push(`customer_phone.ilike.%${cleanTargetPhone.slice(-4)}%`)
      }
    }

    if (orFilters.length === 0) {
      return NextResponse.json({ orders: [] })
    }

    const { data: candidateOrders, error } = await supabase
      .from('orders')
      .select('*, order_deliveries(*)')
      .or(orFilters.join(','))
      .order('created_at', { ascending: false })

    if (error) throw error

    const matched = (candidateOrders || []).filter((o: any) => {
      if (o.is_archived) return false

      if (cleanQuery) {
        const orderNoMatch = (o.order_number || '').trim().toLowerCase() === cleanQuery
        const emailMatch = (o.customer_email || '').trim().toLowerCase() === cleanQuery
        const orderPhoneDigits = (o.customer_phone || '').replace(/\D/g, '').slice(-10)
        const phoneMatch =
          cleanQueryDigits.length >= 7 && orderPhoneDigits.includes(cleanQueryDigits)
        return orderNoMatch || emailMatch || phoneMatch
      }

      if (userId && o.user_id === userId) return true
      if (cleanEmail && (o.customer_email || '').trim().toLowerCase() === cleanEmail) return true

      if (cleanTargetPhone.length >= 10) {
        const orderPhoneDigits = (o.customer_phone || '').replace(/\D/g, '').slice(-10)
        if (orderPhoneDigits === cleanTargetPhone) return true
      }

      return false
    })

    return NextResponse.json({ orders: matched })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Siparişler alınamadı.' }, { status: 500 })
  }
}