// src/app/api/upload/route.ts
import { NextResponse } from 'next/server'
import { writeFile, mkdir } from 'fs/promises'
import path from 'path'
import sharp from 'sharp'
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3'

const OPTIMIZABLE_IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.avif', '.tiff'])

function getR2Client() {
  const accountId = process.env.R2_ACCOUNT_ID
  const accessKeyId = process.env.R2_ACCESS_KEY_ID
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY
  const bucket = process.env.R2_BUCKET_NAME
  const publicUrl = (process.env.R2_PUBLIC_URL || '').replace(/\/+$/, '')

  if (!accountId || !accessKeyId || !secretAccessKey || !bucket || !publicUrl) {
    return null
  }

  const client = new S3Client({
    region: 'auto',
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId,
      secretAccessKey,
    },
  })

  return { client, bucket, publicUrl }
}

export async function POST(request: Request) {
  try {
    const formData = await request.formData()
    const file = formData.get('file') as File | null

    if (!file) {
      return NextResponse.json({ error: 'Dosya seçilmedi.' }, { status: 400 })
    }

    const bytes = await file.arrayBuffer()
    let buffer: Buffer = Buffer.from(bytes)

    const origExt = (path.extname(file.name) || '.jpg').toLowerCase()
    const baseName =
      path
        .basename(file.name, origExt)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'medya'

    let finalExt = origExt
    let finalContentType = file.type || 'application/octet-stream'

    // Görsel dosyalarını otomatik 1400px max genişlik + WebP %80 sıkıştır (~%95 boyut tasarrufu)
    const isOptimizableImage =
      (file.type?.startsWith('image/') && !file.type.includes('svg') && !file.type.includes('gif')) ||
      OPTIMIZABLE_IMAGE_EXTS.has(origExt)

    if (isOptimizableImage) {
      try {
        buffer = await sharp(buffer)
          .rotate()
          .resize({ width: 1400, withoutEnlargement: true })
          .webp({ quality: 80 })
          .toBuffer()
        finalExt = '.webp'
        finalContentType = 'image/webp'
      } catch {
        // Sıkıştırma başarısız olursa orijinal dosyayla devam et
      }
    }

    const fileName = `${baseName}-${Date.now()}${finalExt}`
    const objectKey = `packages/${fileName}`

    // 1. Önce Cloudflare R2'ye yükle
    const r2 = getR2Client()
    if (r2) {
      await r2.client.send(
        new PutObjectCommand({
          Bucket: r2.bucket,
          Key: objectKey,
          Body: buffer,
          ContentType: finalContentType,
          CacheControl: 'public, max-age=31536000, immutable',
        })
      )

      return NextResponse.json({ url: `${r2.publicUrl}/${objectKey}` })
    }

    // 2. R2 ayarları tanımlı değilse yerel bilgisayar (public/uploads) kaydı
    const uploadDir = path.join(process.cwd(), 'public', 'uploads')
    await mkdir(uploadDir, { recursive: true })
    const filePath = path.join(uploadDir, fileName)
    await writeFile(filePath, buffer)

    return NextResponse.json({ url: `/uploads/${fileName}` })
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Görsel yüklenemedi.' },
      { status: 500 }
    )
  }
}