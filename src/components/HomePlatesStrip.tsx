// src/components/HomePlatesStrip.tsx
'use client'

import { useRef } from 'react'
import Link from 'next/link'
import { ChevronLeft, ChevronRight } from 'lucide-react'

interface Props {
  packages: any[]
}

export default function HomePlatesStrip({ packages }: Props) {
  const trackRef = useRef<HTMLDivElement | null>(null)

  const items = (packages || []).filter((p) => Boolean(p?.cover_image)).slice(0, 14)

  if (items.length === 0) return null

  const scrollByAmount = (direction: -1 | 1) => {
    if (!trackRef.current) return
    trackRef.current.scrollBy({
      left: direction * 340,
      behavior: 'smooth',
    })
  }

  return (
    <section className="w-full bg-gradient-to-br from-[#23523f] via-[#2b634d] to-[#1d4636] border-b border-white/10 py-11 sm:py-13">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-7">
        <div className="text-center space-y-2">
          <h2 className="text-2xl sm:text-3xl font-black text-white tracking-tight">
            Paketlerimiz
          </h2>
          <div className="w-14 h-1 bg-[#eab130] rounded-full mx-auto" />
          <p className="text-xs sm:text-sm text-emerald-100/85 font-medium">
            Her gece şeflerimiz ve diyetisyenlerimiz tarafından taze hazırlanan diyet ve detoks paketlerimiz
          </p>
        </div>

        <div
          ref={trackRef}
          className="flex items-start gap-5 sm:gap-7 overflow-x-auto pb-2 snap-x snap-mandatory scroll-smooth [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {items.map((pkg) => (
            <Link
              key={pkg.id}
              href={`/paketler/${pkg.slug}`}
              className="group shrink-0 w-36 sm:w-44 flex flex-col items-center text-center gap-3 snap-start"
            >
              <div className="w-32 h-32 sm:w-40 sm:h-40 rounded-full p-2 bg-white shadow-[0_14px_32px_rgba(0,0,0,0.28)] ring-2 ring-white/25 group-hover:scale-105 group-hover:ring-[#eab130] transition duration-300">
                <img
                  src={pkg.cover_image}
                  alt={pkg.title}
                  className="w-full h-full rounded-full object-cover"
                />
              </div>
              <span className="text-xs font-extrabold text-white group-hover:text-[#f5cb62] line-clamp-2 leading-snug px-1 transition">
                {pkg.title}
              </span>
            </Link>
          ))}
        </div>

        <div className="flex items-center justify-center gap-3 pt-1">
          <button
            type="button"
            onClick={() => scrollByAmount(-1)}
            aria-label="Önceki paketler"
            className="w-10 h-10 rounded-full bg-white/15 hover:bg-[#eab130] text-white hover:text-slate-950 border border-white/20 flex items-center justify-center shadow-md transition cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => scrollByAmount(1)}
            aria-label="Sonraki paketler"
            className="w-10 h-10 rounded-full bg-white/15 hover:bg-[#eab130] text-white hover:text-slate-950 border border-white/20 flex items-center justify-center shadow-md transition cursor-pointer"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>
      </div>
    </section>
  )
}