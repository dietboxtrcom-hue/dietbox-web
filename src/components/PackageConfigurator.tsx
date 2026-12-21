// src/components/PackageConfigurator.tsx
'use client'

import { useState, useMemo, useEffect, useRef } from 'react'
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
import { trackViewItem, trackAddToCart } from '@/lib/tracking'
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
  AlertCircle,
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

const BREAKFAST_VARIANTS = [
  { key: 'jar_breakfast', label: 'Kavanoz Kahvaltı' },
  { key: 'rotating_breakfast', label: 'Değişen Kahvaltı (Yumurta, Pankek, Yulaf)' },
]

const JAR_DESSERT_ITEMS = [
  {
    key: 'granola_parfe',
    name: 'Granola Parfe',
    desc: 'Süzme yoğurt, labne, bal, fıstık ezmesi, granola',
  },
  {
    key: 'cilekli_granola_parfe',
    name: 'Çilekli Granola Parfe',
    desc: 'Çilek, süzme yoğurt, labne, bal, fıstık ezmesi, granola',
  },
  {
    key: 'muzlu_granola_parfe',
    name: 'Muzlu Granola Parfe',
    desc: 'Muz, süzme yoğurt, labne, bal, fıstık ezmesi, granola',
  },
  {
    key: 'orman_meyveli_granola_parfe',
    name: 'Orman Meyveli Granola Parfe',
    desc: 'Orman meyveleri, süzme yoğurt, labne, bal, fıstık ezmesi, granola',
  },
  {
    key: 'yulaf_cheesecake',
    name: 'Yulaf Cheesecake',
    desc: 'Süzme yoğurt, labne, bal, fıstık ezmesi, chia, yulaf, böğürtlen marmelatı, bitter çikolata',
  },
  {
    key: 'yulaf_lapasi',
    name: 'Yulaf Lapası',
    desc: 'Yulaf, süt, bal ve üzeri için özel süsleme',
  },
  {
    key: 'cilekli_magnolia',
    name: 'Çilekli Magnolia',
    desc: 'Çilek, süt, mısır nişastası, glutensiz un, bal, yulaflı bisküvi',
  },
  {
    key: 'muzlu_magnolia',
    name: 'Muzlu Magnolia',
    desc: 'Muz, süt, mısır nişastası, glutensiz un, bal, yulaflı bisküvi',
  },
  {
    key: 'fit_supangle',
    name: 'Fit Supangle',
    desc: 'Süt, kakao, mısır nişastası, glutensiz un, bal, bitter çikolata',
  },
  {
    key: 'fit_tiramisu',
    name: 'Fit Tiramisu',
    desc: 'Kedidili bisküvi, kahve, süt, kakao, glutensiz un, labne, mısır nişastası, bal',
  },
  {
    key: 'kakaolu_chia_puding',
    name: 'Kakaolu Chia Puding',
    desc: 'Süt, chia tohumu, süzme yoğurt, bal, kakao, bitter çikolata, mevsim meyvesi',
  },
  {
    key: 'fistik_ezmeli_chia_puding',
    name: 'Fıstık Ezmeli Chia Puding',
    desc: 'Süt, chia tohumu, bal, fıstık ezmesi, bitter çikolata, deniz tuzu',
  },
  {
    key: 'snickers_bowl',
    name: 'Snickers Bowl',
    desc: 'Süzme yoğurt, bal, fıstık ezmesi, çikolata, fıstık parçaları',
  },
]

const SHOT_ITEMS = [
  { key: 'ginger_shot', name: 'Ginger Shot', desc: 'Taze zencefil & bağışıklık destekleyici' },
  { key: 'green_shot', name: 'Green Shot', desc: 'Yeşil sebze & arındırıcı detoks' },
  { key: 'pancar_shot', name: 'Pancar Shot', desc: 'Kırmızı pancar & antioksidan enerji' },
  { key: 'power_shot', name: 'Power Shot', desc: 'Gün boyu zindelik sağlayan özel karışım' },
]

const JAR_MIN_TOTAL = 630
const SHOT_UNIT_PRICE = 150
const SHOT_MIN_QTY = 6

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

  const isJarDessert =
    slugLower.includes('fit-kavanoz-tatli') ||
    titleLower.includes('kavanoz tatlı') ||
    titleLower.includes('kavanoz tatli')

  const isShotPackage =
    slugLower.includes('shot-paketi') || titleLower.includes('shot paketi')

  const isSpecialSalad =
    slugLower.includes('special-salata') || titleLower.includes('special salata')

  const isSingleBreakfast =
    slugLower.includes('tek-ogun-kahvalti') ||
    titleLower.includes('tek öğün kahvaltı') ||
    titleLower.includes('tek ogun kahvalti')

  const isFreeDaySelectable = isSpecialSalad || isSingleBreakfast
  const isCustomMixPackage = isJarDessert || isShotPackage

  const isDetox =
    titleLower.includes('detoks') ||
    titleLower.includes('detox') ||
    categoryLower.includes('detoks') ||
    slugLower.includes('detoks') ||
    slugLower.includes('detox')

  // Katı & Sıvı Detoks paketleri (3/5/7 günlük) saf Juice değildir
  const isSolidAndLiquidDetox =
    titleLower.includes('katı') ||
    titleLower.includes('kati') ||
    slugLower.includes('kati')

  // Juice / Sıvı Detoks paketleri (en fazla 3 gün, günde 1 paket)
  const isJuicePackage =
    !isSolidAndLiquidDetox &&
    (titleLower.includes('juice') ||
      titleLower.includes('sıvı detoks') ||
      titleLower.includes('sivi detoks') ||
      slugLower.includes('juice') ||
      slugLower.includes('sivi-detoks')) &&
    !titleLower.includes('21') &&
    !slugLower.includes('21')

  const isOffice =
    !isSingleBreakfast &&
    (titleLower.includes('ofis') ||
      titleLower.includes('office') ||
      categoryLower.includes('ofis') ||
      slugLower.includes('ofis') ||
      slugLower.includes('office'))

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

  // Beslenme Hassasiyeti & Öğün Eksiltme görünürlük kuralları
  const showDietAddonOption =
    !isShotPackage &&
    !isSpecialSalad &&
    (isJarDessert ||
      isSingleBreakfast ||
      (!isAlreadyLactoseOrDairyFree && !(isGlutenFree && !isDetox)))

  const showGlutenFreeAddonOption =
    showDietAddonOption &&
    !isJarDessert &&
    (isSingleBreakfast || (isPregnantOrProtein && !isGlutenFree))

  const showMealRemovalOption =
    !isDetox &&
    !isOffice &&
    !isFreeDaySelectable &&
    !isCustomMixPackage &&
    !isIntermittentFasting

  // Özelleştirme State'leri
  const [dietAddon, setDietAddon] = useState<
    'none' | 'lactose_free' | 'dairy_free' | 'gluten_free'
  >('none')
  const [removedMainMeals, setRemovedMainMeals] = useState<string[]>([])
  const [officeVariantKey, setOfficeVariantKey] = useState<string>('single_main')

  // Yeni Paket State'leri
  const [freeDays, setFreeDays] = useState<number>(1)
  const [breakfastVariantKey, setBreakfastVariantKey] = useState<string>('jar_breakfast')
  const [jarSize, setJarSize] = useState<'300ml' | '200ml'>('300ml')
  const [jarQuantities, setJarQuantities] = useState<Record<string, number>>({})
  const [shotQuantities, setShotQuantities] = useState<Record<string, number>>({})

  const jarUnitPrice = jarSize === '300ml' ? 315 : 285

  const effectiveJarItems = useMemo(() => {
    const menuMeals = (pkg.sample_menu_table || []).flatMap((d: any) =>
      Array.isArray(d?.meals) ? d.meals : []
    )
    const parsed = menuMeals
      .filter((m: any) => String(m?.title || '').trim())
      .map((m: any, idx: number) => ({
        key: `jar_${idx}_${String(m.title)
          .trim()
          .toLocaleLowerCase('tr-TR')
          .replace(/[^a-z0-9ğüşıöç]+/gi, '_')}`,
        name: String(m.title).trim(),
        desc: String(m.desc || '').trim(),
      }))
    return parsed.length >= 4 ? parsed : JAR_DESSERT_ITEMS
  }, [pkg.sample_menu_table])

  const effectiveShotItems = useMemo(() => {
    const menuMeals = (pkg.sample_menu_table || []).flatMap((d: any) =>
      Array.isArray(d?.meals) ? d.meals : []
    )
    const parsed = menuMeals
      .filter((m: any) => String(m?.title || '').trim())
      .map((m: any, idx: number) => ({
        key: `shot_${idx}_${String(m.title)
          .trim()
          .toLocaleLowerCase('tr-TR')
          .replace(/[^a-z0-9ğüşıöç]+/gi, '_')}`,
        name: String(m.title).trim(),
        desc: String(m.desc || '').trim(),
      }))
    return parsed.length > 0 ? parsed : SHOT_ITEMS
  }, [pkg.sample_menu_table])

  const { totalJarCount, jarTotalPrice, jarSelectionLabels } = useMemo(() => {
    let count = 0
    const labels: string[] = []
    effectiveJarItems.forEach((item) => {
      const q = jarQuantities[item.key] || 0
      if (q > 0) {
        count += q
        labels.push(`${q}x ${item.name}`)
      }
    })
    return {
      totalJarCount: count,
      jarTotalPrice: count * jarUnitPrice,
      jarSelectionLabels: labels,
    }
  }, [jarQuantities, jarUnitPrice, effectiveJarItems])

  const { totalShotCount, shotTotalPrice, shotSelectionLabels } = useMemo(() => {
    let count = 0
    const labels: string[] = []
    effectiveShotItems.forEach((item) => {
      const q = shotQuantities[item.key] || 0
      if (q > 0) {
        count += q
        labels.push(`${q}x ${item.name}`)
      }
    })
    return {
      totalShotCount: count,
      shotTotalPrice: count * SHOT_UNIT_PRICE,
      shotSelectionLabels: labels,
    }
  }, [shotQuantities, effectiveShotItems])

  const updateJarQty = (key: string, delta: number) => {
    setJarQuantities((prev) => {
      const next = Math.max(0, (prev[key] || 0) + delta)
      if (next === 0) {
        const copy = { ...prev }
        delete copy[key]
        return copy
      }
      return { ...prev, [key]: next }
    })
  }

  const updateShotQty = (key: string, delta: number) => {
    setShotQuantities((prev) => {
      const next = Math.max(0, (prev[key] || 0) + delta)
      if (next === 0) {
        const copy = { ...prev }
        delete copy[key]
        return copy
      }
      return { ...prev, [key]: next }
    })
  }

  // Paketin kendi özel periyotlarını baz al; her zaman gün sayısına göre küçükten büyüğe sırala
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
      list = customTiers.map((t: any, idx: number) => {
        const daysNum = Number(t.days)
        const totalNum = Number(t.total_price)
        const dailyNum = Math.round(totalNum / Math.max(1, daysNum))
        return {
          id: idx + 1,
          days: daysNum,
          label: `${daysNum} Günlük : ${dailyNum} TL / Günlük`,
          total_price: totalNum,
          discount_percentage: 0,
        }
      })
    } else {
      list = durations.map((d, idx) => {
        const daysNum = Number(d.days)
        const disc = Number(d.discount_percentage || 0)
        const dailyNum = Math.round(Number(pkg.daily_base_price || 0) * (1 - disc / 100))
        return {
          id: d.id || idx + 1,
          days: daysNum,
          label: `${daysNum} Günlük : ${dailyNum} TL / Günlük`,
          total_price: null,
          discount_percentage: disc,
        }
      })
    }

    if (isSolidAndLiquidDetox) {
      const allowed = list.filter((t) => [3, 5, 7].includes(t.days))
      return (allowed.length > 0 ? allowed : list.filter((t) => t.days >= 3)).sort(
        (a, b) => a.days - b.days
      )
    }
    
    if (isJuicePackage) {
      const under3 = list.filter((t) => t.days >= 1 && t.days <= 3).sort((a, b) => a.days - b.days)
      const baseDaily =
        under3.length > 0 && under3[0].total_price
          ? Math.round(under3[0].total_price / Math.max(1, under3[0].days))
          : Number(pkg.daily_base_price || 0)

      if (under3.length <= 1) {
        return [1, 2, 3].map((d, idx) => ({
          id: idx + 1,
          days: d,
          label: `${d} Günlük : ${baseDaily} TL / Günlük`,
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

    return [...list].sort((a, b) => a.days - b.days)
  }, [pkg, durations, isOffice, isJuicePackage])

  // Ürün detay görüntüleme olayı (view_item / ViewContent)
  const viewItemTrackedRef = useRef<string | null>(null)
  useEffect(() => {
    const pkgIdStr = String(pkg.id)
    if (viewItemTrackedRef.current === pkgIdStr) return
    viewItemTrackedRef.current = pkgIdStr

    const initialPrice =
      Number(effectiveTiers[0]?.total_price ?? 0) || Number(pkg.daily_base_price || 0)

    trackViewItem({
      item_id: pkgIdStr,
      item_name: pkg.title,
      item_brand: 'DietBox',
      item_category: (pkg as any).category || 'Diyet Paketleri',
      price: initialPrice,
      quantity: 1,
    })
  }, [pkg, effectiveTiers])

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
  const selectedDays = isCustomMixPackage
    ? 1
    : isFreeDaySelectable
    ? freeDays
    : currentTier?.days || (isJuicePackage ? 1 : 14)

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

  const effectiveQuantity = isJuicePackage || isCustomMixPackage ? 1 : quantity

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

      if (isSingleBreakfast) {
        const bv = BREAKFAST_VARIANTS.find((v) => v.key === breakfastVariantKey)
        if (bv) labels.push(bv.label)
      }

      if (isJarDessert && jarSelectionLabels.length > 0) {
        labels.push(`${jarSize} (${jarSelectionLabels.join(', ')})`)
      }

      if (isShotPackage && shotSelectionLabels.length > 0) {
        labels.push(shotSelectionLabels.join(', '))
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
            otherDelta -= 80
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
      isSingleBreakfast,
      breakfastVariantKey,
      isJarDessert,
      jarSize,
      jarSelectionLabels,
      isShotPackage,
      shotSelectionLabels,
      showDietAddonOption,
      showGlutenFreeAddonOption,
      dietAddon,
      showMealRemovalOption,
      isIntermittentFasting,
      removedMainMeals,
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
    const computedCustomPrice = isJarDessert
      ? jarTotalPrice
      : isShotPackage
      ? shotTotalPrice
      : isFreeDaySelectable
      ? Number(pkg.daily_base_price || 0) * freeDays
      : currentTier?.total_price ?? null

    return calculateDietboxPrice({
      dailyBasePrice: isCustomMixPackage ? 0 : pkg.daily_base_price,
      durationDays: selectedDays,
      customDurationPrice: computedCustomPrice,
      discountPercentage:
        isFreeDaySelectable || isCustomMixPackage ? 0 : currentTier?.discount_percentage || 0,
      dailyCustomizationDelta,
      district: currentDistrict,
      neighborhood: currentNeighborhood,
      selectedAddons: expandedSelectedAddons,
      quantity: effectiveQuantity,
    })
  }, [
    isJarDessert,
    jarTotalPrice,
    isShotPackage,
    shotTotalPrice,
    isFreeDaySelectable,
    freeDays,
    isCustomMixPackage,
    pkg.daily_base_price,
    selectedDays,
    currentTier,
    dailyCustomizationDelta,
    currentDistrict,
    currentNeighborhood,
    expandedSelectedAddons,
    effectiveQuantity,
  ])

  const minRequirementError = useMemo(() => {
    if (isJarDessert && jarTotalPrice < JAR_MIN_TOTAL) {
      return `Fit Kavanoz Tatlı Paketi için minimum sepet tutarı ${formatTRY(
        JAR_MIN_TOTAL
      )} olmalıdır (Kalan: ${formatTRY(JAR_MIN_TOTAL - jarTotalPrice)}).`
    }
    if (isShotPackage && totalShotCount < SHOT_MIN_QTY) {
      return `Shot Paketi için minimum ${SHOT_MIN_QTY} adet seçim yapmalısınız (Kalan: ${
        SHOT_MIN_QTY - totalShotCount
      } adet).`
    }
    return null
  }, [isJarDessert, jarTotalPrice, isShotPackage, totalShotCount])

  const pushCurrentSelectionToCart = (): boolean => {
    if (!currentDistrict || !currentNeighborhood) {
      alert('Lütfen teslimat yapılan aktif bir ilçe ve mahalle seçin.')
      return false
    }

    if (minRequirementError) {
      alert(minRequirementError)
      return false
    }

    const allLabels = [...customizationLabels, ...addonSummaryLabels]
    const customSuffix = allLabels.length > 0 ? ` [${allLabels.join(' • ')}]` : ''

    const periodBadge = isJarDessert
      ? `${totalJarCount} Adet ${jarSize}`
      : isShotPackage
      ? `${totalShotCount} Adet Shot`
      : isFreeDaySelectable
      ? `${freeDays} Günlük`
      : currentTier?.label || `${selectedDays} Günlük`

    addCartItem({
      packageId: pkg.id,
      packageSlug: pkg.slug,
      packageTitle: `${pkg.title} (${periodBadge})${
        hasCalorieChoice ? ` - ${selectedCalorieOption}` : ''
      }${customSuffix}`,
      dailyBasePrice: isCustomMixPackage ? priceBreakdown.packageSubtotal : pkg.daily_base_price,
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

    trackAddToCart(
      {
        item_id: String(pkg.id),
        item_name: pkg.title,
        item_brand: 'DietBox',
        item_category: (pkg as any).category || 'Diyet Paketleri',
        item_variant: periodBadge,
        price: Number(priceBreakdown.unitTotal || 0),
        quantity: effectiveQuantity,
      },
      Number(priceBreakdown.grandTotal || 0)
    )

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

  // Beslenme hassasiyeti seçenekleri
  const dietSensitivityOptions = [
    { key: 'none', label: 'Standart', priceText: 'Dahil' },
    {
      key: 'lactose_free',
      label: 'Laktozsuz',
      priceText: isJarDessert ? '+100 TL' : '+100 TL / gün',
    },
    {
      key: 'dairy_free',
      label: 'Süt Ürünsüz',
      priceText: isJarDessert ? '+130 TL' : '+130 TL / gün',
    },
    ...(showGlutenFreeAddonOption
      ? [{ key: 'gluten_free', label: 'Glutensiz', priceText: '+100 TL / gün' }]
      : []),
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
            <label
              className={`block text-sm font-semibold mb-1.5 ${
                currentDistrict ? 'text-slate-800' : 'text-red-600'
              }`}
            >
              {currentDistrict ? 'Teslimat İlçesi' : 'Lütfen teslimat ilçesini seçin'}{' '}
              <span className="text-red-500">*</span>
            </label>
            <select
              value={selectedDistrictId}
              onChange={(e) => handleDistrictChange(Number(e.target.value))}
              className={`w-full border rounded-lg px-3.5 py-2.5 text-sm text-slate-800 focus:outline-none focus:border-emerald-600 ${
                currentDistrict ? 'border-slate-300' : 'border-red-400'
              }`}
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
              className={`w-full border rounded-lg px-3.5 py-2.5 text-sm text-slate-800 focus:outline-none focus:border-emerald-600 ${
                currentNeighborhood ? 'border-slate-300' : 'border-red-400'
              }`}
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

        {/* FİT KAVANOZ TATLI SEÇİCİ (200ml / 300ml + 13 ÇEŞİT + MİN. 630 TL) */}
        {isJarDessert && (
          <div className="pt-3 border-t border-slate-100 space-y-4">
            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-800">
                Kavanoz Boyutu Seçin <span className="text-red-500">*</span>
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setJarSize('300ml')}
                  className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                    jarSize === '300ml'
                      ? 'border-emerald-600 bg-emerald-50 text-emerald-950'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                  }`}
                >
                  <strong className="block text-sm font-extrabold">300 ml Kavanoz</strong>
                  <span className="text-xs font-bold text-emerald-700">315 TL / adet</span>
                </button>
                <button
                  type="button"
                  onClick={() => setJarSize('200ml')}
                  className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                    jarSize === '200ml'
                      ? 'border-emerald-600 bg-emerald-50 text-emerald-950'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                  }`}
                >
                  <strong className="block text-sm font-extrabold">200 ml Kavanoz</strong>
                  <span className="text-xs font-bold text-emerald-700">285 TL / adet</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs">
              <span className="font-bold text-slate-800">
                Kavanoz Tatlı Çeşitleri (Min. Sepet: {formatTRY(JAR_MIN_TOTAL)})
              </span>
              <span
                className={`font-extrabold px-2.5 py-1 rounded-full ${
                  jarTotalPrice >= JAR_MIN_TOTAL
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-amber-100 text-amber-900'
                }`}
              >
                {totalJarCount} Adet • {formatTRY(jarTotalPrice)}
              </span>
            </div>

            <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
              {effectiveJarItems.map((item) => {
                const qty = jarQuantities[item.key] || 0
                return (
                  <div
                    key={item.key}
                    className={`flex items-center justify-between gap-3 p-3 rounded-xl border transition ${
                      qty > 0
                        ? 'border-emerald-500 bg-emerald-50/50'
                        : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-bold text-slate-900">{item.name}</p>
                      <p className="text-[11px] text-slate-500 leading-snug">{item.desc}</p>
                    </div>
                    <div className="flex items-center border border-slate-300 bg-white rounded-lg overflow-hidden shrink-0">
                      <button
                        type="button"
                        onClick={() => updateJarQty(item.key, -1)}
                        disabled={qty === 0}
                        className="px-2.5 py-1.5 text-slate-700 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="w-7 text-center text-xs font-extrabold text-slate-900">
                        {qty}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateJarQty(item.key, 1)}
                        className="px-2.5 py-1.5 text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {/* SHOT PAKETİ SEÇİCİ (4 ÇEŞİT + 150 TL + MİN. 6 ADET) */}
        {isShotPackage && (
          <div className="pt-3 border-t border-slate-100 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs">
              <span className="font-bold text-slate-800">
                Shot Seçimi (Adet {formatTRY(SHOT_UNIT_PRICE)} • Min. {SHOT_MIN_QTY} Adet)
              </span>
              <span
                className={`font-extrabold px-2.5 py-1 rounded-full ${
                  totalShotCount >= SHOT_MIN_QTY
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-amber-100 text-amber-900'
                }`}
              >
                {totalShotCount} / {SHOT_MIN_QTY} Adet • {formatTRY(shotTotalPrice)}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {effectiveShotItems.map((item) => {
                const qty = shotQuantities[item.key] || 0
                return (
                  <div
                    key={item.key}
                    className={`flex items-center justify-between gap-3 p-3 rounded-xl border transition ${
                      qty > 0
                        ? 'border-emerald-500 bg-emerald-50/50'
                        : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-bold text-slate-900">{item.name}</p>
                      <p className="text-[11px] text-slate-500">{item.desc}</p>
                    </div>
                    <div className="flex items-center border border-slate-300 bg-white rounded-lg overflow-hidden shrink-0">
                      <button
                        type="button"
                        onClick={() => updateShotQty(item.key, -1)}
                        disabled={qty === 0}
                        className="px-2.5 py-1.5 text-slate-700 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="w-7 text-center text-xs font-extrabold text-slate-900">
                        {qty}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateShotQty(item.key, 1)}
                        className="px-2.5 py-1.5 text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {/* 1-30 GÜN SERBEST GÜN SEÇİCİ (SPECİAL SALATALAR & TEK ÖĞÜN KAHVALTI) */}
        {isFreeDaySelectable && (
          <div className="pt-2 space-y-2">
            <label className="block text-xs font-semibold text-amber-600">
              Gün Sayısı Seçimi (1 - 30 Gün) <span className="text-red-500">*</span>
            </label>
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center border border-slate-300 rounded-lg overflow-hidden bg-white">
                <button
                  type="button"
                  onClick={() => setFreeDays((d) => Math.max(1, d - 1))}
                  className="px-3 py-2.5 text-slate-700 hover:bg-slate-100 font-bold cursor-pointer"
                >
                  -
                </button>
                <select
                  value={freeDays}
                  onChange={(e) => setFreeDays(Number(e.target.value))}
                  className="px-3 py-2.5 text-sm font-bold text-slate-900 bg-white focus:outline-none"
                >
                  {Array.from({ length: 30 }, (_, i) => i + 1).map((day) => (
                    <option key={day} value={day}>
                      {day} Günlük ({formatTRY(Number(pkg.daily_base_price || 0) * day)})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => setFreeDays((d) => Math.min(30, d + 1))}
                  className="px-3 py-2.5 text-slate-700 hover:bg-slate-100 font-bold cursor-pointer"
                >
                  +
                </button>
              </div>
              <span className="text-base font-bold text-slate-900">
                {formatTRY(priceBreakdown.packageSubtotal)}
              </span>
            </div>
          </div>
        )}

        {/* TEK ÖĞÜN KAHVALTI SEÇENEĞİ (KAVANOZ / DEĞİŞEN KAHVALTI) */}
        {isSingleBreakfast && (
          <div className="pt-3 border-t border-slate-100 space-y-2">
            <label className="block text-xs font-bold text-slate-800 flex items-center gap-1.5">
              <Utensils className="w-3.5 h-3.5 text-emerald-600" />
              Kahvaltı Türü Seçin <span className="text-red-500">*</span>
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {BREAKFAST_VARIANTS.map((v) => {
                const active = breakfastVariantKey === v.key
                return (
                  <button
                    key={v.key}
                    type="button"
                    onClick={() => setBreakfastVariantKey(v.key)}
                    className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                      active
                        ? 'border-emerald-600 bg-emerald-50 text-emerald-950'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    <strong className="block text-xs font-extrabold">{v.label}</strong>
                  </button>
                )
              })}
            </div>
          </div>
        )}

        {/* STANDART PAKET SAYISI / VARYASYON SEÇİMİ */}
        {!isCustomMixPackage && !isFreeDaySelectable && (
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
                      {`${tier.days} Günlük : ${effDaily} TL / Günlük`}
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
        )}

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
                  {v.label} ({v.dailyDelta > 0 ? `+${v.dailyDelta} TL / Gün` : 'Baz Fiyat'})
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

                <div className="grid grid-cols-3 gap-2">
                  {[
                    { key: 'no_breakfast', label: 'Kahvaltısız', delta: '-80 TL / gün' },
                    { key: 'no_lunch', label: 'Öğlensiz', delta: '-100 TL / gün' },
                    { key: 'no_dinner', label: 'Akşamsız', delta: '-100 TL / gün' },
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

        {/* MİNİMUM SEPET / ADET UYARISI */}
        {minRequirementError && (
          <div className="bg-amber-50 border border-amber-300 rounded-xl px-4 py-3 text-xs font-bold text-amber-950 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>{minRequirementError}</span>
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

        {/* 5. ADET (JUICE VE KARIŞIK PAKETLERDE SABİT 1) VE SEPETE EKLE / HEMEN AL */}
        <div className="pt-3 flex flex-wrap items-center gap-3">
          {!isJuicePackage && !isCustomMixPackage && (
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
            disabled={Boolean(minRequirementError)}
            className="flex-1 bg-slate-900 hover:bg-slate-800 disabled:opacity-45 text-white font-bold text-xs sm:text-sm py-3.5 px-6 rounded-lg transition flex items-center justify-center gap-2 cursor-pointer"
          >
            <ShoppingBag className="w-4 h-4" />
            SEPETE EKLE
          </button>

          <button
            type="button"
            onClick={handleBuyNow}
            disabled={Boolean(minRequirementError)}
            className="flex-1 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 text-white font-bold text-xs sm:text-sm py-3.5 px-6 rounded-lg transition flex items-center justify-center gap-2 cursor-pointer shadow-md"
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