// src/lib/dispatch-labels.ts

interface EditableLabel {
  uid: string
  name: string
  address: string
  courierNote: string
  phone: string
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function triggerThermalPrint(labels: EditableLabel[], selectedDate: string) {
  if (labels.length === 0) {
    alert('Yazdırılacak etiket kalmadı.')
    return
  }

  const labelsHtml = labels
    .map((lbl) => {
      const name = lbl.name.trim() || '-'
      const address = lbl.address.trim() || '-'
      const note = lbl.courierNote.trim()
      const phone = lbl.phone.trim() || '-'

      return `
        <section class="label">
          <div class="name">${escapeHtml(name)}</div>
          <div class="middle">
            <div class="address-box">
              <span class="field-title">ADRES:</span>
              <div class="address-text">${escapeHtml(address)}</div>
            </div>
            ${
              note
                ? `<div class="note-box"><span class="field-title">KURYE NOTU:</span> ${escapeHtml(
                    note
                  )}</div>`
                : ''
            }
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
      padding: 4.5mm;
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
      font-size: 12pt;
      font-weight: 800;
      line-height: 1.18;
      text-transform: uppercase;
      border-bottom: 1.5px solid #000000;
      padding-bottom: 2mm;
      margin-bottom: 2mm;
      word-break: break-word;
    }
    .middle {
      flex: 1;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 2mm;
      overflow: hidden;
    }
    .address-box {
      overflow: hidden;
    }
    .field-title {
      font-weight: 800;
    }
    .address-text {
      margin-top: 0.8mm;
      font-size: 9.5pt;
      font-weight: 600;
      line-height: 1.3;
      word-break: break-word;
    }
    .note-box {
      border: 1.2px solid #000000;
      border-radius: 1.5mm;
      padding: 1.5mm 2mm;
      font-size: 8.5pt;
      font-weight: 700;
      line-height: 1.25;
      word-break: break-word;
    }
    .phone-box {
      font-size: 11pt;
      font-weight: 800;
      border-top: 1.5px solid #000000;
      padding-top: 2mm;
      margin-top: 2mm;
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

export function printDispatchLabels80x80(dispatchList: any[], selectedDate: string) {
  if (!dispatchList || dispatchList.length === 0) {
    alert('Seçili tarih için yazdırılacak sevkiyat bulunmuyor.')
    return
  }

  let labels: EditableLabel[] = dispatchList.map((item, idx) => {
    const order = item.orders || {}
    const name = String(order.customer_name || '-').trim()
    const phone = String(order.customer_phone || '-').trim()
    const courierNote = String(order.courier_note || '').trim()

    const tempAddress = order.temp_address_changes?.[selectedDate]
    const defaultAddress = [
      [order.district_name, order.neighborhood_name].filter(Boolean).join(' / '),
      order.full_address,
    ]
      .filter(Boolean)
      .join(' — ')

    const finalAddress = String(tempAddress || defaultAddress || '-').trim()

    return {
      uid: `lbl-${Date.now()}-${idx}`,
      name,
      address: finalAddress,
      courierNote,
      phone,
    }
  })

  // Varsa açık eski önizleme modalını temizle
  const existingModal = document.getElementById('dietbox-label-editor-modal')
  if (existingModal) existingModal.remove()

  const prevOverflow = document.body.style.overflow
  document.body.style.overflow = 'hidden'

  const overlay = document.createElement('div')
  overlay.id = 'dietbox-label-editor-modal'
  overlay.style.cssText =
    'position:fixed;inset:0;z-index:9999;background:rgba(15,23,42,0.78);backdrop-filter:blur(4px);display:flex;flex-direction:column;font-family:Inter,system-ui,-apple-system,sans-serif;'

  const closeModal = () => {
    window.removeEventListener('keydown', onKeyDown)
    document.body.style.overflow = prevOverflow
    overlay.remove()
  }

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') closeModal()
  }
  window.addEventListener('keydown', onKeyDown)

  // Üst Kontrol Çubuğu
  const topBar = document.createElement('div')
  topBar.style.cssText =
    'background:#0d1f18;color:#ffffff;padding:14px 20px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;border-bottom:1px solid rgba(255,255,255,0.12);'

  const titleWrap = document.createElement('div')
  const titleEl = document.createElement('div')
  titleEl.style.cssText = 'font-size:15px;font-weight:800;'
  titleEl.textContent = `80×80 mm Etiket Önizleme & Düzenleme — ${selectedDate}`

  const subEl = document.createElement('div')
  subEl.style.cssText = 'font-size:12px;color:#a7f3d0;margin-top:2px;'
  titleWrap.append(titleEl, subEl)

  const actionsWrap = document.createElement('div')
  actionsWrap.style.cssText = 'display:flex;flex-wrap:wrap;align-items:center;gap:8px;'

  const searchInput = document.createElement('input')
  searchInput.type = 'text'
  searchInput.placeholder = 'Üye veya adres ara...'
  searchInput.style.cssText =
    'background:#ffffff;color:#0f172a;border:none;border-radius:10px;padding:8px 12px;font-size:12px;font-weight:600;width:210px;outline:none;'

  const printBtn = document.createElement('button')
  printBtn.type = 'button'
  printBtn.textContent = 'Yazdır (80x80mm)'
  printBtn.style.cssText =
    'background:#eab130;color:#0f172a;border:none;border-radius:10px;padding:9px 18px;font-size:12px;font-weight:800;cursor:pointer;'
  printBtn.onclick = () => triggerThermalPrint(labels, selectedDate)

  const closeBtn = document.createElement('button')
  closeBtn.type = 'button'
  closeBtn.textContent = 'Kapat'
  closeBtn.style.cssText =
    'background:rgba(255,255,255,0.14);color:#ffffff;border:1px solid rgba(255,255,255,0.2);border-radius:10px;padding:9px 14px;font-size:12px;font-weight:700;cursor:pointer;'
  closeBtn.onclick = closeModal

  actionsWrap.append(searchInput, printBtn, closeBtn)
  topBar.append(titleWrap, actionsWrap)

  // Etiket Kartları Alanı
  const bodyArea = document.createElement('div')
  bodyArea.style.cssText =
    'flex:1;overflow-y:auto;padding:20px;background:#f1f5f9;'

  const grid = document.createElement('div')
  grid.style.cssText =
    'max-width:1320px;margin:0 auto;display:grid;grid-template-columns:repeat(auto-fill,minmax(310px,1fr));gap:16px;'
  bodyArea.appendChild(grid)

  const renderCards = () => {
    const q = searchInput.value.trim().toLocaleLowerCase('tr-TR')
    subEl.textContent = `Toplam ${labels.length} etiket yazdırılacak • İstediğiniz etiketi düzenleyip ardından Yazdır butonuna basabilirsiniz.`
    grid.innerHTML = ''

    labels.forEach((lbl, index) => {
      const matches =
        !q ||
        lbl.name.toLocaleLowerCase('tr-TR').includes(q) ||
        lbl.address.toLocaleLowerCase('tr-TR').includes(q) ||
        lbl.courierNote.toLocaleLowerCase('tr-TR').includes(q) ||
        lbl.phone.toLocaleLowerCase('tr-TR').includes(q)

      if (!matches) return

      const card = document.createElement('div')
      card.style.cssText =
        'background:#ffffff;border:1.5px solid #cbd5e1;border-radius:14px;padding:14px;display:flex;flex-direction:column;gap:8px;box-shadow:0 4px 12px rgba(15,23,42,0.06);'

      const cardHead = document.createElement('div')
      cardHead.style.cssText =
        'display:flex;align-items:center;justify-content:space-between;gap:8px;'

      const badge = document.createElement('span')
      badge.textContent = `#${index + 1}`
      badge.style.cssText =
        'font-size:11px;font-weight:800;background:#0d1f18;color:#ffffff;padding:2px 8px;border-radius:6px;'

      const cardBtns = document.createElement('div')
      cardBtns.style.cssText = 'display:flex;gap:6px;'

      const dupBtn = document.createElement('button')
      dupBtn.type = 'button'
      dupBtn.textContent = '+1 Kopya'
      dupBtn.style.cssText =
        'font-size:11px;font-weight:700;background:#ecfdf5;color:#065f46;border:1px solid #a7f3d0;padding:3px 8px;border-radius:6px;cursor:pointer;'
      dupBtn.onclick = () => {
        labels.splice(index + 1, 0, {
          ...lbl,
          uid: `lbl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        })
        renderCards()
      }

      const delBtn = document.createElement('button')
      delBtn.type = 'button'
      delBtn.textContent = 'Kaldır'
      delBtn.style.cssText =
        'font-size:11px;font-weight:700;background:#fef2f2;color:#b91c1c;border:1px solid #fecaca;padding:3px 8px;border-radius:6px;cursor:pointer;'
      delBtn.onclick = () => {
        labels = labels.filter((x) => x.uid !== lbl.uid)
        renderCards()
      }

      cardBtns.append(dupBtn, delBtn)
      cardHead.append(badge, cardBtns)

      // Ad Soyad
      const nameInput = document.createElement('input')
      nameInput.type = 'text'
      nameInput.value = lbl.name
      nameInput.placeholder = 'Ad Soyad'
      nameInput.style.cssText =
        'width:100%;border:1px solid #cbd5e1;border-radius:8px;padding:7px 9px;font-size:13px;font-weight:800;text-transform:uppercase;color:#0f172a;'
      nameInput.oninput = (e) => {
        lbl.name = (e.target as HTMLInputElement).value
      }

      // Adres
      const addrLabel = document.createElement('label')
      addrLabel.textContent = 'ADRES'
      addrLabel.style.cssText = 'font-size:10px;font-weight:800;color:#475569;margin-top:2px;'

      const addrArea = document.createElement('textarea')
      addrArea.rows = 3
      addrArea.value = lbl.address
      addrArea.placeholder = 'Açık teslimat adresi...'
      addrArea.style.cssText =
        'width:100%;border:1px solid #cbd5e1;border-radius:8px;padding:7px 9px;font-size:12px;font-weight:600;color:#0f172a;resize:vertical;line-height:1.35;'
      addrArea.oninput = (e) => {
        lbl.address = (e.target as HTMLTextAreaElement).value
      }

      // Kurye Notu
      const noteLabel = document.createElement('label')
      noteLabel.textContent = 'KURYE NOTU (Boşsa etikette çıkmaz)'
      noteLabel.style.cssText = 'font-size:10px;font-weight:800;color:#b45309;'

      const noteArea = document.createElement('textarea')
      noteArea.rows = 2
      noteArea.value = lbl.courierNote
      noteArea.placeholder = 'Örn: Zile basmayın, kapı şifresi 1234, en geç 08:00...'
      noteArea.style.cssText =
        'width:100%;border:1px solid #fcd34d;background:#fffbeb;border-radius:8px;padding:7px 9px;font-size:11.5px;font-weight:700;color:#78350f;resize:vertical;line-height:1.3;'
      noteArea.oninput = (e) => {
        lbl.courierNote = (e.target as HTMLTextAreaElement).value
      }

      // Telefon
      const phoneWrap = document.createElement('div')
      phoneWrap.style.cssText = 'display:flex;align-items:center;gap:6px;margin-top:2px;'

      const phoneTag = document.createElement('span')
      phoneTag.textContent = 'TEL:'
      phoneTag.style.cssText = 'font-size:11px;font-weight:800;color:#0f172a;'

      const phoneInput = document.createElement('input')
      phoneInput.type = 'text'
      phoneInput.value = lbl.phone
      phoneInput.placeholder = '05XX XXX XX XX'
      phoneInput.style.cssText =
        'flex:1;border:1px solid #cbd5e1;border-radius:8px;padding:6px 9px;font-size:12px;font-weight:800;color:#0f172a;'
      phoneInput.oninput = (e) => {
        lbl.phone = (e.target as HTMLInputElement).value
      }

      phoneWrap.append(phoneTag, phoneInput)
      card.append(cardHead, nameInput, addrLabel, addrArea, noteLabel, noteArea, phoneWrap)
      grid.appendChild(card)
    })
  }

  searchInput.oninput = renderCards
  renderCards()

  overlay.append(topBar, bodyArea)
  document.body.appendChild(overlay)
}