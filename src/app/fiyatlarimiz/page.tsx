// src/app/fiyatlarimiz/page.tsx
import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import SiteHeader from '@/components/SiteHeader'
import SiteFooter from '@/components/SiteFooter'
import { formatTRY } from '@/lib/pricing-engine'
import { ArrowRight, CheckCircle2 } from 'lucide-react'
import PineappleIcon from '@/components/PineappleIcon'

export const dynamic = 'force-dynamic'

function getDisplayTiers(pkg: any) {
  const rawTiers = Array.isArray(pkg.custom_duration_prices) ? pkg.custom_duration_prices : []
  const titleLower = String(pkg.title || '').toLocaleLowerCase('tr-TR')
  const categoryLower = String(pkg.category || '').toLocaleLowerCase('tr-TR')
  const slugLower = String(pkg.slug || '').toLowerCase()

  const isOffice =
    titleLower.includes('ofis') ||
    titleLower.includes('office') ||
    categoryLower.includes('ofis') ||
    slugLower.includes('ofis') ||
    slugLower.includes('office')

  const isJuice =
    (titleLower.includes('juice') ||
      titleLower.includes('sıvı detoks') ||
      titleLower.includes('sivi detoks') ||
      slugLower.includes('juice') ||
      slugLower.includes('sivi-detoks')) &&
    !titleLower.includes('21') &&
    !slugLower.includes('21')

  if (isJuice) {
    const under3 = rawTiers
      .filter((t: any) => Number(t.days) >= 1 && Number(t.days) <= 3)
      .sort((a: any, b: any) => Number(a.days) - Number(b.days))

    if (under3.length <= 1) {
      const baseDaily =
        under3.length === 1 && Number(under3[0].total_price) > 0
          ? Math.round(Number(under3[0].total_price) / Math.max(1, Number(under3[0].days)))
          : Number(pkg.daily_base_price || 0)
      return {
        isOffice,
        tiers: [1, 2, 3].map((d) => ({
          days: d,
          label: `${d} Günlük Paket`,
          total_price: baseDaily * d,
          daily_display: baseDaily,
        })),
      }
    }

    return { isOffice, tiers: under3 }
  }

  if (isOffice) {
    const byDays = new Map<number, any>()
    rawTiers.forEach((tier: any) => {
      const d = Number(tier.days)
      const existing = byDays.get(d)
      if (!existing || Number(tier.total_price) < Number(existing.total_price)) {
        byDays.set(d, {
          ...tier,
          days: d,
          label: `${d} Günlük (Tek Ana Öğün / Baz Fiyat)`,
        })
      }
    })
    return {
      isOffice: true,
      tiers: Array.from(byDays.values()).sort((a, b) => a.days - b.days),
    }
  }

  return { isOffice: false, tiers: rawTiers }
}

export default async function PricingTablePage() {
  const supabase = await createClient()

  const [pkgRes, menuRes, setRes] = await Promise.all([
    supabase.from('packages').select('*').eq('is_active', true).order('sort_order'),
    supabase.from('navigation_menus').select('*').eq('is_active', true).order('sort_order'),
    supabase.from('system_settings').select('value').eq('key', 'general_settings').single(),
  ])

  const packages = pkgRes.data || []
  const generalSettings = setRes.data?.value || {}

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col justify-between">
      <SiteHeader menus={menuRes.data || []} generalSettings={generalSettings} />

      <main className="max-w-6xl w-full mx-auto px-4 sm:px-6 py-10 space-y-8">
        <div className="bg-gradient-to-r from-emerald-950 to-slate-900 text-white rounded-3xl p-8 sm:p-10 space-y-3 shadow-lg">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold bg-emerald-500/20 text-emerald-300 px-3 py-1 rounded-full">
            <PineappleIcon className="w-3.5 h-3.5" />
            Şeffaf &amp; Kademeli Fiyat Tablosu
          </span>
          <h1 className="text-2xl sm:text-4xl font-black">
            Diyet ve Detoks Paket Fiyatlarımız
          </h1>
          <p className="text-xs sm:text-sm text-emerald-100/80 max-w-2xl">
            Paket gün sayınız arttıkça günlük birim maliyetiniz düşer. Tüm fiyatlarımıza KDV ve standart teslimat bölgelerimiz için sabah kurye hizmeti dahildir.
          </p>
        </div>

        {/* Paketlerin Gün Sayısına Göre Karşılaştırma Listesi */}
        <div className="space-y-5">
          {packages.map((pkg) => {
            const { isOffice, tiers } = getDisplayTiers(pkg)

            return (
              <div
                key={pkg.id}
                className="bg-white rounded-2xl border border-slate-200 shadow-xs hover:shadow-md transition overflow-hidden"
              >
                {/* Koyu Yeşil Paket Başlık Bandı */}
                <div className="bg-gradient-to-r from-[#132c22] to-[#1d4234] text-white p-5 sm:px-6 flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-4">
                    <img
                      src={
                        pkg.cover_image ||
                        'https://www.dietboxtr.com/wp-content/uploads/2020/07/dietbox-19.jpg'
                      }
                      alt={pkg.title}
                      className="w-16 h-16 rounded-2xl object-cover border-2 border-white/20 shrink-0 shadow-sm"
                    />
                    <div>
                      <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#eab130] bg-[#eab130]/15 border border-[#eab130]/30 px-2.5 py-0.5 rounded">
                        {pkg.category}
                      </span>
                      <h2 className="text-lg font-extrabold text-white mt-1">
                        {pkg.title}
                      </h2>
                      <p className="text-xs text-emerald-100/75">
                        {pkg.meal_count_text} • {pkg.calories_range}
                      </p>
                    </div>
                  </div>

                  <Link
                    href={`/paketler/${pkg.slug}`}
                    className="bg-[#51a885] hover:bg-[#3f8d6d] text-white text-xs font-extrabold px-5 py-3 rounded-xl flex items-center gap-2 shadow-sm transition"
                  >
                    Paketi Seç &amp; Mahalle Hesapla
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                </div>

                {/* Periyot Kartları (Mevcut açık renk korunur) */}
                <div className="p-5 sm:p-6 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
                    {tiers.map((tier: any, idx: number) => {
                      const daily =
                        tier.daily_display ||
                        Math.round(Number(tier.total_price) / Math.max(1, Number(tier.days)))

                      return (
                        <Link
                          key={idx}
                          href={`/paketler/${pkg.slug}`}
                          className="p-3.5 rounded-xl bg-slate-50 hover:bg-emerald-50/70 border border-slate-200 hover:border-emerald-400 transition flex flex-col justify-between"
                        >
                          <div>
                            <span className="text-xs font-extrabold text-slate-800 block">
                              {tier.label || `${tier.days} Günlük Paket`}
                            </span>
                            <span className="text-[11px] text-emerald-700 font-semibold block mt-0.5">
                              Günlük: {formatTRY(daily)}
                            </span>
                          </div>
                          <div className="pt-2 mt-2 border-t border-slate-200/70 flex items-baseline justify-between">
                            <span className="text-[10px] text-slate-400 font-semibold">Toplam:</span>
                            <span className="text-base font-black text-slate-900">
                              {formatTRY(tier.total_price)}
                            </span>
                          </div>
                        </Link>
                      )
                    })}
                  </div>

                  {isOffice && (
                    <p className="text-[11px] text-slate-500 bg-slate-50 border border-slate-200/80 rounded-xl px-3.5 py-2">
                      <strong className="text-slate-700">Öğün Seçenekleri:</strong> Tek Ana Öğün, 1 Ana + 1 Ara ve 1 Ana + 2 Ara (Et Sever / Vejetaryen) seçeneklerini paket detay sayfasında özelleştirebilirsiniz.
                    </p>
                  )}
                </div>
              </div>
            )
          })}
        </div>

        <div className="bg-white rounded-2xl p-6 border border-slate-200 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-600">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            <span>
              Tuzla, Beykoz, Çekmeköy ve Büyükçekmece gibi uzak mesafe ilçelerde mahalle bazlı lojistik farkı paket sayfasında otomatik hesaplanır.
            </span>
          </div>
          <Link href="/iletisim" className="text-emerald-700 font-extrabold hover:underline">
            Kurumsal &amp; Toplu Sipariş Teklifi Al &rarr;
          </Link>
        </div>
      </main>

      <SiteFooter generalSettings={generalSettings} />
    </div>
  )
}