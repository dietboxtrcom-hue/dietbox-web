// src/components/SiteFooter.tsx
'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import GoogleReviewsSection from '@/components/GoogleReviewsSection'
import PromoVideoSection from '@/components/PromoVideoSection'
import SupplierMarquee from '@/components/SupplierMarquee'
import FloatingSocialBar, {
  getActiveSocialLinks,
  SocialPlatformIcon,
} from '@/components/SocialLinksBar'
import {
  Mail,
  Phone,
  MapPin,
  ArrowUp,
  MessageCircle,
  ShieldCheck,
  ChevronRight,
  Send,
} from 'lucide-react'

export default function SiteFooter({ generalSettings }: { generalSettings?: any }) {
  const [newsletterEmail, setNewsletterEmail] = useState('')
  const [subscribing, setSubscribing] = useState(false)
  const [subscribed, setSubscribed] = useState(false)
  const [showScrollTop, setShowScrollTop] = useState(false)

  useEffect(() => {
    const onScroll = () => setShowScrollTop(window.scrollY > 300)
    window.addEventListener('scroll', onScroll)
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  const pathname = usePathname()
  const socialLinks = getActiveSocialLinks(generalSettings)
  const phoneRaw = generalSettings?.phone || '0 216 367 24 13'
  const phoneDial = phoneRaw.replace(/\s+/g, '')
  const whatsappRaw = (generalSettings?.whatsapp || '905421482021').replace(/\D/g, '')
  const whatsappMsg = encodeURIComponent(
    generalSettings?.whatsapp_message ||
      'Merhaba DietBox, diyet paketleriniz hakkında bilgi almak istiyorum.'
  )

  const showGoogleReviews =
    pathname === '/' ||
    pathname?.startsWith('/kurumsal/hakkimizda') ||
    pathname === '/paketler' ||
    pathname === '/iletisim'

  const handleNewsletterSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newsletterEmail.trim()) return
    setSubscribing(true)
    try {
      const res = await fetch('/api/newsletter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: newsletterEmail.trim() }),
      })
      if (res.ok) {
        setSubscribed(true)
        setNewsletterEmail('')
      } else {
        const data = await res.json()
        alert(data.error || 'Kayıt sırasında bir hata oluştu.')
      }
    } catch {
      alert('Sunucu bağlantı hatası.')
    } finally {
      setSubscribing(false)
    }
  }

  return (
    <div className="mt-20">
      {/* 0. GOOGLE MÜŞTERİ YORUMLARI */}
      {showGoogleReviews && <GoogleReviewsSection generalSettings={generalSettings} />}

      {/* 0.5 DIETBOX TANITIM VİDEOSU */}
      {pathname === '/' && <PromoVideoSection />}

      {/* 1. GERÇEK LOGOLU KAYAN TEDARİKÇİLERİMİZ BANDI */}
      {pathname !== '/tedarikcilerimiz' && <SupplierMarquee />}

      {/* 2. HABER BÜLTENİ ABONELİK ŞERİDİ */}
      <section className="bg-gradient-to-r from-[#51a885] to-[#3b8265] text-white py-10 px-4">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-center justify-between gap-6">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-white/15 backdrop-blur-md border border-white/25 flex items-center justify-center text-[#eab130] shrink-0">
              <Mail className="w-7 h-7" />
            </div>
            <div>
              <h4 className="font-black text-white text-lg sm:text-xl">
                Haber Bültenimize Abone Olun
              </h4>
              <p className="text-xs sm:text-sm text-white/85">
                Etkinlikler, yeni detoks kampları ve indirim fırsatlarından ilk siz haberdar olun.
              </p>
            </div>
          </div>

          {subscribed ? (
            <div className="bg-white text-[#0d1f18] px-6 py-3.5 rounded-2xl text-xs font-black shadow-lg">
              ✓ Bültenimize başarıyla kayıt oldunuz!
            </div>
          ) : (
            <form onSubmit={handleNewsletterSubmit} className="flex w-full md:w-auto gap-2.5">
              <input
                type="email"
                required
                placeholder="E-posta Adresiniz..."
                value={newsletterEmail}
                onChange={(e) => setNewsletterEmail(e.target.value)}
                className="flex-1 md:w-80 bg-white text-slate-900 rounded-2xl px-4 py-3.5 text-xs font-semibold focus:outline-none shadow-inner"
              />
              <button
                type="submit"
                disabled={subscribing}
                className="bg-[#eab130] hover:bg-[#d49b1a] disabled:opacity-60 text-slate-950 font-black text-xs px-6 py-3.5 rounded-2xl transition cursor-pointer flex items-center gap-2 shrink-0 shadow-lg"
              >
                <Send className="w-4 h-4" />
                {subscribing ? 'KAYDEDİLİYOR...' : 'ABONE OL!'}
              </button>
            </form>
          )}
        </div>
      </section>

      {/* 3. KOYU ZÜMRÜT KURUMSAL FOOTER */}
      <footer className="bg-[#0d1f18] text-slate-300 pt-16 pb-10 px-4 border-t border-white/10">
        <div className="max-w-7xl mx-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-8 pb-12 border-b border-white/10">
          {/* Sütun 1: Logo & Firma Bilgileri */}
          <div className="lg:col-span-3 space-y-4">
            <div className="bg-white inline-block p-3 rounded-2xl shadow-md">
              <img
                src="/images/logo/diet-box-logo.png"
                alt="DietBox Logo"
                className="h-11 w-auto object-contain"
              />
            </div>
            <p className="text-xs text-slate-300/80 leading-relaxed">
              {generalSettings?.footer_about ||
                'Diet Box taze ve besleyici gıda sağlayan, güvenilir kapıda teslimat hizmeti veren kendini sağlıklı beslenme konusunda geliştirmiş bir firmadır.'}
            </p>
            <div className="space-y-2 text-xs text-slate-300 pt-1">
              <p className="flex items-start gap-2">
                <MapPin className="w-4 h-4 text-[#eab130] shrink-0 mt-0.5" />
                <span>
                  {generalSettings?.address ||
                    'Aydınevler Mah. Kırçiçeği Cd. 34854 Maltepe / İstanbul'}
                </span>
              </p>
              <p className="flex items-center gap-2">
                <Phone className="w-4 h-4 text-[#51a885] shrink-0" />
                <a href={`tel:${phoneDial}`} className="font-bold text-white hover:text-[#eab130]">
                  {phoneRaw}
                </a>
              </p>
            </div>
          </div>

          {/* Sütun 2: Kurumsal */}
          <div className="lg:col-span-2 space-y-4">
            <h4 className="text-white font-black text-sm uppercase tracking-wider border-l-4 border-[#eab130] pl-3">
              KURUMSAL
            </h4>
            <ul className="space-y-2.5 text-xs divide-y divide-white/10">
              <li className="pt-2.5 first:pt-0">
                <Link href="/kurumsal/hakkimizda" className="hover:text-[#eab130] flex items-center gap-1.5 transition">
                  <ChevronRight className="w-3.5 h-3.5 text-[#51a885]" /> Hakkımızda
                </Link>
              </li>
              <li className="pt-2.5">
                <Link href="/kurumsal/misyon-vizyon" className="hover:text-[#eab130] flex items-center gap-1.5 transition">
                  <ChevronRight className="w-3.5 h-3.5 text-[#51a885]" /> Misyon &amp; Vizyon
                </Link>
              </li>
              <li className="pt-2.5">
                <Link href="/tedarikcilerimiz" className="hover:text-[#eab130] flex items-center gap-1.5 transition">
                  <ChevronRight className="w-3.5 h-3.5 text-[#51a885]" /> Tedarikçilerimiz
                </Link>
              </li>
              <li className="pt-2.5">
                <Link href="/kurumsal/teslimat-bilgisi" className="hover:text-[#eab130] flex items-center gap-1.5 transition">
                  <ChevronRight className="w-3.5 h-3.5 text-[#51a885]" /> Teslimat Bilgisi
                </Link>
              </li>
              <li className="pt-2.5">
                <Link href="/sikca-sorulan-sorular" className="hover:text-[#eab130] flex items-center gap-1.5 transition">
                  <ChevronRight className="w-3.5 h-3.5 text-[#51a885]" /> Sıkça Sorulan Sorular
                </Link>
              </li>
              <li className="pt-2.5">
                <Link href="/iletisim" className="hover:text-[#eab130] flex items-center gap-1.5 transition">
                  <ChevronRight className="w-3.5 h-3.5 text-[#51a885]" /> İletişim
                </Link>
              </li>
            </ul>
          </div>

          {/* Sütun 3: Yasal & Sözleşmeler */}
          <div className="lg:col-span-3 space-y-4">
            <h4 className="text-white font-black text-sm uppercase tracking-wider border-l-4 border-[#51a885] pl-3">
              YASAL &amp; SÖZLEŞMELER
            </h4>
            <ul className="space-y-2.5 text-xs divide-y divide-white/10">
              <li className="pt-2.5 first:pt-0">
                <Link
                  href="/kurumsal/mesafeli-satis-sozlesmesi"
                  className="hover:text-[#eab130] flex items-center gap-1.5 transition"
                >
                  <ChevronRight className="w-3.5 h-3.5 text-[#51a885]" /> Mesafeli Satış Sözleşmesi
                </Link>
              </li>
              <li className="pt-2.5">
                <Link
                  href="/kurumsal/kvkk"
                  className="hover:text-[#eab130] flex items-center gap-1.5 transition"
                >
                  <ChevronRight className="w-3.5 h-3.5 text-[#51a885]" /> KVKK Aydınlatma Metni
                </Link>
              </li>
              <li className="pt-2.5">
                <Link
                  href="/kurumsal/cerez-politikasi"
                  className="hover:text-[#eab130] flex items-center gap-1.5 transition"
                >
                  <ChevronRight className="w-3.5 h-3.5 text-[#51a885]" /> Çerez (Cookie) Politikası
                </Link>
              </li>
              <li className="pt-2.5">
                <Link
                  href="/kurumsal/iptal-ve-iade-kosullari"
                  className="hover:text-[#eab130] flex items-center gap-1.5 transition"
                >
                  <ChevronRight className="w-3.5 h-3.5 text-[#51a885]" /> İptal, İade &amp; Gün Dondurma
                </Link>
              </li>
              <li className="pt-2.5">
                <Link
                  href="/hesabim"
                  className="hover:text-[#eab130] flex items-center gap-1.5 transition"
                >
                  <ChevronRight className="w-3.5 h-3.5 text-[#51a885]" /> Paket Takibi &amp; Hesabım
                </Link>
              </li>
            </ul>
          </div>

          {/* Sütun 4: Popüler Paketler */}
          <div className="lg:col-span-2 space-y-4">
            <h4 className="text-white font-black text-sm uppercase tracking-wider border-l-4 border-[#eab130] pl-3">
              PAKETLERİMİZ
            </h4>
            <ul className="space-y-2.5 text-xs divide-y divide-white/10">
              <li className="pt-2.5 first:pt-0">
                <Link
                  href="/paketler/zayiflama-ve-dengeli-beslenme-paketi"
                  className="hover:text-[#eab130] flex items-center gap-1.5 transition"
                >
                  <ChevronRight className="w-3.5 h-3.5 text-[#51a885]" /> Zayıflama &amp; Dengeli
                </Link>
              </li>
              <li className="pt-2.5">
                <Link
                  href="/paketler/intermittent-fasting-aralikli-oruc"
                  className="hover:text-[#eab130] flex items-center gap-1.5 transition"
                >
                  <ChevronRight className="w-3.5 h-3.5 text-[#51a885]" /> Intermittent Fasting
                </Link>
              </li>
              <li className="pt-2.5">
                <Link
                  href="/paketler/21-gunluk-diyet-detoks-paketi"
                  className="hover:text-[#eab130] flex items-center gap-1.5 transition"
                >
                  <ChevronRight className="w-3.5 h-3.5 text-[#51a885]" /> 21 Günlük Detoks
                </Link>
              </li>
              <li className="pt-2.5">
                <Link
                  href="/paketler/sporcu-beslenme-paketi"
                  className="hover:text-[#eab130] flex items-center gap-1.5 transition"
                >
                  <ChevronRight className="w-3.5 h-3.5 text-[#51a885]" /> Sporcu Beslenme
                </Link>
              </li>
              <li className="pt-2.5">
                <Link
                  href="/fiyatlarimiz"
                  className="text-[#eab130] font-extrabold flex items-center gap-1.5"
                >
                  <ChevronRight className="w-3.5 h-3.5 text-[#eab130]" /> Şeffaf Fiyat Tablosu
                </Link>
              </li>
            </ul>
          </div>

          {/* Sütun 5: Dinamik Sosyal Medya & Güvenli Ödeme */}
          <div className="lg:col-span-2 space-y-5">
            <div>
              <h4 className="text-white font-black text-sm uppercase tracking-wider mb-3">
                SOSYAL MEDYA
              </h4>
              <div className="flex flex-wrap items-center gap-2.5">
                {socialLinks.map((item) => (
                  <a
                    key={item.id}
                    href={item.url}
                    target="_blank"
                    rel="noreferrer"
                    title={item.label}
                    className="w-10 h-10 rounded-xl bg-white/10 hover:bg-[#51a885] text-white flex items-center justify-center transition"
                  >
                    <SocialPlatformIcon platform={item.platform} />
                  </a>
                ))}
              </div>
            </div>

            <div className="space-y-2.5 pt-2">
              <h4 className="text-white font-black text-sm uppercase tracking-wider">
                GÜVENLİ ÖDEME
              </h4>
              <div className="flex flex-wrap items-center gap-2">
                <span className="bg-white/10 border border-white/15 px-3 py-1.5 rounded-lg text-xs font-black text-blue-300">
                  VISA
                </span>
                <span className="bg-white/10 border border-white/15 px-3 py-1.5 rounded-lg text-xs font-black text-[#eab130]">
                  MasterCard
                </span>
                <span className="bg-white/10 border border-white/15 px-3 py-1.5 rounded-lg text-xs font-black text-sky-300">
                  TROY
                </span>
              </div>
              <div className="inline-flex items-center gap-1.5 text-xs text-[#51a885] font-bold pt-1">
                <ShieldCheck className="w-4 h-4 text-[#eab130]" />
                256Bit SSL &amp; 3D Secure
              </div>
            </div>
          </div>
        </div>

        {/* 3.1 FOOTER BİLGİ & PARILDAYAN ELA TEKNOLOJİ İMZASI */}
        <div className="max-w-7xl mx-auto pt-6 flex flex-col md:flex-row items-center justify-between gap-4 text-xs text-slate-400">
          <div className="space-y-1 text-center md:text-left">
            <p className="text-slate-300 font-semibold">
              Mesa Tüketim Maddeleri Gıda İnşaat Enerji San. ve Ticaret Ltd. Şti.
            </p>
            <p>{generalSettings?.footer_copyright || 'Diet Box. © 2026. Her Hakkı Saklıdır.'}</p>
          </div>

          {/* İNTERAKTİF ELA TEKNOLOJİ WEB IMZASI */}
          <div className="flex justify-center md:justify-end">
            <a
              href="https://www.eladesign.org"
              target="_blank"
              rel="noreferrer"
              className="group relative inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-white/5 bg-white/[0.02] hover:bg-white/[0.05] hover:border-white/15 transition-all duration-500 overflow-visible cursor-pointer shadow-sm select-none"
            >
              {/* Baloncuk/Parçacıkların yukarı uçuşma animasyonu için CSS Stili */}
              <style>{`
                @keyframes elaBubbleUp {
                  0% { transform: translateY(0) scale(0.5); opacity: 0; }
                  20% { opacity: 0.8; }
                  80% { opacity: 0.4; }
                  100% { transform: translateY(-16px) scale(1.1); opacity: 0; }
                }
                .ela-bubble {
                  position: absolute;
                  border-radius: 50%;
                  background: #f59e0b; /* kehribar turuncu */
                  pointer-events: none;
                  opacity: 0;
                }
                .group:hover .ela-bubble-1 { animation: elaBubbleUp 1.2s infinite ease-out; }
                .group:hover .ela-bubble-2 { animation: elaBubbleUp 1.5s infinite ease-out 0.2s; }
                .group:hover .ela-bubble-3 { animation: elaBubbleUp 1s infinite ease-out 0.4s; }
                .group:hover .ela-bubble-4 { animation: elaBubbleUp 1.3s infinite ease-out 0.1s; }
              `}</style>

              {/* Yukarı Uçuşan Baloncuklar (Hover anında devreye girerler) */}
              <div className="absolute top-1 left-3 w-10 h-3 overflow-visible pointer-events-none">
                <span className="ela-bubble ela-bubble-1 left-[2px] w-[3px] h-[3px]" />
                <span className="ela-bubble ela-bubble-2 left-[12px] w-[4px] h-[4px]" />
                <span className="ela-bubble ela-bubble-3 left-[7px] w-[2px] h-[2px]" />
                <span className="ela-bubble ela-bubble-4 left-[15px] w-[3.5px] h-[3.5px]" />
              </div>

              {/* Marka 'e' Logosu - Default grimsi monokrom, hover'da renkli ve ışıltılı */}
              <div className="relative w-5.5 h-5.5 flex items-center justify-center shrink-0">
                {/* sönük olan normal logo görseli */}
                <img
                  src="/images/logo/ela-logo-icon.png" // Ela logo ikonu (veya image_15.png)
                  alt="Ela Icon"
                  className="w-full h-full object-contain grayscale opacity-60 group-hover:grayscale-0 group-hover:opacity-100 transition-all duration-500 group-hover:scale-105"
                  onError={(e) => {
                    // İmaj yüklenmezse diye yedek SVG şeması
                    e.currentTarget.style.display = 'none';
                    e.currentTarget.nextElementSibling?.classList.remove('hidden');
                  }}
                />
                {/* fallback vector icon (opsiyonel) */}
                <div className="hidden absolute inset-0 text-slate-400 group-hover:text-amber-500 font-extrabold text-[15px] flex items-center justify-center italic">e.</div>
              </div>

              {/* Marka Metinleri */}
              <div className="text-left flex flex-col justify-center gap-[1px]">
                <span className="text-[9px] font-medium text-slate-500 tracking-wider transition-colors duration-500 group-hover:text-emerald-400/90 leading-none">
                  WEB TASARIM &amp; TEKNOLOJİ
                </span>
                <span className="text-xs font-bold text-slate-400 transition-colors duration-500 group-hover:text-white group-hover:drop-shadow-[0_0_8px_rgba(234,177,48,0.3)] leading-none flex items-center gap-0.5">
                  Ela Teknoloji
                </span>
              </div>
            </a>
          </div>
        </div>
      </footer>

      {/* 4. YÜZEN BUTONLAR: YUKARI ÇIK + HEMEN ARA + WHATSAPP */}
      <div className="fixed bottom-5 right-5 z-50 flex flex-col items-end gap-2.5 print:hidden">
        {showScrollTop && (
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            title="Yukarı Çık"
            className="w-11 h-11 rounded-2xl bg-[#0d1f18] hover:bg-[#51a885] text-white shadow-xl border border-white/15 flex items-center justify-center transition cursor-pointer"
          >
            <ArrowUp className="w-5 h-5" />
          </button>
        )}

        <a
          href={`tel:${phoneDial}`}
          className="bg-[#0d1f18] hover:bg-slate-900 text-white px-4 py-2.5 rounded-full shadow-xl flex items-center gap-2 text-xs font-extrabold border border-[#eab130]/40 transition hover:-translate-y-0.5"
        >
          <Phone className="w-4 h-4 text-[#eab130]" />
          <span>Hemen Ara: {phoneRaw}</span>
        </a>

        <a
          href={`https://wa.me/${whatsappRaw}?text=${whatsappMsg}`}
          target="_blank"
          rel="noreferrer"
          className="bg-gradient-to-r from-[#51a885] to-[#3b8265] text-white px-5 py-3 rounded-full shadow-2xl flex items-center gap-2.5 text-xs font-black border border-white/25 transition hover:scale-105"
        >
          <MessageCircle className="w-4 h-4 text-[#eab130]" />
          <span>WhatsApp Destek 🍍</span>
        </a>
      </div>

      {/* 5. SAĞ ORTA YÜZEN SOSYAL MEDYA ŞERİDİ */}
      <FloatingSocialBar generalSettings={generalSettings} />
    </div>
  )
}