// src/components/admin/MemberTrackingBoard.tsx
'use client'

import { useMemo, useState } from 'react'
import { addDays, differenceInCalendarDays, format, parseISO } from 'date-fns'
import { formatTRY } from '@/lib/pricing-engine'
import { getEffectiveDeliveryEndDate } from '@/lib/calendar-engine'
import { getShortPackageName, extractDietitianAndCalorieNote } from '@/lib/dispatch-excel'
import {
  Search,
  MessageSquarePlus,
  Edit3,
  CheckCircle2,
  Snowflake,
  AlertTriangle,
  Wallet,
  CalendarClock,
  Sparkles,
  RefreshCw,
  MapPin,
  X,
  Save,
  Trash2,
  Play,
} from 'lucide-react'

interface Props {
  orders: any[]
  deliveries: any[]
  packages?: any[]
  onOpenManualOrder: () => void
  onRefresh: () => void | Promise<void>
}

type BoardTab = 'ending' | 'starting' | 'frozen' | 'special' | 'balances'
type TempAddrMode = 'single' | 'weekends' | 'multi'

const SCHEDULE_LABELS: Record<string, string> = {
  every_day_sat_double: 'H.Sonu Dahil',
  except_sunday: 'Pazar Hariç',
  weekdays_only: 'H.Sonu Hariç',
}

const WEEKDAY_NAMES: Record<number, string> = {
  1: 'Pzt',
  2: 'Sal',
  3: 'Çar',
  4: 'Per',
  5: 'Cum',
  6: 'Cmt',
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

function formatDateTR(dateStr?: string | null): string {
  if (!dateStr) return '-'
  try {
    return format(parseISO(String(dateStr).slice(0, 10)), 'dd.MM.yyyy')
  } catch {
    return String(dateStr)
  }
}

function formatShortDayTR(dateStr?: string | null): string {
  if (!dateStr) return ''
  try {
    const d = parseISO(String(dateStr).slice(0, 10))
    const dow = d.getDay()
    return WEEKDAY_NAMES[dow] || (dow === 0 ? 'Paz' : '')
  } catch {
    return ''
  }
}

function formatDateTimeTR(dateStr?: string | null): string {
  if (!dateStr) return '-'
  try {
    return new Date(dateStr).toLocaleString('tr-TR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  } catch {
    return String(dateStr)
  }
}

function hasFixedDaysInTitle(title: string): boolean {
  return /\b\d+\s*(günlük|gunluk|gün|gun)\b/i.test(String(title || ''))
}

function extractFixedDaysFromTitle(title: string): number {
  const m = String(title || '').match(/\b(\d+)\s*(günlük|gunluk|gün|gun)\b/i)
  return m ? Number(m[1]) || 0 : 0
}

function buildConvertedTitle(pkgName: string, daysStr: string): string {
  if (!pkgName) return ''
  const cleanDays = daysStr.trim()
  if (hasFixedDaysInTitle(pkgName)) {
    const fixedDays = extractFixedDaysFromTitle(pkgName)
    const enteredDays = parseInt(cleanDays, 10) || 0
    if (!enteredDays || enteredDays === fixedDays) return pkgName
    // 21 Günlük dışındaki "5 Günlük ..." gibi başlıkların gün sayısını güncelle
    if (/^\d+\s*(günlük|gunluk|gün|gun)\b/i.test(pkgName) && fixedDays !== 21) {
      return pkgName.replace(/^\d+\s*(günlük|gunluk|gün|gun)\b/i, `${enteredDays} Günlük`)
    }
    return `${pkgName} (${enteredDays} Günlük)`
  }
  return cleanDays ? `${pkgName} (${cleanDays} Günlük)` : pkgName
}

function isFixedCaloriePackage(order: any, shortPackageTitle?: string): boolean {
  const t = String(shortPackageTitle || order?.package_title || '').toLocaleLowerCase('tr-TR')
  if (!t) return false

  const fixedKeywords = [
    'ofis',
    'office',
    'aralıklı oruç',
    'aralikli oruc',
    'intermittent',
    'fasting',
    'ketojenik',
    'keto',
    'sporcu',
    'detoks',
    'detox',
    'hafifleme',
    'juice',
    'kavanoz',
    'tatlı',
    'tatli',
    'shot',
    'salata',
    'tek öğün',
    'tek ogun',
    'kahvaltı',
    'kahvalti',
    'çorba',
    'corba',
    'ramazan',
  ]

  if (fixedKeywords.some((k) => t.includes(k))) return true

  if (/(^|\s|\()21(\s|günlük|gunluk|$|\))/.test(t)) return true

  if (
    /\b(3|5|7)\s*(günlük|gunluk)\b/.test(t) &&
    (t.includes('katı') ||
      t.includes('kati') ||
      t.includes('sıvı') ||
      t.includes('sivi') ||
      t.includes('bahar') ||
      t.includes('yaz'))
  ) {
    return true
  }

  return false
}

function isSpecialTabOrder(o: any): boolean {
  if (o.status !== 'active') return false
  if (String(o.order_number || '').startsWith('WP-BAK-')) return false
  // Paketi bitmiş (bitiş tarihi geçmiş ve kalan günü 0 olan) üyeleri Juice/Telafi/Özel sekmesinden gizle
  if (Number(o.daysUntilEnd ?? 0) < 0 && Number(o.remainingDays ?? 0) <= 0) return false

  if (Array.isArray(o.excluded_weekdays) && o.excluded_weekdays.length > 0) return true
  if (o.temp_address_changes && Object.keys(o.temp_address_changes).length > 0) return true

  const note = String(o.special_ops_note || '').toLocaleLowerCase('tr-TR').trim()
  if (!note) return false
  return (
    note.includes('juice') ||
    note.includes('telafi') ||
    note.includes('cuma 3 paket') ||
    note.includes('belirli gün') ||
    note.includes('yemek paketi alacak')
  )
}

export default function MemberTrackingBoard({
  orders,
  deliveries,
  packages = [],
  onOpenManualOrder,
  onRefresh,
}: Props) {
  const [tab, setTab] = useState<BoardTab>('ending')
  const [search, setSearch] = useState('')
  const [scheduleFilter, setScheduleFilter] = useState<string>('all')
  const [editingOrder, setEditingOrder] = useState<any | null>(null)
  const [savingEdit, setSavingEdit] = useState(false)

  const [showConvertPackage, setShowConvertPackage] = useState(false)
  const [convertTargetPkg, setConvertTargetPkg] = useState('')
  const [convertDays, setConvertDays] = useState('')
  const [convertEffectiveDate, setConvertEffectiveDate] = useState('')
  const [cancelScheduledConvert, setCancelScheduledConvert] = useState(false)

  const [showTempAddress, setShowTempAddress] = useState(false)
  const [tempAddrMode, setTempAddrMode] = useState<TempAddrMode>('weekends')
  const [tempAddrDate, setTempAddrDate] = useState('')
  const [selectedTempDates, setSelectedTempDates] = useState<string[]>([])
  const [tempAddrText, setTempAddrText] = useState('')
  const [tempAddrNote, setTempAddrNote] = useState('')
  const [applyingTempAddr, setApplyingTempAddr] = useState(false)

  // Kalıcı donduranı geri başlatma modalı
  const [resumeOrder, setResumeOrder] = useState<any | null>(null)
  const [resumeStartDate, setResumeStartDate] = useState('')
  const [resumeDays, setResumeDays] = useState('')
  const [resumeScheduleType, setResumeScheduleType] = useState('every_day_sat_double')
  const [resuming, setResuming] = useState(false)

  // Düzenle modalında teslimat planı değiştirme
  const [showChangeSchedule, setShowChangeSchedule] = useState(false)
  const [targetScheduleType, setTargetScheduleType] = useState('every_day_sat_double')
  const [changingSchedule, setChangingSchedule] = useState(false)

  const todayStr = format(new Date(), 'yyyy-MM-dd')

  const enrichedOrders = useMemo(() => {
    const delMap = new Map<string, any[]>()
    deliveries.forEach((d) => {
      const list = delMap.get(d.order_id) || []
      list.push(d)
      delMap.set(d.order_id, list)
    })

    return orders.map((o) => {
      const list = delMap.get(o.id) || []
      const remainingDeliveries = list.filter(
        (d) => d.status === 'scheduled' && d.delivery_date >= todayStr
      )
      const frozenDeliveries = list.filter((d) => d.status === 'frozen')
      const remainingDays = remainingDeliveries.reduce(
        (sum, d) => sum + Number(d.package_quantity || 1),
        0
      )
      const latestActiveDelivery = list
        .filter((d) => ['scheduled', 'preparing', 'delivered'].includes(d.status))
        .reduce<any | null>((latest, d) => {
          const dStr = String(d.delivery_date || '').slice(0, 10)
          const lStr = String(latest?.delivery_date || '').slice(0, 10)
          return dStr > lStr ? d : latest
        }, null)
      const effectiveEndDate =
        getEffectiveDeliveryEndDate(latestActiveDelivery, o.delivery_schedule_type) ||
        o.estimated_end_date
      const daysUntilEnd = effectiveEndDate
        ? differenceInCalendarDays(parseISO(effectiveEndDate), parseISO(todayStr))
        : 999

      const shortPackage = getShortPackageName(o.package_title || '')
      const scheduledPkgObj = o.changed_fields?.scheduled_package
      const scheduledShortPackage = scheduledPkgObj?.target_title
        ? getShortPackageName(scheduledPkgObj.target_title)
        : ''

      const dietitianSummary = extractDietitianAndCalorieNote(o)
      const isFixedCalorie = isFixedCaloriePackage(o, shortPackage)
      const normalizedSummary = normalizeSearchTR(dietitianSummary)
      const normalizedDietitianNote = normalizeSearchTR(o.dietitian_note)
      const normalizedTitle = normalizeSearchTR(o.package_title)

      const calorieRegex =
        /\b(1000|1100|1200|1300|1400|1500|1600|1700|1800|2000|2200|2500|3000)\b/

      const summaryHasCalorieNumber = calorieRegex.test(normalizedSummary)
      const noteHasCalorieNumber = calorieRegex.test(normalizedDietitianNote)

      const summarySaysPending =
        !summaryHasCalorieNumber &&
        (normalizedSummary.includes('diyetisyen') ||
          normalizedSummary.includes('belirlesin') ||
          normalizedSummary.includes('belirlenecek') ||
          normalizedSummary.includes('secsin'))

      const isPendingDietitian =
        summarySaysPending ||
        (!summaryHasCalorieNumber &&
          !noteHasCalorieNumber &&
          (normalizedDietitianNote.includes('diyetisyen') ||
            normalizedDietitianNote.includes('belirlesin') ||
            (!normalizedDietitianNote && normalizedTitle.includes('diyetisyen belirlesin'))))

      const needsCalorie =
        summarySaysPending ||
        (!isFixedCalorie && (dietitianSummary === '-' || isPendingDietitian))

      return {
        ...o,
        estimated_end_date: effectiveEndDate,
        shortPackage,
        scheduledShortPackage,
        scheduledEffectiveDate: scheduledPkgObj?.effective_date || '',
        previousShortPackage: o.previous_package_title
          ? getShortPackageName(o.previous_package_title)
          : '',
        dietitianSummary,
        isFixedCalorie,
        needsCalorie,
        remainingDays,
        frozenCount: frozenDeliveries.length,
        daysUntilEnd,
      }
    })
  }, [orders, deliveries, todayStr])

  const editingOrderScheduledDates = useMemo(() => {
    if (!editingOrder) return []
    const list = deliveries
      .filter(
        (d) =>
          d.order_id === editingOrder.id &&
          d.status === 'scheduled' &&
          String(d.delivery_date || '') >= todayStr
      )
      .map((d) => String(d.delivery_date).slice(0, 10))
    return Array.from(new Set(list)).sort()
  }, [editingOrder, deliveries, todayStr])

  const editingOrderSaturdayDates = useMemo(
    () =>
      editingOrderScheduledDates.filter((d) => {
        try {
          return parseISO(d).getDay() === 6
        } catch {
          return false
        }
      }),
    [editingOrderScheduledDates]
  )

  const counts = useMemo(() => {
    return {
      ending: enrichedOrders.filter((o) => o.status === 'active' && o.daysUntilEnd >= -1).length,
      starting: enrichedOrders.filter(
        (o) =>
          o.status === 'active' &&
          !String(o.order_number || '').startsWith('WP-BAK-') &&
          o.start_date &&
          o.start_date >= todayStr
      ).length,
      frozen: enrichedOrders.filter((o) => o.status === 'frozen').length,
      special: enrichedOrders.filter((o) => isSpecialTabOrder(o)).length,
      balances: enrichedOrders.filter((o) => Number(o.balance_due || 0) > 0).length,
      totalBalanceAmount: enrichedOrders.reduce((s, o) => s + Number(o.balance_due || 0), 0),
    }
  }, [enrichedOrders, todayStr])

  const visibleOrders = useMemo(() => {
    let list = [...enrichedOrders]

    if (tab === 'ending') {
      list = list.filter((o) => o.status === 'active' && o.daysUntilEnd >= -1)
    } else if (tab === 'starting') {
      list = list.filter(
        (o) =>
          o.status === 'active' &&
          !String(o.order_number || '').startsWith('WP-BAK-') &&
          o.start_date &&
          o.start_date >= todayStr
      )
    } else if (tab === 'frozen') {
      list = list.filter((o) => o.status === 'frozen')
    } else if (tab === 'special') {
      list = list.filter((o) => isSpecialTabOrder(o))
    } else if (tab === 'balances') {
      list = list.filter((o) => Number(o.balance_due || 0) > 0)
    }

    if (scheduleFilter !== 'all') {
      if (scheduleFilter === 'allergen') {
        list = list.filter((o) => Boolean((o.order_note || '').trim()))
      } else if (scheduleFilter === 'expiring_tomorrow') {
        list = list.filter((o) => o.daysUntilEnd === 1)
      } else if (scheduleFilter === 'missing_calorie') {
        list = list.filter((o) => o.needsCalorie)
      } else {
        list = list.filter((o) => o.delivery_schedule_type === scheduleFilter)
      }
    }

    const q = normalizeSearchTR(search)
    if (q) {
      list = list.filter(
        (o) =>
          normalizeSearchTR(o.order_number).includes(q) ||
          normalizeSearchTR(o.customer_name).includes(q) ||
          normalizeSearchTR(o.customer_phone).includes(q) ||
          normalizeSearchTR(o.shortPackage).includes(q) ||
          normalizeSearchTR(o.scheduledShortPackage).includes(q) ||
          normalizeSearchTR(o.previousShortPackage).includes(q) ||
          normalizeSearchTR(o.order_note).includes(q) ||
          normalizeSearchTR(o.courier_note).includes(q) ||
          normalizeSearchTR(o.dietitian_note).includes(q) ||
          normalizeSearchTR(o.special_ops_note).includes(q)
      )
    }

    if (tab === 'ending') {
      list.sort((a, b) => {
        if (a.daysUntilEnd !== b.daysUntilEnd) {
          return a.daysUntilEnd - b.daysUntilEnd
        }
        return String(b.created_at || '').localeCompare(String(a.created_at || ''))
      })
    } else {
      list.sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))
    }

    return list
  }, [enrichedOrders, tab, scheduleFilter, search, todayStr])

  const openEditModal = (order: any) => {
    const orderUpcoming = deliveries
      .filter(
        (d) =>
          d.order_id === order.id &&
          d.status === 'scheduled' &&
          String(d.delivery_date || '') >= todayStr
      )
      .map((d) => String(d.delivery_date).slice(0, 10))
      .sort()

    const defaultEffective =
      order.changed_fields?.scheduled_package?.effective_date ||
      orderUpcoming[0] ||
      format(addDays(new Date(), 1), 'yyyy-MM-dd')

    setEditingOrder({
      ...order,
      _originalPackageTitle: order.package_title || '',
      temp_address_changes: { ...(order.temp_address_changes || {}) },
      temp_address_notes: { ...(order.temp_address_notes || {}) },
    })
    setShowConvertPackage(Boolean(order.changed_fields?.scheduled_package?.target_title))
    setConvertTargetPkg('')
    setConvertDays(String(order.remainingDays || order.duration_days || ''))
    setConvertEffectiveDate(defaultEffective)
    setCancelScheduledConvert(false)
    setShowTempAddress(false)
    setShowChangeSchedule(false)
    setTargetScheduleType(order.delivery_schedule_type || 'every_day_sat_double')
    setTempAddrMode('weekends')
    setTempAddrDate('')
    setSelectedTempDates([])
    setTempAddrText('')
    setTempAddrNote('')
  }

  const getTargetTempDates = (): string[] => {
    if (tempAddrMode === 'weekends') return editingOrderSaturdayDates
    if (tempAddrMode === 'single') return tempAddrDate ? [tempAddrDate] : []
    return Array.from(new Set(selectedTempDates)).sort()
  }

  const toggleTempDateChip = (dateStr: string) => {
    setSelectedTempDates((prev) =>
      prev.includes(dateStr) ? prev.filter((d) => d !== dateStr) : [...prev, dateStr].sort()
    )
  }

  const toggleWeekdayDates = (weekday: number) => {
    const matching = editingOrderScheduledDates.filter((d) => {
      try {
        return parseISO(d).getDay() === weekday
      } catch {
        return false
      }
    })
    if (matching.length === 0) return

    const allAlreadySelected = matching.every((d) => selectedTempDates.includes(d))
    if (allAlreadySelected) {
      setSelectedTempDates((prev) => prev.filter((d) => !matching.includes(d)))
    } else {
      setSelectedTempDates((prev) => Array.from(new Set([...prev, ...matching])).sort())
    }
  }

  const handleApplyTempAddressesNow = async () => {
    if (!editingOrder) return
    const datesToApply = getTargetTempDates()
    const cleanAddr = tempAddrText.trim()
    const cleanNote = tempAddrNote.trim()

    if (datesToApply.length === 0) {
      alert('Lütfen en az bir tarih veya hafta günü seçin.')
      return
    }
    if (!cleanAddr) {
      alert('Lütfen seçili günlerde gidecek adresi yazın.')
      return
    }

    setApplyingTempAddr(true)
    try {
      const nextTemp = { ...(editingOrder.temp_address_changes || {}) }
      const nextTempNotes = { ...(editingOrder.temp_address_notes || {}) }
      let lastServerOrder: any = null

      for (const dStr of datesToApply) {
        const res = await fetch('/api/admin/operations', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'update_order_ops',
            payload: {
              orderId: editingOrder.id,
              temp_address_date: dStr,
              temp_address_text: cleanAddr,
              temp_address_note: cleanNote,
            },
          }),
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok) {
          alert(data.error || `${formatDateTR(dStr)} için kayıt yapılamadı.`)
          return
        }
        if (data.order) lastServerOrder = data.order
        nextTemp[dStr] = cleanAddr
        if (cleanNote) {
          nextTempNotes[dStr] = cleanNote
        } else {
          delete nextTempNotes[dStr]
        }
      }

      setEditingOrder((prev: any) =>
        prev
          ? {
              ...prev,
              ...(lastServerOrder || {}),
              temp_address_changes: lastServerOrder?.temp_address_changes || nextTemp,
              temp_address_notes: lastServerOrder?.temp_address_notes || nextTempNotes,
            }
          : prev
      )
      setTempAddrText('')
      setTempAddrNote('')
      setTempAddrDate('')
      setSelectedTempDates([])
      await onRefresh()
      alert(`${datesToApply.length} teslimat günü için özel adres ve not kaydedildi!`)
    } finally {
      setApplyingTempAddr(false)
    }
  }

  const syncConvertPreview = (pkgName: string, daysStr: string, effDate: string) => {
    if (!editingOrder) return
    if (!pkgName) {
      setEditingOrder((prev: any) => ({
        ...prev,
        package_title: prev._originalPackageTitle ?? prev.package_title,
      }))
      return
    }
    const nextTitle = buildConvertedTitle(pkgName, daysStr)
    const firstUpcoming = editingOrderScheduledDates[0] || todayStr
    const isFutureEffective = Boolean(effDate && effDate > firstUpcoming)

    setEditingOrder((prev: any) => ({
      ...prev,
      package_title: isFutureEffective
        ? prev._originalPackageTitle ?? prev.package_title
        : nextTitle,
    }))
  }

  const handleSaveOpsEdit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!editingOrder) return
    setSavingEdit(true)
    try {
      const pendingDates = showTempAddress && tempAddrText.trim() ? getTargetTempDates() : []
      const convertedTitle =
        showConvertPackage && convertTargetPkg
          ? buildConvertedTitle(convertTargetPkg, convertDays)
          : ''

      const payload: Record<string, any> = {
        orderId: editingOrder.id,
        customer_name: editingOrder.customer_name || '',
        customer_phone: editingOrder.customer_phone || '',
        customer_email: editingOrder.customer_email || '',
        package_title: editingOrder.package_title || '',
        district_name: editingOrder.district_name || '',
        neighborhood_name: editingOrder.neighborhood_name || '',
        full_address: editingOrder.full_address || '',
        dietitian_note: editingOrder.dietitian_note || '',
        order_note: editingOrder.order_note || '',
        courier_note: editingOrder.courier_note || '',
        special_ops_note: editingOrder.special_ops_note || '',
        balance_due: Number(editingOrder.balance_due) || 0,
      }

      if (cancelScheduledConvert) {
        payload.cancel_scheduled_package = true
      } else if (convertedTitle) {
        const parsedConvertDays =
          parseInt(convertDays, 10) || extractFixedDaysFromTitle(convertTargetPkg) || 0
        payload.scheduled_package_title = convertedTitle
        payload.package_effective_date = convertEffectiveDate || todayStr
        if (parsedConvertDays > 0) {
          payload.convert_days = parsedConvertDays
        }
      } else if (
        convertEffectiveDate &&
        editingOrder.package_title !== editingOrder._originalPackageTitle
      ) {
        payload.package_effective_date = convertEffectiveDate
      }

      if (pendingDates.length > 0) {
        payload.temp_address_date = pendingDates[0]
        payload.temp_address_text = tempAddrText.trim()
        payload.temp_address_note = tempAddrNote.trim()
      }

      const res = await fetch('/api/admin/operations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_order_ops',
          payload,
        }),
      })

      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        alert(data.error || 'Güncelleme başarısız.')
        return
      }

      for (let i = 1; i < pendingDates.length; i++) {
        await fetch('/api/admin/operations', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'update_order_ops',
            payload: {
              orderId: editingOrder.id,
              temp_address_date: pendingDates[i],
              temp_address_text: tempAddrText.trim(),
              temp_address_note: tempAddrNote.trim(),
            },
          }),
        })
      }

      setEditingOrder(null)
      await onRefresh()
    } finally {
      setSavingEdit(false)
    }
  }

  const handleDeleteTempAddress = async (orderId: string, dateKey: string) => {
    if (!confirm(`${formatDateTR(dateKey)} tarihli geçici adres kaydını silmek istiyor musunuz?`))
      return
    const res = await fetch('/api/admin/operations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'update_order_ops',
        payload: {
          orderId,
          temp_address_date: dateKey,
          temp_address_text: '',
          temp_address_note: '',
        },
      }),
    })
    const data = await res.json().catch(() => ({}))
    if (res.ok) {
      if (editingOrder && editingOrder.id === orderId) {
        const nextTemp = { ...(editingOrder.temp_address_changes || {}) }
        const nextNotes = { ...(editingOrder.temp_address_notes || {}) }
        delete nextTemp[dateKey]
        delete nextNotes[dateKey]
        setEditingOrder({
          ...editingOrder,
          temp_address_changes: data.order?.temp_address_changes || nextTemp,
          temp_address_notes: data.order?.temp_address_notes || nextNotes,
        })
      }
      await onRefresh()
    } else {
      alert(data.error || 'Kayıt silinemedi.')
    }
  }

  const handleClearBalance = async (orderId: string) => {
    if (!confirm('Bu üyenin kalan bakiyesini tahsil edildi (0 TL) olarak işaretlemek istiyor musunuz?'))
      return
    const res = await fetch('/api/admin/operations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'update_order_ops',
        payload: { orderId, balance_due: 0 },
      }),
    })
    if (res.ok) await onRefresh()
  }

  const openResumeModal = (order: any) => {
    const noteMatch = String(order.special_ops_note || '').match(/(\d+)\s*gün/i)
    const suggestedDays = noteMatch
      ? Number(noteMatch[1])
      : order.frozenCount > 0
      ? order.frozenCount
      : Number(order.duration_days || 1)

    setResumeOrder(order)
    setResumeStartDate(format(addDays(new Date(), 1), 'yyyy-MM-dd'))
    setResumeDays(String(suggestedDays))
    setResumeScheduleType(order.delivery_schedule_type || 'every_day_sat_double')
  }

  const handleResumeFrozenOrder = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!resumeOrder) return
    const daysNum = parseInt(resumeDays, 10)
    if (!daysNum || daysNum < 1) {
      alert('Geçerli bir kalan gün sayısı girin.')
      return
    }
    setResuming(true)
    try {
      const res = await fetch('/api/admin/operations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'resume_frozen_order',
          payload: {
            orderId: resumeOrder.id,
            startDate: resumeStartDate,
            remainingDays: daysNum,
            deliveryScheduleType: resumeScheduleType,
          },
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        alert(data.error || 'Sipariş geri başlatılamadı.')
        return
      }
      alert(
        `${resumeOrder.customer_name} tekrar aktifleştirildi!\nYeni Bitiş Tarihi: ${formatDateTR(
          data.estimatedEndDate
        )}`
      )
      setResumeOrder(null)
      await onRefresh()
    } finally {
      setResuming(false)
    }
  }

  const handleAdminChangeSchedule = async () => {
    if (!editingOrder) return
    if (
      !confirm(
        `Bu siparişin kalan tüm gelecek günleri "${
          SCHEDULE_LABELS[targetScheduleType] || targetScheduleType
        }" planına göre yeniden dizilsin mi?`
      )
    ) {
      return
    }
    setChangingSchedule(true)
    try {
      const res = await fetch('/api/admin/operations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'change_delivery_schedule',
          payload: {
            orderId: editingOrder.id,
            newScheduleType: targetScheduleType,
          },
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        alert(data.error || 'Teslimat planı değiştirilemedi.')
        return
      }
      alert(
        `Teslimat planı güncellendi!\nYeni Bitiş Tarihi: ${formatDateTR(data.estimatedEndDate)}`
      )
      setEditingOrder((prev: any) =>
        prev
          ? {
              ...prev,
              delivery_schedule_type: targetScheduleType,
              estimated_end_date: data.estimatedEndDate,
            }
          : prev
      )
      await onRefresh()
    } finally {
      setChangingSchedule(false)
    }
  }

  const activeTargetDatesCount = getTargetTempDates().length
  const firstUpcomingForEdit = editingOrderScheduledDates[0] || todayStr
  const isConvertFutureDated = Boolean(
    convertEffectiveDate && convertEffectiveDate > firstUpcomingForEdit
  )

  return (
    <div className="space-y-5">
      <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900">
            Üye Takip Panosu (Başlangıç / Bitiş / Dondurma / Bakiye)
          </h2>
          <p className="text-xs text-slate-500">
            Bitiş Takibi sekmesinde paketi yakında bitecekler en üstte, Yeni Başlayacaklar sekmesinde ise en yeni siparişler en üstte listelenir.
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenManualOrder}
          className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold px-4 py-3 rounded-xl inline-flex items-center gap-2 shadow-sm cursor-pointer transition"
        >
          <MessageSquarePlus className="w-4 h-4" />
          + WhatsApp / Manuel Sipariş Ekle
        </button>
      </div>

      {/* 5 ANA TAKİP SEKMESİ */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {[
          { id: 'ending', label: 'Bitiş Takibi (Aktif)', count: counts.ending, icon: CalendarClock },
          { id: 'starting', label: 'Yeni Başlayacaklar', count: counts.starting, icon: Sparkles },
          { id: 'frozen', label: 'Donduranlar (Kalıcı)', count: counts.frozen, icon: Snowflake },
          { id: 'special', label: 'Juice / Telafi / Özel', count: counts.special, icon: AlertTriangle },
          {
            id: 'balances',
            label: `Bakiyesi Kalanlar (${formatTRY(counts.totalBalanceAmount)})`,
            count: counts.balances,
            icon: Wallet,
          },
        ].map((item) => {
          const Icon = item.icon
          const active = tab === item.id
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id as BoardTab)}
              className={`p-3.5 rounded-2xl border text-left transition cursor-pointer ${
                active
                  ? 'bg-[#0d1f18] text-white border-[#0d1f18] shadow-md'
                  : 'bg-white text-slate-700 border-slate-200 hover:border-emerald-400'
              }`}
            >
              <div className="flex items-center justify-between">
                <Icon className={`w-4 h-4 ${active ? 'text-[#eab130]' : 'text-emerald-600'}`} />
                <span
                  className={`text-xs font-black px-2 py-0.5 rounded-full ${
                    active ? 'bg-white/15 text-white' : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {item.count}
                </span>
              </div>
              <span className="block text-xs font-bold mt-2 line-clamp-1">{item.label}</span>
            </button>
          )
        })}
      </div>

      {/* ARAMA VE HIZLI FİLTRE ÇUBUĞU */}
      <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { key: 'all', label: 'Tümü' },
            { key: 'expiring_tomorrow', label: 'Yarın Son' },
            { key: 'missing_calorie', label: 'Kalorisi Eksik' },
            { key: 'except_sunday', label: 'Pazar Hariç' },
            { key: 'weekdays_only', label: 'H.Sonu Hariç' },
            { key: 'allergen', label: 'Notu Olanlar' },
          ].map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => setScheduleFilter(f.key)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition ${
                scheduleFilter === f.key
                  ? f.key === 'missing_calorie'
                    ? 'bg-amber-500 text-white'
                    : 'bg-emerald-600 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Üye adı, DB- no, paket, not ara..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full border border-slate-300 rounded-xl pl-9 pr-3 py-2 text-xs"
          />
        </div>
      </div>

      {/* CANLI ÜYE TAKİP TABLOSU */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
              <th className="p-3">Üye &amp; Telefon</th>
              <th className="p-3">Tarih Aralığı &amp; Kalan</th>
              <th className="p-3">Paket &amp; Plan</th>
              <th className="p-3">Diyetisyen / Kalori &amp; Notlar</th>
              <th className="p-3">Özel Not / Özel Gün Adresleri / Bakiye</th>
              <th className="p-3 text-right">İşlem</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {visibleOrders.map((o) => {
              const excludedText =
                Array.isArray(o.excluded_weekdays) && o.excluded_weekdays.length > 0
                  ? o.excluded_weekdays.map((d: number) => WEEKDAY_NAMES[d] || d).join(', ') +
                    ' Hariç'
                  : ''
              const tempAddressEntries = (
                Object.entries(o.temp_address_changes || {}) as [string, string][]
              ).sort(([a], [b]) => a.localeCompare(b))
              const tempNotesMap: Record<string, string> = o.temp_address_notes || {}

              return (
                <tr key={o.id} className="hover:bg-slate-50/70">
                  <td className="p-3">
                    <strong className="text-slate-900 text-sm block">{o.customer_name}</strong>
                    <span className="text-[11px] text-slate-500 block">
                      {o.customer_phone} • {o.district_name}
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5 mt-1">
                      {o.order_number && (
                        <span className="text-[10px] font-extrabold bg-slate-100 text-slate-700 border border-slate-200 px-1.5 py-0.5 rounded">
                          {o.order_number}
                        </span>
                      )}
                      {o.created_at && (
                        <span className="text-[10px] font-medium text-slate-400">
                          Sipariş: {formatDateTimeTR(o.created_at)}
                        </span>
                      )}
                    </div>
                  </td>

                  <td className="p-3 whitespace-nowrap">
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold text-slate-800">
                        {formatDateTR(o.start_date)} &rarr;{' '}
                        <span
                          className={
                            o.daysUntilEnd >= 0 && o.daysUntilEnd <= 1
                              ? 'text-red-600 font-black'
                              : 'text-emerald-700'
                          }
                        >
                          {formatDateTR(o.estimated_end_date)}
                        </span>
                      </span>
                      {o.status === 'active' && o.daysUntilEnd === 1 && (
                        <span className="bg-red-100 text-red-700 border border-red-200 text-[10px] font-black px-2 py-0.5 rounded-full">
                          Yarın Son
                        </span>
                      )}
                      {o.status === 'active' && o.daysUntilEnd === 0 && (
                        <span className="bg-red-600 text-white text-[10px] font-black px-2 py-0.5 rounded-full">
                          Bugün Son
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] text-slate-500 block mt-0.5">
                      {o.duration_days} Günlük • <strong>{o.remainingDays} Gün Kaldı</strong>
                      {o.frozenCount > 0 && (
                        <span className="ml-1.5 text-blue-700 font-bold">
                          ({o.frozenCount} Dondurma)
                        </span>
                      )}
                    </span>
                  </td>

                  <td className="p-3">
                    <strong className="text-slate-900 block">{o.shortPackage}</strong>
                    {o.scheduledShortPackage && (
                      <span className="inline-block mt-1 bg-indigo-50 text-indigo-800 border border-indigo-200 text-[10px] font-bold px-2 py-0.5 rounded">
                        {formatDateTR(o.scheduledEffectiveDate)} itb: {o.scheduledShortPackage}
                      </span>
                    )}
                    {o.previousShortPackage && (
                      <span className="inline-block mt-1 bg-purple-50 text-purple-800 border border-purple-200 text-[10px] font-bold px-2 py-0.5 rounded">
                        Eski Paket: {o.previousShortPackage}
                      </span>
                    )}
                    <div className="flex flex-wrap gap-1 mt-1">
                      <span className="text-[10px] font-bold bg-slate-100 text-slate-700 px-2 py-0.5 rounded">
                        {SCHEDULE_LABELS[o.delivery_schedule_type] || 'H.Sonu Dahil'}
                      </span>
                      {excludedText && (
                        <span className="text-[10px] font-bold bg-amber-100 text-amber-900 px-2 py-0.5 rounded">
                          {excludedText}
                        </span>
                      )}
                    </div>
                  </td>

                  <td className="p-3 max-w-xs space-y-1">
                    {o.needsCalorie ? (
                      <span className="inline-block bg-amber-100 text-amber-900 border border-amber-300 px-2 py-0.5 rounded font-bold text-[10px]">
                        {o.dietitianSummary !== '-' ? o.dietitianSummary : 'Kalori Girilmedi'}
                      </span>
                    ) : o.dietitianSummary !== '-' ? (
                      <span className="block font-semibold text-emerald-800">
                        {o.dietitianSummary}
                      </span>
                    ) : (
                      <span className="text-[11px] text-slate-400">Sabit Kalori</span>
                    )}
                    {o.order_note && (
                      <span className="block bg-red-50 text-red-700 border border-red-200 px-2 py-1 rounded-lg font-bold text-[11px]">
                        Mutfak: {o.order_note}
                      </span>
                    )}
                    {o.courier_note && (
                      <span className="block bg-sky-50 text-sky-800 border border-sky-200 px-2 py-1 rounded-lg font-bold text-[11px]">
                        Kurye: {o.courier_note}
                      </span>
                    )}
                  </td>

                  <td className="p-3 space-y-1 max-w-xs">
                    {o.special_ops_note && (
                      <span className="block bg-amber-50 text-amber-900 border border-amber-200 px-2 py-0.5 rounded font-semibold text-[11px]">
                        {o.special_ops_note}
                      </span>
                    )}
                    {tempAddressEntries.slice(0, 3).map(([dKey, addrVal]) => (
                      <span
                        key={dKey}
                        className="block bg-indigo-50 text-indigo-900 border border-indigo-200 px-2 py-1 rounded text-[11px] font-semibold"
                      >
                        <strong className="text-indigo-700">
                          {formatDateTR(dKey)} ({formatShortDayTR(dKey)}):
                        </strong>{' '}
                        {addrVal}
                        {tempNotesMap[dKey] && (
                          <span className="block text-[10px] text-amber-800 font-bold mt-0.5">
                            Not: {tempNotesMap[dKey]}
                          </span>
                        )}
                      </span>
                    ))}
                    {tempAddressEntries.length > 3 && (
                      <span className="block text-[10px] font-bold text-indigo-700">
                        +{tempAddressEntries.length - 3} özel gün adresi daha (Düzenle&apos;den görün)
                      </span>
                    )}
                    {Number(o.balance_due || 0) > 0 && (
                      <div className="flex items-center gap-1.5">
                        <span className="bg-red-600 text-white font-extrabold px-2 py-0.5 rounded text-[11px]">
                          Bakiye: {formatTRY(o.balance_due)}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleClearBalance(o.id)}
                          title="Tahsil Edildi Olarak İşaretle"
                          className="text-emerald-700 hover:text-emerald-900 cursor-pointer"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </td>

                  <td className="p-3 text-right">
                    <div className="inline-flex items-center gap-1.5 justify-end">
                      {o.status === 'frozen' && (
                        <button
                          type="button"
                          onClick={() => openResumeModal(o)}
                          className="bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold px-3 py-1.5 rounded-lg inline-flex items-center gap-1 cursor-pointer transition"
                        >
                          <Play className="w-3.5 h-3.5" /> Geri Başlat
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openEditModal(o)}
                        className="bg-slate-900 hover:bg-emerald-600 text-white text-[11px] font-bold px-3 py-1.5 rounded-lg inline-flex items-center gap-1 cursor-pointer transition"
                      >
                        <Edit3 className="w-3.5 h-3.5" /> Düzenle
                      </button>
                    </div>
                  </td>
                </tr>
              )
            })}
            {visibleOrders.length === 0 && (
              <tr>
                <td colSpan={6} className="p-8 text-center text-slate-400">
                  Bu filtrede kayıtlı üye bulunmuyor.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* HIZLI DÜZENLEME MODALI */}
      {editingOrder && (
        <div className="fixed inset-0 bg-slate-950/70 z-50 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveOpsEdit}
            className="bg-white rounded-3xl max-w-2xl w-full p-6 space-y-4 shadow-2xl max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h3 className="font-extrabold text-slate-900">{editingOrder.customer_name}</h3>
                <span className="text-xs text-slate-500">
                  {editingOrder.order_number} • Değiştirilen Paket / Kalori / Adres Excel&apos;de sarı vurgulanır
                </span>
              </div>
              <button type="button" onClick={() => setEditingOrder(null)} className="cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setShowConvertPackage((prev) => !prev)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 border cursor-pointer transition ${
                  showConvertPackage
                    ? 'bg-purple-600 text-white border-purple-600'
                    : 'bg-purple-50 text-purple-800 border-purple-200 hover:bg-purple-100'
                }`}
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Paketi Çevir
              </button>

              <button
                type="button"
                onClick={() => setShowTempAddress((prev) => !prev)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 border cursor-pointer transition ${
                  showTempAddress
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-indigo-50 text-indigo-800 border-indigo-200 hover:bg-indigo-100'
                }`}
              >
                <MapPin className="w-3.5 h-3.5" />
                Hafta Sonu / Özel Gün Adresi &amp; Notu
              </button>

              {editingOrder.status === 'active' && (
                <button
                  type="button"
                  onClick={() => setShowChangeSchedule((prev) => !prev)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 border cursor-pointer transition ${
                    showChangeSchedule
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                  }`}
                >
                  <CalendarClock className="w-3.5 h-3.5" />
                  Teslimat Planını Değiştir
                </button>
              )}
            </div>

            {showChangeSchedule && (
              <div className="bg-emerald-50/70 border border-emerald-200 rounded-2xl p-4 space-y-3">
                <span className="block text-xs font-extrabold text-emerald-950">
                  Kalan Günlerin Teslimat Planını Değiştir (H.Sonu Hariç ↔ Dahil)
                </span>
                <div className="flex flex-col sm:flex-row gap-2">
                  <select
                    value={targetScheduleType}
                    onChange={(e) => setTargetScheduleType(e.target.value)}
                    className="flex-1 border border-emerald-300 bg-white rounded-xl px-3 py-2 text-xs font-bold"
                  >
                    <option value="every_day_sat_double">Her Gün (H.Sonu Dahil • Cmt 2 Paket)</option>
                    <option value="except_sunday">Pazar Hariç (Pzt - Cmt 1 Paket)</option>
                    <option value="weekdays_only">Hafta Sonu Hariç (Pzt - Cuma)</option>
                  </select>
                  <button
                    type="button"
                    disabled={changingSchedule}
                    onClick={handleAdminChangeSchedule}
                    className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold px-4 py-2 rounded-xl cursor-pointer transition"
                  >
                    {changingSchedule ? 'Güncelleniyor...' : 'Planı Uygula'}
                  </button>
                </div>
                <p className="text-[11px] text-emerald-800">
                  Mevcut Plan: <strong>{SCHEDULE_LABELS[editingOrder.delivery_schedule_type] || 'H.Sonu Dahil'}</strong>. Kalan paket sayısı korunarak yeni plana göre takvim otomatik yeniden dizilir.
                </p>
              </div>
            )}

            {showConvertPackage && (
              <div className="bg-purple-50/70 border border-purple-200 rounded-2xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="block text-xs font-extrabold text-purple-950">
                    Yeni Pakete Çevir (Eski paket altta farklı renkte saklanır):
                  </span>
                  {editingOrder.changed_fields?.scheduled_package?.target_title &&
                    !cancelScheduledConvert && (
                      <button
                        type="button"
                        onClick={() => setCancelScheduledConvert(true)}
                        className="text-[11px] font-bold text-red-600 hover:underline cursor-pointer"
                      >
                        Planlı Geçişi İptal Et
                      </button>
                    )}
                </div>

                {editingOrder.changed_fields?.scheduled_package?.target_title &&
                  !cancelScheduledConvert && (
                    <div className="bg-indigo-100/80 border border-indigo-300 rounded-xl px-3 py-2 text-[11px] text-indigo-950 font-semibold">
                      Mevcut Planlı Geçiş:{' '}
                      <strong>
                        {formatDateTR(editingOrder.changed_fields.scheduled_package.effective_date)}
                      </strong>{' '}
                      itibariyle{' '}
                      <strong>{editingOrder.changed_fields.scheduled_package.target_title}</strong>
                    </div>
                  )}

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                  <div className="sm:col-span-6">
                    <label className="block text-[11px] font-bold text-purple-900 mb-1">
                      Yeni Paket Seçin
                    </label>
                    <select
                      value={convertTargetPkg}
                      onChange={(e) => {
                        const val = e.target.value
                        const fixed = extractFixedDaysFromTitle(val)
                        const nextDays = fixed > 0 ? String(fixed) : convertDays
                        setConvertTargetPkg(val)
                        if (fixed > 0) setConvertDays(nextDays)
                        setCancelScheduledConvert(false)
                        syncConvertPreview(val, nextDays, convertEffectiveDate)
                      }}
                      className="w-full border border-purple-300 bg-white rounded-xl px-3 py-2 text-xs font-bold"
                    >
                      <option value="">-- Hazır Paketlerden Seçin --</option>
                      {packages.map((p) => (
                        <option key={p.id} value={p.title}>
                          {p.title}
                        </option>
                      ))}
                      <option value="Özel Menü">Özel Menü (Kişiye Özel)</option>
                    </select>
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-bold text-purple-900 mb-1">
                      Kaç Gün?
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={90}
                      placeholder="5"
                      value={convertDays}
                      onChange={(e) => {
                        const val = e.target.value
                        setConvertDays(val)
                        if (convertTargetPkg) {
                          syncConvertPreview(convertTargetPkg, val, convertEffectiveDate)
                        }
                      }}
                      className="w-full border border-purple-300 bg-white rounded-xl px-2.5 py-2 text-xs font-bold"
                    />
                  </div>

                  <div className="sm:col-span-4">
                    <label className="block text-[11px] font-bold text-purple-900 mb-1">
                      Bu Tarih İtibariyle *
                    </label>
                    <input
                      type="date"
                      value={convertEffectiveDate}
                      onChange={(e) => {
                        const val = e.target.value
                        setConvertEffectiveDate(val)
                        if (convertTargetPkg) {
                          syncConvertPreview(convertTargetPkg, convertDays, val)
                        }
                      }}
                      className="w-full border border-purple-300 bg-white rounded-xl px-3 py-2 text-xs font-bold text-purple-950"
                    />
                  </div>
                </div>

                <p className="text-[11px] text-purple-800">
                  Mevcut Paket: <strong>{editingOrder.shortPackage}</strong>
                  {convertTargetPkg && convertEffectiveDate && (
                    <span className="block mt-1 font-semibold text-indigo-900">
                      {isConvertFutureDated
                        ? `${formatDateTR(
                            convertEffectiveDate
                          )} tarihine kadar mevcut paket devam eder; ${formatDateTR(
                            convertEffectiveDate
                          )} itibariyle yeni pakete geçer ve o gün Excel'de sarı vurgulanır.`
                        : `${formatDateTR(
                            convertEffectiveDate
                          )} itibariyle yeni pakete geçer ve Excel'de sarı vurgulanır.`}
                    </span>
                  )}
                </p>
              </div>
            )}

            {/* HAFTA SONU / ÇOKLU GÜN / TEK GÜN ÖZEL ADRES & NOT PANELİ */}
            {showTempAddress && (
              <div className="bg-indigo-50/70 border border-indigo-200 rounded-2xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="block text-xs font-extrabold text-indigo-950">
                    Hafta Sonu / Belirli Günler İçin Özel Adres &amp; Not Tanımla
                  </span>
                  <div className="flex flex-wrap gap-1 bg-white p-1 rounded-xl border border-indigo-200">
                    {[
                      { id: 'weekends', label: `Hafta Sonları (${editingOrderSaturdayDates.length} Cmt)` },
                      { id: 'multi', label: 'Belirli Günler / Tarihler' },
                      { id: 'single', label: 'Tek Gün' },
                    ].map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setTempAddrMode(m.id as TempAddrMode)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition ${
                          tempAddrMode === m.id
                            ? 'bg-indigo-600 text-white'
                            : 'text-indigo-900 hover:bg-indigo-50'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>

                {tempAddrMode === 'weekends' && (
                  <div className="bg-white border border-indigo-200 rounded-xl p-3 text-[11px] text-indigo-950 space-y-1">
                    {editingOrderSaturdayDates.length > 0 ? (
                      <>
                        <p className="font-bold">
                          Hafta içi kalıcı adres (iş), hafta sonları (Cumartesi + Pazar) aşağıdaki{' '}
                          {editingOrderSaturdayDates.length} tarihte gireceğiniz ev adresine gider:
                        </p>
                        <div className="flex flex-wrap gap-1 pt-1">
                          {editingOrderSaturdayDates.map((d) => (
                            <span
                              key={d}
                              className="bg-indigo-100 text-indigo-900 font-bold px-2 py-0.5 rounded"
                            >
                              {formatDateTR(d)} (Cmt)
                            </span>
                          ))}
                        </div>
                      </>
                    ) : (
                      <p className="text-amber-800 font-semibold">
                        Bu siparişte gelecek Cumartesi teslimatı görünmüyor.
                      </p>
                    )}
                  </div>
                )}

                {tempAddrMode === 'multi' && (
                  <div className="bg-white border border-indigo-200 rounded-xl p-3 space-y-2.5">
                    <div>
                      <span className="block text-[11px] font-bold text-indigo-900 mb-1.5">
                        1. Haftanın Günlerine Göre Hızlı Seç:
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {[1, 2, 3, 4, 5, 6].map((dow) => {
                          const matching = editingOrderScheduledDates.filter((d) => {
                            try {
                              return parseISO(d).getDay() === dow
                            } catch {
                              return false
                            }
                          })
                          const allSel =
                            matching.length > 0 &&
                            matching.every((d) => selectedTempDates.includes(d))
                          return (
                            <button
                              key={dow}
                              type="button"
                              disabled={matching.length === 0}
                              onClick={() => toggleWeekdayDates(dow)}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer transition disabled:opacity-35 ${
                                allSel
                                  ? 'bg-indigo-600 text-white border-indigo-600'
                                  : 'bg-indigo-50 text-indigo-900 border-indigo-200 hover:bg-indigo-100'
                              }`}
                            >
                              {WEEKDAY_NAMES[dow]} ({matching.length})
                            </button>
                          )
                        })}
                      </div>
                    </div>

                    <div>
                      <span className="block text-[11px] font-bold text-indigo-900 mb-1.5">
                        2. Veya Kalan Teslimat Günlerinden Tek Tek İşaretleyin ({selectedTempDates.length} seçili):
                      </span>
                      <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                        {editingOrderScheduledDates.map((d) => {
                          const active = selectedTempDates.includes(d)
                          return (
                            <button
                              key={d}
                              type="button"
                              onClick={() => toggleTempDateChip(d)}
                              className={`px-2 py-1 rounded-lg text-[10.5px] font-bold border cursor-pointer transition ${
                                active
                                  ? 'bg-indigo-600 text-white border-indigo-600'
                                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-indigo-400'
                              }`}
                            >
                              {formatDateTR(d)} ({formatShortDayTR(d)})
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  </div>
                )}

                {tempAddrMode === 'single' && (
                  <div>
                    <label className="block text-[11px] font-bold text-indigo-900 mb-1">
                      Geçerli Tarih *
                    </label>
                    <input
                      type="date"
                      value={tempAddrDate}
                      onChange={(e) => setTempAddrDate(e.target.value)}
                      className="w-full sm:w-56 border border-indigo-300 bg-white rounded-xl px-3 py-2 text-xs font-bold"
                    />
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-bold text-indigo-900 mb-1">
                      Seçili Günlerde Gidecek Adres *
                    </label>
                    <input
                      type="text"
                      placeholder="Örn: Kadıköy / Suadiye - Ev adresi..."
                      value={tempAddrText}
                      onChange={(e) => setTempAddrText(e.target.value)}
                      className="w-full border border-indigo-300 bg-white rounded-xl px-3 py-2 text-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-amber-900 mb-1">
                      Hafta Sonu / Bu Adres İçin Not (Opsiyonel)
                    </label>
                    <input
                      type="text"
                      placeholder="Örn: Hafta sonu kapı şifresi 4567, zile basılmasın..."
                      value={tempAddrNote}
                      onChange={(e) => setTempAddrNote(e.target.value)}
                      className="w-full border border-amber-300 bg-amber-50/60 rounded-xl px-3 py-2 text-xs"
                    />
                  </div>
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={applyingTempAddr || activeTargetDatesCount === 0 || !tempAddrText.trim()}
                    onClick={handleApplyTempAddressesNow}
                    className="bg-indigo-600 hover:bg-indigo-700 disabled:opacity-45 text-white text-xs font-bold px-4 py-2 rounded-xl cursor-pointer transition"
                  >
                    {applyingTempAddr
                      ? 'Uygulanıyor...'
                      : `Seçili ${activeTargetDatesCount} Güne Uygula`}
                  </button>
                </div>

                {editingOrder.temp_address_changes &&
                  Object.keys(editingOrder.temp_address_changes).length > 0 && (
                    <div className="space-y-1.5 pt-2 border-t border-indigo-200">
                      <span className="text-[11px] font-bold text-indigo-900 block">
                        Kayıtlı Özel Gün Adresleri ({Object.keys(editingOrder.temp_address_changes).length}):
                      </span>
                      <div className="space-y-1 max-h-36 overflow-y-auto pr-1">
                        {(
                          Object.entries(editingOrder.temp_address_changes) as [string, string][]
                        )
                          .sort(([a], [b]) => a.localeCompare(b))
                          .map(([dKey, val]) => {
                            const noteVal = editingOrder.temp_address_notes?.[dKey]
                            return (
                              <div
                                key={dKey}
                                className="flex items-center justify-between gap-2 bg-white border border-indigo-200 rounded-lg px-3 py-1.5 text-[11px]"
                              >
                                <div>
                                  <span>
                                    <strong>
                                      {formatDateTR(dKey)} ({formatShortDayTR(dKey)}):
                                    </strong>{' '}
                                    {val}
                                  </span>
                                  {noteVal && (
                                    <span className="block text-[10px] text-amber-800 font-bold mt-0.5">
                                      Not: {noteVal}
                                    </span>
                                  )}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteTempAddress(editingOrder.id, dKey)}
                                  className="text-red-500 hover:text-red-700 p-1 cursor-pointer shrink-0"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            )
                          })}
                      </div>
                    </div>
                  )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Üye Adı Soyadı
                </label>
                <input
                  type="text"
                  value={editingOrder.customer_name || ''}
                  onChange={(e) =>
                    setEditingOrder({ ...editingOrder, customer_name: e.target.value })
                  }
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-xs font-bold"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Telefon Numarası
                </label>
                <input
                  type="text"
                  value={editingOrder.customer_phone || ''}
                  onChange={(e) =>
                    setEditingOrder({ ...editingOrder, customer_phone: e.target.value })
                  }
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-xs font-bold"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  E-Posta Adresi (Haftalık Menü Maili İçin)
                </label>
                <input
                  type="email"
                  placeholder="ornek@email.com"
                  value={editingOrder.customer_email || ''}
                  onChange={(e) =>
                    setEditingOrder({ ...editingOrder, customer_email: e.target.value })
                  }
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-xs font-bold"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Paket Adı (Değişirse Excel&apos;de Sarı Vurgulanır)
                </label>
                <input
                  type="text"
                  value={editingOrder.package_title || ''}
                  onChange={(e) =>
                    setEditingOrder({ ...editingOrder, package_title: e.target.value })
                  }
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-xs font-bold"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Kalori / Diyetisyen Notu (Değişirse Excel&apos;de Sarı Vurgulanır)
                </label>
                <input
                  type="text"
                  value={editingOrder.dietitian_note || ''}
                  onChange={(e) =>
                    setEditingOrder({ ...editingOrder, dietitian_note: e.target.value })
                  }
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">İlçe</label>
                <input
                  type="text"
                  value={editingOrder.district_name || ''}
                  onChange={(e) =>
                    setEditingOrder({ ...editingOrder, district_name: e.target.value })
                  }
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Mahalle</label>
                <input
                  type="text"
                  value={editingOrder.neighborhood_name || ''}
                  onChange={(e) =>
                    setEditingOrder({ ...editingOrder, neighborhood_name: e.target.value })
                  }
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-xs"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Kalıcı Açık Adres (Hafta İçi / Varsayılan Adres — Değişirse Excel&apos;de Sarı Vurgulanır)
                </label>
                <textarea
                  rows={2}
                  value={editingOrder.full_address || ''}
                  onChange={(e) =>
                    setEditingOrder({ ...editingOrder, full_address: e.target.value })
                  }
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-red-700 mb-1">
                  Notlar (Mutfak / Alerjen)
                </label>
                <textarea
                  rows={2}
                  placeholder="Örn: Domates yemez, tuzsuz..."
                  value={editingOrder.order_note || ''}
                  onChange={(e) => setEditingOrder({ ...editingOrder, order_note: e.target.value })}
                  className="w-full border border-red-200 rounded-xl px-3.5 py-2 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-sky-800 mb-1">
                  Kurye Notu
                </label>
                <textarea
                  rows={2}
                  placeholder="Örn: Zile basmayın, güvenliğe bırakın..."
                  value={editingOrder.courier_note || ''}
                  onChange={(e) =>
                    setEditingOrder({ ...editingOrder, courier_note: e.target.value })
                  }
                  className="w-full border border-sky-200 rounded-xl px-3.5 py-2 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Özel Not (Juice / Telafi Öğün)
                </label>
                <input
                  type="text"
                  value={editingOrder.special_ops_note || ''}
                  onChange={(e) =>
                    setEditingOrder({ ...editingOrder, special_ops_note: e.target.value })
                  }
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-red-700 mb-1">Kalan Bakiye (TL)</label>
                <input
                  type="number"
                  value={editingOrder.balance_due ?? 0}
                  onChange={(e) =>
                    setEditingOrder({ ...editingOrder, balance_due: Number(e.target.value) })
                  }
                  className="w-full border border-red-300 bg-red-50/40 rounded-xl px-3.5 py-2 text-sm font-extrabold text-red-800"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingOrder(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold cursor-pointer"
              >
                İptal
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="bg-emerald-600 text-white font-bold px-5 py-2 rounded-xl text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="w-4 h-4" />
                {savingEdit ? 'Kaydediliyor...' : 'Kaydet'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* KALICI DONDURANI GERİ BAŞLATMA MODALI */}
      {resumeOrder && (
        <div className="fixed inset-0 bg-slate-950/70 z-50 flex items-center justify-center p-4">
          <form
            onSubmit={handleResumeFrozenOrder}
            className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h3 className="font-extrabold text-slate-900">Dondurulmuş Üyeyi Geri Başlat</h3>
                <p className="text-xs text-slate-500">
                  {resumeOrder.customer_name} • {resumeOrder.order_number}
                </p>
              </div>
              <button type="button" onClick={() => setResumeOrder(null)} className="cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            {resumeOrder.special_ops_note && (
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs font-semibold text-amber-900">
                Not: {resumeOrder.special_ops_note}
              </div>
            )}

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Yeni Başlangıç Tarihi *
                </label>
                <input
                  type="date"
                  required
                  value={resumeStartDate}
                  onChange={(e) => setResumeStartDate(e.target.value)}
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-xs font-bold"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Kalan Gün Sayısı *
                </label>
                <input
                  type="number"
                  min={1}
                  max={180}
                  required
                  value={resumeDays}
                  onChange={(e) => setResumeDays(e.target.value)}
                  className="w-full border border-emerald-400 rounded-xl px-3.5 py-2 text-xs font-extrabold text-emerald-900"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Teslimat Planı
                </label>
                <select
                  value={resumeScheduleType}
                  onChange={(e) => setResumeScheduleType(e.target.value)}
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-xs font-bold"
                >
                  <option value="every_day_sat_double">Her Gün (H.Sonu Dahil • Cmt 2 Paket)</option>
                  <option value="except_sunday">Pazar Hariç (Pzt - Cmt 1 Paket)</option>
                  <option value="weekdays_only">Hafta Sonu Hariç (Pzt - Cuma)</option>
                </select>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setResumeOrder(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold cursor-pointer"
              >
                Vazgeç
              </button>
              <button
                type="submit"
                disabled={resuming}
                className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold px-5 py-2 rounded-xl text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                {resuming ? 'Başlatılıyor...' : 'Üyeyi Aktifleştir'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}