// src/app/odeme/page.tsx
'use client'

import { useEffect, useState, useMemo, useRef } from 'react'
import Link from 'next/link'
import { addDays, format, isSaturday, isSunday, parseISO, subDays } from 'date-fns'
import { tr } from 'date-fns/locale'
import { createClient } from '@/lib/supabase/client'
import { formatTRY } from '@/lib/pricing-engine'
import {
  getIstanbulNow,
  getEarliestStartDate,
  getDeliveryCountdownInfo,
  generateDeliverySchedule,
} from '@/lib/calendar-engine'
import {
  CartItem,
  getCartItems,
  removeCartItem,
  clearCart,
} from '@/lib/cart-storage'
import { DeliveryScheduleType } from '@/types/database'
import {
  Calendar,
  CheckCircle2,
  CreditCard,
  Clock,
  Landmark,
  ShieldCheck,
  ArrowLeft,
  Truck,
  UserCheck,
  UserPlus,
  LogIn,
  Sparkles,
  Lock,
  Info,
  Trash2,
  Plus,
  X,
} from 'lucide-react'
import PineappleIcon from '@/components/PineappleIcon'
import {
  trackBeginCheckout,
  trackAddPaymentInfo,
  trackPurchase,
  TrackingItem,
} from '@/lib/tracking'

function getPlanAwareEarliestDate(
  minPrepDays: number,
  blockedDates: string[],
  scheduleType: DeliveryScheduleType,
  now: Date
): Date {
  let d = getEarliestStartDate(minPrepDays, blockedDates, now)
  const allowSundayStart = scheduleType === 'every_day_sat_double'
  const allowSaturdayStart = scheduleType !== 'weekdays_only'

  for (let i = 0; i < 30; i++) {
    const dateStr = format(d, 'yyyy-MM-dd')
    const sun = isSunday(d)
    const sat = isSaturday(d)
    const prevSatBlocked = sun && blockedDates.includes(format(subDays(d, 1), 'yyyy-MM-dd'))

    const isBlocked =
      blockedDates.includes(dateStr) ||
      prevSatBlocked ||
      (sun && !allowSundayStart) ||
      (sat && !allowSaturdayStart)

    if (!isBlocked) return d
    d = addDays(d, 1)
  }

  return d
}

function normalizeHeightCm(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null
  const cleaned = String(raw).trim().replace(',', '.').replace(/[^\d.]/g, '')
  const num = Number(cleaned)
  if (!Number.isFinite(num) || num <= 0) return null
  return num < 3 ? Math.round(num * 100) : Math.round(num)
}

function normalizeAge(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null
  const num = Math.round(Number(String(raw).trim().replace(',', '.').replace(/[^\d.]/g, '')))
  if (!Number.isFinite(num) || num < 1 || num > 120) return null
  return num
}

function normalizeWeightKg(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null
  const cleaned = String(raw).trim().replace(',', '.').replace(/[^\d.]/g, '')
  const num = Number(cleaned)
  if (!Number.isFinite(num) || num <= 0) return null
  return Math.round(num * 10) / 10
}

export default function CheckoutPage() {
  const [cartItems, setCartItems] = useState<CartItem[]>([])
  const [cartLoaded, setCartLoaded] = useState(false)
  const [blockedDates, setBlockedDates] = useState<string[]>([])
  const [minPrepDays, setMinPrepDays] = useState<number>(2)
  const [loggedUserId, setLoggedUserId] = useState<string | null>(null)
  const [autoFilled, setAutoFilled] = useState(false)

  const [posConfig, setPosConfig] = useState<any>({
    paytr_active: true,
    bank_transfer_active: true,
    ziraat_active: false,
    bank_accounts: [
      {
        id: 'bank-ziraat-1',
        bank_name: 'ZİRAAT BANKASI',
        account_name: 'MESA TÜKETİM MADDELERİ GIDA İNŞAAT ENERJİ SAN. VE TİC. LTD. ŞTİ.',
        iban: 'TR63 0001 0014 3997 9194 0750 01',
      },
    ],
    bank_transfer_instructions:
      'Lütfen Havale / EFT açıklamasına sipariş numaranızı yazınız.',
  })

  // Canlı Saat & Geri Sayım State (Hydration güvenli)
  const [mounted, setMounted] = useState(false)
  const [nowTick, setNowTick] = useState<Date>(() => new Date())

  // Form State
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [fullAddress, setFullAddress] = useState('')

  // Misafir siparişinde tek tıkla üyelik oluşturma
  const [createAccountOnCheckout, setCreateAccountOnCheckout] = useState(false)
  const [accountPassword, setAccountPassword] = useState('')

  // Teslimat Günleri & Takvim State
  const [scheduleType, setScheduleType] = useState<DeliveryScheduleType>('every_day_sat_double')
  const [startDate, setStartDate] = useState<string>('')

  // Boy / Kilo / Yaş & Özel Not
  const [heightCm, setHeightCm] = useState('')
  const [weightKg, setWeightKg] = useState('')
  const [age, setAge] = useState('')
  const [orderNote, setOrderNote] = useState('')

  // Fatura Türü & Farklı Fatura Adresi
  const [invoiceType, setInvoiceType] = useState<'individual' | 'corporate'>('individual')
  const [tcNo, setTcNo] = useState('')
  const [companyName, setCompanyName] = useState('')
  const [taxOffice, setTaxOffice] = useState('')
  const [taxNo, setTaxNo] = useState('')
  const [billingAddressDifferent, setBillingAddressDifferent] = useState(false)
  const [billingCity, setBillingCity] = useState('İstanbul')
  const [billingDistrict, setBillingDistrict] = useState('')
  const [billingAddress, setBillingAddress] = useState('')

  // Ödeme Yöntemi, PayTR iFrame & Ananaslı Preloader
  const [paymentMethod, setPaymentMethod] = useState<'ziraat' | 'paytr' | 'iyzico' | 'eft'>('paytr')
  const [paytrIframeToken, setPaytrIframeToken] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [checkoutError, setCheckoutError] = useState('')
  const [submittingMessage, setSubmittingMessage] = useState(
    'Siparişiniz ve teslimat takviminiz oluşturuluyor...'
  )
  const [completedOrders, setCompletedOrders] = useState<
    {
      orderNumber: string
      packageTitle: string
      estimatedEndDate: string
      totalDeliveryDays: number
    }[]
  >([])

  // Kupon Kodu State
  const [couponInput, setCouponInput] = useState('')
  const [appliedCoupon, setAppliedCoupon] = useState<{
    code: string
    description?: string
    discount_type: 'percent' | 'fixed'
    discount_value: number
    discountTotal: number
    excludedItemTitles: string[]
    itemDiscounts: Record<string, number>
  } | null>(null)
  const [couponError, setCouponError] = useState('')
  const [couponLoading, setCouponLoading] = useState(false)

  // PayTR dönüş ve takip referansları
  const [paytrFailOrder, setPaytrFailOrder] = useState<string | null>(null)
  const beginCheckoutTrackedRef = useRef(false)

  const toTrackingItems = (items: CartItem[]): TrackingItem[] =>
    items.map((it) => ({
      item_id: String(it.packageId),
      item_name: it.packageTitle,
      item_brand: 'DietBox',
      item_variant: `${it.durationDays} Günlük`,
      price: Number(it.priceBreakdown?.unitTotal || it.priceBreakdown?.grandTotal || 0),
      quantity: Math.max(1, Number(it.quantity || 1)),
    }))

  // PayTR 3D ödeme dönüşünü yakala (?paytr=ok&order=... veya ?paytr=fail&order=...)
  useEffect(() => {
    if (typeof window === 'undefined') return
    const params = new URLSearchParams(window.location.search)
    const paytrStatus = params.get('paytr')
    const orderNo = params.get('order')
    if (!paytrStatus || !orderNo) return

    if (paytrStatus === 'ok') {
      const storageKey = `dietbox_pending_paytr_${orderNo}`
      try {
        const raw = window.sessionStorage.getItem(storageKey)
        if (raw) {
          const pending = JSON.parse(raw)
          trackPurchase({
            transactionId: orderNo,
            items: pending.items || [],
            value: Number(pending.value || 0),
            shipping: Number(pending.shipping || 0),
            coupon: pending.coupon || undefined,
            userData: pending.userData,
          })
          if (pending.firstName) setFirstName(pending.firstName)
          if (pending.startDate) setStartDate(pending.startDate)
          if (Array.isArray(pending.completedOrders) && pending.completedOrders.length > 0) {
            setCompletedOrders(pending.completedOrders)
          } else {
            setCompletedOrders([
              {
                orderNumber: orderNo,
                packageTitle: 'DietBox Diyet Paketi',
                estimatedEndDate: '',
                totalDeliveryDays: 0,
              },
            ])
          }
          window.sessionStorage.removeItem(storageKey)
        } else {
          setCompletedOrders([
            {
              orderNumber: orderNo,
              packageTitle: 'DietBox Diyet Paketi',
              estimatedEndDate: '',
              totalDeliveryDays: 0,
            },
          ])
        }
      } catch {}
    } else if (paytrStatus === 'fail') {
      setPaytrFailOrder(orderNo)
    }
  }, [])

  useEffect(() => {
    setMounted(true)
    const timer = setInterval(() => setNowTick(new Date()), 1000)
    return () => clearInterval(timer)
  }, [])

  useEffect(() => {
    const items = getCartItems()
    setCartItems(items)
    setCartLoaded(true)

    const primaryDraft = items[0] || null
    if (primaryDraft?.prefillHeight) setHeightCm(primaryDraft.prefillHeight)
    if (primaryDraft?.prefillWeight) setWeightKg(primaryDraft.prefillWeight)

    const fetchInitialData = async () => {
      const supabase = createClient()
      const [{ data: blocks }, { data: rules }, { data: posRes }, { data: userRes }] =
        await Promise.all([
          supabase.from('calendar_blocks').select('blocked_date'),
          supabase.from('system_settings').select('value').eq('key', 'delivery_rules').single(),
          supabase.from('system_settings').select('value').eq('key', 'pos_config').single(),
          supabase.auth.getUser(),
        ])

      const blockedList = (blocks || []).map((b) => b.blocked_date)
      setBlockedDates(blockedList)

      if (posRes?.value) {
        setPosConfig((prev: any) => ({ ...prev, ...posRes.value }))
        if (posRes.value.paytr_active === false && posRes.value.bank_transfer_active) {
          setPaymentMethod('eft')
        }
      }

      const prep = rules?.value?.min_prep_days ?? 2
      setMinPrepDays(prep)

      const earliest = getPlanAwareEarliestDate(
        prep,
        blockedList,
        'every_day_sat_double',
        new Date()
      )
      setStartDate(format(earliest, 'yyyy-MM-dd'))

      if (userRes?.user) {
        const u = userRes.user
        setLoggedUserId(u.id)

        const { data: prof } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', u.id)
          .single()

        const fullNameStr = (prof?.full_name || u.user_metadata?.full_name || '').trim()

        if (fullNameStr) {
          const parts = fullNameStr.split(/\s+/)
          setFirstName(parts[0] || '')
          setLastName(parts.slice(1).join(' ') || '')
        }

        if (prof?.email || u.email) setEmail(prof?.email || u.email || '')
        if (prof?.phone || u.user_metadata?.phone) {
          setPhone(prof?.phone || u.user_metadata?.phone || '')
        }
        if (prof?.full_address) setFullAddress(prof.full_address)
        if (prof?.height_cm && !primaryDraft?.prefillHeight) setHeightCm(String(prof.height_cm))
        if (prof?.weight_kg && !primaryDraft?.prefillWeight) setWeightKg(String(prof.weight_kg))
        if (prof?.age) setAge(String(prof.age))
        if (prof?.allergies) setOrderNote(prof.allergies)

        if (prof?.invoice_type === 'corporate') setInvoiceType('corporate')
        if (prof?.tc_no) setTcNo(prof.tc_no)
        if (prof?.company_name) setCompanyName(prof.company_name)
        if (prof?.tax_office) setTaxOffice(prof.tax_office)
        if (prof?.tax_no) setTaxNo(prof.tax_no)

        setAutoFilled(true)
      }
    }

    fetchInitialData()
  }, [])

  const primaryItem = cartItems[0] || null

  const totals = useMemo(() => {
    return cartItems.reduce(
      (acc, item) => {
        acc.packageSubtotal += Number(item.priceBreakdown?.packageSubtotal || 0)
        acc.customizationTotal += Number(item.priceBreakdown?.customizationTotal || 0)
        acc.logisticsFeeTotal += Number(item.priceBreakdown?.logisticsFeeTotal || 0)
        acc.addonsTotal += Number(item.priceBreakdown?.addonsTotal || 0)
        acc.grandTotal += Number(item.priceBreakdown?.grandTotal || 0)
        return acc
      },
      {
        packageSubtotal: 0,
        customizationTotal: 0,
        logisticsFeeTotal: 0,
        addonsTotal: 0,
        grandTotal: 0,
      }
    )
  }, [cartItems])

  const handleRemoveCartItem = (cartItemId: string) => {
    const next = removeCartItem(cartItemId)
    setCartItems(next)
    setAppliedCoupon(null)
    setCouponError('')
  }

  const discountTotal = appliedCoupon ? Number(appliedCoupon.discountTotal || 0) : 0
  const finalGrandTotal = Math.max(
    0,
    Math.round((totals.grandTotal - discountTotal) * 100) / 100
  )

  // Ödeme sayfası açıldığında begin_checkout / InitiateCheckout gönder
  useEffect(() => {
    if (!cartLoaded || cartItems.length === 0 || beginCheckoutTrackedRef.current) return
    beginCheckoutTrackedRef.current = true
    trackBeginCheckout(toTrackingItems(cartItems), finalGrandTotal)
  }, [cartLoaded, cartItems, finalGrandTotal])

  const handleApplyCoupon = async () => {
    if (!couponInput.trim() || cartItems.length === 0) return
    setCouponLoading(true)
    setCouponError('')
    try {
      const res = await fetch('/api/coupons/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: couponInput.trim(),
          customerEmail: email.trim() || null,
          customerPhone: phone.trim() || null,
          items: cartItems.map((it) => ({
            cartItemId: it.cartItemId,
            packageId: it.packageId,
            packageTitle: it.packageTitle,
            eligibleAmount: Math.max(
              0,
              Number(it.priceBreakdown?.grandTotal || 0) -
                Number(it.priceBreakdown?.logisticsFeeTotal || 0)
            ),
          })),
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        setAppliedCoupon(null)
        setCouponError(data.error || 'Kupon geçersiz.')
        return
      }
      setAppliedCoupon({
        code: data.coupon.code,
        description: data.coupon.description,
        discount_type: data.coupon.discount_type,
        discount_value: data.coupon.discount_value,
        discountTotal: data.discountTotal,
        excludedItemTitles: data.excludedItemTitles || [],
        itemDiscounts: data.itemDiscounts || {},
      })
      setCouponInput(data.coupon.code)
    } catch {
      setCouponError('Kupon doğrulanırken hata oluştu.')
    } finally {
      setCouponLoading(false)
    }
  }

  const countdown = useMemo(
    () => getDeliveryCountdownInfo(minPrepDays, blockedDates, nowTick),
    [minPrepDays, blockedDates, nowTick]
  )

  const hourBucket = format(nowTick, 'yyyy-MM-dd-HH')
  const allowSundayStart = scheduleType === 'every_day_sat_double'
  const allowSaturdayStart = scheduleType !== 'weekdays_only'

  const effectiveEarliestDate = useMemo(
    () => getPlanAwareEarliestDate(minPrepDays, blockedDates, scheduleType, nowTick),
    [minPrepDays, blockedDates, scheduleType, hourBucket]
  )

  const effectiveEarliestLabel = useMemo(
    () => format(effectiveEarliestDate, 'd MMMM EEEE', { locale: tr }),
    [effectiveEarliestDate]
  )

  const calendarDays = useMemo(() => {
    const now = new Date()
    const { istanbulDayStart } = getIstanbulNow(now)
    const earliest = getPlanAwareEarliestDate(minPrepDays, blockedDates, scheduleType, now)
    const days = []

    for (let i = 0; i < 18; i++) {
      const d = addDays(istanbulDayStart, i)
      const dateStr = format(d, 'yyyy-MM-dd')
      const isPrepLocked = d < earliest
      const isSun = isSunday(d)
      const isSat = isSaturday(d)
      const prevSatStr = format(subDays(d, 1), 'yyyy-MM-dd')
      const isPrevSatBlocked = isSun && blockedDates.includes(prevSatStr)
      const isHoliday = blockedDates.includes(dateStr) || isPrevSatBlocked
      const isSundayBlocked = isSun && !allowSundayStart
      const isSaturdayBlocked = isSat && !allowSaturdayStart
      const disabled = isPrepLocked || isSundayBlocked || isSaturdayBlocked || isHoliday

      let reason = ''
      if (isPrepLocked) reason = 'Hazırlık Süresi (Kapalı)'
      else if (isSaturdayBlocked) reason = 'Sadece Hafta İçi planında Cumartesi kapalıdır'
      else if (isSundayBlocked) reason = 'Bu planda Pazar başlangıç kapalıdır'
      else if (isHoliday) reason = 'Özel Gün / Kota Dolu'
      else if (isSun) reason = 'Pazar Başlangıç (Teslimat Cumartesi Sabahı Yapılır)'

      days.push({
        date: d,
        dateStr,
        dayNum: format(d, 'd'),
        dayName: format(d, 'EEE', { locale: tr }),
        monthName: format(d, 'MMM', { locale: tr }),
        isSun,
        disabled,
        reason,
      })
    }
    return days
  }, [minPrepDays, blockedDates, hourBucket, scheduleType, allowSundayStart, allowSaturdayStart])

  // Plan değiştiğinde geçersiz kalan başlangıç tarihini otomatik ilk açık güne kaydır
  useEffect(() => {
    if (!startDate) return
    const latestEarliestStr = format(effectiveEarliestDate, 'yyyy-MM-dd')
    const currentObj = parseISO(startDate)

    const isInvalidForPlan =
      startDate < latestEarliestStr ||
      (!allowSundayStart && isSunday(currentObj)) ||
      (!allowSaturdayStart && isSaturday(currentObj)) ||
      blockedDates.includes(startDate)

    if (isInvalidForPlan) {
      setStartDate(latestEarliestStr)
    }
  }, [
    hourBucket,
    effectiveEarliestDate,
    blockedDates,
    startDate,
    allowSundayStart,
    allowSaturdayStart,
  ])

  const isSundaySelected = useMemo(() => {
    if (!startDate) return false
    return isSunday(parseISO(startDate))
  }, [startDate])

  const sundayDeliverySatLabel = useMemo(() => {
    if (!isSundaySelected || !startDate) return ''
    return format(subDays(parseISO(startDate), 1), 'd MMMM EEEE', { locale: tr })
  }, [isSundaySelected, startDate])

  const deliveryPreviews = useMemo(() => {
    if (!startDate || cartItems.length === 0) return []
    return cartItems.map((item) => ({
      cartItemId: item.cartItemId,
      packageTitle: item.packageTitle,
      durationDays: item.durationDays,
      schedule: generateDeliverySchedule(startDate, item.durationDays, scheduleType, blockedDates),
    }))
  }, [startDate, cartItems, scheduleType, blockedDates])

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault()
    if (cartItems.length === 0 || !startDate) return

    const latestEarliest = format(
      getPlanAwareEarliestDate(minPrepDays, blockedDates, scheduleType, new Date()),
      'yyyy-MM-dd'
    )
    const parsedStart = parseISO(startDate)
    if (
      startDate < latestEarliest ||
      (!allowSaturdayStart && isSaturday(parsedStart)) ||
      (!allowSundayStart && isSunday(parsedStart))
    ) {
      setStartDate(latestEarliest)
      alert(
        `Seçilen teslimat planı ve saat kuralına göre ilk teslimat tarihiniz otomatik olarak ${latestEarliest} olarak güncellendi. Lütfen kontrol edip tekrar onaylayın.`
      )
      return
    }

    if (!loggedUserId && createAccountOnCheckout && accountPassword.trim().length < 6) {
      alert('Üyelik oluşturmak için en az 6 karakterli bir şifre belirleyin.')
      return
    }

    const checkoutTrackingItems = toTrackingItems(cartItems)
    trackAddPaymentInfo(
      checkoutTrackingItems,
      finalGrandTotal,
      paymentMethod === 'eft' ? 'havale' : 'kredi_karti'
    )

    setCheckoutError('')
    setSubmitting(true)
    setSubmittingMessage('Sipariş bilgileriniz hazırlanıyor...')
    try {
      const fullName = `${firstName} ${lastName}`.trim()
      let activeUserId = loggedUserId

      if (!activeUserId && createAccountOnCheckout) {
        setSubmittingMessage('Üyelik hesabınız oluşturuluyor...')
        const supabase = createClient()
        const { data: signUpData, error: signUpErr } = await supabase.auth.signUp({
          email,
          password: accountPassword.trim(),
          options: {
            data: { full_name: fullName, phone },
          },
        })
        if (signUpErr) {
          alert(
            `Üyelik oluşturulamadı: ${signUpErr.message}\nBu e-posta zaten kayıtlıysa üstten Giriş Yapabilir veya üyelik kutucuğunu kapatarak devam edebilirsiniz.`
          )
          setSubmitting(false)
          return
        }
        if (signUpData?.user) {
          activeUserId = signUpData.user.id
          setLoggedUserId(activeUserId)
          try {
            await fetch('/api/mail/welcome', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ fullName, email, phone }),
            })
          } catch {
            // Mail hatası siparişi engellemesin
          }
        }
      }

      const invoiceDetailsPayload = {
        ...(invoiceType === 'individual' ? { tcNo } : { companyName, taxOffice, taxNo }),
        billingAddressDifferent,
        ...(billingAddressDifferent
          ? {
              billingCity: billingCity.trim(),
              billingDistrict: billingDistrict.trim(),
              billingAddress: billingAddress.trim(),
            }
          : {}),
      }

      const createdResults: {
        orderNumber: string
        packageTitle: string
        estimatedEndDate: string
        totalDeliveryDays: number
      }[] = []

      for (let i = 0; i < cartItems.length; i++) {
        const item = cartItems[i]
        setSubmittingMessage(
          cartItems.length > 1
            ? `Siparişiniz ve teslimat takviminiz oluşturuluyor (${i + 1} / ${cartItems.length} paket)...`
            : 'Siparişiniz ve teslimat takviminiz oluşturuluyor...'
        )

        const res = await fetch('/api/orders', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            userId: activeUserId,
            customerName: fullName,
            customerPhone: phone,
            customerEmail: email,
            cityName: item.cityName,
            districtName: item.districtName,
            neighborhoodId: item.neighborhoodId,
            neighborhoodName: item.neighborhoodName,
            fullAddress,
            packageId: item.packageId,
            packageTitle: item.packageTitle,
            durationDays: item.durationDays,
            quantity: item.quantity,
            deliveryScheduleType: scheduleType,
            startDate,
            packageSubtotal: item.priceBreakdown.packageSubtotal,
            logisticsFeeTotal: item.priceBreakdown.logisticsFeeTotal,
            addonsTotal: item.priceBreakdown.addonsTotal,
            grandTotal: Math.max(
              0,
              Math.round(
                (Number(item.priceBreakdown.grandTotal) -
                  Number(appliedCoupon?.itemDiscounts?.[item.cartItemId] || 0)) *
                  100
              ) / 100
            ),
            couponCode:
              Number(appliedCoupon?.itemDiscounts?.[item.cartItemId] || 0) > 0
                ? appliedCoupon?.code || null
                : null,
            discountTotal: Number(appliedCoupon?.itemDiscounts?.[item.cartItemId] || 0),
            incrementCouponUsage: Boolean(appliedCoupon && i === 0),
            paymentMethod,
            heightCm,
            weightKg,
            age,
            orderNote,
            invoiceType,
            invoiceDetails: invoiceDetailsPayload,
          }),
        })

        const data = await res.json()
        if (!res.ok) {
          alert(data.error || 'Sipariş oluşturulurken bir hata oluştu.')
          setSubmitting(false)
          return
        }

        createdResults.push({
          orderNumber: data.orderNumber,
          packageTitle: item.packageTitle,
          estimatedEndDate: data.estimatedEndDate,
          totalDeliveryDays: data.totalDeliveryDays,
        })
      }

      if (activeUserId && primaryItem) {
        setSubmittingMessage('Profil ve teslimat bilgileriniz güncelleniyor...')
        try {
          const supabase = createClient()
          let matchedDistrictId: number | null = primaryItem.districtId
            ? Number(primaryItem.districtId)
            : null
          const matchedCityId: number | null = primaryItem.cityId
            ? Number(primaryItem.cityId)
            : null

          if (primaryItem.neighborhoodId && !matchedDistrictId) {
            const { data: nRow } = await supabase
              .from('neighborhoods')
              .select('district_id')
              .eq('id', primaryItem.neighborhoodId)
              .single()
            if (nRow?.district_id) matchedDistrictId = nRow.district_id
          }

          await supabase.from('profiles').upsert(
            {
              id: activeUserId,
              full_name: fullName,
              email,
              phone,
              city: primaryItem.cityName || 'İstanbul',
              city_id: matchedCityId || 1,
              district: primaryItem.districtName || '',
              district_id: matchedDistrictId,
              neighborhood: primaryItem.neighborhoodName || '',
              neighborhood_id: primaryItem.neighborhoodId
                ? Number(primaryItem.neighborhoodId)
                : null,
              full_address: fullAddress,
              height_cm: normalizeHeightCm(heightCm),
              weight_kg: normalizeWeightKg(weightKg),
              ...(normalizeAge(age) !== null ? { age: normalizeAge(age) } : {}),
              ...(orderNote.trim() ? { allergies: orderNote.trim() } : {}),
              invoice_type: invoiceType,
              tc_no: invoiceType === 'individual' ? tcNo : null,
              company_name: invoiceType === 'corporate' ? companyName : null,
              tax_office: invoiceType === 'corporate' ? taxOffice : null,
              tax_no: invoiceType === 'corporate' ? taxNo : null,
            },
            { onConflict: 'id' }
          )

          const wNum = normalizeWeightKg(weightKg) ?? 0
          if (wNum >= 30 && wNum <= 250) {
            const { count } = await supabase
              .from('weight_logs')
              .select('id', { count: 'exact', head: true })
              .eq('user_id', activeUserId)

            if (!count || count === 0) {
              await supabase.from('weight_logs').insert({
                user_id: activeUserId,
                weight_kg: wNum,
                measured_at: new Date().toISOString().slice(0, 10),
                note: `İlk paket başlangıç kilosu (${primaryItem.packageTitle})`,
              })
            }
          }
        } catch {
          // Profil senkronizasyonu sipariş onayını engellemesin
        }
      }

      const purchaseUserData = {
        email,
        phone,
        first_name: firstName,
        last_name: lastName,
        city: primaryItem?.cityName || 'İstanbul',
        country: 'tr',
        external_id: activeUserId || undefined,
      }

      if (paymentMethod === 'paytr') {
        setSubmittingMessage('PayTR güvenli 3D ödeme ekranına bağlanılıyor...')
        const combinedTitle = cartItems.map((i) => i.packageTitle).join(' + ')
        const payRes = await fetch('/api/paytr/token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            orderNumber: createdResults[0].orderNumber,
            email,
            grandTotal: finalGrandTotal,
            customerName: fullName,
            fullAddress,
            phone,
            packageTitle: combinedTitle.slice(0, 150),
            quantity: 1,
          }),
        })
        const payData = await payRes.json().catch(() => ({}))
        if (!payRes.ok || !payData.token) {
          const msg =
            payData.error ||
            'PayTR ödeme ekranı başlatılamadı. Lütfen tekrar deneyin veya Havale/EFT seçeneğini kullanın.'
          setCheckoutError(msg)
          alert(msg)
          setSubmitting(false)
          return
        }

        // PayTR 3D dönüşünde purchase olayını ve onay ekranını gösterebilmek için sakla
        try {
          window.sessionStorage.setItem(
            `dietbox_pending_paytr_${createdResults[0].orderNumber}`,
            JSON.stringify({
              items: checkoutTrackingItems,
              value: finalGrandTotal,
              shipping: totals.logisticsFeeTotal,
              coupon: appliedCoupon?.code || undefined,
              userData: purchaseUserData,
              firstName,
              startDate,
              completedOrders: createdResults,
            })
          )
        } catch {}

        clearCart()
        setPaytrIframeToken(payData.token)
        window.scrollTo({ top: 0, behavior: 'smooth' })
        setSubmitting(false)
        return
      }

      // Havale / EFT siparişi tamamlandığında purchase gönder
      trackPurchase({
        transactionId: createdResults[0].orderNumber,
        items: checkoutTrackingItems,
        value: finalGrandTotal,
        shipping: totals.logisticsFeeTotal,
        coupon: appliedCoupon?.code || undefined,
        userData: purchaseUserData,
      })

      clearCart()
      setCartItems([])
      setCompletedOrders(createdResults)
    } catch {
      const msg = 'Bağlantı hatası oluştu. Lütfen internet bağlantınızı kontrol edip tekrar deneyin.'
      setCheckoutError(msg)
      alert(msg)
    } finally {
      setSubmitting(false)
    }
  }

  if (paytrIframeToken) {
    return (
      <main className="min-h-screen bg-slate-50 py-10 px-4">
        <div className="max-w-2xl mx-auto bg-white rounded-3xl p-4 sm:p-6 border border-slate-200 shadow-2xl space-y-4">
          <div className="flex items-center justify-between border-b border-slate-200 pb-3">
            <strong className="text-sm font-extrabold text-slate-900">
              PayTR Güvenli 3D Ödeme Ekranı
            </strong>
            <button
              type="button"
              onClick={() => {
                setPaytrIframeToken(null)
                setCartItems([])
              }}
              className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 hover:text-red-600 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <iframe
            src={`https://www.paytr.com/odeme/guvenli/${paytrIframeToken}`}
            className="w-full h-[640px] rounded-xl border border-slate-200"
            allow="payment"
            frameBorder="0"
          />
          <p className="text-center text-xs text-slate-500 pt-1">
            Ödeme ekranı açılmadıysa veya takıldıysa{' '}
            <a
              href={`https://www.paytr.com/odeme/guvenli/${paytrIframeToken}`}
              className="font-bold text-emerald-700 underline hover:text-emerald-900"
            >
              buraya tıklayarak tam ekranda açabilirsiniz
            </a>
            .
          </p>
        </div>
      </main>
    )
  }

  if (completedOrders.length > 0) {
    return (
      <main className="min-h-screen bg-slate-50 py-16 px-4">
        <div className="max-w-xl mx-auto bg-white rounded-3xl p-8 border border-emerald-200 shadow-xl text-center space-y-6">
          <div className="w-16 h-16 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-10 h-10" />
          </div>
          <div className="space-y-2">
            <span className="text-xs font-bold uppercase tracking-wider text-emerald-700 bg-emerald-50 px-3 py-1 rounded-full">
              {completedOrders.length > 1
                ? `${completedOrders.length} Siparişiniz Onaylandı`
                : 'Siparişiniz Onaylandı'}
            </span>
            <h1 className="text-2xl font-extrabold text-slate-900">
              Teşekkürler{firstName ? `, ${firstName}` : ''}!
            </h1>
            <p className="text-sm text-slate-600">
              Onay e-postası adresinize gönderilmiştir.
            </p>
          </div>

          <div className="space-y-3 text-left">
            {completedOrders.map((ord) => (
              <div
                key={ord.orderNumber}
                className="bg-slate-50 rounded-2xl p-4 border border-slate-200 space-y-1.5 text-sm"
              >
                <div className="flex justify-between items-center gap-2">
                  <span className="text-slate-500 text-xs">Sipariş No:</span>
                  <strong className="text-slate-900">{ord.orderNumber}</strong>
                </div>
                <p className="text-xs font-bold text-emerald-800">{ord.packageTitle}</p>
                {ord.estimatedEndDate && (
                  <div className="flex justify-between text-xs pt-1 border-t border-slate-200">
                    <span className="text-slate-500">Başlangıç / Bitiş:</span>
                    <span className="font-bold text-slate-900">
                      {startDate} &rarr; {ord.estimatedEndDate} ({ord.totalDeliveryDays} Gün)
                    </span>
                  </div>
                )}
              </div>
            ))}
          </div>

          {isSundaySelected && (
            <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 text-left">
              Pazar gününün ilk paketi <strong>{sundayDeliverySatLabel}</strong> sabahı teslim
              edilecektir.
            </div>
          )}

          {paymentMethod === 'eft' &&
            Array.isArray(posConfig.bank_accounts) &&
            posConfig.bank_accounts.length > 0 && (
              <div className="bg-emerald-50/60 border border-emerald-200 rounded-2xl p-4 text-left space-y-3 text-xs">
                <strong className="text-slate-900 block">Havale / EFT Hesap Bilgileri:</strong>
                {posConfig.bank_accounts.map((acc: any, idx: number) => (
                  <div
                    key={acc.id || idx}
                    className="bg-white p-3 rounded-xl border border-slate-200 space-y-0.5"
                  >
                    <p className="font-extrabold text-slate-900">{acc.bank_name}</p>
                    <p className="text-slate-600">{acc.account_name}</p>
                    <p className="font-mono font-bold text-emerald-700">{acc.iban}</p>
                  </div>
                ))}
                {posConfig.bank_transfer_instructions && (
                  <p className="text-slate-600 leading-relaxed">
                    {posConfig.bank_transfer_instructions}
                  </p>
                )}
              </div>
            )}

          <div className="flex flex-col sm:flex-row gap-3 pt-2">
            <Link
              href="/hesabim"
              className="flex-1 bg-[#0d1f18] hover:bg-slate-800 text-white font-semibold py-3 px-4 rounded-xl text-sm transition"
            >
              Siparişimi &amp; Gelişimimi Gör
            </Link>
            <Link
              href="/"
              className="flex-1 bg-[#51a885] hover:bg-[#3f8d6d] text-white font-semibold py-3 px-4 rounded-xl text-sm transition"
            >
              Ana Sayfaya Dön
            </Link>
          </div>
        </div>
      </main>
    )
  }

  if (paytrFailOrder) {
    return (
      <main className="min-h-screen bg-slate-50 py-20 px-4 text-center space-y-4">
        <div className="max-w-md mx-auto bg-white rounded-3xl p-8 border border-red-200 shadow-lg space-y-4">
          <h1 className="text-xl font-extrabold text-red-700">Kart Ödemesi Tamamlanamadı</h1>
          <p className="text-sm text-slate-600">
            <strong>{paytrFailOrder}</strong> numaralı siparişinizin kart işlemi onaylanmadı.
            Farklı bir kartla veya Havale/EFT ile yeniden deneyebilirsiniz.
          </p>
          <Link
            href="/paketler"
            className="inline-flex items-center gap-2 bg-[#51a885] text-white font-semibold px-5 py-2.5 rounded-xl text-sm"
          >
            Paketlere Dön
          </Link>
        </div>
      </main>
    )
  }

  if (cartLoaded && cartItems.length === 0) {
    return (
      <main className="min-h-screen bg-slate-50 py-20 px-4 text-center space-y-4">
        <p className="text-slate-600 font-medium">
          Sepetinizde henüz seçilmiş bir diyet paketi bulunmuyor.
        </p>
        <Link
          href="/paketler"
          className="inline-flex items-center gap-2 bg-[#51a885] text-white font-semibold px-5 py-2.5 rounded-xl text-sm"
        >
          <ArrowLeft className="w-4 h-4" />
          Paketleri İncele
        </Link>
      </main>
    )
  }

  if (!cartLoaded || !primaryItem) {
    return (
      <main className="min-h-screen bg-slate-50 py-20 px-4 text-center text-slate-500 text-sm">
        Sepetiniz yükleniyor...
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-slate-50 py-10 px-4 sm:px-6">
      {/* ANANASLI TAM EKRAN SİPARİŞ PRELOADER */}
      {submitting && (
        <div className="fixed inset-0 z-[100] bg-[#0d1f18]/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-sm w-full p-8 shadow-2xl border border-emerald-100 text-center space-y-5">
            <div className="relative w-24 h-24 mx-auto flex items-center justify-center">
              <div className="absolute inset-0 rounded-full border-4 border-emerald-100 border-t-[#51a885] border-r-[#eab130] animate-spin" />
              <div className="w-16 h-16 rounded-full bg-emerald-50 flex items-center justify-center shadow-inner">
                <PineappleIcon className="w-10 h-10 animate-bounce" />
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="inline-block text-[10px] font-extrabold uppercase tracking-[0.2em] text-[#51a885]">
                DietBox Hazırlanıyor
              </span>
              <h3 className="text-lg font-black text-slate-900">Lütfen Bekleyiniz</h3>
              <p className="text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2">
                {submittingMessage}
              </p>
            </div>

            <p className="text-[11px] text-slate-400 leading-relaxed">
              İşleminiz güvenle tamamlanıyor. Lütfen bu sayfayı kapatmayın veya yenilemeyin.
            </p>
          </div>
        </div>
      )}

      <div className="max-w-6xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/paketler"
            className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-emerald-600"
          >
            <ArrowLeft className="w-4 h-4" />
            Paketlere Dön / Yeni Paket Ekle
          </Link>

          {autoFilled && (
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-800 bg-emerald-100 px-3.5 py-1.5 rounded-full">
              <UserCheck className="w-4 h-4 text-emerald-600" />
              Üyelik bilgileriniz otomatik dolduruldu
            </span>
          )}
        </div>

        {/* ÜYE OL / GİRİŞ YAP / MİSAFİR DEVAM ET AVANTAJ KARTI */}
        {!loggedUserId && (
          <div className="bg-gradient-to-r from-[#0d1f18] via-[#132c22] to-[#0d1f18] text-white rounded-3xl p-5 sm:p-6 shadow-lg border border-emerald-900/40 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
            <div className="space-y-2 max-w-2xl">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#eab130]">
                <Sparkles className="w-3.5 h-3.5" />
                Üyelik Avantajları
              </span>
              <h2 className="text-base sm:text-lg font-extrabold">
                Üye olarak devam edin veya misafir olarak hızlıca siparişinizi tamamlayın
              </h2>
              <p className="text-xs text-white/80 leading-relaxed">
                Ücretsiz DietBox üyeliği ile <strong>tek tıkla gün dondurma</strong>,{' '}
                <strong>online adres değişikliği</strong>,{' '}
                <strong>VKİ &amp; kilo gelişim grafiği</strong>, kayıtlı adres/fatura kolaylığı ve{' '}
                <strong>üyelere özel kampanyalardan</strong> yararlanabilirsiniz.
              </p>
            </div>

            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 shrink-0">
              <Link
                href="/giris?redirect=/odeme"
                className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 bg-white text-[#0d1f18] hover:bg-slate-100 font-bold text-xs px-4 py-3 rounded-xl transition"
              >
                <LogIn className="w-4 h-4" />
                Giriş Yap
              </Link>
              <Link
                href="/giris?mode=register&redirect=/odeme"
                className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 bg-[#51a885] hover:bg-[#3f8d6d] text-white font-bold text-xs px-4 py-3 rounded-xl transition"
              >
                <UserPlus className="w-4 h-4" />
                Hızlı Üye Ol
              </Link>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmitOrder} className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* SOL SÜTUN */}
          <div className="lg:col-span-7 space-y-6">
            {/* 1. PAKET BAŞLANGIÇ TARİHİ */}
            <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
                  <Calendar className="w-5 h-5 text-emerald-600" />
                  Paket Başlangıç Tarihi ve Teslimat Günleri
                </h2>
                <span className="text-xs bg-amber-50 text-amber-800 border border-amber-200 px-2.5 py-1 rounded-md font-medium">
                  Hafta İçi 12:00&apos;ye Kadar Ertesi Gün Başlangıç
                </span>
              </div>

              {/* CANLI SEVKİYAT GERİ SAYIM BANNERI */}
              {mounted && (
                <div
                  className={`rounded-2xl p-4 border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    countdown.isBeforeCutoff
                      ? 'bg-[#0d1f18] text-white border-emerald-700/60 shadow-md'
                      : 'bg-amber-50 text-amber-950 border-amber-200'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        countdown.isBeforeCutoff
                          ? 'bg-[#eab130] text-slate-950'
                          : 'bg-amber-200/80 text-amber-900'
                      }`}
                    >
                      <Clock className="w-5 h-5" />
                    </div>
                    <div className="space-y-0.5 text-xs">
                      {countdown.isBeforeCutoff ? (
                        <>
                          <p className="font-extrabold text-sm">
                            {countdown.isTomorrow && allowSaturdayStart
                              ? 'Yarın Sabah Kapınızda!'
                              : `En Erken Başlangıç: ${effectiveEarliestLabel}`}
                          </p>
                          <p className="text-white/80 leading-relaxed">
                            Saat 12:00&apos;ye kadar siparişinizi tamamlarsanız seçtiğiniz plana göre
                            ilk teslimatınız{' '}
                            <strong className="text-[#eab130]">{effectiveEarliestLabel}</strong>{' '}
                            sabahı başlar.
                          </p>
                        </>
                      ) : (
                        <>
                          <p className="font-extrabold text-sm">
                            İlk Açık Teslimat: {effectiveEarliestLabel}
                          </p>
                          <p className="text-amber-900/80 leading-relaxed">
                            {countdown.isSundayToday
                              ? 'Pazar günleri mutfağımız kapalıdır. Bugün verilen siparişlerin sevkiyatı Salı sabahı başlar.'
                              : `Bugün saat 12:00 kesim saati geçtiği için mutfak planlaması tamamlandı. Seçtiğiniz teslimat planına göre siparişiniz en erken ${effectiveEarliestLabel} sabahı başlar.`}
                          </p>
                        </>
                      )}
                    </div>
                  </div>

                  {countdown.isBeforeCutoff && (
                    <div className="bg-white/10 border border-white/15 rounded-xl px-4 py-2 text-center shrink-0">
                      <span className="block text-[10px] uppercase tracking-wider text-white/60 font-bold">
                        Kalan Süre (TR Saati)
                      </span>
                      <strong className="font-mono text-base font-black text-[#eab130]">
                        {countdown.remainingFormatted}
                      </strong>
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-2">
                  Paket Başlangıç Tarihinizi Seçin <span className="text-red-500">*</span>
                </label>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                  {calendarDays.map((item) => {
                    const isSelected = startDate === item.dateStr
                    return (
                      <button
                        key={item.dateStr}
                        type="button"
                        disabled={item.disabled}
                        onClick={() => setStartDate(item.dateStr)}
                        title={item.reason}
                        className={`p-2.5 rounded-xl border text-center transition flex flex-col items-center justify-center ${
                          item.disabled
                            ? 'bg-slate-100 border-slate-200 text-slate-400 opacity-60 cursor-not-allowed line-through'
                            : isSelected
                            ? 'bg-emerald-600 border-emerald-600 text-white shadow-md font-bold cursor-pointer'
                            : item.isSun
                            ? 'bg-amber-50/60 border-amber-300 hover:border-emerald-500 text-slate-800 cursor-pointer'
                            : 'bg-white border-slate-200 hover:border-emerald-500 text-slate-800 cursor-pointer'
                        }`}
                      >
                        <span className="text-[10px] uppercase opacity-80">{item.dayName}</span>
                        <span className="text-lg font-extrabold leading-tight">{item.dayNum}</span>
                        <span className="text-[10px]">{item.monthName}</span>
                      </button>
                    )
                  })}
                </div>
              </div>

              {isSundaySelected && (
                <div className="bg-amber-50 border border-amber-300 rounded-xl p-3.5 flex items-start gap-2.5 text-xs text-amber-950">
                  <Info className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <p className="leading-relaxed">
                    <strong>Önemli Teslimat Bilgisi:</strong> Pazar günleri kurye dağıtımı yapılmadığı
                    için, Pazar başlangıçlı paketinizin ilk günü{' '}
                    <strong className="underline">{sundayDeliverySatLabel} sabahı</strong> adresinize
                    teslim edilecektir.
                  </p>
                </div>
              )}

              <div className="pt-2">
                <label className="block text-sm font-bold text-slate-800 mb-1.5">
                  Teslimat Günleri <span className="text-red-500">*</span>
                </label>
                <select
                  value={scheduleType}
                  onChange={(e) => setScheduleType(e.target.value as DeliveryScheduleType)}
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-3 text-sm text-slate-800"
                >
                  <option value="every_day_sat_double">
                    Her gün ( C.tesi 2 paket - C.tesi ve Pazar )
                  </option>
                  <option value="weekdays_only">Sadece Hafta İçi (Pazartesi - Cuma)</option>
                  <option value="except_sunday">Pazar Hariç (Pazartesi - Cumartesi 1 Paket)</option>
                </select>
              </div>

              {/* TESLİMAT SAATLERİ BİLGİLENDİRME NOTU */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex items-start gap-3 text-xs text-slate-700 leading-relaxed">
                <Truck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p>
                    Teslimatlarımız her gün sabah <strong>06:00 – 09:30</strong> saatleri arasında
                    gerçekleştirilmektedir.
                  </p>
                  <p>
                    Kurye ekiplerimizin planlı teslimat güzergâhları doğrultusunda teslimat saatleri
                    kişiye özel olarak belirlenememektedir.
                  </p>
                  <p>
                    Özel teslimat saati talepleriniz için{' '}
                    <a
                      href="https://wa.me/905421482021"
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

              {deliveryPreviews.length > 0 && (
                <div className="space-y-2">
                  {deliveryPreviews.map((pv) => (
                    <div
                      key={pv.cartItemId}
                      className="bg-emerald-50/80 border border-emerald-200 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs text-emerald-950"
                    >
                      <div className="flex items-center gap-2">
                        <PineappleIcon className="w-4 h-4 shrink-0" />
                        <span>
                          <strong>{pv.durationDays} Günlük</strong> paket (
                          {pv.packageTitle.split('(')[0].trim()}) <strong>{startDate}</strong>{' '}
                          tarihinde başlayıp <strong>{pv.schedule.estimatedEndDate}</strong>{' '}
                          tarihinde tamamlanacaktır.
                        </span>
                      </div>
                      <span className="bg-emerald-600 text-white font-bold px-2.5 py-1 rounded-md shrink-0">
                        {pv.schedule.deliveries.length} Sevkiyat Günü
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* 2. KİŞİSEL BİLGİLER, ADRES VE BOY/KİLO */}
            <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-lg font-extrabold text-slate-900">
                  Teslimat ve Kişisel Bilgiler
                </h2>
                {!loggedUserId && (
                  <span className="text-[11px] font-semibold text-slate-500 bg-slate-100 px-2.5 py-1 rounded-full">
                    Misafir Siparişi
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Adınız <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Soyadınız <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Telefon Numaranız <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="tel"
                    required
                    placeholder="05XX XXX XX XX"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    E-Posta Adresiniz <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm"
                  />
                </div>
              </div>

              <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 flex items-center justify-between text-xs">
                <span className="text-slate-600">
                  Seçilen Sevkiyat Bölgesi:{' '}
                  <strong className="text-slate-900">
                    {primaryItem.cityName} / {primaryItem.side} / {primaryItem.districtName} /{' '}
                    {primaryItem.neighborhoodName}
                  </strong>
                </span>
                <Link
                  href={`/paketler/${primaryItem.packageSlug}`}
                  className="text-emerald-600 font-bold hover:underline"
                >
                  Değiştir
                </Link>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Açık Teslimat Adresiniz <span className="text-red-500">*</span>
                </label>
                <textarea
                  rows={2}
                  required
                  value={fullAddress}
                  onChange={(e) => setFullAddress(e.target.value)}
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Boyunuz (Cm) <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    required
                    placeholder="Örn: 166"
                    value={heightCm}
                    onChange={(e) => setHeightCm(e.target.value)}
                    onBlur={() => {
                      const norm = normalizeHeightCm(heightCm)
                      if (norm !== null) setHeightCm(String(norm))
                    }}
                    className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Kilonuz (Kg) <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    required
                    placeholder="Örn: 65"
                    value={weightKg}
                    onChange={(e) => setWeightKg(e.target.value)}
                    onBlur={() => {
                      const norm = normalizeWeightKg(weightKg)
                      if (norm !== null) setWeightKg(String(norm))
                    }}
                    className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Yaşınız <span className="font-normal text-slate-400">(Opsiyonel)</span>
                  </label>
                  <input
                    type="number"
                    min={10}
                    max={110}
                    placeholder="Örn: 32"
                    value={age}
                    onChange={(e) => setAge(e.target.value)}
                    className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Sipariş ve Alerjen Notunuz (İsteğe Bağlı)
                </label>
                <textarea
                  rows={2}
                  value={orderNote}
                  onChange={(e) => setOrderNote(e.target.value)}
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm"
                />
              </div>

              {/* TEK TIKLA HIZLI ÜYELİK KUTUCUĞU */}
              {!loggedUserId && (
                <div className="bg-emerald-50/70 border border-emerald-200 rounded-2xl p-4 space-y-3">
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={createAccountOnCheckout}
                      onChange={(e) => setCreateAccountOnCheckout(e.target.checked)}
                      className="mt-0.5 w-4 h-4 accent-[#51a885] cursor-pointer"
                    />
                    <span className="text-xs text-slate-800 leading-relaxed">
                      <strong>Bu bilgilerle ücretsiz DietBox hesabım oluşturulsun</strong> (Gün
                      dondurma, adres değişikliği, kilo grafiği ve üyelere özel kampanyalar için)
                    </span>
                  </label>

                  {createAccountOnCheckout && (
                    <div className="relative pl-6">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-9 top-3" />
                      <input
                        type="password"
                        required
                        minLength={6}
                        placeholder="Hesabınız için şifre belirleyin (En az 6 karakter)"
                        value={accountPassword}
                        onChange={(e) => setAccountPassword(e.target.value)}
                        className="w-full border border-emerald-300 bg-white rounded-xl pl-9 pr-3.5 py-2.5 text-xs"
                      />
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* 3. FATURA BİLGİLERİ & FARKLI FATURA ADRESİ */}
            <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm space-y-4">
              <h2 className="text-lg font-extrabold text-slate-900">Fatura Bilgileri</h2>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Fatura Türü <span className="text-red-500">*</span>
                </label>
                <select
                  value={invoiceType}
                  onChange={(e) => setInvoiceType(e.target.value as 'individual' | 'corporate')}
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm"
                >
                  <option value="individual">Bireysel</option>
                  <option value="corporate">Kurumsal (Şirket Faturası)</option>
                </select>
              </div>

              {invoiceType === 'individual' ? (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    T.C. Kimlik Numarası <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    maxLength={11}
                    required
                    value={tcNo}
                    onChange={(e) => setTcNo(e.target.value)}
                    className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm"
                  />
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <input
                    type="text"
                    required
                    placeholder="Firma Ünvanı"
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    className="border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm"
                  />
                  <input
                    type="text"
                    required
                    placeholder="Vergi Dairesi"
                    value={taxOffice}
                    onChange={(e) => setTaxOffice(e.target.value)}
                    className="border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm"
                  />
                  <input
                    type="text"
                    required
                    placeholder="Vergi Numarası"
                    value={taxNo}
                    onChange={(e) => setTaxNo(e.target.value)}
                    className="border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm"
                  />
                </div>
              )}

              {/* FARKLI FATURA ADRESİ SEÇENEĞİ */}
              <div className="pt-2 border-t border-slate-100 space-y-3">
                <label className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={billingAddressDifferent}
                    onChange={(e) => setBillingAddressDifferent(e.target.checked)}
                    className="w-4 h-4 accent-[#51a885] cursor-pointer"
                  />
                  <span className="text-xs font-bold text-slate-700">
                    Fatura adresim teslimat adresimden farklı
                  </span>
                </label>

                {billingAddressDifferent && (
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Fatura İli <span className="text-red-500">*</span>
                        </label>
                        <input
                          type="text"
                          required
                          placeholder="Örn: İstanbul"
                          value={billingCity}
                          onChange={(e) => setBillingCity(e.target.value)}
                          className="w-full border border-slate-300 bg-white rounded-xl px-3.5 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Fatura İlçesi <span className="text-red-500">*</span>
                        </label>
                        <input
                          type="text"
                          required
                          placeholder="Örn: Kadıköy"
                          value={billingDistrict}
                          onChange={(e) => setBillingDistrict(e.target.value)}
                          className="w-full border border-slate-300 bg-white rounded-xl px-3.5 py-2 text-sm"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Açık Fatura Adresi <span className="text-red-500">*</span>
                      </label>
                      <textarea
                        rows={2}
                        required
                        placeholder="Mahalle, cadde, sokak, bina ve daire bilgileri..."
                        value={billingAddress}
                        onChange={(e) => setBillingAddress(e.target.value)}
                        className="w-full border border-slate-300 bg-white rounded-xl px-3.5 py-2 text-sm"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* SAĞ SÜTUN: ÇOKLU SEPET & SİPARİŞ ÖZETİ */}
          <div className="lg:col-span-5 space-y-6 lg:sticky lg:top-8">
            <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-lg space-y-5">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h3 className="text-lg font-extrabold text-slate-900">
                  SEPETİNİZ ({cartItems.length} Paket)
                </h3>
                <Link
                  href="/paketler"
                  className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 hover:underline"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Paket Ekle
                </Link>
              </div>

              <div className="space-y-3 text-sm">
                {cartItems.map((item) => (
                  <div
                    key={item.cartItemId}
                    className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-1.5"
                  >
                    <div className="flex justify-between items-start gap-2">
                      <div className="min-w-0">
                        <p className="font-bold text-slate-900 text-xs sm:text-sm leading-snug">
                          {item.packageTitle} × {item.quantity}
                        </p>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          Bölge: {item.districtName} / {item.neighborhoodName}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveCartItem(item.cartItemId)}
                        title="Sepetten Çıkar"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="flex justify-between items-center text-xs pt-1 border-t border-slate-200/70">
                      <span className="text-slate-500">Kalem Toplamı:</span>
                      <span className="font-extrabold text-slate-900">
                        {formatTRY(item.priceBreakdown.grandTotal)}
                      </span>
                    </div>
                  </div>
                ))}

                {totals.customizationTotal !== 0 && (
                  <div className="flex justify-between text-xs text-slate-600 pt-2 border-t border-slate-100">
                    <span>Paket Özelleştirme (Laktozsuz / Öğün Tercihi):</span>
                    <span className="font-semibold text-slate-900">
                      {totals.customizationTotal > 0 ? '+' : ''}
                      {formatTRY(totals.customizationTotal)}
                    </span>
                  </div>
                )}

                <div className="flex justify-between text-xs text-slate-600 pt-2 border-t border-slate-100">
                  <span>Toplam Lojistik Ek Ücreti:</span>
                  <span className="font-semibold text-slate-900">
                    {formatTRY(totals.logisticsFeeTotal)}
                  </span>
                </div>

                {totals.addonsTotal > 0 && (
                  <div className="flex justify-between text-xs text-slate-600">
                    <span>Ekstra Detox / Ara Öğün Ürünleri:</span>
                    <span className="font-semibold text-slate-900">
                      {formatTRY(totals.addonsTotal)}
                    </span>
                  </div>
                )}

                <div className="flex justify-between text-xs text-emerald-700 pt-2 border-t border-slate-100">
                  <span className="flex items-center gap-1 font-medium">
                    <Truck className="w-3.5 h-3.5" /> Gönderim:
                  </span>
                  <span className="font-bold">Özel Soğuk Zincir Kurye</span>
                </div>

                {/* KUPON KODU ALANI */}
                <div className="pt-3 border-t border-slate-100 space-y-2">
                  <div className="flex gap-2">
                    <input
                      type="text"
                      placeholder="İndirim / kupon kodunuz"
                      value={couponInput}
                      disabled={Boolean(appliedCoupon)}
                      onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                      className="flex-1 border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold uppercase disabled:bg-slate-100"
                    />
                    {appliedCoupon ? (
                      <button
                        type="button"
                        onClick={() => {
                          setAppliedCoupon(null)
                          setCouponInput('')
                          setCouponError('')
                        }}
                        className="bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 font-bold text-xs px-3.5 py-2 rounded-xl cursor-pointer"
                      >
                        Kaldır
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={couponLoading || !couponInput.trim()}
                        onClick={handleApplyCoupon}
                        className="bg-slate-900 hover:bg-emerald-600 disabled:opacity-50 text-white font-bold text-xs px-4 py-2 rounded-xl cursor-pointer transition"
                      >
                        {couponLoading ? '...' : 'Uygula'}
                      </button>
                    )}
                  </div>

                  {couponError && (
                    <p className="text-[11px] font-semibold text-red-600">{couponError}</p>
                  )}

                  {appliedCoupon && (
                    <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-2.5 space-y-1 text-xs">
                      <div className="flex justify-between text-emerald-800 font-bold">
                        <span>
                          Kupon İndirimi ({appliedCoupon.code}
                          {appliedCoupon.discount_type === 'percent'
                            ? ` • %${appliedCoupon.discount_value}`
                            : ''}
                          ):
                        </span>
                        <span>-{formatTRY(discountTotal)}</span>
                      </div>
                      {appliedCoupon.excludedItemTitles.length > 0 && (
                        <p className="text-[10px] text-amber-800">
                          Not: Kupon kapsamı dışındaki paketlere uygulanmadı.
                        </p>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex justify-between items-baseline pt-3 border-t border-slate-200">
                  <span className="text-base font-extrabold text-slate-900">Genel Toplam</span>
                  <span className="text-2xl font-extrabold text-emerald-600">
                    {formatTRY(finalGrandTotal)}
                  </span>
                </div>
              </div>

              <div className="space-y-2.5 pt-3 border-t border-slate-100">
                <span className="block text-xs font-bold uppercase tracking-wider text-slate-400">
                  Ödeme Yöntemi Seçin
                </span>

                {posConfig.paytr_active !== false && (
                  <label
                    className={`flex items-center gap-3 p-3.5 rounded-xl border cursor-pointer transition ${
                      paymentMethod === 'paytr'
                        ? 'border-emerald-600 bg-emerald-50/50'
                        : 'border-slate-200'
                    }`}
                  >
                    <input
                      type="radio"
                      name="paymentMethod"
                      checked={paymentMethod === 'paytr'}
                      onChange={() => setPaymentMethod('paytr')}
                    />
                    <CreditCard className="w-5 h-5 text-blue-600 shrink-0" />
                    <div className="text-xs">
                      <p className="font-bold text-slate-900">
                        Kredi / Banka Kartı (PayTR 3D Secure)
                      </p>
                      <p className="text-slate-500">256-bit SSL güvenli kart ödemesi</p>
                    </div>
                  </label>
                )}

                {posConfig.ziraat_active && (
                  <label
                    className={`flex items-center gap-3 p-3.5 rounded-xl border cursor-pointer transition ${
                      paymentMethod === 'ziraat'
                        ? 'border-emerald-600 bg-emerald-50/50'
                        : 'border-slate-200'
                    }`}
                  >
                    <input
                      type="radio"
                      name="paymentMethod"
                      checked={paymentMethod === 'ziraat'}
                      onChange={() => setPaymentMethod('ziraat')}
                    />
                    <CreditCard className="w-5 h-5 text-red-600 shrink-0" />
                    <div className="text-xs">
                      <p className="font-bold text-slate-900">
                        Kredi / Banka Kartı (Ziraat Bankası 3D Secure)
                      </p>
                      <p className="text-slate-500">256-bit SSL güvenli ödeme</p>
                    </div>
                  </label>
                )}

                {posConfig.bank_transfer_active !== false && (
                  <div className="space-y-2">
                    <label
                      className={`flex items-center gap-3 p-3.5 rounded-xl border cursor-pointer transition ${
                        paymentMethod === 'eft'
                          ? 'border-emerald-600 bg-emerald-50/50'
                          : 'border-slate-200'
                      }`}
                    >
                      <input
                        type="radio"
                        name="paymentMethod"
                        checked={paymentMethod === 'eft'}
                        onChange={() => setPaymentMethod('eft')}
                      />
                      <Landmark className="w-5 h-5 text-slate-700 shrink-0" />
                      <div className="text-xs">
                        <p className="font-bold text-slate-900">Banka Havalesi / EFT</p>
                        <p className="text-slate-500">Sipariş numaranızla havale</p>
                      </div>
                    </label>

                    {paymentMethod === 'eft' &&
                      Array.isArray(posConfig.bank_accounts) &&
                      posConfig.bank_accounts.length > 0 && (
                        <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2 text-xs">
                          {posConfig.bank_accounts.map((acc: any, idx: number) => (
                            <div
                              key={acc.id || idx}
                              className="bg-white p-2.5 rounded-lg border border-slate-200 space-y-0.5"
                            >
                              <p className="font-extrabold text-slate-900">{acc.bank_name}</p>
                              <p className="text-slate-600 text-[11px]">{acc.account_name}</p>
                              <p className="font-mono font-bold text-emerald-700">{acc.iban}</p>
                            </div>
                          ))}
                          {posConfig.bank_transfer_instructions && (
                            <p className="text-[11px] text-slate-500 leading-relaxed">
                              {posConfig.bank_transfer_instructions}
                            </p>
                          )}
                        </div>
                      )}
                  </div>
                )}
              </div>

              {checkoutError && (
                <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl p-3 text-xs font-bold leading-relaxed">
                  {checkoutError}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full bg-slate-900 hover:bg-emerald-600 disabled:opacity-60 text-white font-bold py-4 px-6 rounded-xl transition cursor-pointer text-sm shadow-lg"
              >
                {submitting ? 'SİPARİŞİNİZ İŞLENİYOR...' : 'SİPARİŞİ ONAYLA'}
              </button>

              <div className="flex items-center justify-center gap-2 text-xs text-slate-400">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                <span>Mesafeli Satış Sözleşmesi ve KVKK güvencesindedir.</span>
              </div>
            </div>
          </div>
        </form>
      </div>
    </main>
  )
}