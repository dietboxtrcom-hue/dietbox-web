// src/lib/cart-storage.ts
export interface CartItem {
  cartItemId: string
  packageId: string
  packageSlug: string
  packageTitle: string
  dailyBasePrice: number
  durationDays: number
  cityId: number
  cityName: string
  side: string
  districtId: number
  districtName: string
  neighborhoodId: number
  neighborhoodName: string
  addonIds: string[]
  customizations: string[]
  quantity: number
  priceBreakdown: {
    packageSubtotal: number
    customizationTotal?: number
    logisticsFeeTotal: number
    addonsTotal: number
    unitTotal: number
    grandTotal: number
  }
  prefillHeight?: string
  prefillWeight?: string
}

const CART_KEY = 'dietbox_cart_items'
const LEGACY_KEY = 'dietbox_checkout_draft'

export function getCartItems(): CartItem[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = localStorage.getItem(CART_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed)) return parsed
    }

    // Eski tekli sessionStorage kaydı varsa otomatik yeni diziye taşı
    const legacyRaw = sessionStorage.getItem(LEGACY_KEY)
    if (legacyRaw) {
      const legacyItem = JSON.parse(legacyRaw)
      if (legacyItem && legacyItem.packageId) {
        const migrated: CartItem[] = [
          {
            ...legacyItem,
            cartItemId: legacyItem.cartItemId || `item_${Date.now()}`,
          },
        ]
        localStorage.setItem(CART_KEY, JSON.stringify(migrated))
        sessionStorage.removeItem(LEGACY_KEY)
        return migrated
      }
    }
  } catch {
    return []
  }
  return []
}

export function saveCartItems(items: CartItem[]): void {
  if (typeof window === 'undefined') return
  localStorage.setItem(CART_KEY, JSON.stringify(items))
  sessionStorage.removeItem(LEGACY_KEY)
  window.dispatchEvent(new Event('dietbox_cart_updated'))
}

export function addCartItem(item: Omit<CartItem, 'cartItemId'>): CartItem[] {
  const current = getCartItems()
  const newItem: CartItem = {
    ...item,
    cartItemId: `item_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
  }
  const updated = [...current, newItem]
  saveCartItems(updated)
  return updated
}

export function removeCartItem(cartItemId: string): CartItem[] {
  const updated = getCartItems().filter((i) => i.cartItemId !== cartItemId)
  saveCartItems(updated)
  return updated
}

export function clearCart(): void {
  if (typeof window === 'undefined') return
  localStorage.removeItem(CART_KEY)
  sessionStorage.removeItem(LEGACY_KEY)
  window.dispatchEvent(new Event('dietbox_cart_updated'))
}

export function getCartTotalCount(): number {
  return getCartItems().reduce((sum, item) => sum + Number(item.quantity || 1), 0)
}