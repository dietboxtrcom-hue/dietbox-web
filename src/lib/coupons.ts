// src/lib/coupons.ts
export interface CouponCartItemInput {
  cartItemId?: string
  packageId?: string | number | null
  packageTitle: string
  eligibleAmount: number // Paket + özelleştirme + ek ürünler (lojistik hariç)
}

export interface CouponValidationResult {
  valid: boolean
  error?: string
  coupon?: any
  discountTotal: number
  eligibleSubtotal: number
  eligibleItemCount: number
  excludedItemTitles: string[]
  itemDiscounts: Record<string, number>
}

export async function validateCouponForCart(
  supabase: any,
  params: {
    code: string
    items: CouponCartItemInput[]
    customerEmail?: string | null
    customerPhone?: string | null
  }
): Promise<CouponValidationResult> {
  const cleanCode = String(params.code || '').trim().toLocaleUpperCase('tr-TR')
  if (!cleanCode) {
    return {
      valid: false,
      error: 'Lütfen bir kupon kodu girin.',
      discountTotal: 0,
      eligibleSubtotal: 0,
      eligibleItemCount: 0,
      excludedItemTitles: [],
      itemDiscounts: {},
    }
  }

  const { data: coupon, error } = await supabase
    .from('coupons')
    .select('*')
    .ilike('code', cleanCode)
    .single()

  if (error || !coupon) {
    return {
      valid: false,
      error: 'Geçersiz kupon kodu.',
      discountTotal: 0,
      eligibleSubtotal: 0,
      eligibleItemCount: 0,
      excludedItemTitles: [],
      itemDiscounts: {},
    }
  }

  if (!coupon.is_active) {
    return {
      valid: false,
      error: 'Bu kupon kodu şu anda aktif değil.',
      discountTotal: 0,
      eligibleSubtotal: 0,
      eligibleItemCount: 0,
      excludedItemTitles: [],
      itemDiscounts: {},
    }
  }

  const now = new Date()
  if (coupon.starts_at && new Date(coupon.starts_at) > now) {
    return {
      valid: false,
      error: 'Bu kupon kodunun kullanım tarihi henüz başlamadı.',
      discountTotal: 0,
      eligibleSubtotal: 0,
      eligibleItemCount: 0,
      excludedItemTitles: [],
      itemDiscounts: {},
    }
  }

  if (coupon.expires_at && new Date(coupon.expires_at) < now) {
    return {
      valid: false,
      error: 'Bu kupon kodunun geçerlilik süresi dolmuş.',
      discountTotal: 0,
      eligibleSubtotal: 0,
      eligibleItemCount: 0,
      excludedItemTitles: [],
      itemDiscounts: {},
    }
  }

  if (coupon.usage_limit && Number(coupon.used_count || 0) >= Number(coupon.usage_limit)) {
    return {
      valid: false,
      error: 'Bu kupon kodunun toplam kullanım limiti dolmuş.',
      discountTotal: 0,
      eligibleSubtotal: 0,
      eligibleItemCount: 0,
      excludedItemTitles: [],
      itemDiscounts: {},
    }
  }

  // Kişi başı kullanım limiti kontrolü
  if (coupon.usage_limit_per_user && (params.customerEmail || params.customerPhone)) {
    let q = supabase
      .from('orders')
      .select('id', { count: 'exact', head: true })
      .ilike('coupon_code', coupon.code)
      .neq('status', 'cancelled')

    if (params.customerEmail) {
      q = q.ilike('customer_email', params.customerEmail.trim())
    } else if (params.customerPhone) {
      const digits = params.customerPhone.replace(/\D/g, '').slice(-10)
      if (digits) q = q.ilike('customer_phone', `%${digits}%`)
    }

    const { count } = await q
    if (Number(count || 0) >= Number(coupon.usage_limit_per_user)) {
      return {
        valid: false,
        error: 'Bu kupon kodunu kullanım hakkınızı doldurdunuz.',
        discountTotal: 0,
        eligibleSubtotal: 0,
        eligibleItemCount: 0,
        excludedItemTitles: [],
        itemDiscounts: {},
      }
    }
  }

  const includedIds = new Set(
    (Array.isArray(coupon.included_package_ids) ? coupon.included_package_ids : []).map(String)
  )
  const excludedIds = new Set(
    (Array.isArray(coupon.excluded_package_ids) ? coupon.excluded_package_ids : []).map(String)
  )
  const excludedKeywords: string[] = (
    Array.isArray(coupon.excluded_keywords) ? coupon.excluded_keywords : []
  )
    .map((k: any) => String(k || '').trim().toLocaleLowerCase('tr-TR'))
    .filter(Boolean)

  const eligibleItems: (CouponCartItemInput & { key: string })[] = []
  const excludedItemTitles: string[] = []

  ;(params.items || []).forEach((item, idx) => {
    const key = String(item.cartItemId || idx)
    const pkgIdStr = item.packageId != null ? String(item.packageId) : ''
    const titleLower = String(item.packageTitle || '').toLocaleLowerCase('tr-TR')

    const isExcludedById = pkgIdStr && excludedIds.has(pkgIdStr)
    const isExcludedByInclusion = includedIds.size > 0 && (!pkgIdStr || !includedIds.has(pkgIdStr))
    const isExcludedByKeyword = excludedKeywords.some((kw) => titleLower.includes(kw))

    if (isExcludedById || isExcludedByInclusion || isExcludedByKeyword) {
      excludedItemTitles.push(item.packageTitle)
    } else {
      eligibleItems.push({ ...item, key })
    }
  })

  if (eligibleItems.length === 0) {
    return {
      valid: false,
      error: 'Bu kupon kodu sepetinizdeki paketlerde geçerli değildir.',
      discountTotal: 0,
      eligibleSubtotal: 0,
      eligibleItemCount: 0,
      excludedItemTitles,
      itemDiscounts: {},
    }
  }

  const eligibleSubtotal = eligibleItems.reduce(
    (sum, it) => sum + Math.max(0, Number(it.eligibleAmount || 0)),
    0
  )

  const minOrder = Number(coupon.min_order_amount || 0)
  if (minOrder > 0 && eligibleSubtotal < minOrder) {
    return {
      valid: false,
      error: `Bu kupon en az ${minOrder.toLocaleString('tr-TR')} TL tutarındaki uygun paketlerde geçerlidir.`,
      discountTotal: 0,
      eligibleSubtotal,
      eligibleItemCount: eligibleItems.length,
      excludedItemTitles,
      itemDiscounts: {},
    }
  }

  const val = Number(coupon.discount_value || 0)
  let discountTotal =
    coupon.discount_type === 'percent' ? (eligibleSubtotal * val) / 100 : Math.min(eligibleSubtotal, val)

  const maxDiscount = Number(coupon.max_discount_amount || 0)
  if (maxDiscount > 0 && discountTotal > maxDiscount) {
    discountTotal = maxDiscount
  }

  discountTotal = Math.min(eligibleSubtotal, Math.round(discountTotal * 100) / 100)

  // Çoklu sepette indirimi uygun paketlere orantılı dağıt
  const itemDiscounts: Record<string, number> = {}
  let distributed = 0
  eligibleItems.forEach((it, idx) => {
    const isLast = idx === eligibleItems.length - 1
    const share = isLast
      ? Math.round((discountTotal - distributed) * 100) / 100
      : Math.round(((Math.max(0, Number(it.eligibleAmount || 0)) / eligibleSubtotal) * discountTotal) * 100) / 100
    itemDiscounts[it.key] = Math.max(0, share)
    distributed += Math.max(0, share)
  })

  return {
    valid: true,
    coupon: {
      id: coupon.id,
      code: coupon.code,
      description: coupon.description,
      discount_type: coupon.discount_type,
      discount_value: Number(coupon.discount_value),
    },
    discountTotal,
    eligibleSubtotal,
    eligibleItemCount: eligibleItems.length,
    excludedItemTitles,
    itemDiscounts,
  }
}