// src/components/PromoVideoSection.tsx
'use client'

import { useState, useRef, useEffect } from 'react'
import { Play, Volume2, VolumeX, Maximize2, X } from 'lucide-react'
import PineappleIcon from '@/components/PineappleIcon'

const VIDEO_SRC = '/videos/tanitim.mp4'
const INSTAGRAM_REEL_URL = 'https://www.instagram.com/reel/C-IKGjPqDia/'

function InstagramIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
      <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
      <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
    </svg>
  )
}

export default function PromoVideoSection() {
  const previewVideoRef = useRef<HTMLVideoElement | null>(null)
  const modalVideoRef = useRef<HTMLVideoElement | null>(null)

  const [isMuted, setIsMuted] = useState(true)
  const [isModalOpen, setIsModalOpen] = useState(false)

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsModalOpen(false)
    }

    if (isModalOpen) {
      document.body.style.overflow = 'hidden'
      window.addEventListener('keydown', handleKeyDown)
      previewVideoRef.current?.pause()
    } else {
      document.body.style.overflow = ''
      previewVideoRef.current?.play().catch(() => {})
    }

    return () => {
      document.body.style.overflow = ''
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [isModalOpen])

  const toggleMute = (e: React.MouseEvent) => {
    e.stopPropagation()
    if (!previewVideoRef.current) return
    const nextMuted = !isMuted
    previewVideoRef.current.muted = nextMuted
    setIsMuted(nextMuted)
  }

  return (
    <section className="py-14 sm:py-20 px-4 sm:px-6 bg-[#f6f1e7] border-t border-[#e5dac9]">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Üst Başlık Bandı */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#1d4536] bg-[#faf7f2] border border-[#d8cbb5] px-3.5 py-1.5 rounded-full">
              <PineappleIcon className="w-4 h-4 text-[#eab130]" />
              DietBox Mutfağından
            </span>
            <h2 className="text-2xl sm:text-4xl font-black text-[#1d3228] leading-tight">
              Mutfaktan Kapınıza Tazelik Hikâyemiz
            </h2>
            <p className="text-xs sm:text-sm text-[#4e6258] leading-relaxed">
              Diyetisyen kontrolünde her gece taze hazırlanan öğünlerimizin üretim sürecini tam ekran izleyebilirsiniz.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setIsModalOpen(true)}
            className="self-start md:self-auto inline-flex items-center gap-2 bg-[#21503e] hover:bg-[#51a885] text-white text-xs sm:text-sm font-bold px-5 py-3 rounded-full shadow-md transition cursor-pointer shrink-0"
          >
            <Maximize2 className="w-4 h-4 text-[#eab130]" />
            Tam Ekran Sesli İzle
          </button>
        </div>

        {/* Geniş 16:9 Sinematik Video Alanı */}
        <div
          onClick={() => setIsModalOpen(true)}
          className="group relative w-full aspect-video rounded-[2rem] overflow-hidden bg-[#0d1f18] shadow-[0_24px_60px_rgba(13,31,24,0.18)] border border-[#d8cbb5] cursor-pointer"
        >
          <video
            ref={previewVideoRef}
            src={VIDEO_SRC}
            autoPlay
            loop
            muted={isMuted}
            playsInline
            preload="metadata"
            className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-[1.02]"
          />

          {/* Alt & Üst Yumuşak Karartma */}
          <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-black/15 to-black/30 pointer-events-none" />

          {/* SAĞ ÜST: Şık Instagram Cam Rozeti */}
          <a
            href={INSTAGRAM_REEL_URL}
            target="_blank"
            rel="noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="absolute top-4 right-4 sm:top-6 sm:right-6 z-20 inline-flex items-center gap-2 bg-black/45 hover:bg-gradient-to-r hover:from-[#833ab4] hover:via-[#fd1d1d] hover:to-[#fcb045] backdrop-blur-md text-white border border-white/25 px-4 py-2 rounded-full text-xs font-bold shadow-lg transition-all duration-300"
          >
            <InstagramIcon className="w-4 h-4" />
            <span>@dietboxtr</span>
            <span className="hidden sm:inline opacity-80">• Instagram&apos;da İzle</span>
          </a>

          {/* SOL ÜST: Canlı Önizleme Rozeti */}
          <div className="absolute top-4 left-4 sm:top-6 sm:left-6 z-10 hidden sm:inline-flex items-center gap-2 bg-black/40 backdrop-blur-md text-white/95 border border-white/15 px-3.5 py-1.5 rounded-full text-[11px] font-bold">
            <span className="w-2 h-2 rounded-full bg-[#51a885] animate-pulse" />
            DietBox Tanıtım Filmi
          </div>

          {/* ORTA: Büyük Sinematik Play Butonu */}
          <div className="absolute inset-0 flex items-center justify-center z-10">
            <div className="w-16 h-16 sm:w-24 sm:h-24 rounded-full bg-white/20 backdrop-blur-md border border-white/40 flex items-center justify-center shadow-2xl transition-all duration-300 group-hover:scale-110 group-hover:bg-[#51a885]/90">
              <Play className="w-7 h-7 sm:w-10 sm:h-10 text-white fill-white ml-1" />
            </div>
          </div>

          {/* ALT BAR: Bilgi + Hızlı Ses & Tam Ekran Butonları */}
          <div className="absolute bottom-4 left-4 right-4 sm:bottom-6 sm:left-6 sm:right-6 z-20 flex items-center justify-between gap-3">
            <div className="text-white">
              <p className="text-xs sm:text-base font-extrabold drop-shadow">
                Videoyu sesli ve tam ekran izlemek için tıklayın
              </p>
              <p className="text-[11px] text-white/75 hidden sm:block">
                %100 Doğal • Günlük Taze Üretim • Sabah 06:00 – 09:30 Kapıda Teslimat
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={toggleMute}
                title={isMuted ? 'Sesi Aç' : 'Sesi Kapat'}
                className="inline-flex items-center gap-1.5 bg-black/50 hover:bg-black/75 backdrop-blur-md text-white border border-white/20 px-3.5 py-2 rounded-full text-xs font-bold transition cursor-pointer"
              >
                {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4 text-[#eab130]" />}
                <span className="hidden sm:inline">{isMuted ? 'Sesi Aç' : 'Sessize Al'}</span>
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  setIsModalOpen(true)
                }}
                title="Tam Ekran İzle"
                className="inline-flex items-center justify-center bg-[#eab130] hover:bg-[#d89f1f] text-slate-950 p-2.5 rounded-full shadow-lg transition cursor-pointer"
              >
                <Maximize2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* TAM EKRAN SİNEMA POPUP (LIGHTBOX MODAL) */}
      {isModalOpen && (
        <div
          onClick={() => setIsModalOpen(false)}
          className="fixed inset-0 z-[100] bg-black/90 backdrop-blur-md flex items-center justify-center p-4 sm:p-8"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-6xl space-y-3"
          >
            {/* Modal Üst Bar */}
            <div className="flex items-center justify-between text-white px-1">
              <div className="flex items-center gap-2.5">
                <span className="text-sm sm:text-base font-black">DietBox Tanıtım Filmi</span>
                <a
                  href={INSTAGRAM_REEL_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 bg-white/10 hover:bg-white/20 border border-white/20 text-white text-xs font-bold px-3 py-1.5 rounded-full transition"
                >
                  <InstagramIcon className="w-3.5 h-3.5" />
                  Instagram&apos;da Gör
                </a>
              </div>

              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                aria-label="Videoyu Kapat"
                className="w-10 h-10 rounded-full bg-white/10 hover:bg-red-600 text-white flex items-center justify-center transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Sesli & Tam Kontrollü Video Oynatıcı */}
            <div className="w-full aspect-video rounded-2xl overflow-hidden bg-black shadow-2xl border border-white/15">
              <video
                ref={modalVideoRef}
                src={VIDEO_SRC}
                controls
                autoPlay
                playsInline
                className="w-full h-full object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </section>
  )
}