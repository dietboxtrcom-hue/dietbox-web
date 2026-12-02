// src/components/PromoVideoSection.tsx
'use client'

import { Play, ExternalLink, Sparkles } from 'lucide-react'

const REEL_URL = 'https://www.instagram.com/reel/C-IKGjPqDia/'
const REEL_EMBED_URL = 'https://www.instagram.com/reel/C-IKGjPqDia/embed/'

export default function PromoVideoSection() {
  return (
    <section className="py-16 sm:py-20 px-4 sm:px-6 bg-gradient-to-b from-white to-[#f4f9f6] border-t border-slate-100">
      <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
        <div className="lg:col-span-5 space-y-5 text-center lg:text-left">
          <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-emerald-700 bg-emerald-50 border border-emerald-200 px-3.5 py-1.5 rounded-full">
            <Play className="w-3.5 h-3.5 fill-emerald-600 text-emerald-600" />
            DietBox Mutfağından
          </span>
          <h2 className="text-3xl sm:text-4xl font-black text-slate-900 leading-tight">
            DietBox Tanıtım Videosu
          </h2>
          <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
            Diyetisyen kontrolünde hazırlanan günlük taze öğünlerimizin mutfaktan kapınıza uzanan
            hikâyesini tanıtım videomuzda izleyebilirsiniz.
          </p>

          <div className="flex flex-wrap items-center justify-center lg:justify-start gap-3 pt-2">
            <a
              href={REEL_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 bg-[#0d1f18] hover:bg-[#51a885] text-white text-xs sm:text-sm font-bold px-6 py-3.5 rounded-full shadow-md transition"
            >
              Instagram&apos;da İzle
              <ExternalLink className="w-4 h-4" />
            </a>
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500">
              <Sparkles className="w-4 h-4 text-[#eab130]" />
              Her sabah taze &amp; katkısız
            </span>
          </div>
        </div>

        <div className="lg:col-span-7 flex justify-center">
          <div className="w-full max-w-[520px] rounded-[2rem] p-2.5 bg-gradient-to-br from-[#51a885]/25 via-white to-[#eab130]/25 border border-emerald-200/80 shadow-2xl">
            <div className="w-full rounded-[1.5rem] overflow-hidden bg-slate-950">
              <iframe
                src={REEL_EMBED_URL}
                title="DietBox Tanıtım Videosu"
                className="w-full h-[640px] sm:h-[740px] border-0"
                allow="autoplay; clipboard-write; encrypted-media; picture-in-picture; web-share"
                allowFullScreen
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}