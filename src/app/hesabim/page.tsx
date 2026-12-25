// src/app/hesabim/page.tsx
'use client'

import { useState, useEffect, useMemo } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { addDays, format, isAfter, isSaturday, parseISO, startOfDay } from 'date-fns'
import { tr } from 'date-fns/locale'
import { createClient } from '@/lib/supabase/client'
import { formatTRY } from '@/lib/pricing-engine'
import {
  getFreezeEligibility,
  getAddressChangeEligibility,
  getIstanbulNow,
} from '@/lib/calendar-engine'
import SiteHeader from '@/components/SiteHeader'
import SiteFooter from '@/components/SiteFooter'
import WeightProgressTracker from '@/components/WeightProgressTracker'
import {
  User,
  MapPin,
  Flame,
  Package,
  Snowflake,
  Save,
  LogOut,
  Search,
  CheckCircle2,
  CalendarCheck,
  Activity,
  FileText,
  ArrowRight,
  Clock,
  Edit3,
  AlertCircle,
  X,
  MessageSquare,
} from 'lucide-react'

function normalizeHeightCm(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null
  const cleaned = String(raw).trim().replace(',', '.').replace(/[^\d.]/g, '')
  const num = Number(cleaned)
  if (!Number.isFinite(num) || num <= 0) return null
  return num < 3 ? Math.round(num * 100) : Math.round(num)
}

function normalizeWeightKg(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null
  const cleaned = String(raw).trim().replace(',', '.').replace(/[^\d.]/g, '')
  const num = Number(cleaned)
  if (!Number.isFinite(num) || num <= 0) return null
  return Math.round(num * 10) / 10
}

function formatDateTR(dateStr?: string | null): string {
  if (!dateStr) return '-'
  try {
    return format(parseISO(String(dateStr).slice(0, 10)), 'dd.MM.yyyy')
  } catch {
    return String(dateStr)
  }
}

function formatDayShortTR(dateStr?: string | null): string {
  if (!dateStr) return ''
  try {
    return format(parseISO(String(dateStr).slice(0, 10)), 'EEE', { locale: tr })
  } catch {
    return ''
  }
}

interface DisplayDeliveryCard {
  cardKey: string
  deliveryId: string
  displayDate: string
  eligibilityDate: string
  packageQuantity: number
  status: string
  freezePart: 'full' | 'saturday' | 'sunday'
  subtitle: string
  tempAddressDate: string
}

function buildDeliveryCards(deliveries: any[]): DisplayDeliveryCard[] {
  const sorted = [...(deliveries || [])].sort((a, b) =>
    String(a.delivery_date || '').localeCompare(String(b.delivery_date || ''))
  )

  const cards: DisplayDeliveryCard[] = []

  for (const del of sorted) {
    const dateStr = del.delivery_date
    const isSat = isSaturday(parseISO(dateStr))
    const qty = Number(del.package_quantity || 1)
    const noteUpper = String(del.delivery_note || '').toLocaleUpperCase('tr-TR')
    const isSundayStartOnly =
      isSat && qty === 1 && noteUpper.includes('PAZAR BAŞLANGIÇ')
    const isSundayOnlyLeft =
      isSat &&
      del.status === 'scheduled' &&
      qty === 1 &&
      !isSundayStartOnly &&
      noteUpper.includes('CMT DONDURULDU')

    if (isSundayStartOnly) {
      const sunStr = format(addDays(parseISO(dateStr), 1), 'yyyy-MM-dd')
      cards.push({
        cardKey: `${del.id}-sun-start`,
        deliveryId: del.id,
        displayDate: sunStr,
        eligibilityDate: dateStr,
        packageQuantity: 1,
        status: del.status,
        freezePart: 'full',
        subtitle:
          del.status === 'pending_payment'
            ? '1 Paket • Pazar Menüsü (Havale Bekliyor)'
            : del.status === 'frozen'
            ? 'Pazar Donduruldu (Pazar Başlangıç)'
            : '1 Paket • Pazar Menüsü (Cmt Teslim)',
        tempAddressDate: dateStr,
      })
    } else if (isSat && del.status === 'scheduled' && qty === 2) {
      const sunStr = format(addDays(parseISO(dateStr), 1), 'yyyy-MM-dd')
      cards.push({
        cardKey: `${del.id}-sat`,
        deliveryId: del.id,
        displayDate: dateStr,
        eligibilityDate: dateStr,
        packageQuantity: 1,
        status: 'scheduled',
        freezePart: 'saturday',
        subtitle: '1 Paket • Cmt Menüsü',
        tempAddressDate: dateStr,
      })
      cards.push({
        cardKey: `${del.id}-sun`,
        deliveryId: del.id,
        displayDate: sunStr,
        eligibilityDate: dateStr,
        packageQuantity: 1,
        status: 'scheduled',
        freezePart: 'sunday',
        subtitle: '1 Paket • Pazar Menüsü (Cmt Teslim)',
        tempAddressDate: dateStr,
      })
    } else if (isSundayOnlyLeft) {
      const sunStr = format(addDays(parseISO(dateStr), 1), 'yyyy-MM-dd')
      cards.push({
        cardKey: `${del.id}-sat-frozen`,
        deliveryId: del.id,
        displayDate: dateStr,
        eligibilityDate: dateStr,
        packageQuantity: 1,
        status: 'frozen',
        freezePart: 'saturday',
        subtitle: 'Cmt Menüsü Donduruldu',
        tempAddressDate: dateStr,
      })
      cards.push({
        cardKey: `${del.id}-sun-active`,
        deliveryId: del.id,
        displayDate: sunStr,
        eligibilityDate: dateStr,
        packageQuantity: 1,
        status: 'scheduled',
        freezePart: 'sunday',
        subtitle: '1 Paket • Pazar Menüsü (Cmt Teslim)',
        tempAddressDate: dateStr,
      })
    } else {
      cards.push({
        cardKey: del.id,
        deliveryId: del.id,
        displayDate: dateStr,
        eligibilityDate: dateStr,
        packageQuantity: qty,
        status: del.status,
        freezePart: 'full',
        subtitle:
          del.status === 'frozen'
            ? del.delivery_note || 'Donduruldu'
            : `${qty} Paket${isSat && qty === 2 ? ' (Cmt + Pazar)' : ''}`,
        tempAddressDate: dateStr,
      })
    }
  }

  return cards.sort((a, b) => a.displayDate.localeCompare(b.displayDate))
}

export default function CustomerAccountPage() {
  const router = useRouter()
  const [menus, setMenus] = useState<any[]>([])
  const [settings, setSettings] = useState<any>({})
  const [authUser, setAuthUser] = useState<any>(null)
  const [activeTab, setActiveTab] = useState<'profile' | 'orders'>('profile')

  const [cities, setCities] = useState<any[]>([])
  const [districts, setDistricts] = useState<any[]>([])
  const [neighborhoods, setNeighborhoods] = useState<any[]>([])

  const [profile, setProfile] = useState<any>({
    full_name: '',
    email: '',
    phone: '',
    tc_no: '',
    invoice_type: 'individual',
    company_name: '',
    tax_office: '',
    tax_no: '',
    city: 'İstanbul',
    city_id: 1,
    district: '',
    district_id: '',
    neighborhood: '',
    neighborhood_id: '',
    full_address: '',
    courier_note: '',
    height_cm: '',
    weight_kg: '',
    target_weight_kg: '',
    age: '',
    gender: 'male',
    allergies: '',
  })
  const [savingProfile, setSavingProfile] = useState(false)

  const [orders, setOrders] = useState<any[]>([])
  const [guestSearch, setGuestSearch] = useState('')
  const [loadingOrders, setLoadingOrders] = useState(false)
  const [freezingKey, setFreezingKey] = useState<string | null>(null)

  const [addressModalOrder, setAddressModalOrder] = useState<any | null>(null)
  const [addrChangeMode, setAddrChangeMode] = useState<
    'single_day' | 'weekends_only' | 'permanent'
  >('single_day')
  const [addrTargetDate, setAddrTargetDate] = useState<string>('')
  const [addrDistrictId, setAddrDistrictId] = useState<string>('')
  const [addrNeighborhoodId, setAddrNeighborhoodId] = useState<string>('')
  const [addrFullText, setAddrFullText] = useState<string>('')
  const [addrCourierNote, setAddrCourierNote] = useState<string>('')
  const [savingAddress, setSavingAddress] = useState(false)

  const [scheduleModalOrder, setScheduleModalOrder] = useState<any | null>(null)
  const [selectedNewSchedule, setSelectedNewSchedule] = useState<string>('every_day_sat_double')
  const [savingSchedule, setSavingSchedule] = useState(false)

  const [dietboxMessages, setDietboxMessages] = useState<
    {
      id: string
      source: 'order' | 'crm'
      orderId?: string
      content: string
      createdBy: string
      createdAt: string
    }[]
  >([])

  const [weeklyMenusByOrder, setWeeklyMenusByOrder] = useState<Record<string, any[]>>({})
  const [menuModalData, setMenuModalData] = useState<{
    orderNumber: string
    packageTitle: string
    menus: any[]
    activeIdx: number
  } | null>(null)

  useEffect(() => {
    const orderIds = orders.map((o) => o.id).filter(Boolean)
    const email = String(profile.email || authUser?.email || '').trim()
    const phone = String(profile.phone || '').trim()

    if (orderIds.length === 0 && !email && !phone) {
      setDietboxMessages([])
      return
    }

    fetch('/api/account/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderIds, email, phone }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.messages) setDietboxMessages(data.messages)
      })
      .catch(() => {})
  }, [orders, profile.email, profile.phone, authUser])

  useEffect(() => {
    const orderIds = orders.map((o) => o.id).filter(Boolean)
    if (orderIds.length === 0) {
      setWeeklyMenusByOrder({})
      return
    }
    fetch('/api/account/weekly-menu', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderIds }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.menusByOrderId) {
          setWeeklyMenusByOrder(data.menusByOrderId)
        }
      })
      .catch(() => {})
  }, [orders])

  const fetchOrdersFromApi = async (params: {
    userId?: string
    email?: string
    phone?: string
    searchQuery?: string
  }) => {
    setLoadingOrders(true)
    try {
      const res = await fetch('/api/account/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      })
      const data = await res.json()
      if (res.ok) {
        setOrders(data.orders || [])
      }
    } finally {
      setLoadingOrders(false)
    }
  }

  useEffect(() => {
    const init = async () => {
      const supabase = createClient()
      const [mRes, sRes, uRes, cRes, dRes, nRes] = await Promise.all([
        supabase.from('navigation_menus').select('*').eq('is_active', true).order('sort_order'),
        supabase.from('system_settings').select('value').eq('key', 'general_settings').single(),
        supabase.auth.getUser(),
        supabase.from('cities').select('*').eq('is_active', true).order('id'),
        supabase.from('districts').select('*').eq('is_active', true).order('name'),
        supabase.from('neighborhoods').select('*').eq('is_active', true).order('name').limit(2000),
      ])

      const loadedCities = cRes.data || []
      const loadedDistricts = dRes.data || []
      const loadedNeighborhoods = nRes.data || []

      setMenus(mRes.data || [])
      if (sRes.data?.value) setSettings(sRes.data.value)
      setCities(loadedCities)
      setDistricts(loadedDistricts)
      setNeighborhoods(loadedNeighborhoods)

      if (uRes.data?.user) {
        const u = uRes.data.user
        setAuthUser(u)

        const { data: prof } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', u.id)
          .single()

        const matchedCity =
          loadedCities.find((c) => c.id === prof?.city_id) ||
          loadedCities.find(
            (c) => c.name?.toLowerCase() === (prof?.city || 'istanbul').toLowerCase()
          ) ||
          loadedCities[0]

        const matchedDistrict =
          loadedDistricts.find((d) => d.id === prof?.district_id) ||
          loadedDistricts.find(
            (d) =>
              prof?.district &&
              d.name?.toLowerCase() === String(prof.district).trim().toLowerCase()
          )

        const matchedNeighborhood =
          loadedNeighborhoods.find((n) => n.id === prof?.neighborhood_id) ||
          loadedNeighborhoods.find(
            (n) =>
              prof?.neighborhood &&
              (!matchedDistrict || n.district_id === matchedDistrict.id) &&
              n.name?.toLowerCase() === String(prof.neighborhood).trim().toLowerCase()
          )

        const merged = {
          full_name: prof?.full_name || u.user_metadata?.full_name || u.user_metadata?.name || '',
          email: prof?.email || u.email || '',
          phone: prof?.phone || u.user_metadata?.phone || '',
          tc_no: prof?.tc_no || '',
          invoice_type: prof?.invoice_type || 'individual',
          company_name: prof?.company_name || '',
          tax_office: prof?.tax_office || '',
          tax_no: prof?.tax_no || '',
          city: matchedCity?.name || prof?.city || 'İstanbul',
          city_id: matchedCity?.id || prof?.city_id || 1,
          district: matchedDistrict?.name || prof?.district || '',
          district_id: matchedDistrict?.id ? String(matchedDistrict.id) : '',
          neighborhood: matchedNeighborhood?.name || prof?.neighborhood || '',
          neighborhood_id: matchedNeighborhood?.id ? String(matchedNeighborhood.id) : '',
          full_address: prof?.full_address || '',
          courier_note: prof?.courier_note || '',
          height_cm: prof?.height_cm || '',
          weight_kg: prof?.weight_kg || '',
          target_weight_kg: prof?.target_weight_kg || '',
          age: prof?.age || '',
          gender: prof?.gender || 'male',
          allergies: prof?.allergies || '',
        }
        setProfile(merged)

        fetchOrdersFromApi({
          userId: u.id,
          email: merged.email,
          phone: merged.phone,
        })
      }
    }
    init()
  }, [])

  const availableDistricts = useMemo(() => {
    if (!profile.city_id) return districts
    return districts.filter((d) => Number(d.city_id) === Number(profile.city_id))
  }, [districts, profile.city_id])

  const availableNeighborhoods = useMemo(() => {
    if (!profile.district_id) return []
    return neighborhoods.filter((n) => Number(n.district_id) === Number(profile.district_id))
  }, [neighborhoods, profile.district_id])

  const modalNeighborhoods = useMemo(() => {
    if (!addrDistrictId) return []
    return neighborhoods.filter((n) => Number(n.district_id) === Number(addrDistrictId))
  }, [neighborhoods, addrDistrictId])

  const modalEligibleSaturdays = useMemo(() => {
    const dates: string[] = addressModalOrder?._eligibleDates || []
    return dates.filter((dStr) => isSaturday(parseISO(dStr)))
  }, [addressModalOrder])

  const totalBalanceDue = useMemo(() => {
    return orders.reduce((sum, o) => sum + Math.max(0, Number(o.balance_due || 0)), 0)
  }, [orders])

  const healthMetrics = useMemo(() => {
    const h = normalizeHeightCm(profile.height_cm) || 0
    const w = normalizeWeightKg(profile.weight_kg) || 0
    const a = Math.round(Number(profile.age)) || 30
    if (!h || !w || h < 100 || w < 30) return null

    const hMeters = h / 100
    const bmi = Number((w / (hMeters * hMeters)).toFixed(1))

    const bmr = Math.round(
      profile.gender === 'male'
        ? 10 * w + 6.25 * h - 5 * a + 5
        : 10 * w + 6.25 * h - 5 * a - 161
    )
    const maintenanceCalories = Math.round(bmr * 1.35)
    const targetCalories = Math.max(1150, maintenanceCalories - 400)

    const idealMin = Math.round(18.5 * hMeters * hMeters)
    const idealMax = Math.round(24.9 * hMeters * hMeters)

    let bmiLabel = 'İdeal Kilo'
    let bmiColor = 'text-emerald-700 bg-emerald-100'
    if (bmi < 18.5) {
      bmiLabel = 'Zayıf'
      bmiColor = 'text-blue-700 bg-blue-100'
    } else if (bmi >= 25 && bmi < 30) {
      bmiLabel = 'Fazla Kilolu'
      bmiColor = 'text-amber-800 bg-amber-100'
    } else if (bmi >= 30) {
      bmiLabel = 'Obezite Sınırı'
      bmiColor = 'text-red-700 bg-red-100'
    }

    const barPercent = Math.min(100, Math.max(4, ((bmi - 15) / (38 - 15)) * 100))

    return {
      bmi,
      bmiLabel,
      bmiColor,
      barPercent,
      bmr,
      maintenanceCalories,
      targetCalories,
      idealMin,
      idealMax,
    }
  }, [profile.height_cm, profile.weight_kg, profile.age, profile.gender])

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!authUser) return
    setSavingProfile(true)
    const supabase = createClient()

    const { error } = await supabase.from('profiles').upsert(
      {
        id: authUser.id,
        full_name: profile.full_name,
        email: profile.email,
        phone: profile.phone,
        tc_no: profile.tc_no,
        invoice_type: profile.invoice_type,
        company_name: profile.company_name,
        tax_office: profile.tax_office,
        tax_no: profile.tax_no,
        city: profile.city,
        city_id: profile.city_id ? Number(profile.city_id) : null,
        district: profile.district,
        district_id: profile.district_id ? Number(profile.district_id) : null,
        neighborhood: profile.neighborhood,
        neighborhood_id: profile.neighborhood_id ? Number(profile.neighborhood_id) : null,
        full_address: profile.full_address,
        courier_note: profile.courier_note,
        height_cm: normalizeHeightCm(profile.height_cm),
        weight_kg: normalizeWeightKg(profile.weight_kg),
        target_weight_kg: normalizeWeightKg(profile.target_weight_kg),
        age: profile.age ? Math.round(Number(profile.age)) || null : null,
        gender: profile.gender,
        daily_calorie_target: healthMetrics?.targetCalories || null,
        allergies: profile.allergies,
      },
      { onConflict: 'id' }
    )
    setSavingProfile(false)

    if (error) {
      alert(error.message)
    } else {
      try {
        await fetch('/api/admin/operations', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'sync_profile_notes_to_orders',
            payload: {
              email: profile.email,
              phone: profile.phone,
              allergies: profile.allergies,
              courierNote: profile.courier_note,
            },
          }),
        })
      } catch {
        // Aktif sipariş senkronizasyonu profil kaydını engellemesin
      }

      alert(
        'Profil, mahalle, kurye notu, fatura ve beslenme bilgileriniz kaydedildi! Aktif siparişlerinize de yansıtıldı.'
      )
      fetchOrdersFromApi({
        userId: authUser.id,
        email: profile.email,
        phone: profile.phone,
      })
    }
  }

  const handleFreezeDelivery = async (card: DisplayDeliveryCard, orderId: string) => {
    const check = getFreezeEligibility(card.eligibilityDate)
    if (!check.canFreeze) {
      alert(check.reason)
      return
    }

    const dayLabel =
      card.freezePart === 'sunday'
        ? `${formatDateTR(card.displayDate)} Pazar menüsünü`
        : card.freezePart === 'saturday'
        ? `${formatDateTR(card.displayDate)} Cumartesi menüsünü (Cumartesi sabahı sadece Pazar menünüz gelecektir)`
        : `${formatDateTR(card.displayDate)} tarihli teslimatı`

    if (!confirm(`${dayLabel} dondurup paket sonuna +1 gün eklemek istiyor musunuz?`)) return

    setFreezingKey(card.cardKey)
    const res = await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'freeze_delivery_day',
        payload: {
          deliveryId: card.deliveryId,
          orderId,
          freezePart: card.freezePart,
        },
      }),
    })
    const data = await res.json()
    setFreezingKey(null)
    if (res.ok) {
      alert(`Gün donduruldu! Yeni paket bitiş tarihiniz: ${formatDateTR(data.newEndDate)}`)
      if (guestSearch) {
        fetchOrdersFromApi({ searchQuery: guestSearch })
      } else if (authUser) {
        fetchOrdersFromApi({ userId: authUser.id, email: profile.email, phone: profile.phone })
      }
    } else {
      alert(data.error || 'İşlem yapılamadı.')
    }
  }

  const handleUnfreezeDelivery = async (card: DisplayDeliveryCard, orderId: string) => {
    const check = getFreezeEligibility(card.eligibilityDate)
    if (!check.canFreeze) {
      alert(`Bu gün için geri alma süresi dolmuştur (${check.reason})`)
      return
    }

    if (
      !confirm(
        `${formatDateTR(
          card.displayDate
        )} dondurma işlemini geri alıp bu günü tekrar aktif teslimata almak istiyor musunuz?`
      )
    )
      return

    setFreezingKey(card.cardKey)
    const res = await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'unfreeze_delivery_day',
        payload: {
          deliveryId: card.deliveryId,
          orderId,
          freezePart: card.freezePart,
        },
      }),
    })
    const data = await res.json()
    setFreezingKey(null)
    if (res.ok) {
      alert(`Dondurma geri alındı! Güncel bitiş tarihiniz: ${formatDateTR(data.newEndDate)}`)
      if (guestSearch) {
        fetchOrdersFromApi({ searchQuery: guestSearch })
      } else if (authUser) {
        fetchOrdersFromApi({ userId: authUser.id, email: profile.email, phone: profile.phone })
      }
    } else {
      alert(data.error || 'Geri alma işlemi yapılamadı.')
    }
  }

  const handleFreezeFromDate = async (card: DisplayDeliveryCard, orderId: string) => {
    const check = getFreezeEligibility(card.eligibilityDate)
    if (!check.canFreeze) {
      alert(check.reason)
      return
    }

    if (
      !confirm(
        `${formatDateTR(
          card.eligibilityDate
        )} tarihinden itibaren kalan TÜM teslimatlarınızı kalıcı olarak dondurmak istiyor musunuz?`
      )
    )
      return

    setFreezingKey(`${card.cardKey}-from`)
    const res = await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'freeze_from_date',
        payload: {
          orderId,
          fromDate: card.eligibilityDate,
        },
      }),
    })
    const data = await res.json().catch(() => ({}))
    setFreezingKey(null)
    if (res.ok) {
      alert(`${data.frozenCount || ''} teslimat gününüz donduruldu.`)
      if (guestSearch) {
        fetchOrdersFromApi({ searchQuery: guestSearch })
      } else if (authUser) {
        fetchOrdersFromApi({ userId: authUser.id, email: profile.email, phone: profile.phone })
      }
    } else {
      alert(data.error || 'İşlem yapılamadı.')
    }
  }

  const handleUnfreezeFromDate = async (card: DisplayDeliveryCard, orderId: string) => {
    const check = getFreezeEligibility(card.eligibilityDate)
    if (!check.canFreeze) {
      alert(`Bu tarih için toplu geri alma süresi dolmuştur (${check.reason})`)
      return
    }

    if (
      !confirm(
        `${formatDateTR(
          card.eligibilityDate
        )} tarihinden itibaren dondurulmuş TÜM günleri geri alıp tekrar aktif etmek istiyor musunuz?`
      )
    )
      return

    setFreezingKey(`${card.cardKey}-unfrom`)
    const res = await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'unfreeze_from_date',
        payload: {
          orderId,
          fromDate: card.eligibilityDate,
        },
      }),
    })
    const data = await res.json().catch(() => ({}))
    setFreezingKey(null)
    if (res.ok) {
      alert(`${data.unfrozenCount || ''} gün geri alındı ve tekrar aktif edildi.`)
      if (guestSearch) {
        fetchOrdersFromApi({ searchQuery: guestSearch })
      } else if (authUser) {
        fetchOrdersFromApi({ userId: authUser.id, email: profile.email, phone: profile.phone })
      }
    } else {
      alert(data.error || 'Toplu geri alma işlemi yapılamadı.')
    }
  }
  
  const today = startOfDay(new Date())
  const todayIstanbulStr = format(getIstanbulNow().istanbulDayStart, 'yyyy-MM-dd')

  const openAddressModal = (
    order: any,
    eligibleDates: string[],
    defaultMode: 'single_day' | 'weekends_only' | 'permanent' = 'single_day'
  ) => {
    if (eligibleDates.length === 0) {
      alert(
        'Bu siparişte saat kuralına uygun adres değişikliği yapılabilecek açık teslimat günü bulunmuyor.'
      )
      return
    }

    const dMatch = districts.find(
      (d) => d.name?.toLowerCase() === String(order.district_name || '').trim().toLowerCase()
    )
    const nMatch =
      neighborhoods.find((n) => order.neighborhood_id && n.id === order.neighborhood_id) ||
      neighborhoods.find(
        (n) =>
          (!dMatch || n.district_id === dMatch.id) &&
          n.name?.toLowerCase() === String(order.neighborhood_name || '').trim().toLowerCase()
      )

    if (defaultMode === 'permanent') {
      setAddrDistrictId(dMatch ? String(dMatch.id) : districts[0] ? String(districts[0].id) : '')
      setAddrNeighborhoodId(nMatch ? String(nMatch.id) : '')
      setAddrFullText(order.full_address || '')
    } else {
      setAddrDistrictId('')
      setAddrNeighborhoodId('')
      setAddrFullText('')
    }
    setAddrCourierNote(order.courier_note || profile.courier_note || '')
    setAddrChangeMode(defaultMode)
    setAddrTargetDate(eligibleDates[0])
    setAddressModalOrder({ ...order, _eligibleDates: eligibleDates })
  }

  const handleSaveOrderAddress = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!addressModalOrder) return

    const dObj = districts.find((d) => String(d.id) === addrDistrictId)
    const nObj = modalNeighborhoods.find((n) => String(n.id) === addrNeighborhoodId)

    if (!dObj || !nObj || !addrFullText.trim()) {
      alert('Lütfen ilçe, mahalle ve açık adres bilgilerini eksiksiz doldurun.')
      return
    }

    if (addrChangeMode === 'single_day' && !addrTargetDate) {
      alert('Lütfen 1 günlük adres değişikliği için tarih seçin.')
      return
    }

    setSavingAddress(true)
    try {
      const res = await fetch('/api/account/update-address', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId: addressModalOrder.id,
          districtName: dObj.name,
          neighborhoodId: nObj.id,
          neighborhoodName: nObj.name,
          fullAddress: addrFullText.trim(),
          courierNote: addrCourierNote.trim(),
          changeMode: addrChangeMode,
          targetDate: addrChangeMode === 'single_day' ? addrTargetDate : undefined,
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        alert(data.error || 'Adres güncellenemedi.')
        return
      }
      if (addrChangeMode === 'weekends_only') {
        alert(
          `Hafta sonu adresiniz kaydedildi! Bu siparişteki gelecek ${data.updatedCount} Cumartesi teslimatı yeni adresinize gönderilecek, hafta içi teslimatlarınız mevcut adresinizden devam edecektir.`
        )
      } else if (addrChangeMode === 'single_day') {
        alert(
          `${formatDateTR(
            data.nextDeliveryDate
          )} tarihli teslimatınız için 1 günlük özel adresiniz kaydedildi! Diğer günler mevcut adresinizden devam edecektir.`
        )
      } else {
        alert(
          `Teslimat adresiniz kalıcı olarak güncellendi! ${formatDateTR(
            data.nextDeliveryDate
          )} tarihli teslimattan itibaren yeni adresinize gönderim yapılacaktır.`
        )
      }
      setAddressModalOrder(null)
      if (guestSearch) {
        fetchOrdersFromApi({ searchQuery: guestSearch })
      } else if (authUser) {
        fetchOrdersFromApi({ userId: authUser.id, email: profile.email, phone: profile.phone })
      }
    } finally {
      setSavingAddress(false)
    }
  }

  const handleSaveScheduleChange = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!scheduleModalOrder) return
    setSavingSchedule(true)
    try {
      const res = await fetch('/api/admin/operations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'change_delivery_schedule',
          payload: {
            orderId: scheduleModalOrder.id,
            newScheduleType: selectedNewSchedule,
          },
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        alert(data.error || 'Teslimat planı güncellenemedi.')
        return
      }
      alert(
        `Teslimat planınız güncellendi! Yeni paket bitiş tarihiniz: ${formatDateTR(
          data.estimatedEndDate
        )}`
      )
      setScheduleModalOrder(null)
      if (guestSearch) {
        fetchOrdersFromApi({ searchQuery: guestSearch })
      } else if (authUser) {
        fetchOrdersFromApi({ userId: authUser.id, email: profile.email, phone: profile.phone })
      }
    } finally {
      setSavingSchedule(false)
    }
  }

  return (
    <div className="min-h-screen bg-[#f8faf9] flex flex-col justify-between">
      <SiteHeader menus={menus} generalSettings={settings} />

      <main className="max-w-6xl w-full mx-auto px-4 sm:px-6 py-10 space-y-8">
        {/* Üst Profil Özet Bandı */}
        {authUser ? (
          <div className="bg-[#0d1f18] text-white rounded-3xl p-6 sm:p-8 flex flex-wrap items-center justify-between gap-6 shadow-lg">
            <div className="flex items-center gap-4">
              <div className="w-16 h-16 rounded-2xl bg-[#51a885] flex items-center justify-center text-2xl font-black">
                {(profile.full_name || 'Ü')[0].toUpperCase()}
              </div>
              <div>
                <span className="text-[11px] font-bold uppercase tracking-widest text-[#eab130]">
                  DietBox Üye Profili
                </span>
                <h1 className="text-2xl font-black">{profile.full_name || 'Hoş Geldiniz'}</h1>
                <p className="text-xs text-white/70">{profile.email}</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4">
              {totalBalanceDue > 0 && (
                <button
                  type="button"
                  onClick={() => setActiveTab('orders')}
                  className="bg-red-500/20 hover:bg-red-500/30 border border-red-400/50 rounded-2xl px-4 py-2.5 text-left cursor-pointer transition"
                >
                  <span className="block text-red-200 text-[10px] font-bold uppercase">
                    Toplam Kalan Bakiye
                  </span>
                  <strong className="text-base font-black text-white">
                    {formatTRY(totalBalanceDue)}
                  </strong>
                </button>
              )}

              {healthMetrics && (
                <div className="bg-white/10 border border-white/15 rounded-2xl px-4 py-2.5 flex items-center gap-4 text-xs">
                  <div>
                    <span className="block text-white/60 text-[10px]">
                      VKİ (Vücut Kitle Endeksi)
                    </span>
                    <strong className="text-base font-black text-white">
                      {healthMetrics.bmi} ({healthMetrics.bmiLabel})
                    </strong>
                  </div>
                  <div className="h-7 w-[1px] bg-white/15" />
                  <div>
                    <span className="block text-white/60 text-[10px]">Günlük Kalori Hedefi</span>
                    <strong className="text-base font-black text-[#eab130]">
                      ~{healthMetrics.targetCalories} kcal
                    </strong>
                  </div>
                </div>
              )}

              <button
                onClick={async () => {
                  const supabase = createClient()
                  await supabase.auth.signOut()
                  setAuthUser(null)
                  router.push('/')
                }}
                className="bg-white/10 hover:bg-red-600/80 text-white text-xs font-bold px-4 py-2.5 rounded-xl flex items-center gap-2 transition cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                Çıkış Yap
              </button>
            </div>
          </div>
        ) : (
          <div className="bg-white rounded-3xl p-8 border border-slate-200 flex flex-wrap items-center justify-between gap-6">
            <div className="space-y-1">
              <h1 className="text-2xl font-black text-slate-900">Hesabım &amp; Sipariş Takibi</h1>
              <p className="text-xs sm:text-sm text-slate-500">
                Üye girişi yaparak adres, fatura, kilo gelişim grafiği ve siparişlerinizi takip edebilirsiniz.
              </p>
            </div>
            <Link
              href="/giris"
              className="bg-[#51a885] hover:bg-[#3f8d6d] text-white font-bold px-6 py-3.5 rounded-full text-sm transition"
            >
              Üye Girişi / Kayıt Ol
            </Link>
          </div>
        )}

        {/* DietBox & Diyetisyen Mesajları */}
        {dietboxMessages.length > 0 && (
          <div className="bg-emerald-50/90 border border-emerald-200 rounded-3xl p-5 sm:p-6 space-y-3 shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm sm:text-base font-extrabold text-[#0d1f18] flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-[#51a885]" />
                DietBox &amp; Diyetisyen Bilgilendirme Notları ({dietboxMessages.length})
              </h2>
            </div>

            <div className="space-y-2">
              {dietboxMessages.map((msg) => {
                const relatedOrder = msg.orderId
                  ? orders.find((o) => o.id === msg.orderId)
                  : null
                return (
                  <div
                    key={msg.id}
                    className="bg-white border border-emerald-200/80 rounded-2xl p-3.5 text-xs space-y-1"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold text-slate-500">
                      <span className="text-[#51a885]">
                        {msg.createdBy}
                        {relatedOrder ? ` • ${relatedOrder.order_number}` : ''}
                      </span>
                      <span>
                        {new Date(msg.createdAt).toLocaleString('tr-TR', {
                          day: '2-digit',
                          month: '2-digit',
                          year: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                    <p className="text-slate-800 leading-relaxed">{msg.content}</p>
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {/* Sekmeler */}
        {authUser && (
          <div className="flex flex-wrap gap-2 bg-white p-1.5 rounded-2xl border border-slate-200 w-fit">
            <button
              onClick={() => setActiveTab('profile')}
              className={`px-5 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer transition ${
                activeTab === 'profile'
                  ? 'bg-[#0d1f18] text-white'
                  : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              <User className="w-4 h-4" />
              Profil, Gelişim Grafiği &amp; VKİ
            </button>
            <button
              onClick={() => setActiveTab('orders')}
              className={`px-5 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer transition ${
                activeTab === 'orders'
                  ? 'bg-[#0d1f18] text-white'
                  : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Package className="w-4 h-4" />
              Siparişlerim, Adres &amp; Gün Dondurma ({orders.length})
              {totalBalanceDue > 0 && (
                <span className="bg-red-500 text-white text-[10px] font-black px-2 py-0.5 rounded-full">
                  Bakiye Var
                </span>
              )}
            </button>
          </div>
        )}

        {/* SEKME 1: PROFİL, FATURA, VKİ VE KİLO GELİŞİM GRAFİĞİ */}
        {authUser && activeTab === 'profile' && (
          <div className="space-y-8">
            <form onSubmit={handleSaveProfile} className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 space-y-6">
                <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200 space-y-5">
                  <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
                    <MapPin className="w-5 h-5 text-[#51a885]" />
                    Kişisel &amp; Teslimat Adresi Bilgileri
                  </h2>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">
                        Ad Soyad
                      </label>
                      <input
                        type="text"
                        value={profile.full_name}
                        onChange={(e) => setProfile({ ...profile, full_name: e.target.value })}
                        className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">
                        E-Posta Adresi
                      </label>
                      <input
                        type="email"
                        value={profile.email}
                        onChange={(e) => setProfile({ ...profile, email: e.target.value })}
                        className="w-full border border-slate-200 bg-slate-50 rounded-xl px-3.5 py-2.5 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">Telefon</label>
                      <input
                        type="tel"
                        placeholder="05XX XXX XX XX"
                        value={profile.phone}
                        onChange={(e) => setProfile({ ...profile, phone: e.target.value })}
                        className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">
                        T.C. Kimlik Numarası (Fatura İçin)
                      </label>
                      <input
                        type="text"
                        maxLength={11}
                        placeholder="11 Haneli T.C. Kimlik No"
                        value={profile.tc_no}
                        onChange={(e) => setProfile({ ...profile, tc_no: e.target.value })}
                        className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm"
                      />
                    </div>

                    {cities.length > 1 && (
                      <div className="sm:col-span-2">
                        <label className="block text-xs font-bold text-slate-600 mb-1">İl</label>
                        <select
                          value={profile.city_id}
                          onChange={(e) => {
                            const cid = Number(e.target.value)
                            const cObj = cities.find((c) => c.id === cid)
                            setProfile({
                              ...profile,
                              city_id: cid,
                              city: cObj?.name || 'İstanbul',
                              district_id: '',
                              district: '',
                              neighborhood_id: '',
                              neighborhood: '',
                            })
                          }}
                          className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm bg-white"
                        >
                          {cities.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">İlçe</label>
                      <select
                        value={profile.district_id}
                        onChange={(e) => {
                          const did = e.target.value
                          const dObj = availableDistricts.find((d) => String(d.id) === did)
                          setProfile({
                            ...profile,
                            district_id: did,
                            district: dObj?.name || '',
                            neighborhood_id: '',
                            neighborhood: '',
                          })
                        }}
                        className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm bg-white"
                      >
                        <option value="">İlçe Seçiniz...</option>
                        {availableDistricts.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.name} ({d.side})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">Mahalle</label>
                      <select
                        value={profile.neighborhood_id}
                        disabled={!profile.district_id}
                        onChange={(e) => {
                          const nid = e.target.value
                          const nObj = availableNeighborhoods.find((n) => String(n.id) === nid)
                          setProfile({
                            ...profile,
                            neighborhood_id: nid,
                            neighborhood: nObj?.name || '',
                          })
                        }}
                        className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm bg-white disabled:bg-slate-50 disabled:text-slate-400"
                      >
                        <option value="">
                          {profile.district_id ? 'Mahalle Seçiniz...' : 'Önce İlçe Seçin'}
                        </option>
                        {availableNeighborhoods.map((n) => (
                          <option key={n.id} value={n.id}>
                            {n.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-xs font-bold text-slate-600 mb-1">
                        Açık Teslimat Adresi
                      </label>
                      <textarea
                        rows={2}
                        value={profile.full_address}
                        onChange={(e) => setProfile({ ...profile, full_address: e.target.value })}
                        placeholder="Cadde, sokak, bina ve daire bilgileriniz..."
                        className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-xs font-bold text-sky-800 mb-1">
                        Kurye Notu <span className="font-normal text-slate-400">(Opsiyonel)</span>
                      </label>
                      <textarea
                        rows={2}
                        value={profile.courier_note}
                        onChange={(e) => setProfile({ ...profile, courier_note: e.target.value })}
                        placeholder="Örn: Zile basmayın, güvenliğe bırakın..."
                        className="w-full border border-sky-200 rounded-xl px-3.5 py-2.5 text-sm"
                      />
                    </div>
                  </div>
                </div>

                <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200 space-y-4">
                  <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                    <FileText className="w-5 h-5 text-[#51a885]" />
                    Varsayılan Fatura Bilgileri
                  </h2>
                  <select
                    value={profile.invoice_type}
                    onChange={(e) => setProfile({ ...profile, invoice_type: e.target.value })}
                    className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm"
                  >
                    <option value="individual">Bireysel Fatura (T.C. Kimlik ile)</option>
                    <option value="corporate">Kurumsal Fatura (Şirket Adına)</option>
                  </select>

                  {profile.invoice_type === 'corporate' && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <input
                        type="text"
                        placeholder="Firma Ünvanı"
                        value={profile.company_name}
                        onChange={(e) => setProfile({ ...profile, company_name: e.target.value })}
                        className="border border-slate-200 rounded-xl px-3 py-2 text-xs"
                      />
                      <input
                        type="text"
                        placeholder="Vergi Dairesi"
                        value={profile.tax_office}
                        onChange={(e) => setProfile({ ...profile, tax_office: e.target.value })}
                        className="border border-slate-200 rounded-xl px-3 py-2 text-xs"
                      />
                      <input
                        type="text"
                        placeholder="Vergi Numarası"
                        value={profile.tax_no}
                        onChange={(e) => setProfile({ ...profile, tax_no: e.target.value })}
                        className="border border-slate-200 rounded-xl px-3 py-2 text-xs"
                      />
                    </div>
                  )}
                </div>
              </div>

              <div className="lg:col-span-5 bg-white rounded-3xl p-6 sm:p-8 border border-slate-200 space-y-5 h-fit">
                <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
                  <Activity className="w-5 h-5 text-[#eab130]" />
                  VKİ &amp; Kalori Hesaplama Profili
                </h2>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">Boy (cm)</label>
                    <input
                      type="text"
                      inputMode="decimal"
                      placeholder="177"
                      value={profile.height_cm}
                      onChange={(e) => setProfile({ ...profile, height_cm: e.target.value })}
                      onBlur={() => {
                        const norm = normalizeHeightCm(profile.height_cm)
                        if (norm !== null) {
                          setProfile((prev: any) => ({ ...prev, height_cm: String(norm) }))
                        }
                      }}
                      className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">Kilo (kg)</label>
                    <input
                      type="text"
                      inputMode="decimal"
                      placeholder="75"
                      value={profile.weight_kg}
                      onChange={(e) => setProfile({ ...profile, weight_kg: e.target.value })}
                      onBlur={() => {
                        const norm = normalizeWeightKg(profile.weight_kg)
                        if (norm !== null) {
                          setProfile((prev: any) => ({ ...prev, weight_kg: String(norm) }))
                        }
                      }}
                      className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">Yaş</label>
                    <input
                      type="number"
                      placeholder="42"
                      value={profile.age}
                      onChange={(e) => setProfile({ ...profile, age: e.target.value })}
                      className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">Cinsiyet</label>
                    <select
                      value={profile.gender}
                      onChange={(e) => setProfile({ ...profile, gender: e.target.value })}
                      className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm"
                    >
                      <option value="female">Kadın</option>
                      <option value="male">Erkek</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    Alerjenler / Beslenme Notları
                  </label>
                  <textarea
                    rows={2}
                    placeholder="Örn: Laktoz hassasiyeti, ceviz alerjisi..."
                    value={profile.allergies}
                    onChange={(e) => setProfile({ ...profile, allergies: e.target.value })}
                    className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm"
                  />
                </div>

                {healthMetrics && (
                  <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <span className="text-[11px] font-bold text-slate-500 block">
                          Vücut Kitle Endeksi (VKİ)
                        </span>
                        <span className="text-2xl font-black text-slate-900">
                          {healthMetrics.bmi}
                        </span>
                      </div>
                      <span
                        className={`text-xs font-extrabold px-3 py-1.5 rounded-full ${healthMetrics.bmiColor}`}
                      >
                        {healthMetrics.bmiLabel}
                      </span>
                    </div>

                    <div className="space-y-1">
                      <div className="relative h-3 rounded-full overflow-hidden flex">
                        <div className="w-[20%] bg-blue-400" />
                        <div className="w-[30%] bg-emerald-500" />
                        <div className="w-[25%] bg-amber-400" />
                        <div className="w-[25%] bg-red-500" />
                        <div
                          className="absolute top-0 bottom-0 w-1.5 bg-slate-950 rounded-full shadow"
                          style={{ left: `calc(${healthMetrics.barPercent}% - 3px)` }}
                        />
                      </div>
                      <div className="flex justify-between text-[10px] text-slate-400 font-semibold">
                        <span>Zayıf (&lt;18.5)</span>
                        <span>İdeal (18.5-24.9)</span>
                        <span>Fazla (25-29.9)</span>
                        <span>Obez (30+)</span>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-200 text-xs">
                      <div className="bg-white p-2.5 rounded-xl border border-slate-100">
                        <span className="text-[10px] text-slate-400 block">Bazal Metabolizma</span>
                        <strong className="text-slate-900">{healthMetrics.bmr} kcal/gün</strong>
                      </div>
                      <div className="bg-white p-2.5 rounded-xl border border-slate-100">
                        <span className="text-[10px] text-slate-400 block">İdeal Kilo Aralığınız</span>
                        <strong className="text-slate-900">
                          {healthMetrics.idealMin} - {healthMetrics.idealMax} kg
                        </strong>
                      </div>
                    </div>

                    <div className="bg-[#51a885]/12 border border-[#51a885]/30 rounded-xl p-3 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Flame className="w-5 h-5 text-[#51a885]" />
                        <div>
                          <span className="text-[10px] font-bold text-slate-600 block">
                            Zayıflama İçin Günlük Hedef
                          </span>
                          <strong className="text-base font-black text-[#0d1f18]">
                            ~{healthMetrics.targetCalories} kcal
                          </strong>
                        </div>
                      </div>
                      <Link
                        href="/paketler"
                        className="text-xs font-extrabold text-[#51a885] hover:underline flex items-center gap-1"
                      >
                        Paket Seç <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={savingProfile}
                  className="w-full bg-[#51a885] hover:bg-[#3f8d6d] text-white font-bold py-3.5 rounded-xl text-sm flex items-center justify-center gap-2 transition cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  {savingProfile ? 'Kaydediliyor...' : 'Tüm Bilgilerimi Kaydet'}
                </button>
              </div>
            </form>

            <WeightProgressTracker
              userId={authUser.id}
              currentWeight={normalizeWeightKg(profile.weight_kg)}
              targetWeight={normalizeWeightKg(profile.target_weight_kg)}
              onWeightUpdated={(newWeight) =>
                setProfile((prev: any) => ({ ...prev, weight_kg: String(newWeight) }))
              }
            />
          </div>
        )}

        {/* SEKME 2: SİPARİŞLERİM, ADRES DEĞİŞİKLİĞİ & MİSAFİR SORGULAMA */}
        {(!authUser || activeTab === 'orders') && (
          <div className="space-y-6">
            <form
              onSubmit={(e) => {
                e.preventDefault()
                fetchOrdersFromApi({ searchQuery: guestSearch })
              }}
              className="bg-white rounded-2xl p-5 border border-slate-200 flex flex-col sm:flex-row gap-3"
            >
              <input
                type="text"
                placeholder="Farklı bir sipariş no (DB-...) veya telefon ile sorgula..."
                value={guestSearch}
                onChange={(e) => setGuestSearch(e.target.value)}
                className="flex-1 border border-slate-200 rounded-xl px-4 py-2.5 text-sm"
              />
              <button
                type="submit"
                className="bg-[#0d1f18] text-white font-bold px-6 py-2.5 rounded-xl text-xs flex items-center justify-center gap-2 cursor-pointer"
              >
                <Search className="w-4 h-4" />
                {loadingOrders ? 'Aranıyor...' : 'Sipariş Sorgula'}
              </button>
            </form>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="bg-blue-50/80 border border-blue-200 rounded-2xl px-4 py-3 text-xs text-blue-950 flex items-start gap-2.5">
                <Clock className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                <span>
                  <strong>Gün Dondurma Kuralı:</strong> Normal günler için{' '}
                  <strong>1 gün önce saat 12:00</strong>, Pazartesi için{' '}
                  <strong>Cumartesi saat 12:00</strong>, Cumartesi ve Pazar paketleri için{' '}
                  <strong>Cuma saat 12:00&apos;ye kadar</strong> ayrı ayrı dondurabilirsiniz.
                </span>
              </div>

              <div className="bg-amber-50/80 border border-amber-200 rounded-2xl px-4 py-3 text-xs text-amber-950 flex items-start gap-2.5">
                <MapPin className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span>
                  <strong>Adres Değişikliği (1 Günlük, Hafta Sonu veya Kalıcı):</strong> Normal
                  günler için <strong>1 gün önce 14:00</strong>, Pazartesi teslimatı için{' '}
                  <strong>Cumartesi 12:00</strong>&apos;ye kadar değiştirebilirsiniz.
                </span>
              </div>

              <div className="bg-emerald-50/80 border border-emerald-200 rounded-2xl px-4 py-3 text-xs text-emerald-950 flex items-start gap-2.5">
                <Clock className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <div className="space-y-1 leading-relaxed">
                  <p>
                    <strong>Teslimat Saatleri:</strong> Teslimatlarımız her gün sabah{' '}
                    <strong>06:00 – 09:30</strong> saatleri arasında gerçekleştirilmektedir.
                  </p>
                  <p>
                    Özel teslimat saati talepleriniz için{' '}
                    <a
                      href={`https://wa.me/${(settings?.whatsapp || '905421482021').replace(
                        /\D/g,
                        ''
                      )}`}
                      target="_blank"
                      rel="noreferrer"
                      className="font-bold underline text-emerald-700 hover:text-emerald-900"
                    >
                      WhatsApp hattımız
                    </a>{' '}
                    üzerinden bizimle iletişime geçebilirsiniz.
                  </p>
                </div>
              </div>
            </div>

            {orders.length === 0 ? (
              <div className="bg-white rounded-3xl p-10 border border-slate-200 text-center space-y-3">
                <Package className="w-10 h-10 text-slate-300 mx-auto" />
                <p className="text-sm text-slate-500">
                  Henüz bu hesaba bağlı bir sipariş bulunamadı. Yukarıdaki kutudan Sipariş No ile de sorgulayabilirsiniz.
                </p>
                <Link
                  href="/paketler"
                  className="inline-block bg-[#51a885] text-white font-bold text-xs px-5 py-2.5 rounded-full"
                >
                  Paketleri İncele
                </Link>
              </div>
            ) : (
              orders.map((order) => {
                const rawDeliveries = order.order_deliveries || []
                const displayCards = buildDeliveryCards(rawDeliveries)

                const eligibleAddressDates = [...rawDeliveries]
                  .sort((a, b) => a.delivery_date.localeCompare(b.delivery_date))
                  .filter(
                    (d) =>
                      d.status === 'scheduled' &&
                      d.delivery_date > todayIstanbulStr &&
                      getAddressChangeEligibility(d.delivery_date).canChange
                  )
                  .map((d) => d.delivery_date)

                const balanceDue = Math.max(0, Number(order.balance_due || 0))
                const tempAddresses: Record<string, string> = order.temp_address_changes || {}

                return (
                  <div
                    key={order.id}
                    className="bg-white rounded-3xl p-6 border border-slate-200 space-y-5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="bg-[#0d1f18] text-white text-xs font-bold px-2.5 py-1 rounded-md">
                            {order.order_number}
                          </span>
                          <h3 className="font-extrabold text-slate-900">
                            {order.package_title} ({order.duration_days} Gün)
                          </h3>
                          {order.status === 'pending_payment' ? (
                            <span className="inline-flex items-center gap-1 bg-amber-100 text-amber-900 border border-amber-300 text-[11px] font-extrabold px-2.5 py-0.5 rounded-full">
                              <Clock className="w-3.5 h-3.5" />
                              {order.payment_method === 'paytr'
                                ? 'Ödeme Onayı Bekliyor'
                                : 'Havale Onayı Bekliyor'}
                            </span>
                          ) : balanceDue > 0 ? (
                            <span className="inline-flex items-center gap-1 bg-red-100 text-red-800 border border-red-300 text-[11px] font-extrabold px-2.5 py-0.5 rounded-full">
                              <AlertCircle className="w-3.5 h-3.5" />
                              Kalan Bakiye: {formatTRY(balanceDue)}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold px-2.5 py-0.5 rounded-full">
                              <CheckCircle2 className="w-3 h-3" />
                              Ödeme Tamamlandı
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 flex items-center gap-1.5">
                          <MapPin className="w-3.5 h-3.5 text-[#51a885] shrink-0" />
                          <span>
                            {order.district_name} / {order.neighborhood_name} — {order.full_address}
                          </span>
                        </p>
                        {order.courier_note && (
                          <p className="text-[11px] font-semibold text-sky-800 bg-sky-50 border border-sky-200 rounded-lg px-2.5 py-1 w-fit">
                            Kurye Notu: {order.courier_note}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-col sm:items-end gap-2">
                        <div className="text-left sm:text-right">
                          <span className="text-xs text-slate-400 block">Toplam Tutar</span>
                          <strong className="text-lg font-black text-[#51a885]">
                            {formatTRY(order.grand_total)}
                          </strong>
                        </div>

                        {rawDeliveries.some(
                          (d: any) => d.status === 'scheduled' && d.delivery_date > todayIstanbulStr
                        ) && (
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                openAddressModal(order, eligibleAddressDates, 'single_day')
                              }
                              className={`text-xs font-bold px-3.5 py-2 rounded-xl inline-flex items-center gap-1.5 cursor-pointer transition ${
                                eligibleAddressDates.length > 0
                                  ? 'bg-indigo-50 hover:bg-indigo-100 text-indigo-900 border border-indigo-300'
                                  : 'bg-slate-100 text-slate-500 border border-slate-200'
                              }`}
                            >
                              <MapPin className="w-3.5 h-3.5" />
                              1 Günlük Adres
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                openAddressModal(order, eligibleAddressDates, 'weekends_only')
                              }
                              className={`text-xs font-bold px-3.5 py-2 rounded-xl inline-flex items-center gap-1.5 cursor-pointer transition ${
                                eligibleAddressDates.length > 0
                                  ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-300'
                                  : 'bg-slate-100 text-slate-500 border border-slate-200'
                              }`}
                            >
                              <MapPin className="w-3.5 h-3.5" />
                              Hafta Sonu Adresi
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                openAddressModal(order, eligibleAddressDates, 'permanent')
                              }
                              className={`text-xs font-bold px-3.5 py-2 rounded-xl inline-flex items-center gap-1.5 cursor-pointer transition ${
                                eligibleAddressDates.length > 0
                                  ? 'bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300'
                                  : 'bg-slate-100 text-slate-500 border border-slate-200'
                              }`}
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              Kalıcı Değiştir
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setScheduleModalOrder(order)
                                setSelectedNewSchedule(
                                  order.delivery_schedule_type || 'every_day_sat_double'
                                )
                              }}
                              className="text-xs font-bold px-3.5 py-2 rounded-xl inline-flex items-center gap-1.5 cursor-pointer transition bg-sky-50 hover:bg-sky-100 text-sky-900 border border-sky-300"
                            >
                              <CalendarCheck className="w-3.5 h-3.5" />
                              Plan Değiştir
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
                      <span className="flex items-center gap-1.5">
                        <CalendarCheck className="w-4 h-4 text-[#51a885]" />
                        Başlangıç: <strong>{formatDateTR(order.start_date)}</strong>
                      </span>
                      <span>
                        Bitiş:{' '}
                        <strong className="text-[#51a885]">
                          {formatDateTR(order.estimated_end_date)}
                        </strong>
                      </span>

                      {(weeklyMenusByOrder[order.id]?.length || 0) > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setMenuModalData({
                              orderNumber: order.order_number,
                              packageTitle: order.package_title,
                              menus: weeklyMenusByOrder[order.id],
                              activeIdx: 0,
                            })
                          }
                          className="ml-auto bg-[#0d1f18] hover:bg-[#51a885] text-white text-xs font-extrabold px-3.5 py-2 rounded-xl inline-flex items-center gap-1.5 cursor-pointer transition"
                        >
                          <FileText className="w-3.5 h-3.5 text-[#eab130]" />
                          Haftalık Menüyü Gör
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2.5">
                      {displayCards.map((card) => {
                        const freezeCheck = getFreezeEligibility(card.eligibilityDate)
                        const isScheduled = card.status === 'scheduled'
                        const isFutureButLocked =
                          isScheduled &&
                          !freezeCheck.canFreeze &&
                          isAfter(parseISO(card.eligibilityDate), today)
                        const dayTempAddress = tempAddresses[card.tempAddressDate]

                        return (
                          <div
                            key={card.cardKey}
                            className={`p-3 rounded-2xl border text-xs flex flex-col justify-between gap-2 ${
                              card.status === 'frozen'
                                ? 'bg-blue-50 border-blue-200 text-blue-800'
                                : card.status === 'delivered'
                                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                : dayTempAddress
                                ? 'bg-indigo-50/70 border-indigo-300 text-indigo-950'
                                : isFutureButLocked
                                ? 'bg-amber-50/70 border-amber-200 text-amber-900'
                                : card.freezePart === 'sunday'
                                ? 'bg-emerald-50/40 border-emerald-200'
                                : 'bg-white border-slate-200'
                            }`}
                          >
                            <div>
                              <div className="flex items-center justify-between gap-1">
                                <strong className="block">{formatDateTR(card.displayDate)}</strong>
                                <span className="text-[10px] font-extrabold uppercase text-slate-400">
                                  {formatDayShortTR(card.displayDate)}
                                </span>
                              </div>
                              <span className="text-[10px] opacity-85 block mt-0.5 leading-snug">
                                {card.subtitle}
                              </span>
                              {dayTempAddress && card.freezePart !== 'sunday' && (
                                <span
                                  title={dayTempAddress}
                                  className="mt-1 block bg-indigo-600 text-white text-[9px] font-bold px-1.5 py-0.5 rounded line-clamp-2"
                                >
                                  Özel Adres: {dayTempAddress}
                                </span>
                              )}
                            </div>

                            {card.status === 'pending_payment' && (
                              <span className="text-[10px] font-bold text-amber-800 flex items-center gap-1">
                                <Clock className="w-3 h-3" /> Havale Bekliyor
                              </span>
                            )}

                            {card.status === 'frozen' && (
                              <div className="space-y-1.5">
                                <span className="text-[10px] font-bold text-blue-700 flex items-center gap-1">
                                  <Snowflake className="w-3 h-3" /> Donduruldu
                                </span>
                                {freezeCheck.canFreeze && (
                                  <div className="space-y-1">
                                    <button
                                      type="button"
                                      disabled={freezingKey === card.cardKey}
                                      onClick={() => handleUnfreezeDelivery(card, order.id)}
                                      className="w-full bg-white hover:bg-amber-50 text-amber-800 border border-amber-300 font-bold py-1 rounded-lg text-[10.5px] cursor-pointer transition"
                                    >
                                      {freezingKey === card.cardKey ? '...' : 'Geri Al'}
                                    </button>
                                    <button
                                      type="button"
                                      disabled={freezingKey === `${card.cardKey}-unfrom`}
                                      onClick={() => handleUnfreezeFromDate(card, order.id)}
                                      className="w-full bg-amber-600 hover:bg-emerald-600 text-white font-bold py-1 px-1 rounded-lg text-[9.5px] leading-tight cursor-pointer transition"
                                    >
                                      {freezingKey === `${card.cardKey}-unfrom`
                                        ? '...'
                                        : 'Bu Tarihten İtibaren Geri Al'}
                                    </button>
                                  </div>
                                )}
                              </div>
                            )}

                            {card.status === 'delivered' && (
                              <span className="text-[10px] font-bold text-emerald-700 flex items-center gap-1">
                                <CheckCircle2 className="w-3 h-3" /> Teslim Edildi
                              </span>
                            )}

                            {isScheduled && freezeCheck.canFreeze && (
                              <div className="space-y-1">
                                <button
                                  type="button"
                                  disabled={freezingKey === card.cardKey}
                                  title={freezeCheck.reason}
                                  onClick={() => handleFreezeDelivery(card, order.id)}
                                  className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-1.5 rounded-lg text-[11px] cursor-pointer transition"
                                >
                                  {freezingKey === card.cardKey ? '...' : 'Günü Dondur'}
                                </button>
                                <button
                                  type="button"
                                  disabled={freezingKey === `${card.cardKey}-from`}
                                  title={freezeCheck.reason}
                                  onClick={() => handleFreezeFromDate(card, order.id)}
                                  className="w-full bg-slate-800 hover:bg-red-600 text-white font-bold py-1 px-1 rounded-lg text-[9.5px] leading-tight cursor-pointer transition"
                                >
                                  {freezingKey === `${card.cardKey}-from`
                                    ? '...'
                                    : 'Bu Tarihten İtibaren Dondur'}
                                </button>
                              </div>
                            )}

                            {isFutureButLocked && (
                              <button
                                type="button"
                                onClick={() => alert(freezeCheck.reason)}
                                title={freezeCheck.reason}
                                className="w-full bg-amber-100 hover:bg-amber-200 text-amber-900 font-bold py-1.5 px-2 rounded-lg text-[10px] cursor-pointer transition"
                              >
                                Süre Doldu (12:00)
                              </button>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )
              })
            )}
          </div>
        )}
      </main>

      {/* SİPARİŞ ADRES DEĞİŞİKLİĞİ MODALI */}
      {addressModalOrder && (
        <div className="fixed inset-0 bg-slate-950/70 z-50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveOrderAddress}
            className="bg-white rounded-3xl max-w-lg w-full p-6 space-y-4 shadow-2xl max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h3 className="font-extrabold text-slate-900 text-base">
                  Teslimat Adresini Değiştir
                </h3>
                <p className="text-xs text-slate-500">
                  Sipariş: <strong>{addressModalOrder.order_number}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAddressModalOrder(null)}
                className="p-1.5 rounded-full hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1.5 bg-slate-100 p-1 rounded-2xl">
              <button
                type="button"
                onClick={() => setAddrChangeMode('single_day')}
                className={`py-2.5 px-2 rounded-xl text-[11px] font-extrabold transition cursor-pointer ${
                  addrChangeMode === 'single_day'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Sadece 1 Gün
              </button>
              <button
                type="button"
                onClick={() => setAddrChangeMode('weekends_only')}
                className={`py-2.5 px-2 rounded-xl text-[11px] font-extrabold transition cursor-pointer ${
                  addrChangeMode === 'weekends_only'
                    ? 'bg-[#51a885] text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Hafta Sonları (Cmt)
              </button>
              <button
                type="button"
                onClick={() => {
                  setAddrChangeMode('permanent')
                  if (!addrFullText) setAddrFullText(addressModalOrder.full_address || '')
                }}
                className={`py-2.5 px-2 rounded-xl text-[11px] font-extrabold transition cursor-pointer ${
                  addrChangeMode === 'permanent'
                    ? 'bg-[#0d1f18] text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Kalıcı (Tümü)
              </button>
            </div>

            {addrChangeMode === 'single_day' && (
              <div className="bg-indigo-50/70 border border-indigo-200 rounded-xl p-3 space-y-1.5">
                <label className="block text-xs font-bold text-indigo-950">
                  Hangi Teslimat Günü İçin Değiştirmek İstiyorsunuz? *
                </label>
                <select
                  required
                  value={addrTargetDate}
                  onChange={(e) => setAddrTargetDate(e.target.value)}
                  className="w-full border border-indigo-300 bg-white rounded-xl px-3 py-2 text-xs font-bold text-slate-900"
                >
                  {(addressModalOrder._eligibleDates || []).map((dStr: string) => (
                    <option key={dStr} value={dStr}>
                      {formatDateTR(dStr)} ({formatDayShortTR(dStr)})
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-indigo-800">
                  Sadece saat kuralı açık olan gelecek teslimat günleriniz listelenir.
                </p>
              </div>
            )}

            {addrChangeMode === 'weekends_only' && (
              <div className="bg-emerald-50/80 border border-emerald-200 rounded-xl p-3 space-y-1 text-xs text-emerald-950">
                <p className="font-bold">
                  Hafta İçi Mevcut Adresiniz, Hafta Sonu Yeni Adresiniz!
                </p>
                {modalEligibleSaturdays.length > 0 ? (
                  <p className="text-[11px] leading-relaxed">
                    Gireceğiniz adres bu siparişteki gelecek{' '}
                    <strong>{modalEligibleSaturdays.length} Cumartesi teslimatına</strong> (Cmt +
                    Pazar paketleri dahil) otomatik uygulanacaktır:{' '}
                    <span className="font-semibold">
                      {modalEligibleSaturdays.map((d) => formatDateTR(d)).join(', ')}
                    </span>
                  </p>
                ) : (
                  <p className="text-[11px] text-amber-800 font-semibold">
                    Bu siparişte saat kuralına uygun gelecek Cumartesi teslimatı bulunmuyor.
                  </p>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">İlçe *</label>
                <select
                  required
                  value={addrDistrictId}
                  onChange={(e) => {
                    const nextDistId = e.target.value
                    setAddrDistrictId(nextDistId)
                    const firstN = neighborhoods.find(
                      (n) => String(n.district_id) === nextDistId
                    )
                    setAddrNeighborhoodId(firstN ? String(firstN.id) : '')
                  }}
                  className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs bg-white"
                >
                  <option value="">İlçe Seçiniz...</option>
                  {districts.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.side})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Mahalle *</label>
                <select
                  required
                  value={addrNeighborhoodId}
                  disabled={!addrDistrictId}
                  onChange={(e) => setAddrNeighborhoodId(e.target.value)}
                  className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs bg-white disabled:bg-slate-50"
                >
                  <option value="">Mahalle Seçiniz...</option>
                  {modalNeighborhoods.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {addrChangeMode === 'weekends_only'
                  ? 'Hafta Sonları (Cumartesi) İçin Açık Adres *'
                  : addrChangeMode === 'single_day'
                  ? 'O Gün İçin Açık Adres *'
                  : 'Yeni Kalıcı Açık Adres *'}
              </label>
              <textarea
                rows={2}
                required
                placeholder="Cadde, sokak, bina ve daire bilgileri..."
                value={addrFullText}
                onChange={(e) => setAddrFullText(e.target.value)}
                className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-sky-800 mb-1">
                Kurye Notu <span className="font-normal text-slate-400">(Opsiyonel)</span>
              </label>
              <textarea
                rows={2}
                placeholder="Örn: Zile basmayın, güvenliğe bırakın..."
                value={addrCourierNote}
                onChange={(e) => setAddrCourierNote(e.target.value)}
                className="w-full border border-sky-200 rounded-xl px-3.5 py-2.5 text-xs"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAddressModalOrder(null)}
                className="px-4 py-2.5 rounded-xl border border-slate-300 text-xs font-bold cursor-pointer"
              >
                Vazgeç
              </button>
              <button
                type="submit"
                disabled={
                  savingAddress ||
                  (addrChangeMode === 'weekends_only' && modalEligibleSaturdays.length === 0)
                }
                className="bg-[#51a885] hover:bg-[#3f8d6d] disabled:opacity-50 text-white font-bold px-5 py-2.5 rounded-xl text-xs inline-flex items-center gap-1.5 cursor-pointer transition"
              >
                <Save className="w-4 h-4" />
                {savingAddress
                  ? 'Güncelleniyor...'
                  : addrChangeMode === 'weekends_only'
                  ? 'Hafta Sonu Adresini Kaydet'
                  : addrChangeMode === 'single_day'
                  ? '1 Günlük Adresi Kaydet'
                  : 'Kalıcı Adresi Kaydet'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* TESLİMAT PLANI DEĞİŞTİRME MODALI */}
      {scheduleModalOrder && (
        <div className="fixed inset-0 bg-slate-950/70 z-50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveScheduleChange}
            className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h3 className="font-extrabold text-slate-900 text-base">
                  Teslimat Planını Değiştir
                </h3>
                <p className="text-xs text-slate-500">
                  Sipariş: <strong>{scheduleModalOrder.order_number}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setScheduleModalOrder(null)}
                className="p-1.5 rounded-full hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-700">
                Yeni Teslimat Planınız *
              </label>
              <select
                value={selectedNewSchedule}
                onChange={(e) => setSelectedNewSchedule(e.target.value)}
                className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs font-bold"
              >
                <option value="every_day_sat_double">
                  Her Gün (Hafta Sonu Dahil • Cumartesi 2 Paket)
                </option>
                <option value="except_sunday">Pazar Hariç (Pazartesi - Cumartesi 1 Paket)</option>
                <option value="weekdays_only">Sadece Hafta İçi (Pazartesi - Cuma)</option>
              </select>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Değişiklik süresi açık olan (12:00 kuralına uygun) kalan günleriniz, toplam paket
                sayınız değişmeden yeni planınıza göre otomatik yeniden düzenlenir.
              </p>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setScheduleModalOrder(null)}
                className="px-4 py-2.5 rounded-xl border border-slate-300 text-xs font-bold cursor-pointer"
              >
                Vazgeç
              </button>
              <button
                type="submit"
                disabled={savingSchedule}
                className="bg-[#51a885] hover:bg-[#3f8d6d] disabled:opacity-50 text-white font-bold px-5 py-2.5 rounded-xl text-xs inline-flex items-center gap-1.5 cursor-pointer transition"
              >
                <Save className="w-4 h-4" />
                {savingSchedule ? 'Güncelleniyor...' : 'Planı Güncelle'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* HAFTALIK MENÜ GÖRÜNTÜLEME MODALI */}
      {menuModalData && (
        <div className="fixed inset-0 bg-slate-950/75 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-5xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="bg-[#0d1f18] text-white p-5 flex items-start justify-between gap-4">
              <div>
                <span className="text-[10px] font-extrabold uppercase tracking-widest text-[#eab130]">
                  {menuModalData.orderNumber} • Haftalık Menü
                </span>
                <h3 className="text-base sm:text-lg font-black mt-0.5">
                  {menuModalData.menus[menuModalData.activeIdx]?.programLabel}
                </h3>
                <p className="text-xs text-white/75">
                  {menuModalData.menus[menuModalData.activeIdx]?.weekRangeLabel}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMenuModalData(null)}
                className="p-1.5 rounded-full hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {menuModalData.menus.length > 1 && (
              <div className="px-5 pt-4 flex flex-wrap gap-2 bg-slate-50 border-b border-slate-200 pb-3">
                {menuModalData.menus.map((m, idx) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setMenuModalData({ ...menuModalData, activeIdx: idx })}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition ${
                      menuModalData.activeIdx === idx
                        ? 'bg-[#51a885] text-white'
                        : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {m.weekRangeLabel}
                  </button>
                ))}
              </div>
            )}

            <div className="p-5 overflow-auto flex-1">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#51a885] text-white">
                    <th className="p-3 font-extrabold rounded-tl-xl">Gün</th>
                    {(menuModalData.menus[menuModalData.activeIdx]?.columns || []).map(
                      (col: string, cIdx: number) => (
                        <th key={cIdx} className="p-3 font-extrabold">
                          {col}
                        </th>
                      )
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {(menuModalData.menus[menuModalData.activeIdx]?.rows || []).map(
                    (row: any, rIdx: number) => (
                      <tr key={rIdx} className={rIdx % 2 === 0 ? 'bg-white' : 'bg-slate-50/70'}>
                        <td className="p-3 font-extrabold text-slate-900 align-top whitespace-nowrap">
                          {row.day}
                        </td>
                        {(row.meals || []).map((meal: string, mIdx: number) => (
                          <td
                            key={mIdx}
                            className="p-3 text-slate-700 align-top whitespace-pre-line leading-relaxed"
                          >
                            {meal || '-'}
                          </td>
                        ))}
                      </tr>
                    )
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      <SiteFooter generalSettings={settings} />
    </div>
  )
}