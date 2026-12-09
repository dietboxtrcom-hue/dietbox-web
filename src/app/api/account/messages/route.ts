// src/app/api/account/messages/route.ts
import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'

export async function POST(request: Request) {
  try {
    const body = await request.json()
    const orderIds: string[] = Array.isArray(body?.orderIds) ? body.orderIds.filter(Boolean) : []
    const email = String(body?.email || '').trim().toLowerCase()
    const cleanPhone = String(body?.phone || '').replace(/\D/g, '').slice(-10)

    const supabase = createAdminClient()
    const results: {
      id: string
      source: 'order' | 'crm'
      orderId?: string
      content: string
      createdBy: string
      createdAt: string
    }[] = []

    if (orderIds.length > 0) {
      const { data: orderNotes } = await supabase
        .from('order_notes')
        .select('id, order_id, content, created_by, created_at')
        .in('order_id', orderIds)
        .eq('note_type', 'customer')
        .order('created_at', { ascending: false })

      for (const n of orderNotes || []) {
        results.push({
          id: `ord-${n.id}`,
          source: 'order',
          orderId: n.order_id,
          content: n.content,
          createdBy: n.created_by || 'DietBox',
          createdAt: n.created_at,
        })
      }
    }

    const crmFilters: string[] = []
    if (email) crmFilters.push(`customer_email.ilike.${email}`)
    if (cleanPhone.length >= 7) crmFilters.push(`customer_phone.ilike.%${cleanPhone}%`)

    if (crmFilters.length > 0) {
      const { data: crmMsgs } = await supabase
        .from('customer_messages')
        .select('id, content, created_by, created_at')
        .or(crmFilters.join(','))
        .eq('note_type', 'customer')
        .order('created_at', { ascending: false })

      for (const m of crmMsgs || []) {
        results.push({
          id: `crm-${m.id}`,
          source: 'crm',
          content: m.content,
          createdBy: m.created_by || 'DietBox',
          createdAt: m.created_at,
        })
      }
    }

    results.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))

    return NextResponse.json({ messages: results })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Mesajlar alınamadı.' }, { status: 500 })
  }
}