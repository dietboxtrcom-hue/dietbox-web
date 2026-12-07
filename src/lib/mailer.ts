// src/lib/mailer.ts
import nodemailer from 'nodemailer'
import { createAdminClient } from '@/lib/supabase/server'

function createMailClient() {
  const smtpHost = process.env.SMTP_HOST?.trim()
  const smtpUser = process.env.SMTP_USER?.trim()
  const smtpPass = process.env.SMTP_PASS?.trim()

  if (smtpHost && smtpUser && smtpPass) {
    const port = Number(process.env.SMTP_PORT || 465)
    const secure =
      process.env.SMTP_SECURE !== undefined
        ? process.env.SMTP_SECURE === 'true'
        : port === 465

    return {
      transporter: nodemailer.createTransport({
        host: smtpHost,
        port,
        secure,
        auth: {
          user: smtpUser,
          pass: smtpPass,
        },
      }),
      from: process.env.SMTP_FROM?.trim() || `"DietBox Türkiye" <${smtpUser}>`,
    }
  }

  // Yedek: Gmail App Password
  const gmailUser = process.env.GMAIL_USER?.trim()
  const gmailPass = process.env.GMAIL_APP_PASSWORD?.trim()

  if (!gmailUser || !gmailPass || gmailPass.includes('buraya')) {
    return null
  }

  return {
    transporter: nodemailer.createTransport({
      service: 'gmail',
      auth: {
        user: gmailUser,
        pass: gmailPass,
      },
    }),
    from: `"DietBox Türkiye" <${gmailUser}>`,
  }
}

async function getBrandLogoUrl(): Promise<string> {
  const baseUrl = (
    process.env.NEXT_PUBLIC_SITE_URL || 'https://www.dietboxtr.com'
  ).replace(/\/$/, '')

  try {
    const supabase = createAdminClient()
    const { data } = await supabase
      .from('system_settings')
      .select('value')
      .eq('key', 'general_settings')
      .single()

    const rawLogo = String(data?.value?.logo_url || '').trim()
    if (rawLogo && !rawLogo.endsWith('/images/logo.png')) {
      if (rawLogo.startsWith('http://') || rawLogo.startsWith('https://')) {
        return rawLogo
      }
      return `${baseUrl}${rawLogo.startsWith('/') ? '' : '/'}${rawLogo}`
    }
  } catch {
    // Varsayılan logo URL'sine düş
  }

  return `${baseUrl}/images/logo/diet-box-logo.png`
}

async function wrapEmailLayout(title: string, contentHtml: string) {
  const logoUrl = await getBrandLogoUrl()

  return `
    <div style="font-family: 'Segoe UI', Arial, sans-serif; background-color: #f2faf6; padding: 28px 16px; color: #0f172a;">
      <div style="max-width: 600px; margin: 0 auto; background: #ffffff; border-radius: 20px; overflow: hidden; border: 1px solid #d5ebe0; box-shadow: 0 10px 30px rgba(13, 31, 24, 0.06);">
        
        <!-- Üst Altın & Yeşil Şerit -->
        <div style="height: 5px; background: linear-gradient(90deg, #51a885 0%, #eab130 100%);"></div>

        <!-- Logo Alanı (Ferah Beyaz Zemin) -->
        <div style="background-color: #ffffff; padding: 22px 28px 16px; text-align: center; border-bottom: 1px solid #edf5f1;">
          <img
            src="${logoUrl}"
            alt="DietBox"
            style="max-height: 54px; max-width: 210px; width: auto; height: auto; display: inline-block;"
          />
        </div>

        <!-- Başlık Bandı -->
        <div style="background-color: #0d1f18; padding: 16px 28px; text-align: center;">
          <h1 style="margin: 0; color: #ffffff; font-size: 17px; font-weight: 700; letter-spacing: 0.3px;">
            ${title}
          </h1>
        </div>

        <!-- İçerik -->
        <div style="padding: 28px; font-size: 14px; line-height: 1.65; color: #334155;">
          ${contentHtml}
        </div>

        <!-- Alt Bilgi -->
        <div style="background-color: #f7fbf9; padding: 18px 28px; font-size: 12px; color: #64748b; border-top: 1px solid #e2efe8; text-align: center; line-height: 1.6;">
          <strong style="color: #0d1f18;">DietBox</strong> Adrese Teslim Diyet Yemekleri Servisi<br/>
          0 216 367 24 13 &bull; WhatsApp: 0 542 148 20 21 &bull; info@dietboxtr.com
        </div>
      </div>
    </div>
  `
}

async function sendSafeMail(to: string, subject: string, html: string) {
  try {
    const client = createMailClient()
    if (!client || !to) return false

    await client.transporter.sendMail({
      from: client.from,
      to,
      subject,
      html,
    })
    return true
  } catch (err) {
    console.error('SMTP gönderim hatası:', err)
    return false
  }
}

function getAdminNotificationEmail() {
  return (
    process.env.ADMIN_NOTIFICATION_EMAIL ||
    process.env.SMTP_USER ||
    process.env.GMAIL_USER ||
    ''
  )
}

// 1. YENİ SİPARİŞ ÇİFT TARAFLI MAİL (Müşteriye + Admine)
export async function sendOrderEmails(order: {
  orderNumber: string
  customerName: string
  customerEmail?: string | null
  customerPhone: string
  packageTitle: string
  durationDays: number
  startDate: string
  estimatedEndDate: string
  districtName: string
  neighborhoodName: string
  fullAddress: string
  grandTotal: number
  orderNote?: string | null
}) {
  const adminEmail = getAdminNotificationEmail()
  const formattedTotal = new Intl.NumberFormat('tr-TR', {
    style: 'currency',
    currency: 'TRY',
  }).format(order.grandTotal)

  const summaryTable = `
    <table style="width: 100%; border-collapse: collapse; margin: 18px 0; font-size: 13px; background: #f8fcfa; border-radius: 12px; overflow: hidden; border: 1px solid #e2efe8;">
      <tr><td style="padding: 10px 12px; border-bottom: 1px solid #e2efe8; color: #475569;"><strong>Sipariş No:</strong></td><td style="padding: 10px 12px; border-bottom: 1px solid #e2efe8; font-weight: 700; color: #0d1f18;">${order.orderNumber}</td></tr>
      <tr><td style="padding: 10px 12px; border-bottom: 1px solid #e2efe8; color: #475569;"><strong>Müşteri:</strong></td><td style="padding: 10px 12px; border-bottom: 1px solid #e2efe8;">${order.customerName} (${order.customerPhone})</td></tr>
      <tr><td style="padding: 10px 12px; border-bottom: 1px solid #e2efe8; color: #475569;"><strong>Paket:</strong></td><td style="padding: 10px 12px; border-bottom: 1px solid #e2efe8;">${order.packageTitle} (${order.durationDays} Gün)</td></tr>
      <tr><td style="padding: 10px 12px; border-bottom: 1px solid #e2efe8; color: #475569;"><strong>Teslimat Tarihleri:</strong></td><td style="padding: 10px 12px; border-bottom: 1px solid #e2efe8;">${order.startDate} &rarr; ${order.estimatedEndDate}</td></tr>
      <tr><td style="padding: 10px 12px; border-bottom: 1px solid #e2efe8; color: #475569;"><strong>Bölge / Adres:</strong></td><td style="padding: 10px 12px; border-bottom: 1px solid #e2efe8;">${order.districtName} / ${order.neighborhoodName} — ${order.fullAddress}</td></tr>
      <tr><td style="padding: 10px 12px; border-bottom: 1px solid #e2efe8; color: #475569;"><strong>Alerjen / Not:</strong></td><td style="padding: 10px 12px; border-bottom: 1px solid #e2efe8; color: #b91c1c;">${order.orderNote || 'Belirtilmedi'}</td></tr>
      <tr><td style="padding: 12px; color: #0d1f18;"><strong>Toplam Tutar:</strong></td><td style="padding: 12px; font-size: 16px; color: #51a885;"><strong>${formattedTotal}</strong></td></tr>
    </table>
  `

  if (order.customerEmail) {
    const html = await wrapEmailLayout(
      'Siparişiniz Onaylandı',
      `<p>Merhaba <strong>${order.customerName}</strong>,</p>
       <p>Siparişiniz başarıyla alınmış ve mutfak üretim takvimimize eklenmiştir. Paketleriniz sabah <strong>06:00 – 09:30</strong> aralığında kapınıza teslim edilecektir.</p>
       ${summaryTable}
       <p>Teslimat günlerinizi takip etmek, adres değiştirmek veya gün dondurmak için sitemizdeki <strong>Hesabım</strong> panelini kullanabilirsiniz.</p>`
    )
    await sendSafeMail(
      order.customerEmail,
      `DietBox Siparişiniz Onaylandı (${order.orderNumber})`,
      html
    )
  }

  if (adminEmail) {
    const html = await wrapEmailLayout(
      'Yeni Sipariş Bildirimi',
      `<p>Siteden yeni bir diyet paketi siparişi alındı:</p>${summaryTable}`
    )
    await sendSafeMail(
      adminEmail,
      `Yeni DietBox Siparişi: ${order.orderNumber} — ${order.customerName}`,
      html
    )
  }
}

// 2. PAKET / GÜN DONDURMA ÇİFT TARAFLI MAİL (Müşteriye + Admine)
export async function sendFreezeEmails(info: {
  orderNumber: string
  customerName: string
  customerEmail?: string | null
  customerPhone: string
  frozenDate: string
  newEndDate: string
}) {
  const adminEmail = getAdminNotificationEmail()

  const bodyHtml = `
    <p><strong>${info.orderNumber}</strong> numaralı sipariş için teslimat dondurma işlemi gerçekleştirilmiştir:</p>
    <div style="background: #f2faf6; border: 1px solid #cde5d8; border-radius: 12px; padding: 14px 18px; margin: 14px 0;">
      <p style="margin: 4px 0;"><strong>Müşteri:</strong> ${info.customerName} (${info.customerPhone})</p>
      <p style="margin: 4px 0;"><strong>Dondurulan Teslimat Günü:</strong> ${info.frozenDate}</p>
      <p style="margin: 4px 0;"><strong>Yeni Paket Bitiş Tarihi:</strong> <span style="color:#51a885;font-weight:bold;">${info.newEndDate}</span></p>
    </div>
  `

  if (info.customerEmail) {
    const html = await wrapEmailLayout(
      'Teslimat Günü Donduruldu',
      `<p>Merhaba <strong>${info.customerName}</strong>,</p>${bodyHtml}`
    )
    await sendSafeMail(
      info.customerEmail,
      `DietBox Teslimat Dondurma Onayı (${info.frozenDate})`,
      html
    )
  }

  if (adminEmail) {
    const html = await wrapEmailLayout('Gün Dondurma Bildirimi', bodyHtml)
    await sendSafeMail(
      adminEmail,
      `Mutfak & Kurye Uyarı: Gün Donduruldu (${info.orderNumber} - ${info.frozenDate})`,
      html
    )
  }
}

// 3. YENİ ÜYELİK KAYDI ÇİFT TARAFLI MAİL (Müşteriye + Admine)
export async function sendWelcomeEmails(user: {
  fullName: string
  email: string
  phone?: string
}) {
  const adminEmail = getAdminNotificationEmail()

  const customerHtml = await wrapEmailLayout(
    'DietBox Ailesine Hoş Geldiniz!',
    `<p>Merhaba <strong>${user.fullName}</strong>,</p>
     <p>DietBox üyeliğiniz başarıyla oluşturuldu. Müşteri panelinizden teslimat adresinizi, boy/kilo ve kalori bilgilerinizi kaydedebilir, aktif siparişlerinizi ve gün dondurma işlemlerinizi kolayca yönetebilirsiniz.</p>`
  )
  await sendSafeMail(user.email, 'DietBox Ailesine Hoş Geldiniz!', customerHtml)

  if (adminEmail) {
    const adminHtml = await wrapEmailLayout(
      'Yeni Müşteri Kaydı',
      `<p>Siteye yeni bir müşteri kayıt oldu:</p>
       <div style="background: #f8fcfa; border: 1px solid #e2efe8; border-radius: 12px; padding: 14px 18px;">
         <p style="margin: 4px 0;"><strong>Ad Soyad:</strong> ${user.fullName}</p>
         <p style="margin: 4px 0;"><strong>E-Posta:</strong> ${user.email}</p>
         <p style="margin: 4px 0;"><strong>Telefon:</strong> ${user.phone || '-'}</p>
       </div>`
    )
    await sendSafeMail(adminEmail, `Yeni Üye Kaydı: ${user.fullName}`, adminHtml)
  }
}

// 4. KONSEPTE UYGUN TÜRKÇE ŞİFRE BELİRLEME / SIFIRLAMA MAİLİ
export async function sendPasswordResetEmail(info: {
  email: string
  fullName?: string
  resetUrl: string
  isLegacy?: boolean
}) {
  const greetingName = info.fullName ? ` ${info.fullName}` : ''
  const title = info.isLegacy ? 'Yenilenen DietBox’a Hoş Geldiniz' : 'Şifre Yenileme Talebi'
  const intro = info.isLegacy
    ? `<p>Merhaba<strong>${greetingName}</strong>,</p>
       <p>Hesabınızı ve geçmiş bilgilerinizi yenilenen <strong>DietBox</strong> sistemimize güvenle aktardık. Hesap güvenliğiniz için tek seferlik yeni şifrenizi aşağıdaki butona tıklayarak hemen belirleyebilirsiniz.</p>`
    : `<p>Merhaba<strong>${greetingName}</strong>,</p>
       <p>DietBox hesabınız için şifre yenileme talebinde bulundunuz. Yeni şifrenizi oluşturmak için aşağıdaki butona tıklamanız yeterlidir.</p>`

  const bodyHtml = `
    ${intro}
    <div style="text-align: center; margin: 28px 0;">
      <a
        href="${info.resetUrl}"
        style="display: inline-block; background-color: #51a885; color: #ffffff; text-decoration: none; font-weight: 700; font-size: 15px; padding: 14px 32px; border-radius: 12px; box-shadow: 0 6px 16px rgba(81, 168, 133, 0.28);"
      >
        Yeni Şifremi Belirle
      </a>
    </div>
    <div style="background-color: #fdf9ee; border: 1px solid #f3dfb0; border-radius: 12px; padding: 12px 16px; font-size: 12px; color: #713f12;">
      <strong>Not:</strong> Buton çalışmazsa aşağıdaki bağlantıyı kopyalayıp tarayıcınıza yapıştırabilirsiniz:<br/>
      <a href="${info.resetUrl}" style="color: #2f6f55; word-break: break-all;">${info.resetUrl}</a>
    </div>
    <p style="margin-top: 18px; font-size: 12px; color: #64748b;">
      Bu talebi siz oluşturmadıysanız bu e-postayı güvenle görmezden gelebilirsiniz.
    </p>
  `

  const html = await wrapEmailLayout(title, bodyHtml)
  return sendSafeMail(
    info.email,
    info.isLegacy
      ? 'DietBox — Yeni Sistem Şifrenizi Belirleyin'
      : 'DietBox — Şifre Yenileme Bağlantınız',
    html
  )
}

// 5. HAFTALIK MENÜ E-POSTASI (Üyeye Özel Paket Menüsü)
export async function sendWeeklyMenuEmail(info: {
  email: string
  customerName: string
  programLabel: string
  weekRangeLabel: string
  columns: string[]
  rows: { day: string; meals: string[] }[]
}) {
  const esc = (s: string) =>
    String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/\n/g, '<br/>')

  const headCells = [
    '<th style="padding:10px 8px;background:#0d1f18;color:#ffffff;font-size:11px;text-align:left;border:1px solid #1e3a2f;">Gün</th>',
    ...info.columns.map(
      (c) =>
        `<th style="padding:10px 8px;background:#51a885;color:#ffffff;font-size:11px;text-align:left;border:1px solid #3f8d6d;">${esc(c)}</th>`
    ),
  ].join('')

  const bodyRows = info.rows
    .map((r, idx) => {
      const bg = idx % 2 === 0 ? '#ffffff' : '#f8fcfa'
      const cells = [
        `<td style="padding:9px 8px;background:${bg};font-weight:700;color:#0d1f18;font-size:11px;vertical-align:top;border:1px solid #e2efe8;white-space:nowrap;">${esc(r.day)}</td>`,
        ...r.meals.map(
          (m) =>
            `<td style="padding:9px 8px;background:${bg};color:#334155;font-size:11px;line-height:1.45;vertical-align:top;border:1px solid #e2efe8;">${
              m ? esc(m) : '-'
            }</td>`
        ),
      ].join('')
      return `<tr>${cells}</tr>`
    })
    .join('')

  const bodyHtml = `
    <p>Merhaba <strong>${esc(info.customerName)}</strong>,</p>
    <p><strong>${esc(info.weekRangeLabel)}</strong> haftasına ait <strong>${esc(
    info.programLabel
  )}</strong> menünüz hazırlanmıştır. Afiyet olsun!</p>
    <div style="overflow-x:auto;margin:18px 0;">
      <table style="width:100%;border-collapse:collapse;border-radius:10px;overflow:hidden;">
        <thead><tr>${headCells}</tr></thead>
        <tbody>${bodyRows}</tbody>
      </table>
    </div>
    <p style="font-size:12px;color:#64748b;">
      Haftalık menünüzü dilediğiniz zaman sitemizdeki <strong>Hesabım</strong> panelinden de görüntüleyebilirsiniz.
    </p>
  `

  const html = await wrapEmailLayout(
    `Haftalık Menünüz Hazır (${info.weekRangeLabel})`,
    bodyHtml
  )

  return sendSafeMail(
    info.email,
    `DietBox Haftalık Menünüz: ${info.programLabel} (${info.weekRangeLabel})`,
    html
  )
}