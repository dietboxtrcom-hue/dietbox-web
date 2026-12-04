// src/lib/dispatch-labels.ts

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function printDispatchLabels80x80(dispatchList: any[], selectedDate: string) {
  if (!dispatchList || dispatchList.length === 0) {
    alert('Seçili tarih için yazdırılacak sevkiyat bulunmuyor.')
    return
  }

  const labelsHtml = dispatchList
    .map((item) => {
      const order = item.orders || {}
      const name = String(order.customer_name || '-').trim()
      const phone = String(order.customer_phone || '-').trim()

      const tempAddress = order.temp_address_changes?.[selectedDate]
      const defaultAddress = [
        [order.district_name, order.neighborhood_name].filter(Boolean).join(' / '),
        order.full_address,
      ]
        .filter(Boolean)
        .join(' — ')

      const finalAddress = String(tempAddress || defaultAddress || '-').trim()

      return `
        <section class="label">
          <div class="name">${escapeHtml(name)}</div>
          <div class="address-box">
            <span class="field-title">ADRES:</span>
            <div class="address-text">${escapeHtml(finalAddress)}</div>
          </div>
          <div class="phone-box">
            <span class="field-title">TEL:</span> ${escapeHtml(phone)}
          </div>
        </section>
      `
    })
    .join('')

  const html = `<!DOCTYPE html>
<html lang="tr">
<head>
  <meta charset="utf-8" />
  <title>DietBox Etiketler (${escapeHtml(selectedDate)})</title>
  <style>
    @page {
      size: 80mm 80mm;
      margin: 0;
    }
    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    html, body {
      margin: 0;
      padding: 0;
      width: 80mm;
      background: #ffffff;
      color: #000000;
      font-family: Arial, Helvetica, sans-serif;
    }
    .label {
      width: 80mm;
      height: 80mm;
      padding: 5mm;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      overflow: hidden;
      page-break-after: always;
      break-after: page;
    }
    .label:last-child {
      page-break-after: auto;
      break-after: auto;
    }
    .name {
      font-size: 13pt;
      font-weight: 800;
      line-height: 1.2;
      text-transform: uppercase;
      border-bottom: 1.5px solid #000000;
      padding-bottom: 2.5mm;
      margin-bottom: 2.5mm;
      word-break: break-word;
    }
    .address-box {
      flex: 1;
      overflow: hidden;
    }
    .field-title {
      font-weight: 800;
    }
    .address-text {
      margin-top: 1mm;
      font-size: 10pt;
      font-weight: 600;
      line-height: 1.35;
      word-break: break-word;
    }
    .phone-box {
      font-size: 11.5pt;
      font-weight: 800;
      border-top: 1.5px solid #000000;
      padding-top: 2.5mm;
      margin-top: 2.5mm;
      white-space: nowrap;
    }
  </style>
</head>
<body>
  ${labelsHtml}
</body>
</html>`

  const existing = document.getElementById('dietbox-label-print-frame')
  if (existing) existing.remove()

  const iframe = document.createElement('iframe')
  iframe.id = 'dietbox-label-print-frame'
  iframe.style.position = 'fixed'
  iframe.style.right = '0'
  iframe.style.bottom = '0'
  iframe.style.width = '0'
  iframe.style.height = '0'
  iframe.style.border = '0'
  document.body.appendChild(iframe)

  const doc = iframe.contentWindow?.document
  if (!doc) return

  doc.open()
  doc.write(html)
  doc.close()

  setTimeout(() => {
    iframe.contentWindow?.focus()
    iframe.contentWindow?.print()
  }, 200)
}