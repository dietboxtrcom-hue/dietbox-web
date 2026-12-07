// src/app/api/account/weekly-menu/route.ts
import { NextResponse } from 'next/server'
import { addDays, format, parseISO } from 'date-fns'
import { tr } from 'date-fns/locale'
import { createAdminClient } from '@/lib/supabase/server'
import { resolveOrderProgramKey } from '@/lib/weekly-menu-parser'

function formatWeekRangeTR(weekStartDate: string): string {
  try {
    const start = parseISO(weekStartDate)
    const end = addDays(start, 6)
    return `${format(start, 'd MMMM', { locale: tr })} - ${format(end, 'd MMMM yyyy', {
      locale: tr,
    })}`
  } catch {
    return weekStartDate
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json()
    const orderIds: string[] = Array.isArray(body?.orderIds) ? body.orderIds.filter(Boolean) : []

    if (orderIds.length === 0) {
      return NextResponse.json({ menusByOrderId: {} })
    }

    const supabase = createAdminClient()

    // En güncel 2 haftanın yüklenmiş menülerini çek
    const { data: weekRows } = await supabase
      .from('weekly_menus')
      .select('week_start_date')
      .order('week_start_date', { ascending: false })

    const recentWeeks = Array.from(
      new Set((weekRows || []).map((r) => String(r.week_start_date)))
    ).slice(0, 2)

    if (recentWeeks.length === 0) {
      return NextResponse.json({ menusByOrderId: {} })
    }

    const [{ data: orders }, { data: allMenus }] = await Promise.all([
      supabase
        .from('orders')
        .select('id, package_title, start_date, estimated_end_date, status')
        .in('id', orderIds),
      supabase
        .from('weekly_menus')
        .select('*')
        .in('week_start_date', recentWeeks)
        .order('week_start_date', { ascending: false }),
    ])

    const menusByOrderId: Record<string, any[]> = {}

    for (const order of orders || []) {
      const matched: any[] = []
      for (const weekStart of recentWeeks) {
        const programKey = resolveOrderProgramKey(order, weekStart)
        if (!programKey) continue
        const found = (allMenus || []).find(
          (m) => String(m.week_start_date) === weekStart && m.program_key === programKey
        )
        if (found) {
          matched.push({
            id: found.id,
            weekStartDate: weekStart,
            weekRangeLabel: formatWeekRangeTR(weekStart),
            programKey: found.program_key,
            programLabel: found.program_label,
            columns: found.columns || [],
            rows: found.rows || [],
          })
        }
      }
      if (matched.length > 0) {
        menusByOrderId[order.id] = matched
      }
    }

    return NextResponse.json({ menusByOrderId })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Haftalık menü alınamadı.' }, { status: 500 })
  }
}