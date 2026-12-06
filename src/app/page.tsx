// src/app/page.tsx
import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import SiteHeader from '@/components/SiteHeader'
import HeroSlider from '@/components/HeroSlider'
import HomePlatesStrip from '@/components/HomePlatesStrip'
import PackageCarousel from '@/components/PackageCarousel'
import CalorieWizard from '@/components/CalorieWizard'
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

  const goalBlocks = [
    {
      title: 'Dengeli Beslen & Zayıfla',
      desc: 'Kalorisi hesaplanmış, aç kalmadan sürdürülebilir kilo kontrolü sağlayan 3 ana + 2 ara öğün programlarımızla tanışın.',
      href: zayiflamaPkg ? `/paketler/${zayiflamaPkg.slug}` : '/paketler',
      image:
        zayiflamaPkg?.cover_image ||
        'https://www.dietboxtr.com/wp-content/uploads/2020/07/dietbox-19.jpg',
      bgClass: 'bg-[#2f7d5f] text-white',
      descClass: 'text-emerald-50/90',
      btnClass: 'bg-[#f6f1e7] text-[#153529] hover:bg-white',
    },
    {
      title: 'Hızlı Arınma & Detoks',
      desc: 'Ödem atmak, sindirimi rahatlatmak ve yenilenmek için 21 günlük programlar, katı & sıvı detokslar ve taze juice setleri.',
      href: detoksPkg ? `/paketler/${detoksPkg.slug}` : '/paketler',
      image:
        detoksPkg?.cover_image ||
        'https://www.dietboxtr.com/wp-content/uploads/2020/07/dietbox-19.jpg',
      bgClass: 'bg-[#d9604c] text-white',
      descClass: 'text-orange-50/90',
      btnClass: 'bg-[#f6f1e7] text-[#7c2317] hover:bg-white',
    },
    {
      title: 'Yüksek Protein & Sporcu',
      desc: 'Aktif yaşamı ve antrenman performansını destekleyen yüksek proteinli, kompleks karbonhidrat ve lif dengeli menüler.',
      href: proteinPkg ? `/paketler/${proteinPkg.slug}` : '/paketler',
      image:
        proteinPkg?.cover_image ||
        'https://www.dietboxtr.com/wp-content/uploads/2020/07/dietbox-19.jpg',
      bgClass: 'bg-[#143328] text-white',
      descClass: 'text-emerald-100/85',
      btnClass: 'bg-[#eab130] text-slate-950 hover:bg-[#f5cb62]',
    },
    {
      title: 'Ofis & Pratik Tek Öğün',
      desc: 'Yoğun iş günlerinde dışarıdan sağlıksız sipariş yerine diyetisyen kontrolünde hazırlanmış pratik ofis ve tek öğün paketleri.',
      href: ofisPkg ? `/paketler/${ofisPkg.slug}` : '/paketler',
      image:
        ofisPkg?.cover_image ||
        'https://www.dietboxtr.com/wp-content/uploads/2020/07/dietbox-19.jpg',
      bgClass: 'bg-[#efe6d5] text-[#153529]',
      descClass: 'text-[#3f574d]',
      btnClass: 'bg-[#153529] text-white hover:bg-[#2f7d5f]',
    },
  ]

  return (
    <div className="min-h-screen flex flex-col justify-between bg-[#fafaf8]">
      {/* Üst Menü */}
      <SiteHeader menus={menus} generalSettings={generalSettings} />

      {/* %100 Tam Ekran Hero Slider */}
      <HeroSlider slides={slides} />

      {/* Hero'ya Bitişik Koyu Zümrüt Güven Şeridi (Boşluğu Kaldırır) */}
      <section className="w-full bg-[#0d1f18] text-white border-t border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#51a885]/20 text-[#6ee7b7] flex items-center justify-center shrink-0">
              <Utensils className="w-5 h-5" />
            </div>
            <div>
              <span className="text-sm sm:text-base font-black block leading-tight">
                {packageList.length} Özel Paket
              </span>
              <span className="text-[11px] text-emerald-100/70">Diyet &amp; Detoks</span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#eab130]/20 text-[#f5cb62] flex items-center justify-center shrink-0">
              <Truck className="w-5 h-5" />
            </div>
            <div>
              <span className="text-sm sm:text-base font-black block leading-tight">39 İlçe</span>
              <span className="text-[11px] text-emerald-100/70">Sabah 06:00-09:30 Kurye</span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#51a885]/20 text-[#6ee7b7] flex items-center justify-center shrink-0">
              <CalendarCheck className="w-5 h-5" />
            </div>
            <div>
              <span className="text-sm sm:text-base font-black block leading-tight">
                %100 Esnek
              </span>
              <span className="text-[11px] text-emerald-100/70">Takvim &amp; Gün Dondurma</span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#eab130]/20 text-[#f5cb62] flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <span className="text-sm sm:text-base font-black block leading-tight">0 Katkı</span>
              <span className="text-[11px] text-emerald-100/70">Günlük Taze Üretim</span>
            </div>
          </div>
        </div>
      </section>

      {/* Kayan Yuvarlak Tabaklı "Yemeklerimiz" Vitrini */}
      <HomePlatesStrip packages={packageList} />

      {/* Renkli 2x2 Hedef Paket Vitrin Blokları */}
      <section className="w-full">
        <div className="bg-[#182924] text-white py-5 px-4 text-center">
          <h2 className="text-lg sm:text-2xl font-black tracking-tight">
            Paketini Seç, Hemen Başlayalım
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2">
          {goalBlocks.map((block, idx) => (
            <div
              key={idx}
              className={`${block.bgClass} p-8 sm:p-12 lg:p-14 flex flex-col sm:flex-row items-center justify-between gap-7 overflow-hidden group`}
            >
              <div className="space-y-4 max-w-sm text-center sm:text-left">
                <h3 className="text-2xl sm:text-3xl font-black leading-tight">{block.title}</h3>
                <p className={`text-xs sm:text-sm leading-relaxed ${block.descClass}`}>
                  {block.desc}
                </p>
                <div className="pt-1">
                  <Link
                    href={block.href}
                    className={`inline-flex items-center gap-2 font-extrabold text-xs sm:text-sm px-6 py-3 rounded-full shadow-md transition ${block.btnClass}`}
                  >
                    Paketi İncele
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                </div>
              </div>

              <Link
                href={block.href}
                className="shrink-0 w-44 h-44 sm:w-52 sm:h-52 lg:w-56 lg:h-56 rounded-full p-2.5 bg-white shadow-[0_20px_50px_rgba(0,0,0,0.22)] group-hover:scale-105 transition duration-300"
              >
                <img
                  src={block.image}
                  alt={block.title}
                  className="w-full h-full rounded-full object-cover"
                />
              </Link>
            </div>
          ))}
        </div>
      </section>

      {/* Sayfa Ana İçeriği */}
      <main className="max-w-7xl w-full mx-auto px-4 sm:px-6 pt-6">
        {/* 3'lü Lüks Paket Carousel */}
        <PackageCarousel packages={packageList} />

        {/* 4 Adımda DietBox Sistemi */}
        <section className="my-14 bg-gradient-to-br from-[#0d1f18] via-[#132c22] to-[#0d1f18] text-white rounded-[2.25rem] p-8 sm:p-12 shadow-2xl relative overflow-hidden">
          <div className="max-w-2xl space-y-2 mb-10">
            <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-widest text-[#eab130]">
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
                className="bg-white/5 hover:bg-white/10 border border-white/10 rounded-3xl p-6 space-y-3 transition"
              >
                <span className="inline-block bg-[#eab130] text-slate-950 font-black text-sm px-3 py-1 rounded-xl">
                  ADIM {item.step}
                </span>
                <h3 className="text-lg font-extrabold text-white">{item.title}</h3>
                <p className="text-xs text-slate-300 leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>

          <div className="mt-8 pt-6 border-t border-white/10 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-2 text-xs text-emerald-200">
              <CheckCircle2 className="w-4 h-4 text-[#eab130]" />
              <span>
                Cumartesi günleri hem Cumartesi hem Pazar paketleriniz (farklı menülerle) birlikte teslim edilir.
              </span>
            </div>
            <Link
              href="/fiyatlarimiz"
              className="inline-flex items-center gap-2 bg-[#51a885] hover:bg-[#3b8265] text-white text-xs font-extrabold px-5 py-3 rounded-xl transition"
            >
              Tüm Paket Fiyatlarını Karşılaştır
              <ArrowRight className="w-4 h-4 text-[#eab130]" />
            </Link>
          </div>
        </section>

        {/* Rakamlarla DietBox (Dairesel Vurgu Bandı) */}
        <section className="my-12 bg-[#f6f1e7] border border-[#e6dccb] rounded-[2.25rem] p-8 sm:p-10">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-8 text-center">
            {[
              { value: '15.000+', label: 'MUTLU MÜŞTERİ' },
              { value: '120.000+', label: 'HAZIRLANAN PAKET' },
              { value: '10+', label: 'YILLIK TECRÜBE' },
            ].map((stat, idx) => (
              <div key={idx} className="flex flex-col items-center gap-3">
                <div className="w-32 h-32 sm:w-36 sm:h-36 rounded-full bg-[#153529] text-white flex items-center justify-center shadow-lg ring-4 ring-white">
                  <span className="text-2xl sm:text-3xl font-black text-[#f5cb62]">
                    {stat.value}
                  </span>
                </div>
                <span className="text-xs font-extrabold tracking-[0.18em] text-[#153529]">
                  {stat.label}
                </span>
              </div>
            ))}
          </div>
        </section>

        {/* İnteraktif VKİ / Kalori Sihirbazı */}
        <CalorieWizard packages={packageList} />
      </main>

      {/* Blog Carousel (Masaüstü 3'lü, Tablet 2'li, Mobil 1'li) */}
      <BlogCarouselSection />

      {/* Footer & Yüzen Butonlar */}
      <SiteFooter generalSettings={generalSettings} />
    </div>
  )
}