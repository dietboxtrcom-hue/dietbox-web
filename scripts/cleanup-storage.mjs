// scripts/cleanup-storage.mjs
import fs from 'fs'
import path from 'path'
import { createClient } from '@supabase/supabase-js'

const envPath = path.join(process.cwd(), '.env.local')
if (fs.existsSync(envPath)) {
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/)
  for (const line of lines) {
    const m = line.match(/^\s*([\w.-]+)\s*=\s*(.*)?\s*$/)
    if (m && !process.env[m[1]]) {
      process.env[m[1]] = (m[2] || '').replace(/^['"]|['"]$/g, '')
    }
  }
}

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY
const SHOULD_DELETE = process.argv.includes('--delete')

if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error('.env.local içinde Supabase anahtarları bulunamadı.')
  process.exit(1)
}

const supabase = createClient(SUPABASE_URL, SERVICE_KEY)
const BUCKET = 'uploads'

const TABLES_TO_SCAN = [
  'packages',
  'sliders',
  'suppliers',
  'blog_posts',
  'corporate_pages',
  'system_settings',
  'addons',
  'addon_products',
  'product_addons',
  'package_addons',
  'popups',
  'site_popups',
  'popup_announcements',
  'announcements',
]

async function listAllFiles(folder = '') {
  const results = []
  const { data, error } = await supabase.storage.from(BUCKET).list(folder, { limit: 1000 })
  if (error || !data) return results

  for (const item of data) {
    const fullPath = folder ? `${folder}/${item.name}` : item.name
    if (item.id === null) {
      const sub = await listAllFiles(fullPath)
      results.push(...sub)
    } else {
      results.push({ path: fullPath, size: item.metadata?.size || 0 })
    }
  }
  return results
}

async function main() {
  // 1) Tüm tablolardaki verileri tek metin havuzunda topla
  let dbTextPool = ''
  const scannedTables = []

  for (const table of TABLES_TO_SCAN) {
    const { data, error } = await supabase.from(table).select('*')
    if (!error && data) {
      scannedTables.push(table)
      dbTextPool += '\n' + JSON.stringify(data)
    }
  }

  console.log('Taranan tablolar:', scannedTables.join(', '))

  // 2) Storage'daki tüm PNG/JPG dosyalarını kontrol et
  const allFiles = await listAllFiles()
  const legacyImages = allFiles.filter((f) => /\.(png|jpe?g)$/i.test(f.path))

  const used = []
  const unused = []

  for (const file of legacyImages) {
    const fileNameOnly = path.basename(file.path)
    if (dbTextPool.includes(fileNameOnly)) {
      used.push(file)
    } else {
      unused.push(file)
    }
  }

  console.log(`\nKULLANILAN PNG/JPG (${used.length} adet):`)
  used.forEach((f) => console.log(`  - ${f.path} (${Math.round(f.size / 1024)} KB)`))

  const unusedTotalMB = (unused.reduce((s, f) => s + f.size, 0) / 1024 / 1024).toFixed(2)
  console.log(`\nBOŞTA / KULLANILMAYAN PNG/JPG (${unused.length} adet • ${unusedTotalMB} MB):`)
  unused.forEach((f) => console.log(`  - ${f.path} (${Math.round(f.size / 1024)} KB)`))

  if (SHOULD_DELETE && unused.length > 0) {
    const paths = unused.map((f) => f.path)
    const { error } = await supabase.storage.from(BUCKET).remove(paths)
    if (error) {
      console.error('\nSilme hatası:', error.message)
    } else {
      console.log(`\nTEMİZLENDİ! ${paths.length} adet kullanılmayan dosya (${unusedTotalMB} MB) silindi.`)
    }
  } else if (unused.length > 0) {
    console.log('\nBoştaki dosyaları silmek için şu komutu çalıştırın:')
    console.log('node scripts/cleanup-storage.mjs --delete')
  }
}

main()