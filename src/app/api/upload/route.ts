// src/app/api/upload/route.ts
import { NextResponse } from 'next/server'
import { writeFile, mkdir } from 'fs/promises'
import path from 'path'
import sharp from 'sharp'
import { createAdminClient } from '@/lib/supabase/server'

const OPTIMIZABLE_IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.avif', '.tiff'])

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

    // 1. Önce Supabase Storage 'uploads' bucket'ına yüklemeyi dene
    try {
      const supabase = createAdminClient()
      const { error: uploadErr } = await supabase.storage
        .from('uploads')
        .upload(`packages/${fileName}`, buffer, {
          contentType: finalContentType,
          cacheControl: '31536000',
          upsert: true,
        })

      if (!uploadErr) {
        const { data: pubUrl } = supabase.storage
          .from('uploads')
          .getPublicUrl(`packages/${fileName}`)

        if (pubUrl?.publicUrl) {
          return NextResponse.json({ url: pubUrl.publicUrl })
        }
      }
    } catch {
      // Supabase Storage kapalıysa yerel klasöre devam et
    }

    // 2. Yerel bilgisayar (public/uploads) kaydı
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