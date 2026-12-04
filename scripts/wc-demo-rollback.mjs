// scripts/wc-demo-rollback.mjs
import fs from 'fs'
import path from 'path'
import { createClient } from '@supabase/supabase-js'

function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), '.env.local')
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/)
  for (const line of lines) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const eqIdx = trimmed.indexOf('=')
    if (eqIdx === -1) continue
    const key = trimmed.slice(0, eqIdx).trim()
    const val = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, '')
    if (!process.env[key]) process.env[key] = val
  }
}

loadEnvLocal()

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { autoRefreshToken: false, persistSession: false } }
)

const DEMO_BATCH = 'wc_demo_25'

async function rollback() {
  console.log('1) DEMO-WC-* siparişleri siliniyor...')
  const { data: demoOrders = [] } = await supabase
    .from('orders')
    .select('id, order_number')
    .like('order_number', 'DEMO-WC-%')

  if (demoOrders.length > 0) {
    const orderIds = demoOrders.map((o) => o.id)
    await supabase.from('order_deliveries').delete().in('order_id', orderIds)
    await supabase.from('orders').delete().in('id', orderIds)
  }
  console.log(`   -> ${demoOrders.length} demo sipariş temizlendi.`)

  console.log('2) wc_demo_25 etiketli demo kullanıcıları ve profilleri siliniyor...')
  const { data: usersData } = await supabase.auth.admin.listUsers({
    page: 1,
    perPage: 1000,
  })

  const demoUsers = (usersData?.users || []).filter(
    (u) => u.user_metadata?.demo_batch === DEMO_BATCH
  )

  for (const u of demoUsers) {
    await supabase.from('profiles').delete().eq('id', u.id)
    await supabase.auth.admin.deleteUser(u.id)
  }
  console.log(`   -> ${demoUsers.length} demo kullanıcı temizlendi.`)
  console.log('\nRollback tamamlandı. Veritabanı demo öncesi haline döndü.')
}

rollback().catch((err) => {
  console.error('HATA:', err.message)
  process.exit(1)
})