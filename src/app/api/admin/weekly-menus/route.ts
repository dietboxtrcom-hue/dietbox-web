// src/app/api/admin/weekly-menus/route.ts
import { NextResponse } from 'next/server'
import { addDays, format, parseISO } from 'date-fns'
import { tr } from 'date-fns/locale'
import { createAdminClient } from '@/lib/supabase/server'
import { getAdminSessionFromRequest } from '@/lib/admin-auth'
import {
  parseWeeklyMenuDocx,
  resolveOrderProgramKey,
  getProgramLabel,
} from '@/lib/weekly-menu-parser'
import { sendWeeklyMenuEmail } from '@/lib/mailer'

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

async function getSentLogForWeek(
  supabase: ReturnType<typeof createAdminClient>,
  weekStartDate: string
): Promise<Record<string, string>> {
  try {
    const { data } = await supabase
      .from('system_settings')
      .select('value')
      .eq('key', `weekly_menu_sent_log_${weekStartDate}`)
      .single()
    if (data?.value && typeof data.value === 'object' && !Array.isArray(data.value)) {
      return data.value as Record<string, string>
    }
  } catch {
    // İlk gönderim: kayıt yok
  }
  return {}
}

async function saveSentLogForWeek(
  supabase: ReturnType<typeof createAdminClient>,
  weekStartDate: string,
  sentLog: Record<string, string>
) {
  await supabase.from('system_settings').upsert(
    {
      key: `weekly_menu_sent_log_${weekStartDate}`,
      value: sentLog,
    },
    { onConflict: 'key' }
  )
}

export async function GET(request: Request) {
  try {
    const session = await getAdminSessionFromRequest(request)
    if (!session) {
      return NextResponse.json({ error: 'Yetkisiz erişim.' }, { status: 401 })
    }

    const { searchParams } = new URL(request.url)
    const weekStart = searchParams.get('weekStart')
    const supabase = createAdminClient()

    const { data: allWeeksRows } = await supabase
      .from('weekly_menus')
      .select('week_start_date')
      .order('week_start_date', { ascending: false })

    const weeks = Array.from(
      new Set((allWeeksRows || []).map((r) => String(r.week_start_date)))
    )

    const targetWeek = weekStart || weeks[0] || null
    let menus: any[] = []
    let recipients: any[] = []

    if (targetWeek) {
      const weekEndDate = format(addDays(parseISO(targetWeek), 6), 'yyyy-MM-dd')

      const [{ data: menuRows, error: menuErr }, { data: activeOrders, error: ordErr }, sentLog] =
        await Promise.all([
          supabase
            .from('weekly_menus')
            .select('*')
            .eq('week_start_date', targetWeek)
            .order('program_key', { ascending: true }),
          supabase
            .from('orders')
            .select(
              'id, order_number, customer_name, customer_email, package_title, start_date, estimated_end_date'
            )
            .eq('status', 'active')
            .or('is_archived.is.null,is_archived.eq.false')
            .gte('estimated_end_date', targetWeek)
            .lte('start_date', weekEndDate)
            .order('created_at', { ascending: false }),
          getSentLogForWeek(supabase, targetWeek),
        ])

      if (menuErr) throw menuErr
      if (ordErr) throw ordErr

      menus = menuRows || []
      const menuByProgram = new Map<string, any>()
      menus.forEach((m) => menuByProgram.set(m.program_key, m))

      const seenKeys = new Set<string>()
      for (const order of activeOrders || []) {
        const programKey = resolveOrderProgramKey(order, targetWeek)
        if (!programKey) continue
        const matchedMenu = menuByProgram.get(programKey)
        if (!matchedMenu) continue

        const email = String(order.customer_email || '').trim().toLowerCase()
        const hasValidEmail = Boolean(email && email.includes('@'))
        const recipientKey = hasValidEmail
          ? `${email}::${programKey}`
          : `no-email::${order.id}::${programKey}`

        if (seenKeys.has(recipientKey)) continue
        seenKeys.add(recipientKey)

        const sentAt = hasValidEmail ? sentLog[recipientKey] || null : null

        recipients.push({
          recipientKey,
          orderId: order.id,
          orderNumber: order.order_number || '-',
          customerName: order.customer_name || 'Değerli Üyemiz',
          email: hasValidEmail ? email : '',
          hasValidEmail,
          packageTitle: order.package_title || '',
          programKey,
          programLabel: matchedMenu.program_label || getProgramLabel(programKey),
          alreadySent: Boolean(sentAt),
          sentAt,
        })
      }
    }

    return NextResponse.json({ weeks, activeWeek: targetWeek, menus, recipients })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Menüler alınamadı.' }, { status: 500 })
  }
}

export async function POST(request: Request) {
  try {
    const session = await getAdminSessionFromRequest(request)
    if (!session) {
      return NextResponse.json({ error: 'Yetkisiz erişim.' }, { status: 401 })
    }

    const supabase = createAdminClient()
    const contentType = request.headers.get('content-type') || ''

    // 1) WORD (.docx) ÇOKLU YÜKLEME
    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData()
      const weekStartDate = String(formData.get('weekStartDate') || '').slice(0, 10)
      const overrideProgramKey = String(formData.get('programKey') || '').trim() || undefined
      const files = formData.getAll('files').filter((f): f is File => f instanceof File)

      if (!weekStartDate) {
        return NextResponse.json({ error: 'Hafta başlangıç tarihi zorunlu.' }, { status: 400 })
      }
      if (files.length === 0) {
        return NextResponse.json({ error: 'En az bir .docx dosyası seçin.' }, { status: 400 })
      }

      const uploaded: any[] = []
      const errors: string[] = []

      for (const file of files) {
        try {
          const arrayBuf = await file.arrayBuffer()
          const parsed = await parseWeeklyMenuDocx(
            arrayBuf,
            file.name,
            files.length === 1 ? overrideProgramKey : undefined
          )

          const { data, error } = await supabase
            .from('weekly_menus')
            .upsert(
              {
                week_start_date: weekStartDate,
                program_key: parsed.programKey,
                program_label: parsed.programLabel,
                source_filename: file.name,
                columns: parsed.columns,
                rows: parsed.rows,
                updated_at: new Date().toISOString(),
              },
              { onConflict: 'week_start_date,program_key' }
            )
            .select('*')
            .single()

          if (error) throw error
          uploaded.push(data)
        } catch (fileErr: any) {
          errors.push(`${file.name}: ${fileErr?.message || 'Okunamadı'}`)
        }
      }

      return NextResponse.json({
        success: uploaded.length > 0,
        uploaded,
        errors,
      })
    }

    // 2) JSON İŞLEMLERİ (SİLME, PROGRAM DEĞİŞTİRME, TOPLU / SEÇİMLİ / YENİ ÜYE MAİL)
    const body = await request.json()
    const { action, payload } = body

    if (action === 'delete_menu') {
      const { error } = await supabase.from('weekly_menus').delete().eq('id', payload.id)
      if (error) throw error
      return NextResponse.json({ success: true })
    }

    if (action === 'update_program_key') {
      const { id, programKey } = payload
      const { error } = await supabase
        .from('weekly_menus')
        .update({
          program_key: programKey,
          program_label: getProgramLabel(programKey),
          updated_at: new Date().toISOString(),
        })
        .eq('id', id)
      if (error) throw error
      return NextResponse.json({ success: true })
    }

    if (action === 'send_weekly_emails') {
      const weekStartDate = String(payload?.weekStartDate || '').slice(0, 10)
      const onlyProgramKey = payload?.programKey ? String(payload.programKey) : null
      const mode: 'unsent_only' | 'selected' | 'all' = payload?.mode || 'unsent_only'
      const selectedKeys: string[] = Array.isArray(payload?.selectedKeys)
        ? payload.selectedKeys.map(String)
        : []
      const selectedSet = new Set(selectedKeys)

      if (!weekStartDate) {
        return NextResponse.json({ error: 'Hafta başlangıç tarihi zorunlu.' }, { status: 400 })
      }
      if (mode === 'selected' && selectedSet.size === 0) {
        return NextResponse.json({ error: 'En az bir üye seçmelisiniz.' }, { status: 400 })
      }

      const weekEndDate = format(addDays(parseISO(weekStartDate), 6), 'yyyy-MM-dd')
      const weekRangeLabel = formatWeekRangeTR(weekStartDate)

      let menuQuery = supabase
        .from('weekly_menus')
        .select('*')
        .eq('week_start_date', weekStartDate)

      if (onlyProgramKey) {
        menuQuery = menuQuery.eq('program_key', onlyProgramKey)
      }

      const [{ data: weekMenus, error: menuErr }, sentLog] = await Promise.all([
        menuQuery,
        getSentLogForWeek(supabase, weekStartDate),
      ])

      if (menuErr) throw menuErr
      if (!weekMenus || weekMenus.length === 0) {
        return NextResponse.json(
          { error: 'Bu hafta için yüklenmiş menü bulunamadı.' },
          { status: 400 }
        )
      }

      const menuByProgram = new Map<string, any>()
      weekMenus.forEach((m) => menuByProgram.set(m.program_key, m))

      // O hafta aktif olan ve arşivlenmemiş siparişleri çek
      const { data: activeOrders, error: ordErr } = await supabase
        .from('orders')
        .select('id, customer_name, customer_email, package_title, start_date, estimated_end_date')
        .eq('status', 'active')
        .or('is_archived.is.null,is_archived.eq.false')
        .gte('estimated_end_date', weekStartDate)
        .lte('start_date', weekEndDate)

      if (ordErr) throw ordErr

      const processedKeys = new Set<string>()
      const touchedMenuIds = new Set<number>()
      let sentCount = 0
      let failedCount = 0
      let skippedNoEmail = 0
      let skippedNoMenu = 0
      let skippedAlreadySent = 0

      const nowIso = new Date().toISOString()

      for (const order of activeOrders || []) {
        const email = String(order.customer_email || '').trim().toLowerCase()
        if (!email || !email.includes('@')) {
          skippedNoEmail++
          continue
        }

        const programKey = resolveOrderProgramKey(order, weekStartDate)
        if (!programKey) {
          skippedNoMenu++
          continue
        }

        const matchedMenu = menuByProgram.get(programKey)
        if (!matchedMenu) {
          skippedNoMenu++
          continue
        }

        const dedupeKey = `${email}::${programKey}`
        if (processedKeys.has(dedupeKey)) continue
        processedKeys.add(dedupeKey)

        if (mode === 'selected' && !selectedSet.has(dedupeKey)) {
          continue
        }

        if (mode === 'unsent_only' && sentLog[dedupeKey]) {
          skippedAlreadySent++
          continue
        }

        const ok = await sendWeeklyMenuEmail({
          email,
          customerName: order.customer_name || 'Değerli Üyemiz',
          programLabel: matchedMenu.program_label,
          weekRangeLabel,
          columns: Array.isArray(matchedMenu.columns) ? matchedMenu.columns : [],
          rows: Array.isArray(matchedMenu.rows) ? matchedMenu.rows : [],
        })

        if (ok) {
          sentCount++
          sentLog[dedupeKey] = nowIso
          touchedMenuIds.add(matchedMenu.id)
        } else {
          failedCount++
        }
      }

      if (sentCount > 0) {
        await saveSentLogForWeek(supabase, weekStartDate, sentLog)

        // Her menünün toplam gönderilen benzersiz üye sayısını sentLog'dan hesapla
        const totalByProgram = new Map<string, number>()
        Object.keys(sentLog).forEach((k) => {
          const prog = k.split('::')[1]
          if (prog) {
            totalByProgram.set(prog, (totalByProgram.get(prog) || 0) + 1)
          }
        })

        for (const menu of weekMenus) {
          if (touchedMenuIds.has(menu.id)) {
            await supabase
              .from('weekly_menus')
              .update({
                sent_at: nowIso,
                sent_count: totalByProgram.get(menu.program_key) || 0,
              })
              .eq('id', menu.id)
          }
        }
      }

      return NextResponse.json({
        success: true,
        sentCount,
        failedCount,
        skippedNoEmail,
        skippedNoMenu,
        skippedAlreadySent,
      })
    }

    return NextResponse.json({ error: 'Geçersiz işlem.' }, { status: 400 })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Sunucu hatası.' }, { status: 500 })
  }
}