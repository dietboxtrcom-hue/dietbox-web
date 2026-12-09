// scripts/optimize-storage.mjs
import fs from 'fs'
import path from 'path'
import sharp from 'sharp'
import { createClient } from '@supabase/supabase-js'

// .env.local dosyasını oku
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

if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error('NEXT_PUBLIC_SUPABASE_URL veya SUPABASE_SERVICE_ROLE_KEY bulunamadı (.env.local kontrol edin).')
  process.exit(1)
}

const supabase = createClient(SUPABASE_URL, SERVICE_KEY)
const BUCKET = 'uploads'
const STORAGE_PREFIX = `${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/`

// Kontrol edilecek tablo ve görsel sütunları (olmayan tablo/sütun otomatik atlanır)
const TARGETS = [
  { table: 'packages', column: 'cover_image' },
  { table: 'sliders', column: 'media_url' },
  { table: 'addons', column: 'image_url' },
  { table: 'suppliers', column: 'logo_url' },
  { table: 'popups', column: 'image_url' },
  { table: 'blog_posts', column: 'cover_image' },
]

const convertedCache = new Map() // oldPath -> newUrl
const oldPathsToDelete = new Set()

let totalBeforeBytes = 0
let totalAfterBytes = 0

async function optimizeUrl(url) {
  if (!url || typeof url !== 'string' || !url.startsWith(STORAGE_PREFIX)) return null

  const cleanUrl = url.split('?')[0]
  const oldPath = decodeURIComponent(cleanUrl.slice(STORAGE_PREFIX.length))
  const ext = path.extname(oldPath).toLowerCase()

  if (!['.png', '.jpg', '.jpeg'].includes(ext)) return null
  if (convertedCache.has(oldPath)) return convertedCache.get(oldPath)

  const res = await fetch(url)
  if (!res.ok) {
    console.warn(`İndirilemedi (${res.status}): ${oldPath}`)
    return null
  }

  const origBuf = Buffer.from(await res.arrayBuffer())
  const webpBuf = await sharp(origBuf)
    .rotate()
    .resize({ width: 1400, withoutEnlargement: true })
    .webp({ quality: 80 })
    .toBuffer()

  const newPath = oldPath.replace(/\.(png|jpe?g)$/i, '.webp')

  const { error: upErr } = await supabase.storage.from(BUCKET).upload(newPath, webpBuf, {
    contentType: 'image/webp',
    cacheControl: '31536000',
    upsert: true,
  })

  if (upErr) {
    console.error(`Yüklenemedi (${newPath}):`, upErr.message)
    return null
  }

  const { data: pub } = supabase.storage.from(BUCKET).getPublicUrl(newPath)
  const newUrl = pub.publicUrl

  totalBeforeBytes += origBuf.length
  totalAfterBytes += webpBuf.length

  const beforeKB = (origBuf.length / 1024).toFixed(0)
  const afterKB = (webpBuf.length / 1024).toFixed(0)
  console.log(`OK: ${oldPath} (${beforeKB} KB) -> ${newPath} (${afterKB} KB)`)

  convertedCache.set(oldPath, newUrl)
  oldPathsToDelete.add(oldPath)
  return newUrl
}

async function main() {
  for (const { table, column } of TARGETS) {
    const { data, error } = await supabase.from(table).select(`id, ${column}`)
    if (error) {
      console.log(`Atlandı (${table}.${column}): ${error.message}`)
      continue
    }

    for (const row of data || []) {
      const currentUrl = row[column]
      const newUrl = await optimizeUrl(currentUrl)
      if (newUrl && newUrl !== currentUrl) {
        const { error: updErr } = await supabase
          .from(table)
          .update({ [column]: newUrl })
          .eq('id', row.id)

        if (updErr) {
          console.error(`DB güncellenemedi (${table}#${row.id}):`, updErr.message)
        }
      }
    }
  }

  if (oldPathsToDelete.size > 0) {
    const list = Array.from(oldPathsToDelete)
    const { error: delErr } = await supabase.storage.from(BUCKET).remove(list)
    if (delErr) {
      console.error('Eski dosyalar silinirken hata:', delErr.message)
    } else {
      console.log(`\n${list.length} adet eski dev PNG/JPG Storage'dan silindi.`)
    }
  }

  console.log(
    `\nTAMAMLANDI! Toplam boyut: ${(totalBeforeBytes / 1024 / 1024).toFixed(2)} MB -> ${(
      totalAfterBytes /
      1024 /
      1024
    ).toFixed(2)} MB`
  )
}

main()