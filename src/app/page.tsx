// src/app/page.tsx
import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import SiteHeader from '@/components/SiteHeader'
import HeroSlider from '@/components/HeroSlider'
import HomePlatesStrip from '@/components/HomePlatesStrip'
import PackageCarousel from '@/components/PackageCarousel'
import CalorieWizard from '@/components/CalorieWizard'
import PromoVideoSection from '@/components/PromoVideoSection'
import GoogleReviewsSection from '@/components/GoogleReviewsSection'
import BlogCarouselSection from '@/components/BlogCarouselSection'
import SiteFooter from '@/components/SiteFooter'
import {
  Utensils,
  CalendarCheck,
  Truck,
  ShieldCheck,
  CheckCircle2,
  ArrowRight,
} from 'lucide-react'
import PineappleIcon from '@/components/PineappleIcon'

export const dynamic = 'force-dynamic'

function findPkg(list: any[], keywords: string[]) {
  return list.find((p) => {
    const t = `${p.title || ''} ${p.slug || ''}`.toLocaleLowerCase('tr-TR')
    return keywords.some((k) => t.includes(k))
  })
}

export default async function HomePage() {
  const supabase = await createClient()

  const [pkgRes, menuRes, setRes, slideRes] = await Promise.all([
    supabase.from('packages').select('*').eq('is_active', true).order('sort_order'),
    supabase.from('navigation_menus').select('*').eq('is_active', true).order('sort_order'),
    supabase.from('system_settings').select('value').eq('key', 'general_settings').single(),
    supabase.from('sliders').select('*').eq('is_active', true).order('sort_order'),
  ])

  const packageList = pkgRes.data || []
  const menus = menuRes.data || []
  const generalSettings = setRes.data?.value || {}
  const slides = slideRes.data || []

  const zayiflamaPkg = findPkg(packageList, ['zayıflama', 'zayiflama']) || packageList[0]
  const detoksPkg = findPkg(packageList, ['21 günlük', '21-gunluk', 'detoks']) || packageList[1]
  const proteinPkg = findPkg(packageList, ['protein+', 'protein', 'sporcu']) || packageList[2]
  const ofisPkg = findPkg(packageList, ['ofis', 'salata', 'kahvaltı']) || packageList[3]

  const programCards = [
    {
      num: '01.',
      title: 'Dengeli Beslenme & Zayıflama',
      desc: 'Günlük ihtiyaçlarına uygun, porsiyon kontrollü ve dengeli öğünler.',
      href: zayiflamaPkg ? `/paketler/${zayiflamaPkg.slug}` : '/paketler',
      image:
        zayiflamaPkg?.cover_image ||
        'https://www.dietboxtr.com/wp-content/uploads/2020/07/dietbox-19.jpg',
    },
    {
      num: '02.',
      title: 'Hafifleme & Yenilenme',
      desc: 'Vücudunu yenileyecek hafif, arındırıcı ve doğal öğünler.',
      href: detoksPkg ? `/paketler/${detoksPkg.slug}` : '/paketler',
      image:
        detoksPkg?.cover_image ||
        'https://www.dietboxtr.com/wp-content/uploads/2020/07/dietbox-19.jpg',
    },
    {
      num: '03.',
      title: 'Yüksek Protein & Sporcu',
      desc: 'Aktif yaşamını destekleyen yüksek protein odaklı menüler.',
      href: proteinPkg ? `/paketler/${proteinPkg.slug}` : '/paketler',
      image:
        proteinPkg?.cover_image ||
        'https://www.dietboxtr.com/wp-content/uploads/2020/07/dietbox-19.jpg',
    },
    {
      num: '04.',
      title: 'Ofis & Pratik Öğün',
      desc: 'Yoğun günlerinde sağlıklı, taze ve pratik beslenme çözümleri.',
      href: ofisPkg ? `/paketler/${ofisPkg.slug}` : '/paketler',
      image:
        ofisPkg?.cover_image ||
        'https://www.dietboxtr.com/wp-content/uploads/2020/07/dietbox-19.jpg',
    },
  ]

  return (
    <div className="min-h-screen flex flex-col justify-between bg-[#f6f1e7]">
      {/* Üst Menü */}
      <SiteHeader menus={menus} generalSettings={generalSettings} />

      {/* %100 Tam Ekran Hero Slider */}
      <HeroSlider slides={slides} />

      {/* Hero'ya Bitişik Botanik Yeşil Güven Şeridi */}
      <section className="w-full bg-gradient-to-r from-[#21503e] via-[#28604a] to-[#1b4334] text-white border-t border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/12 text-[#6ee7b7] flex items-center justify-center shrink-0">
              <Utensils className="w-5 h-5" />
            </div>
            <div>
              <span className="text-sm sm:text-base font-black block leading-tight">
                {packageList.length} Özel Paket
              </span>
              <span className="text-[11px] text-emerald-100/80">Diyet &amp; Detoks</span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#eab130]/20 text-[#f5cb62] flex items-center justify-center shrink-0">
              <Truck className="w-5 h-5" />
            </div>
            <div>
              <span className="text-sm sm:text-base font-black block leading-tight">39 İlçe</span>
              <span className="text-[11px] text-emerald-100/80">Sabah 06:00-09:30 Kurye</span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/12 text-[#6ee7b7] flex items-center justify-center shrink-0">
              <CalendarCheck className="w-5 h-5" />
            </div>
            <div>
              <span className="text-sm sm:text-base font-black block leading-tight">
                %100 Esnek
              </span>
              <span className="text-[11px] text-emerald-100/80">Takvim &amp; Gün Dondurma</span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#eab130]/20 text-[#f5cb62] flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <span className="text-sm sm:text-base font-black block leading-tight">0 Katkı</span>
              <span className="text-[11px] text-emerald-100/80">Günlük Taze Üretim</span>
            </div>
          </div>
        </div>
      </section>

      {/* Kayan Yuvarlak Tabaklı "Paketlerimiz" Vitrini (Sıcak Krem) */}
      <HomePlatesStrip packages={packageList} />

      {/* İhtiyacına Uygun Beslenme Programını Keşfet (Botanik Yeşil + Krem Kartlar) */}
      <section className="relative w-full bg-gradient-to-br from-[#21503e] via-[#28604a] to-[#1b4334] py-14 sm:py-20 overflow-hidden">
        <svg
          aria-hidden="true"
          viewBox="0 0 240 240"
          className="pointer-events-none select-none absolute -top-6 -right-8 w-56 h-56 sm:w-72 sm:h-72 text-white/[0.08] blur-[1px]"
          fill="currentColor"
        >
          <path d="M225 18C170 28 132 62 118 110c46-12 86-45 107-92z" />
          <path d="M236 78c-44 6-79 31-97 68 39-5 75-28 97-68z" />
          <path d="M180 6c-34 26-52 62-48 102 32-24 51-60 48-102z" />
          <path d="M220 140c-30 10-55 32-68 62 28-8 54-30 68-62z" />
        </svg>

        <div className="relative max-w-6xl mx-auto px-4 sm:px-6 space-y-10 sm:space-y-12">
          <div className="text-center max-w-2xl mx-auto space-y-3">
            <div className="flex items-center justify-center gap-3 text-[11px] font-bold tracking-[0.22em] uppercase text-[#f5cb62]">
              <span className="hidden sm:block w-14 h-px bg-[#f5cb62]/40" />
              <span>DIET BOX &bull; BESLENME PROGRAMLARI</span>
              <span className="hidden sm:block w-14 h-px bg-[#f5cb62]/40" />
            </div>

            <h2 className="font-serif text-3xl sm:text-5xl font-bold text-white leading-[1.15] tracking-tight">
              İhtiyacına Uygun Beslenme
              <br className="hidden sm:block" /> Programını Keşfet.
            </h2>

            <p className="text-xs sm:text-sm text-emerald-100/85 font-medium max-w-xl mx-auto">
              Her gün taze hazırlanan, yaşam tarzına ve hedeflerine uygun beslenme çözümleri.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 sm:gap-7">
            {programCards.map((card) => (
              <Link
                key={card.num}
                href={card.href}
                className="group bg-[#faf7f2]/95 hover:bg-white rounded-[2rem] p-6 sm:p-7 border border-white/25 shadow-[0_18px_40px_rgba(0,0,0,0.18)] hover:shadow-[0_24px_50px_rgba(0,0,0,0.26)] transition duration-300 flex flex-col sm:flex-row items-center gap-6 sm:gap-7"
              >
                <div className="shrink-0 w-40 h-40 sm:w-44 sm:h-44 rounded-full p-2 bg-white shadow-[0_14px_30px_rgba(29,50,40,0.16)] ring-1 ring-[#e6dccb] group-hover:scale-105 transition duration-300">
                  <img
                    src={card.image}
                    alt={card.title}
                    className="w-full h-full rounded-full object-cover"
                  />
                </div>

                <div className="flex-1 text-center sm:text-left space-y-2.5">
                  <span className="text-xs font-extrabold tracking-wider text-[#51a885] block">
                    {card.num}
                  </span>
                  <h3 className="font-serif text-xl sm:text-2xl font-bold text-[#1d3228] leading-snug group-hover:text-[#2f7d5f] transition">
                    {card.title}
                  </h3>
                  <p className="text-xs sm:text-sm text-[#5c6f65] leading-relaxed">
                    {card.desc}
                  </p>
                  <div className="pt-2">
                    <span className="inline-flex items-center gap-2 bg-[#1d4536] group-hover:bg-[#51a885] text-white text-xs font-bold px-5 py-2.5 rounded-full shadow-sm transition">
                      Programı Keşfet
                      <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
                    </span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Sayfa Ana İçeriği (Sıcak Krem Zemin) */}
      <main className="max-w-7xl w-full mx-auto px-4 sm:px-6 pt-8">
        {/* 3'lü Lüks Paket Carousel */}
        <PackageCarousel packages={packageList} />

        {/* 4 Adımda DietBox Sistemi */}
        <section className="my-14 bg-gradient-to-br from-[#21503e] via-[#28604a] to-[#1b4334] text-white rounded-[2.25rem] p-8 sm:p-12 shadow-2xl relative overflow-hidden">
          <div className="max-w-2xl space-y-2 mb-10">
            <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-widest text-[#f5cb62]">
              <PineappleIcon className="w-4 h-4" />
              Zahmetsiz Sağlıklı Yaşam
            </span>
            <h2 className="text-2xl sm:text-4xl font-black">
              4 Adımda DietBox Sistemi Nasıl Çalışır?
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {[
              {
                step: '01',
                title: 'Paketinizi & Kalorinizi Seçin',
                desc: `${packageList.length} farklı diyet ve detoks programından hedefinize uygun olanı veya Kalori Sihirbazı önerimizi seçin.`,
              },
              {
                step: '02',
                title: 'Mahallenizi & Günü Belirleyin',
                desc: '1, 5, 10, 14, 20 veya 30 günlük periyodunuzu ve teslimat mahallenizi seçerek başlangıç gününüzü işaretleyin.',
              },
              {
                step: '03',
                title: 'Gece Taze Mutfak Üretimi',
                desc: 'Öğünleriniz diyetisyen kontrolünde, 1. sınıf malzemelerle gece taze olarak hazırlanıp mühürlenir.',
              },
              {
                step: '04',
                title: 'Her Sabah Kapınıza Teslim',
                desc: 'Sabah 06:00 - 09:30 arasında soğuk zincir araçlarımızla ev veya ofis adresinize teslim edilir.',
              },
            ].map((item, i) => (
              <div
                key={i}
                className="bg-white/10 hover:bg-white/15 border border-white/15 rounded-3xl p-6 space-y-3 transition"
              >
                <span className="inline-block bg-[#eab130] text-slate-950 font-black text-sm px-3 py-1 rounded-xl">
                  ADIM {item.step}
                </span>
                <h3 className="text-lg font-extrabold text-white">{item.title}</h3>
                <p className="text-xs text-emerald-50/85 leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>

          <div className="mt-8 pt-6 border-t border-white/15 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-2 text-xs text-emerald-100">
              <CheckCircle2 className="w-4 h-4 text-[#f5cb62]" />
              <span>
                Cumartesi günleri hem Cumartesi hem Pazar paketleriniz (farklı menülerle) birlikte teslim edilir.
              </span>
            </div>
            <Link
              href="/fiyatlarimiz"
              className="inline-flex items-center gap-2 bg-[#faf7f2] hover:bg-white text-[#1d3228] text-xs font-extrabold px-5 py-3 rounded-xl shadow-sm transition"
            >
              Tüm Paket Fiyatlarını Karşılaştır
              <ArrowRight className="w-4 h-4 text-[#21503e]" />
            </Link>
          </div>
        </section>

        {/* Rakamlarla DietBox (Dairesel Vurgu Bandı) */}
        <section className="my-12 bg-[#efe6d6] border border-[#e2d6c1] rounded-[2.25rem] p-8 sm:p-10">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-8 text-center">
            {[
              { value: '15.000+', label: 'MUTLU MÜŞTERİ' },
              { value: '120.000+', label: 'HAZIRLANAN PAKET' },
              { value: '10+', label: 'YILLIK TECRÜBE' },
            ].map((stat, idx) => (
              <div key={idx} className="flex flex-col items-center gap-3">
                <div className="w-32 h-32 sm:w-36 sm:h-36 rounded-full bg-gradient-to-br from-[#21503e] to-[#1b4334] text-white flex items-center justify-center shadow-lg ring-4 ring-[#faf7f2]">
                  <span className="text-2xl sm:text-3xl font-black text-[#f5cb62]">
                    {stat.value}
                  </span>
                </div>
                <span className="text-xs font-extrabold tracking-[0.18em] text-[#1d3228]">
                  {stat.label}
                </span>
              </div>
            ))}
          </div>
        </section>

        {/* İnteraktif VKİ / Kalori Sihirbazı */}
        <CalorieWizard packages={packageList} />
      </main>

      {/* 1. DietBox Tanıtım Videosu (Kalori Sihirbazı'nın Hemen Altında) */}
      <PromoVideoSection />

      {/* 2. Google Müşteri Yorumları (Videonun Altında) */}
      <GoogleReviewsSection generalSettings={generalSettings} />

      {/* 3. Sağlıklı Yaşam Rehberi / Blog (En Altta) */}
      <BlogCarouselSection />

      {/* 4. Tedarikçiler, Bülten & Footer */}
      <SiteFooter generalSettings={generalSettings} />
    </div>
  )
}