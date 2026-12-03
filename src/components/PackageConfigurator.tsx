// src/components/PackageConfigurator.tsx
'use client'

import { useState, useMemo, useEffect } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import {
  DietPackage,
  PackageDuration,
  City,
  District,
  Neighborhood,
  AddonProduct,
} from '@/types/database'
import { calculateDietboxPrice, formatTRY } from '@/lib/pricing-engine'
import { addCartItem, getCartTotalCount } from '@/lib/cart-storage'
import {
  ChevronDown,
  ChevronUp,
  ShoppingBag,
  Zap,
  MapPin,
  PlusCircle,
  Check,
  CheckCircle2,
  ArrowRight,
  Utensils,
  Clock,
  Flame,
  UserCheck,
  SlidersHorizontal,
  Minus,
  Plus,
} from 'lucide-react'

interface Props {
  pkg: DietPackage
  durations: PackageDuration[]
  cities: City[]
  districts: District[]
  neighborhoods: Neighborhood[]
  addons: AddonProduct[]
}

const OFFICE_MEAL_VARIANTS = [
  { key: 'single_main', label: 'Tek Ana Öğün', dailyDelta: 0 },
  { key: '1m_1s_meat', label: '1 Ana + 1 Ara (Et Sever / Et & Sebze Karışık)', dailyDelta: 20 },
  { key: '1m_2s_meat', label: '1 Ana + 2 Ara (Et Sever / Et & Sebze Karışık)', dailyDelta: 40 },
  { key: '1m_1s_veg', label: '1 Ana + 1 Ara (Vejetaryen)', dailyDelta: 0 },
  { key: '1m_2s_veg', label: '1 Ana + 2 Ara (Vejetaryen)', dailyDelta: 20 },
]

export default function PackageConfigurator({
  pkg,
  durations,
  cities,
  districts,
  neighborhoods,
  addons,
}: Props) {
  const router = useRouter()
  const searchParams = useSearchParams()

  const [menuOpen, setMenuOpen] = useState<boolean>(false)
  const [addonsOpen, setAddonsOpen] = useState<boolean>(false)
  const [profileRegionApplied, setProfileRegionApplied] = useState<boolean>(false)
  const [addedToCartBanner, setAddedToCartBanner] = useState<boolean>(false)
  const [cartCount, setCartCount] = useState<number>(0)

  // Paket türü kontrolleri
  const titleLower = (pkg.title || '').toLocaleLowerCase('tr-TR')
  const categoryLower = ((pkg as any).category || '').toLocaleLowerCase('tr-TR')
  const slugLower = (pkg.slug || '').toLowerCase()

  const isDetox =
    titleLower.includes('detoks') ||
    titleLower.includes('detox') ||
    categoryLower.includes('detoks') ||
    slugLower.includes('detoks') ||
    slugLower.includes('detox')

  // Juice / Sıvı Detoks paketleri (en fazla 3 gün, günde 1 paket)
  const isJuicePackage =
    (titleLower.includes('juice') ||
      titleLower.includes('sıvı detoks') ||
      titleLower.includes('sivi detoks') ||
      slugLower.includes('juice') ||
      slugLower.includes('sivi-detoks')) &&
    !titleLower.includes('21') &&
    !slugLower.includes('21')

  const isOffice =
    titleLower.includes('ofis') ||
    titleLower.includes('office') ||
    categoryLower.includes('ofis') ||
    slugLower.includes('ofis') ||
    slugLower.includes('office')

  const isIntermittentFasting =
    titleLower.includes('aralıklı oruç') ||
    titleLower.includes('aralikli oruc') ||
    titleLower.includes('intermittent') ||
    slugLower.includes('aralikli-oruc') ||
    slugLower.includes('intermittent')

  const isAlreadyLactoseOrDairyFree =
    titleLower.includes('laktozsuz') ||
    titleLower.includes('süt ürünsüz') ||
    titleLower.includes('sut urunsuz') ||
    slugLower.includes('laktozsuz') ||
    slugLower.includes('sut-urunsuz')

  const isGlutenFree =
    titleLower.includes('glutensiz') || slugLower.includes('glutensiz')

  const isPregnantOrProtein =
    titleLower.includes('hamile') ||
    titleLower.includes('emziren') ||
    titleLower.includes('protein') ||
    slugLower.includes('hamile') ||
    slugLower.includes('emziren') ||
    slugLower.includes('protein')

  // Glutensiz, Glutensiz Ofis ve Glutensiz Aralıklı Oruç paketlerinde Beslenme Hassasiyeti kapalı
  const showDietAddonOption = !isAlreadyLactoseOrDairyFree && !(isGlutenFree && !isDetox)
  const showGlutenFreeAddonOption = showDietAddonOption && isPregnantOrProtein && !isGlutenFree
  const showMealRemovalOption = !isDetox && !isOffice

  // Özelleştirme State'leri
  const [dietAddon, setDietAddon] = useState<
    'none' | 'lactose_free' | 'dairy_free' | 'gluten_free'
  >('none')
  const [removedMainMeals, setRemovedMainMeals] = useState<string[]>([])
  const [removedSnackOption, setRemovedSnackOption] = useState<'none' | 'no_1_snack' | 'no_2_snacks'>('none')
  const [officeVariantKey, setOfficeVariantKey] = useState<string>('single_main')

  // Paketin kendi özel periyotlarını baz al; Juice paketlerinde max 3 gün (1/2/3 Günlük)
  const effectiveTiers = useMemo(() => {
    const customTiers = (pkg as any).custom_duration_prices
    let list: {
      id: number
      days: number
      label: string
      total_price: number | null
      discount_percentage: number
    }[] = []

    if (Array.isArray(customTiers) && customTiers.length > 0) {
      list = customTiers.map((t: any, idx: number) => ({
        id: idx + 1,
        days: Number(t.days),
        label: isOffice
          ? `${Number(t.days)} Günlük`
          : t.label ||
            `${t.days} Günlük ; ${Math.round(Number(t.total_price) / Math.max(1, Number(t.days)))} ₺ / Günlük`,
        total_price: Number(t.total_price),
        discount_percentage: 0,
      }))
    } else {
      list = durations.map((d, idx) => ({
        id: d.id || idx + 1,
        days: Number(d.days),
        label: isOffice ? `${Number(d.days)} Günlük` : d.label || `${d.days} Günlük Paket`,
        total_price: null,
        discount_percentage: Number(d.discount_percentage || 0),
      }))
    }

    if (isJuicePackage) {
      const under3 = list.filter((t) => t.days >= 1 && t.days <= 3).sort((a, b) => a.days - b.days)
      const baseDaily =
        under3.length > 0 && under3[0].total_price
          ? Math.round(under3[0].total_price / Math.max(1, under3[0].days))
          : Number(pkg.daily_base_price || 0)

      // Admin sadece 1 günlük veya hiç <=3 gün tanımlamadıysa otomatik 1, 2, 3 Günlük oluştur
      if (under3.length <= 1) {
        return [1, 2, 3].map((d, idx) => ({
          id: idx + 1,
          days: d,
          label: `${d} Günlük ; ${baseDaily} ₺ / Günlük`,
          total_price: baseDaily * d,
          discount_percentage: 0,
        }))
      }
      return under3
    }

    if (isOffice) {
      const byDays = new Map<number, (typeof list)[number]>()
      list.forEach((tier) => {
        const existing = byDays.get(tier.days)
        if (!existing) {
          byDays.set(tier.days, tier)
        } else {
          const curPrice = tier.total_price ?? Infinity
          const prevPrice = existing.total_price ?? Infinity
          if (curPrice < prevPrice) {
            byDays.set(tier.days, tier)
          }
        }
      })
      return Array.from(byDays.values()).sort((a, b) => a.days - b.days)
    }

    return list
  }, [pkg, durations, isOffice, isJuicePackage])

  const [selectedTierIdx, setSelectedTierIdx] = useState<number>(0)

  useEffect(() => {
    if (effectiveTiers.length === 1 || isJuicePackage) {
      setSelectedTierIdx(0)
      return
    }
    const idx14 = effectiveTiers.findIndex((t) => t.days === 14)
    setSelectedTierIdx(idx14 >= 0 ? idx14 : 0)
  }, [effectiveTiers, isJuicePackage])

  const currentTier = effectiveTiers[selectedTierIdx] || effectiveTiers[0]
  const selectedDays = currentTier?.days || (isJuicePackage ? 1 : 14)

  // Kalori seçimi
  const [selectedCalorieOption, setSelectedCalorieOption] = useState<string>('Diyetisyen Belirlesin')
  const hasCalorieChoice = (pkg.calories_range || '').includes('1200 / 1500 / 1800')

  // Coğrafi seçimler
  const [selectedCityId, setSelectedCityId] = useState<number>(cities[0]?.id || 1)
  const [selectedSide, setSelectedSide] = useState<'Anadolu Yakası' | 'Avrupa Yakası'>('Anadolu Yakası')

  const selectedCityObj = cities.find((c) => c.id === selectedCityId) || cities[0]
  const isIstanbul = selectedCityObj?.name === 'İstanbul'

  const filteredDistricts = useMemo(
    () =>
      districts.filter(
        (d) =>
          d.city_id === selectedCityId &&
          d.is_active &&
          (isIstanbul ? d.side === selectedSide : true)
      ),
    [districts, selectedCityId, selectedSide, isIstanbul]
  )

  const [selectedDistrictId, setSelectedDistrictId] = useState<number>(
    filteredDistricts[0]?.id || districts[0]?.id || 1
  )

  const activeNeighborhoods = useMemo(
    () => neighborhoods.filter((n) => n.district_id === selectedDistrictId && n.is_active),
    [neighborhoods, selectedDistrictId]
  )

  const [selectedNeighborhoodId, setSelectedNeighborhoodId] = useState<number>(
    activeNeighborhoods[0]?.id || 0
  )

  // Oturum açmış üyenin profilindeki İl / Yaka / İlçe / Mahalle bilgisini otomatik seç
  useEffect(() => {
    let cancelled = false

    const applyProfileRegion = async () => {
      try {
        const supabase = createClient()
        const {
          data: { user },
        } = await supabase.auth.getUser()

        if (!user || cancelled) return

        const { data: prof } = await supabase
          .from('profiles')
          .select('city_id, city, district_id, district, neighborhood_id, neighborhood')
          .eq('id', user.id)
          .single()

        if (!prof || cancelled) return

        const matchedDistrict =
          districts.find((d) => d.is_active && prof.district_id && d.id === Number(prof.district_id)) ||
          districts.find(
            (d) =>
              d.is_active &&
              prof.district &&
              d.name.trim().toLowerCase() === String(prof.district).trim().toLowerCase()
          )

        if (!matchedDistrict) return

        const matchedCity =
          cities.find((c) => c.id === matchedDistrict.city_id) ||
          cities.find((c) => prof.city_id && c.id === Number(prof.city_id)) ||
          cities[0]

        const distNeighborhoods = neighborhoods.filter(
          (n) => n.district_id === matchedDistrict.id && n.is_active
        )

        const matchedNeighborhood =
          distNeighborhoods.find(
            (n) => prof.neighborhood_id && n.id === Number(prof.neighborhood_id)
          ) ||
          distNeighborhoods.find(
            (n) =>
              prof.neighborhood &&
              n.name.trim().toLowerCase() === String(prof.neighborhood).trim().toLowerCase()
          ) ||
          distNeighborhoods[0]

        if (matchedCity) setSelectedCityId(matchedCity.id)
        if (
          matchedDistrict.side === 'Anadolu Yakası' ||
          matchedDistrict.side === 'Avrupa Yakası'
        ) {
          setSelectedSide(matchedDistrict.side)
        }
        setSelectedDistrictId(matchedDistrict.id)
        if (matchedNeighborhood) {
          setSelectedNeighborhoodId(matchedNeighborhood.id)
        }
        setProfileRegionApplied(true)
      } catch {
        // Oturum veya profil yoksa varsayılan seçimle devam et
      }
    }

    applyProfileRegion()
    return () => {
      cancelled = true
    }
  }, [cities, districts, neighborhoods])

  useEffect(() => {
    if (
      activeNeighborhoods.length > 0 &&
      !activeNeighborhoods.some((n) => n.id === selectedNeighborhoodId)
    ) {
      setSelectedNeighborhoodId(activeNeighborhoods[0].id)
    }
  }, [activeNeighborhoods, selectedNeighborhoodId])

  // Ek Ürün Adet State'i ({ [addonId]: adet })
  const [addonQuantities, setAddonQuantities] = useState<Record<string, number>>({})
  const [quantity, setQuantity] = useState<number>(1)

  const effectiveQuantity = isJuicePackage ? 1 : quantity

  const updateAddonQty = (id: string, delta: number) => {
    setAddonQuantities((prev) => {
      const nextQty = Math.max(0, (prev[id] || 0) + delta)
      if (nextQty === 0) {
        const copy = { ...prev }
        delete copy[id]
        return copy
      }
      return { ...prev, [id]: nextQty }
    })
  }

  const toggleAddon = (id: string) => {
    setAddonQuantities((prev) => {
      if ((prev[id] || 0) > 0) {
        const copy = { ...prev }
        delete copy[id]
        return copy
      }
      return { ...prev, [id]: 1 }
    })
  }

  const handleCityChange = (cId: number) => {
    setProfileRegionApplied(false)
    setSelectedCityId(cId)
    const cityObj = cities.find((c) => c.id === cId)
    const nextSide = cityObj?.name === 'İstanbul' ? 'Anadolu Yakası' : 'Merkez'
    const nextDists = districts.filter(
      (d) =>
        d.city_id === cId &&
        d.is_active &&
        (cityObj?.name === 'İstanbul' ? d.side === nextSide : true)
    )
    if (nextDists[0]) {
      setSelectedDistrictId(nextDists[0].id)
      const nextNeighs = neighborhoods.filter(
        (n) => n.district_id === nextDists[0].id && n.is_active
      )
      setSelectedNeighborhoodId(nextNeighs[0]?.id || 0)
    }
  }

  const handleSideChange = (newSide: 'Anadolu Yakası' | 'Avrupa Yakası') => {
    setProfileRegionApplied(false)
    setSelectedSide(newSide)
    const nextDistricts = districts.filter(
      (d) => d.city_id === selectedCityId && d.side === newSide && d.is_active
    )
    const firstDist = nextDistricts[0]
    if (firstDist) {
      setSelectedDistrictId(firstDist.id)
      const nextNeighs = neighborhoods.filter(
        (n) => n.district_id === firstDist.id && n.is_active
      )
      setSelectedNeighborhoodId(nextNeighs[0]?.id || 0)
    }
  }

  const handleDistrictChange = (distId: number) => {
    setProfileRegionApplied(false)
    setSelectedDistrictId(distId)
    const nextNeighs = neighborhoods.filter((n) => n.district_id === distId && n.is_active)
    setSelectedNeighborhoodId(nextNeighs[0]?.id || 0)
  }

  const toggleMainMealRemoval = (mealKey: string) => {
    setRemovedMainMeals((prev) =>
      prev.includes(mealKey) ? prev.filter((k) => k !== mealKey) : [...prev, mealKey]
    )
  }

  // Günlük özelleştirme farklarını hesapla
  const { officeDailyDelta, otherDailyDelta, dailyCustomizationDelta, customizationLabels } =
    useMemo(() => {
      let officeDelta = 0
      let otherDelta = 0
      const labels: string[] = []

      if (isOffice) {
        const ov = OFFICE_MEAL_VARIANTS.find((v) => v.key === officeVariantKey)
        if (ov) {
          officeDelta += ov.dailyDelta
          labels.push(ov.label)
        }
      }

      if (showDietAddonOption) {
        if (dietAddon === 'lactose_free') {
          otherDelta += 100
          labels.push('Laktozsuz')
        } else if (dietAddon === 'dairy_free') {
          otherDelta += 130
          labels.push('Süt Ürünsüz')
        } else if (dietAddon === 'gluten_free' && showGlutenFreeAddonOption) {
          otherDelta += 100
          labels.push('Glutensiz')
        }
      }

      if (showMealRemovalOption) {
        if (!isIntermittentFasting) {
          if (removedMainMeals.includes('no_breakfast')) {
            otherDelta -= 100
            labels.push('Kahvaltısız')
          }
          if (removedMainMeals.includes('no_lunch')) {
            otherDelta -= 100
            labels.push('Öğlensiz')
          }
          if (removedMainMeals.includes('no_dinner')) {
            otherDelta -= 100
            labels.push('Akşamsız')
          }
        }

        if (removedSnackOption === 'no_1_snack') {
          otherDelta -= 35
          labels.push('1 Ara Öğünsüz')
        } else if (!isIntermittentFasting && removedSnackOption === 'no_2_snacks') {
          otherDelta -= 70
          labels.push('2 Ara Öğünsüz')
        }
      }

      return {
        officeDailyDelta: officeDelta,
        otherDailyDelta: otherDelta,
        dailyCustomizationDelta: officeDelta + otherDelta,
        customizationLabels: labels,
      }
    }, [
      isOffice,
      officeVariantKey,
      showDietAddonOption,
      showGlutenFreeAddonOption,
      dietAddon,
      showMealRemovalOption,
      isIntermittentFasting,
      removedMainMeals,
      removedSnackOption,
    ])

  const officeDeltaTotal = officeDailyDelta * selectedDays
  const otherCustomizationTotal = otherDailyDelta * selectedDays

  const currentDistrict = districts.find((d) => d.id === selectedDistrictId) || null
  const currentNeighborhood =
    activeNeighborhoods.find((n) => n.id === selectedNeighborhoodId) || null

  // Seçilen ek ürünleri adetlerine göre fiyat motoruna gönder
  const { expandedSelectedAddons, expandedAddonIds, totalSelectedAddonQty, addonSummaryLabels } =
    useMemo(() => {
      const expanded: AddonProduct[] = []
      const ids: string[] = []
      const labels: string[] = []
      let totalQty = 0

      addons.forEach((a) => {
        const qty = addonQuantities[a.id] || 0
        if (qty > 0) {
          totalQty += qty
          labels.push(`${qty}x ${a.title}`)
          for (let i = 0; i < qty; i++) {
            expanded.push(a)
            ids.push(a.id)
          }
        }
      })

      return {
        expandedSelectedAddons: expanded,
        expandedAddonIds: ids,
        totalSelectedAddonQty: totalQty,
        addonSummaryLabels: labels,
      }
    }, [addons, addonQuantities])

  // Anlık Fiyat Hesaplama Motoru
  const priceBreakdown = useMemo(() => {
    return calculateDietboxPrice({
      dailyBasePrice: pkg.daily_base_price,
      durationDays: selectedDays,
      customDurationPrice: currentTier?.total_price ?? null,
      discountPercentage: currentTier?.discount_percentage || 0,
      dailyCustomizationDelta,
      district: currentDistrict,
      neighborhood: currentNeighborhood,
      selectedAddons: expandedSelectedAddons,
      quantity: effectiveQuantity,
    })
  }, [
    pkg.daily_base_price,
    selectedDays,
    currentTier,
    dailyCustomizationDelta,
    currentDistrict,
    currentNeighborhood,
    expandedSelectedAddons,
    effectiveQuantity,
  ])

  const pushCurrentSelectionToCart = (): boolean => {
    if (!currentDistrict || !currentNeighborhood) {
      alert('Lütfen teslimat yapılan aktif bir ilçe ve mahalle seçin.')
      return false
    }

    const allLabels = [...customizationLabels, ...addonSummaryLabels]
    const customSuffix = allLabels.length > 0 ? ` [${allLabels.join(' • ')}]` : ''

    addCartItem({
      packageId: pkg.id,
      packageSlug: pkg.slug,
      packageTitle: `${pkg.title} (${currentTier?.label || `${selectedDays} Günlük`})${
        hasCalorieChoice ? ` - ${selectedCalorieOption}` : ''
      }${customSuffix}`,
      dailyBasePrice: pkg.daily_base_price,
      durationDays: selectedDays,
      cityId: selectedCityId,
      cityName: selectedCityObj?.name || 'İstanbul',
      side: isIstanbul ? selectedSide : 'Merkez',
      districtId: currentDistrict.id,
      districtName: currentDistrict.name,
      neighborhoodId: currentNeighborhood.id,
      neighborhoodName: currentNeighborhood.name,
      addonIds: expandedAddonIds,
      customizations: allLabels,
      quantity: effectiveQuantity,
      priceBreakdown,
      prefillHeight: searchParams.get('height') || '',
      prefillWeight: searchParams.get('weight') || '',
    })

    setCartCount(getCartTotalCount())
    return true
  }

  const handleAddToCart = () => {
    if (!pushCurrentSelectionToCart()) return
    setAddedToCartBanner(true)
  }

  const handleBuyNow = () => {
    if (!pushCurrentSelectionToCart()) return
    router.push('/odeme')
  }

  // Beslenme hassasiyeti seçenekleri (Hamile/Emziren ve Protein+ için +Glutensiz)
  const dietSensitivityOptions = [
    { key: 'none', label: 'Standart', priceText: 'Dahil' },
    { key: 'lactose_free', label: 'Laktozsuz', priceText: '+100 ₺ / gün' },
    { key: 'dairy_free', label: 'Süt Ürünsüz', priceText: '+130 ₺ / gün' },
    ...(showGlutenFreeAddonOption
      ? [{ key: 'gluten_free', label: 'Glutensiz', priceText: '+100 ₺ / gün' }]
      : []),
  ]

  // Ara öğün çıkartma seçenekleri (Aralıklı oruçta sadece Standart ve 1 Ara Öğünsüz)
  const snackRemovalOptions = isIntermittentFasting
    ? [
        { key: 'none', label: 'Ara Öğün Dahil', delta: 'Standart' },
        { key: 'no_1_snack', label: '1 Ara Öğünsüz', delta: '-35 ₺ / gün' },
      ]
    : [
        { key: 'none', label: 'Ara Öğünler Dahil', delta: 'Standart' },
        { key: 'no_1_snack', label: '1 Ara Öğünsüz', delta: '-35 ₺ / gün' },
        { key: 'no_2_snacks', label: '2 Ara Öğünsüz', delta: '-70 ₺ / gün' },
      ]

  return (
    <div className="space-y-6">
      {/* 1. ÖRNEK MENÜ AÇILIR ALANI */}
      <div className="rounded-xl overflow-hidden border border-emerald-500/30 shadow-sm">
        <button
          type="button"
          onClick={() => setMenuOpen(!menuOpen)}
          className="w-full bg-emerald-500 hover:bg-emerald-600 text-white font-semibold px-5 py-3.5 flex items-center justify-between transition cursor-pointer"
        >
          <span className="flex items-center gap-2 text-base">
            <Utensils className="w-5 h-5" />
            Örnek Menü
          </span>
          {menuOpen ? <ChevronUp className="w-5 h-5" /> : <ChevronDown className="w-5 h-5" />}
        </button>

        {menuOpen && (
          <div className="bg-white p-5 space-y-4 border-t border-emerald-100">
            {pkg.sample_menu_table && pkg.sample_menu_table.length > 0 ? (
              <div className="grid grid-cols-1 gap-4">
                {pkg.sample_menu_table.map((dayObj, idx) => (
                  <div key={idx} className="bg-slate-50 rounded-xl p-4 border border-slate-200">
                    <h4 className="font-bold text-emerald-800 border-b border-slate-200 pb-2 mb-3">
                      {dayObj.day}
                    </h4>
                    <ul className="space-y-2.5 text-sm">
                      {dayObj.meals.map((meal, mIdx) => (
                        <li key={mIdx} className="flex flex-col">
                          <div className="flex justify-between font-bold text-emerald-700">
                            <span>{meal.title}</span>
                            {meal.kcal && (
                              <span className="text-xs text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded">
                                {meal.kcal}
                              </span>
                            )}
                          </div>
                          <span className="text-slate-700 text-xs mt-0.5">{meal.desc}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-slate-500">Bu paket için örnek menü hazırlanmaktadır.</p>
            )}
          </div>
        )}
      </div>

      {/* 2. BÖLGE, İLÇE VE MAHALLE SEÇİMİ */}
      <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 border-b border-slate-100 pb-3">
          <span>
            Kategoriler:{' '}
            <span className="font-semibold text-emerald-700">
              {(pkg as any).category || 'Diyet Paketleri'}
            </span>
          </span>
          {profileRegionApplied && (
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-full">
              <UserCheck className="w-3.5 h-3.5 text-emerald-600" />
              Profil mahalleniz otomatik seçildi
            </span>
          )}
        </div>

        {/* İl Seçimi */}
        <div>
          <label className="block text-sm font-semibold text-slate-800 mb-1.5">
            İl Seçimi <span className="text-red-500">*</span>
          </label>
          <select
            value={selectedCityId}
            onChange={(e) => handleCityChange(Number(e.target.value))}
            className="w-full border border-slate-300 rounded-lg px-3.5 py-2.5 text-sm text-slate-800 focus:outline-none focus:border-emerald-600"
          >
            {cities.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        {/* Adres / Yaka Seçimi (İstanbul ise göster) */}
        {isIstanbul && (
          <div>
            <label className="block text-sm font-semibold text-slate-800 mb-1.5">
              Adres Seçimi <span className="text-red-500">*</span>
            </label>
            <select
              value={selectedSide}
              onChange={(e) =>
                handleSideChange(e.target.value as 'Anadolu Yakası' | 'Avrupa Yakası')
              }
              className="w-full border border-slate-300 rounded-lg px-3.5 py-2.5 text-sm text-slate-800 focus:outline-none focus:border-emerald-600"
            >
              <option value="Anadolu Yakası">Anadolu Yakası</option>
              <option value="Avrupa Yakası">Avrupa Yakası</option>
            </select>
          </div>
        )}

        {/* İlçe ve Mahalle Yan Yana */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-semibold text-red-600 mb-1.5">
              Lütfen teslimat ilçesini seçin <span className="text-red-500">*</span>
            </label>
            <select
              value={selectedDistrictId}
              onChange={(e) => handleDistrictChange(Number(e.target.value))}
              className="w-full border border-red-400 rounded-lg px-3.5 py-2.5 text-sm text-slate-800 focus:outline-none focus:border-emerald-600"
            >
              {filteredDistricts.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">
              {currentDistrict?.name} Teslimat Yapılan Mahalleler
            </label>
            <select
              value={selectedNeighborhoodId}
              onChange={(e) => {
                setProfileRegionApplied(false)
                setSelectedNeighborhoodId(Number(e.target.value))
              }}
              className="w-full border border-red-400 rounded-lg px-3.5 py-2.5 text-sm text-slate-800 focus:outline-none focus:border-emerald-600"
            >
              {activeNeighborhoods.length > 0 ? (
                activeNeighborhoods.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.name}
                  </option>
                ))
              ) : (
                <option value={0}>Bu ilçede aktif sevkiyat mahallesi bulunmuyor</option>
              )}
            </select>
          </div>
        </div>

        {/* Mahalle Teslimat Saati Bilgisi */}
        {currentNeighborhood && (currentNeighborhood as any).delivery_time_note && (
          <div className="flex items-center gap-2 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 px-3.5 py-2 rounded-lg font-medium">
            <Clock className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>
              <strong>{currentNeighborhood.name}:</strong>{' '}
              {(currentNeighborhood as any).delivery_time_note}
            </span>
          </div>
        )}

        {/* Seçilen Paket Gününe Göre Otomatik Eşleşen İlçe/Mahalle Ek Ücreti */}
        {currentDistrict && (
          <div className="pt-2 border-t border-slate-100 space-y-2">
            <h4 className="text-base font-semibold text-slate-800">
              {currentDistrict.name} İçin Ek Ücret
            </h4>
            <p className="text-xs text-slate-500 font-medium">{selectedDays} Günlük</p>
            <div className="flex items-center justify-between gap-4 bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5">
              <span className="text-sm text-slate-600">
                {currentDistrict.name} / Bu Mahalle İçin Ek Ücret ({selectedDays} Gün) –{' '}
                {formatTRY(priceBreakdown.logisticsFeeTotal)}
              </span>
              <span className="text-sm font-bold text-slate-900">
                {formatTRY(priceBreakdown.logisticsFeeTotal)}
              </span>
            </div>
          </div>
        )}

        {/* Paket Sayısı / Varyasyon Seçimi */}
        <div className="pt-2">
          <label className="block text-xs font-semibold text-amber-500 mb-1.5">
            {isJuicePackage ? 'Gün Seçimi (En Fazla 3 Gün)' : 'Paket Sayısı'}{' '}
            <span className="text-red-500">*</span>
          </label>
          <div className="flex flex-wrap items-center gap-4">
            <select
              value={selectedTierIdx}
              onChange={(e) => setSelectedTierIdx(Number(e.target.value))}
              disabled={effectiveTiers.length === 1}
              className="border border-slate-300 rounded-lg px-3.5 py-2.5 text-sm text-slate-800 focus:outline-none focus:border-emerald-600 min-w-[260px] disabled:bg-slate-100 disabled:font-bold"
            >
              {effectiveTiers.map((tier, idx) => {
                if (isOffice) {
                  return (
                    <option key={idx} value={idx}>
                      {tier.days} Günlük
                    </option>
                  )
                }

                const tierTotal =
                  tier.total_price !== null && tier.total_price !== undefined
                    ? Number(tier.total_price)
                    : Math.round(
                        pkg.daily_base_price *
                          (1 - Number(tier.discount_percentage || 0) / 100)
                      ) * tier.days
                const effDaily = Math.round(tierTotal / Math.max(1, tier.days))

                return (
                  <option key={idx} value={idx}>
                    {tier.label || `${tier.days} Günlük ; ${effDaily} ₺ / Günlük`}
                  </option>
                )
              })}
            </select>
            <span className="text-base font-bold text-slate-900">
              {formatTRY(priceBreakdown.packageSubtotal)}
            </span>
          </div>

          {isJuicePackage && (
            <p className="text-[11px] text-emerald-700 font-semibold mt-1.5">
              Juice paketleri her gün 1 paket teslim edilecek şekilde en fazla 3 gün olarak sipariş edilebilir.
            </p>
          )}
        </div>

        {/* OFİS PAKETİ 5 ÖĞÜN SEÇENEĞİ */}
        {isOffice && (
          <div className="pt-3 border-t border-slate-100 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="block text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <Utensils className="w-3.5 h-3.5 text-emerald-600" />
                Ofis Öğün Seçeneği <span className="text-red-500">*</span>
              </label>
              {officeDeltaTotal > 0 && (
                <span className="text-xs font-extrabold px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                  +{formatTRY(officeDeltaTotal)} ({selectedDays} Gün)
                </span>
              )}
            </div>
            <select
              value={officeVariantKey}
              onChange={(e) => setOfficeVariantKey(e.target.value)}
              className="w-full border border-slate-300 rounded-lg px-3.5 py-2.5 text-sm text-slate-800 focus:outline-none focus:border-emerald-600"
            >
              {OFFICE_MEAL_VARIANTS.map((v) => (
                <option key={v.key} value={v.key}>
                  {v.label} ({v.dailyDelta > 0 ? `+${v.dailyDelta} ₺ / Gün` : 'Baz Fiyat'})
                </option>
              ))}
            </select>
          </div>
        )}

        {/* PAKET ÖZELLEŞTİRME (LAKTOZSUZ / SÜT ÜRÜNSÜZ / GLUTENSİZ & ÖĞÜN ÇIKARTMA) */}
        {(showDietAddonOption || showMealRemovalOption) && (
          <div className="pt-4 border-t border-slate-100 space-y-4">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                <SlidersHorizontal className="w-4 h-4 text-emerald-600" />
                Paketinizi Özelleştirin (İsteğe Bağlı)
              </span>
              {otherCustomizationTotal !== 0 && (
                <span
                  className={`text-xs font-extrabold px-2.5 py-1 rounded-full ${
                    otherCustomizationTotal > 0
                      ? 'bg-amber-50 text-amber-800 border border-amber-200'
                      : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  }`}
                >
                  {otherCustomizationTotal > 0 ? '+' : ''}
                  {formatTRY(otherCustomizationTotal)} ({selectedDays} Gün)
                </span>
              )}
            </div>

            {showDietAddonOption && (
              <div className="space-y-1.5">
                <span className="block text-xs font-semibold text-slate-600">
                  Beslenme Hassasiyeti Tercihi
                </span>
                <div
                  className={`grid grid-cols-2 gap-2 ${
                    showGlutenFreeAddonOption ? 'sm:grid-cols-4' : 'sm:grid-cols-3'
                  }`}
                >
                  {dietSensitivityOptions.map((opt) => {
                    const active = dietAddon === opt.key
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => setDietAddon(opt.key as any)}
                        className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                          active
                            ? 'border-emerald-600 bg-emerald-50/70 text-emerald-950'
                            : 'border-slate-200 hover:border-slate-300 bg-white text-slate-700'
                        }`}
                      >
                        <strong className="block text-xs font-bold">{opt.label}</strong>
                        <span className="text-[11px] opacity-75">{opt.priceText}</span>
                      </button>
                    )
                  })}
                </div>
              </div>
            )}

            {showMealRemovalOption && (
              <div className="space-y-2.5">
                <span className="block text-xs font-semibold text-slate-600">
                  Öğün Çıkartma (Günlük İndirim)
                </span>

                {!isIntermittentFasting && (
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { key: 'no_breakfast', label: 'Kahvaltısız', delta: '-100 ₺ / gün' },
                      { key: 'no_lunch', label: 'Öğlensiz', delta: '-100 ₺ / gün' },
                      { key: 'no_dinner', label: 'Akşamsız', delta: '-100 ₺ / gün' },
                    ].map((m) => {
                      const active = removedMainMeals.includes(m.key)
                      return (
                        <button
                          key={m.key}
                          type="button"
                          onClick={() => toggleMainMealRemoval(m.key)}
                          className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                            active
                              ? 'border-emerald-600 bg-emerald-50/70 text-emerald-950'
                              : 'border-slate-200 hover:border-slate-300 bg-white text-slate-700'
                          }`}
                        >
                          <strong className="block text-xs font-bold">{m.label}</strong>
                          <span className="text-[11px] text-emerald-700 font-semibold">
                            {m.delta}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                )}

                <div
                  className={`grid gap-2 ${
                    isIntermittentFasting ? 'grid-cols-2' : 'grid-cols-3'
                  }`}
                >
                  {snackRemovalOptions.map((s) => {
                    const active = removedSnackOption === s.key
                    return (
                      <button
                        key={s.key}
                        type="button"
                        onClick={() => setRemovedSnackOption(s.key as any)}
                        className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                          active
                            ? 'border-emerald-600 bg-emerald-50/70 text-emerald-950'
                            : 'border-slate-200 hover:border-slate-300 bg-white text-slate-700'
                        }`}
                      >
                        <strong className="block text-xs font-bold">{s.label}</strong>
                        <span className="text-[11px] text-emerald-700 font-semibold">
                          {s.delta}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Kalori Seçimi (Varsa) */}
        {hasCalorieChoice && (
          <div className="pt-1">
            <label className="block text-xs font-semibold text-slate-700 mb-1.5 flex items-center gap-1">
              <Flame className="w-3.5 h-3.5 text-orange-500" />
              Kalori Seçimi (İsteğe Bağlı)
            </label>
            <select
              value={selectedCalorieOption}
              onChange={(e) => setSelectedCalorieOption(e.target.value)}
              className="w-full border border-slate-300 rounded-lg px-3.5 py-2.5 text-sm text-slate-800 focus:outline-none focus:border-emerald-600"
            >
              <option value="Diyetisyen Belirlesin">
                Diyetisyenimiz Boy / Kilo Bilgime Göre Belirlesin
              </option>
              <option value="1200 Kcal">1200 Kalori / Gün</option>
              <option value="1500 Kcal">1500 Kalori / Gün</option>
              <option value="1800 Kcal">1800 Kalori / Gün</option>
            </select>
          </div>
        )}

        {/* 3. EK ÜRÜNLER */}
        {addons.length > 0 && (
          <div className="pt-4 border-t border-slate-100">
            <div className="rounded-xl border border-emerald-200 overflow-hidden bg-emerald-50/30">
              <button
                type="button"
                onClick={() => setAddonsOpen((prev) => !prev)}
                className="w-full px-4 py-3.5 flex items-center justify-between gap-2 text-left hover:bg-emerald-50/70 transition cursor-pointer"
              >
                <span className="flex items-center gap-2 text-sm font-bold text-emerald-900">
                  <PlusCircle className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Paketinize Detox İçecek veya Sağlıklı Ara Öğün Eklemek İster misiniz?</span>
                </span>

                <div className="flex items-center gap-2 shrink-0">
                  {totalSelectedAddonQty > 0 && (
                    <span className="bg-emerald-600 text-white text-[11px] font-extrabold px-2.5 py-0.5 rounded-full">
                      {totalSelectedAddonQty} Adet (+{formatTRY(priceBreakdown.addonsTotal)})
                    </span>
                  )}
                  {addonsOpen ? (
                    <ChevronUp className="w-4 h-4 text-emerald-700" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-emerald-700" />
                  )}
                </div>
              </button>

              {addonsOpen && (
                <div className="p-3 bg-white border-t border-emerald-100 grid grid-cols-1 gap-2.5">
                  {addons.map((addon) => {
                    const addonQty = addonQuantities[addon.id] || 0
                    const isSelected = addonQty > 0

                    return (
                      <div
                        key={addon.id}
                        className={`flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 p-3 rounded-xl border transition ${
                          isSelected
                            ? 'border-emerald-500 bg-emerald-50/60'
                            : 'border-slate-200 hover:border-slate-300 bg-white'
                        }`}
                      >
                        <div
                          onClick={() => toggleAddon(addon.id)}
                          className="flex items-center gap-3 flex-1 min-w-0 cursor-pointer"
                        >
                          <div
                            className={`w-5 h-5 rounded flex items-center justify-center border shrink-0 ${
                              isSelected
                                ? 'bg-emerald-600 border-emerald-600 text-white'
                                : 'border-slate-300 bg-white'
                            }`}
                          >
                            {isSelected && <Check className="w-3.5 h-3.5" />}
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-slate-800">{addon.title}</p>
                            <p className="text-xs text-slate-500">{addon.description}</p>
                          </div>
                        </div>

                        <div className="flex items-center gap-3 shrink-0 ml-auto">
                          <div className="flex items-center border border-slate-300 bg-white rounded-lg overflow-hidden">
                            <button
                              type="button"
                              onClick={() => updateAddonQty(addon.id, -1)}
                              disabled={addonQty === 0}
                              className="px-2.5 py-1.5 text-slate-700 hover:bg-slate-100 disabled:opacity-30 cursor-pointer transition"
                              aria-label="Adet azalt"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <span className="w-7 text-center text-xs font-extrabold text-slate-900">
                              {addonQty}
                            </span>
                            <button
                              type="button"
                              onClick={() => updateAddonQty(addon.id, 1)}
                              className="px-2.5 py-1.5 text-emerald-700 hover:bg-emerald-50 cursor-pointer transition"
                              aria-label="Adet artır"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <div className="text-right min-w-[78px]">
                            <span className="text-sm font-bold text-emerald-700 block">
                              +{formatTRY(isSelected ? addon.price * addonQty : addon.price)}
                            </span>
                            {addonQty > 1 && (
                              <span className="text-[10px] text-slate-400 block">
                                {addonQty} × {formatTRY(addon.price)}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* 4. SEÇENEK FİYATI & TOPLAM FİYAT */}
        <div className="pt-4 border-t border-slate-200 space-y-2">
          <div className="space-y-0.5">
            <span className="text-xs font-bold text-slate-700 block">Seçenek Fiyatı</span>
            <span className="text-lg font-extrabold text-slate-900">
              {formatTRY(priceBreakdown.unitTotal)}
            </span>
          </div>

          <div className="space-y-0.5 pt-1">
            <span className="text-xs font-bold text-slate-700 block">Toplam Fiyat</span>
            <span className="text-2xl font-extrabold text-emerald-600">
              {formatTRY(priceBreakdown.grandTotal)}
            </span>
          </div>
        </div>

        {/* 5. ADET (JUICE'DA SABİT 1) VE SEPETE EKLE / HEMEN AL */}
        <div className="pt-3 flex flex-wrap items-center gap-3">
          {!isJuicePackage && (
            <div className="flex items-center border border-slate-300 rounded-lg overflow-hidden">
              <button
                type="button"
                onClick={() => setQuantity(Math.max(1, quantity - 1))}
                className="px-3.5 py-2.5 text-slate-700 hover:bg-slate-100 font-bold cursor-pointer"
              >
                -
              </button>
              <span className="px-4 py-2.5 text-sm font-bold text-slate-900">{quantity}</span>
              <button
                type="button"
                onClick={() => setQuantity(quantity + 1)}
                className="px-3.5 py-2.5 text-slate-700 hover:bg-slate-100 font-bold cursor-pointer"
              >
                +
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={handleAddToCart}
            className="flex-1 bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs sm:text-sm py-3.5 px-6 rounded-lg transition flex items-center justify-center gap-2 cursor-pointer"
          >
            <ShoppingBag className="w-4 h-4" />
            SEPETE EKLE
          </button>

          <button
            type="button"
            onClick={handleBuyNow}
            className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs sm:text-sm py-3.5 px-6 rounded-lg transition flex items-center justify-center gap-2 cursor-pointer shadow-md"
          >
            <Zap className="w-4 h-4" />
            HEMEN AL
          </button>
        </div>

        {/* SEPETE EKLENDİ ONAY BANDI */}
        {addedToCartBanner && (
          <div className="bg-emerald-50 border border-emerald-300 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-bold text-emerald-950">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>
                <strong>{pkg.title}</strong> sepetinize eklendi. Sepetinizde toplam{' '}
                <strong>{cartCount} paket</strong> bulunuyor.
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Link
                href="/paketler"
                className="inline-flex items-center gap-1 bg-white border border-emerald-300 hover:border-emerald-500 text-emerald-900 font-bold text-xs px-3 py-2 rounded-lg transition"
              >
                Başka Paket Ekle
              </Link>
              <Link
                href="/odeme"
                className="inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs px-4 py-2 rounded-lg transition"
              >
                <span>Sepete / Ödemeye Git</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>
        )}

        <div className="flex items-center gap-2 text-xs text-slate-500 pt-1">
          <MapPin className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>
            Teslimat başlangıç tarihinizi ve teslimat günlerinizi (Hafta İçi / Cumartesi Çift Paket) bir sonraki adımda seçebilirsiniz.
          </span>
        </div>
      </div>
    </div>
  )
}