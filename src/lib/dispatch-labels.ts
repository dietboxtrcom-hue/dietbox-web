// src/lib/dispatch-labels.ts

interface EditableLabel {
  uid: string
  orderId: string
  districtName: string
  neighborhoodName: string
  hasTempAddress: boolean
  name: string
  address: string
  courierNote: string
  phone: string
  origName: string
  origAddress: string
  origCourierNote: string
  origPhone: string
}

function normalizeSearchTR(val?: string | null): string {
  return String(val || '')
    .replace(/İ/g, 'i')
    .replace(/I/g, 'i')
    .replace(/ı/g, 'i')
    .toLocaleLowerCase('tr-TR')
    .replace(/\u0307/g, '')
    .trim()
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function isLabelDirty(lbl: EditableLabel): boolean {
  return (
    lbl.name.trim() !== lbl.origName ||
    lbl.address.trim() !== lbl.origAddress ||
    lbl.courierNote.trim() !== lbl.origCourierNote ||
    lbl.phone.trim() !== lbl.origPhone
  )
}

// Etiket önizlemesinde başa eklenen "İlçe / Mahalle — " ön ekini geri kaydederken temizler
function extractCleanFullAddress(lbl: EditableLabel): string {
  const raw = lbl.address.trim()
  const areaPrefix = [lbl.districtName, lbl.neighborhoodName].filter(Boolean).join(' / ')
  if (areaPrefix) {
    const patterns = [`${areaPrefix} — `, `${areaPrefix} —`, `${areaPrefix} - `, `${areaPrefix} -`]
    for (const p of patterns) {
      if (raw.startsWith(p)) {
        return raw.slice(p.length).trim()
      }
    }
  }
  return raw
}

function triggerThermalPrint(labels: EditableLabel[]) {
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
  <title> </title>
  <style>
    @page {
      size: 80mm 80mm;
      margin: 0mm !important;
    }
    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    html, body {
      margin: 0 !important;
      padding: 0 !important;
      width: 80mm;
      background: #ffffff;
      color: #000000;
      font-family: Arial, Helvetica, sans-serif;
    }
    .label {
      width: 76mm;
      height: 74mm;
      margin: 0 auto;
      padding: 3.5mm 4mm;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      overflow: hidden;
      page-break-inside: avoid;
      break-inside: avoid;
      page-break-after: always;
      break-after: page;
    }
    .label:last-child {
      page-break-after: auto;
      break-after: auto;
    }
    .name {
      font-size: 11.5pt;
      font-weight: 800;
      line-height: 1.18;
      text-transform: uppercase;
      border-bottom: 1.5px solid #000000;
      padding-bottom: 1.8mm;
      margin-bottom: 1.8mm;
      word-break: break-word;
    }
    .middle {
      flex: 1;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 1.8mm;
      overflow: hidden;
    }
    .address-box {
      overflow: hidden;
    }
    .field-title {
      font-size: 10.5pt;
      font-weight: 800;
      text-transform: uppercase;
    }
    .address-text {
      margin-top: 0.8mm;
      font-size: 10.5pt;
      font-weight: 800;
      line-height: 1.18;
      text-transform: uppercase;
      word-break: break-word;
    }
    .note-box {
      border: 1.5px solid #000000;
      border-radius: 1.5mm;
      padding: 1.2mm 1.8mm;
      font-size: 9.5pt;
      font-weight: 800;
      line-height: 1.18;
      text-transform: uppercase;
      word-break: break-word;
    }
    .phone-box {
      font-size: 11.5pt;
      font-weight: 800;
      line-height: 1.18;
      text-transform: uppercase;
      border-top: 1.5px solid #000000;
      padding-top: 1.8mm;
      margin-top: 1.8mm;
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

export function printDispatchLabels80x80(
  dispatchList: any[],
  selectedDate: string,
  onSaved?: () => void
) {
  if (!dispatchList || dispatchList.length === 0) {
    alert('Seçili tarih için yazdırılacak sevkiyat bulunmuyor.')
    return
  }

  let labels: EditableLabel[] = dispatchList.flatMap((item, idx) => {
    const order = item.orders || {}
    const orderId = String(order.id || item.order_id || '')
    const name = String(order.customer_name || '-').trim()
    const phone = String(order.customer_phone || '-').trim()
    const districtName = String(order.district_name || '').trim()
    const neighborhoodName = String(order.neighborhood_name || '').trim()

    const tempAddress = order.temp_address_changes?.[selectedDate]
    const tempNote = String(order.temp_address_notes?.[selectedDate] || '').trim()
    const baseCourierNote = String(order.courier_note || '').trim()

    const courierNote = tempNote || baseCourierNote

    const defaultAddress = [
      [districtName, neighborhoodName].filter(Boolean).join(' / '),
      order.full_address,
    ]
      .filter(Boolean)
      .join(' — ')

    const finalAddress = String(tempAddress || defaultAddress || '-').trim()
    const qty = Math.max(1, Number(item.package_quantity || 1))

    return Array.from({ length: qty }, (_, copyIdx) => ({
      uid: `lbl-${Date.now()}-${idx}-${copyIdx}`,
      orderId,
      districtName,
      neighborhoodName,
      hasTempAddress: Boolean(tempAddress),
      name,
      address: finalAddress,
      courierNote,
      phone,
      origName: name,
      origAddress: finalAddress,
      origCourierNote: courierNote,
      origPhone: phone,
    }))
  })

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

  const saveBtn = document.createElement('button')
  saveBtn.type = 'button'
  saveBtn.style.cssText =
    'background:#10b981;color:#ffffff;border:none;border-radius:10px;padding:9px 16px;font-size:12px;font-weight:800;cursor:pointer;transition:opacity 0.2s;'

  const updateSaveButtonState = (saving = false) => {
    const dirtyCount = new Set(
      labels.filter((l) => l.orderId && isLabelDirty(l)).map((l) => l.orderId)
    ).size

    if (saving) {
      saveBtn.disabled = true
      saveBtn.textContent = 'Kaydediliyor...'
      saveBtn.style.opacity = '0.7'
      return
    }

    saveBtn.disabled = dirtyCount === 0
    saveBtn.style.opacity = dirtyCount === 0 ? '0.45' : '1'
    saveBtn.style.cursor = dirtyCount === 0 ? 'default' : 'pointer'
    saveBtn.textContent =
      dirtyCount > 0 ? `Değişiklikleri Kaydet (${dirtyCount})` : 'Değişiklikleri Kaydet'
  }

  saveBtn.onclick = async () => {
    const dirtyByOrder = new Map<string, EditableLabel>()
    labels.forEach((l) => {
      if (l.orderId && isLabelDirty(l)) {
        dirtyByOrder.set(l.orderId, l)
      }
    })

    if (dirtyByOrder.size === 0) return

    updateSaveButtonState(true)
    let successCount = 0
    let failCount = 0

    for (const [orderId, lbl] of dirtyByOrder.entries()) {
      const payload: Record<string, any> = {
        orderId,
        customer_name: lbl.name.trim(),
        customer_phone: lbl.phone.trim(),
      }

      if (lbl.hasTempAddress) {
        payload.temp_address_date = selectedDate
        payload.temp_address_text = lbl.address.trim()
        payload.temp_address_note = lbl.courierNote.trim()
      } else {
        payload.full_address = extractCleanFullAddress(lbl)
        payload.courier_note = lbl.courierNote.trim()
      }

      try {
        const res = await fetch('/api/admin/operations', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'update_order_ops',
            payload,
          }),
        })

        if (res.ok) {
          successCount++
          labels.forEach((item) => {
            if (item.orderId === orderId) {
              item.origName = lbl.name.trim()
              item.origAddress = lbl.address.trim()
              item.origCourierNote = lbl.courierNote.trim()
              item.origPhone = lbl.phone.trim()
            }
          })
        } else {
          failCount++
        }
      } catch {
        failCount++
      }
    }

    renderCards()
    updateSaveButtonState(false)

    if (successCount > 0 && typeof onSaved === 'function') {
      onSaved()
    }

    if (failCount === 0) {
      alert(`${successCount} üyenin ad / adres / kurye notu değişikliği kalıcı olarak kaydedildi!`)
    } else {
      alert(`${successCount} kayıt güncellendi, ${failCount} kayıt güncellenemedi.`)
    }
  }

  const printBtn = document.createElement('button')
  printBtn.type = 'button'
  printBtn.textContent = 'Yazdır (80x80mm)'
  printBtn.style.cssText =
    'background:#eab130;color:#0f172a;border:none;border-radius:10px;padding:9px 18px;font-size:12px;font-weight:800;cursor:pointer;'
  printBtn.onclick = () => triggerThermalPrint(labels)

  const closeBtn = document.createElement('button')
  closeBtn.type = 'button'
  closeBtn.textContent = 'Kapat'
  closeBtn.style.cssText =
    'background:rgba(255,255,255,0.14);color:#ffffff;border:1px solid rgba(255,255,255,0.2);border-radius:10px;padding:9px 14px;font-size:12px;font-weight:700;cursor:pointer;'
  closeBtn.onclick = closeModal

  actionsWrap.append(searchInput, saveBtn, printBtn, closeBtn)
  topBar.append(titleWrap, actionsWrap)

  // Etiket Kartları Alanı
  const bodyArea = document.createElement('div')
  bodyArea.style.cssText = 'flex:1;overflow-y:auto;padding:20px;background:#f1f5f9;'

  const grid = document.createElement('div')
  grid.style.cssText =
    'max-width:1320px;margin:0 auto;display:grid;grid-template-columns:repeat(auto-fill,minmax(310px,1fr));gap:16px;'
  bodyArea.appendChild(grid)

  const renderCards = () => {
    const q = normalizeSearchTR(searchInput.value)
    subEl.textContent = `Toplam ${labels.length} etiket • Düzenlediğiniz alanları "Değişiklikleri Kaydet" ile üye kartına kaydedebilir veya doğrudan yazdırabilirsiniz.`
    grid.innerHTML = ''

    labels.forEach((lbl, index) => {
      const matches =
        !q ||
        normalizeSearchTR(lbl.name).includes(q) ||
        normalizeSearchTR(lbl.address).includes(q) ||
        normalizeSearchTR(lbl.courierNote).includes(q) ||
        normalizeSearchTR(lbl.phone).includes(q)

      if (!matches) return

      const dirty = isLabelDirty(lbl)

      const card = document.createElement('div')
      card.style.cssText = `background:#ffffff;border:1.5px solid ${
        dirty ? '#10b981' : '#cbd5e1'
      };border-radius:14px;padding:14px;display:flex;flex-direction:column;gap:8px;box-shadow:0 4px 12px rgba(15,23,42,0.06);`

      const cardHead = document.createElement('div')
      cardHead.style.cssText =
        'display:flex;align-items:center;justify-content:space-between;gap:8px;'

      const leftBadges = document.createElement('div')
      leftBadges.style.cssText = 'display:flex;align-items:center;gap:6px;'

      const badge = document.createElement('span')
      badge.textContent = `#${index + 1}`
      badge.style.cssText =
        'font-size:11px;font-weight:800;background:#0d1f18;color:#ffffff;padding:2px 8px;border-radius:6px;'

      const editedTag = document.createElement('span')
      editedTag.textContent = 'Düzenlendi'
      editedTag.style.cssText = `font-size:10px;font-weight:800;background:#d1fae5;color:#065f46;padding:2px 7px;border-radius:6px;display:${
        dirty ? 'inline-block' : 'none'
      };`

      leftBadges.append(badge, editedTag)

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
        updateSaveButtonState()
      }

      cardBtns.append(dupBtn, delBtn)
      cardHead.append(leftBadges, cardBtns)

      const syncCardState = () => {
        const nowDirty = isLabelDirty(lbl)
        card.style.borderColor = nowDirty ? '#10b981' : '#cbd5e1'
        editedTag.style.display = nowDirty ? 'inline-block' : 'none'
        updateSaveButtonState()
      }

      // Ad Soyad
      const nameInput = document.createElement('input')
      nameInput.type = 'text'
      nameInput.value = lbl.name
      nameInput.placeholder = 'Ad Soyad'
      nameInput.style.cssText =
        'width:100%;border:1px solid #cbd5e1;border-radius:8px;padding:7px 9px;font-size:13px;font-weight:800;text-transform:uppercase;color:#0f172a;'
      nameInput.oninput = (e) => {
        lbl.name = (e.target as HTMLInputElement).value
        syncCardState()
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
        syncCardState()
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
        syncCardState()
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
        syncCardState()
      }

      phoneWrap.append(phoneTag, phoneInput)
      card.append(cardHead, nameInput, addrLabel, addrArea, noteLabel, noteArea, phoneWrap)
      grid.appendChild(card)
    })
  }

  searchInput.oninput = renderCards
  renderCards()
  updateSaveButtonState()

  overlay.append(topBar, bodyArea)
  document.body.appendChild(overlay)
}