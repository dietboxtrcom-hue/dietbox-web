// scripts/migrate-supabase-to-r2.mjs
import { createClient } from '@supabase/supabase-js'
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3'
import fs from 'fs'
import path from 'path'

// .env.local dosyasını otomatik oku
const envPath = path.join(process.cwd(), '.env.local')
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
    if (m && !process.env[m[1]]) {
      process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '')
    }
  }
}

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
)

const r2 = new S3Client({
  region: 'auto',
  endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY_ID,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
  },
})

const BUCKET_SUPA = 'uploads'
const BUCKET_R2 = process.env.R2_BUCKET_NAME

async function listAllFiles(prefix = '') {
  const { data, error } = await supabase.storage.from(BUCKET_SUPA).list(prefix, { limit: 1000 })
  if (error) throw error
  const files = []
  for (const item of data || []) {
    const fullPath = prefix ? `${prefix}/${item.name}` : item.name
    if (item.id === null) {
      const sub = await listAllFiles(fullPath)
      files.push(...sub)
    } else {
      files.push({ path: fullPath, contentType: item.metadata?.mimetype || 'application/octet-stream' })
    }
  }
  return files
}

async function main() {
  const files = await listAllFiles('')
  console.log(`Toplam ${files.length} dosya bulundu, R2'ye taşınıyor...`)

  for (const f of files) {
    const { data, error } = await supabase.storage.from(BUCKET_SUPA).download(f.path)
    if (error) {
      console.error(`İndirilemedi: ${f.path}`, error.message)
      continue
    }
    const buf = Buffer.from(await data.arrayBuffer())
    await r2.send(
      new PutObjectCommand({
        Bucket: BUCKET_R2,
        Key: f.path,
        Body: buf,
        ContentType: f.contentType,
        CacheControl: 'public, max-age=31536000, immutable',
      })
    )
    console.log(`✓ Taşındı: ${f.path} (${Math.round(buf.length / 1024)} KB)`)
  }
  console.log('Taşıma tamamlandı!')
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})