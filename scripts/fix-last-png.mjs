// scripts/fix-last-png.mjs
import fs from 'fs'
import path from 'path'
import sharp from 'sharp'
import { createClient } from '@supabase/supabase-js'

const envPath = path.join(process.cwd(), '.env.local')
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([\w.-]+)\s*=\s*(.*)?\s*$/)
    if (m && !process.env[m[1]]) {
      process.env[m[1]] = (m[2] || '').replace(/^['"]|['"]$/g, '')
    }
  }
}

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY
const supabase = createClient(SUPABASE_URL, SERVICE_KEY)

const BUCKET = 'uploads'
const OLD_PATH = 'packages/m3-1796219173649.png'
const NEW_PATH = 'packages/m3-1796219173649.webp'
const OLD_NAME = 'm3-1796219173649.png'
const NEW_NAME = 'm3-1796219173649.webp'

const TABLES = [
  { name: 'packages', pk: 'id' },
  { name: 'sliders', pk: 'id' },
  { name: 'suppliers', pk: 'id' },
  { name: 'blog_posts', pk: 'id' },
  { name: 'corporate_pages', pk: 'id' },
  { name: 'system_settings', pk: 'key' },
  { name: 'addons', pk: 'id' },
  { name: 'addon_products', pk: 'id' },
  { name: 'product_addons', pk: 'id' },
  { name: 'package_addons', pk: 'id' },
  { name: 'popups', pk: 'id' },
  { name: 'site_popups', pk: 'id' },
  { name: 'popup_announcements', pk: 'id' },
  { name: 'announcements', pk: 'id' },
]

async function main() {
  // 1) İndir, WebP yap ve yükle
  const { data: pubOld } = supabase.storage.from(BUCKET).getPublicUrl(OLD_PATH)
  const res = await fetch(pubOld.publicUrl)
  if (!res.ok) throw new Error(`Dosya indirilemedi: ${res.status}`)

  const origBuf = Buffer.from(await res.arrayBuffer())
  const webpBuf = await sharp(origBuf)
    .rotate()
    .resize({ width: 1400, withoutEnlargement: true })
    .webp({ quality: 80 })
    .toBuffer()

  const { error: upErr } = await supabase.storage.from(BUCKET).upload(NEW_PATH, webpBuf, {
    contentType: 'image/webp',
    cacheControl: '31536000',
    upsert: true,
  })
  if (upErr) throw upErr

  console.log(
    `WebP yüklendi: ${Math.round(origBuf.length / 1024)} KB -> ${Math.round(webpBuf.length / 1024)} KB`
  )

  // 2) Veritabanında geçtiği tablo/sütunu bul ve güncelle
  let updatedCount = 0
  for (const { name, pk } of TABLES) {
    const { data, error } = await supabase.from(name).select('*')
    if (error || !data) continue

    for (const row of data) {
      const updates = {}
      for (const [col, val] of Object.entries(row)) {
        if (typeof val === 'string' && val.includes(OLD_NAME)) {
          updates[col] = val.replaceAll(OLD_NAME, NEW_NAME)
        } else if (val && typeof val === 'object') {
          const str = JSON.stringify(val)
          if (str.includes(OLD_NAME)) {
            updates[col] = JSON.parse(str.replaceAll(OLD_NAME, NEW_NAME))
          }
        }
      }

      if (Object.keys(updates).length > 0) {
        const { error: updErr } = await supabase
          .from(name)
          .update(updates)
          .eq(pk, row[pk])
        if (updErr) {
          console.error(`Güncellenemedi (${name}.${pk}=${row[pk]}):`, updErr.message)
        } else {
          updatedCount++
          console.log(`DB güncellendi: ${name} (${pk}=${row[pk]}) -> ${Object.keys(updates).join(', ')}`)
        }
      }
    }
  }

  // 3) Eski PNG'yi sil
  if (updatedCount > 0) {
    const { error: delErr } = await supabase.storage.from(BUCKET).remove([OLD_PATH])
    if (delErr) console.error('Eski dosya silinemedi:', delErr.message)
    else console.log(`Eski PNG silindi: ${OLD_PATH}`)
  } else {
    console.log('Uyarı: DB kaydı güncellenemediği için eski dosya silinmedi.')
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})