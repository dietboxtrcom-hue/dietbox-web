// src/components/PromoVideoSection.tsx
'use client'

import { Play, ExternalLink } from 'lucide-react'

const REEL_URL = 'https://www.instagram.com/reel/C-IKGjPqDia/'
const REEL_EMBED_URL = 'https://www.instagram.com/reel/C-IKGjPqDia/embed/'

export default function PromoVideoSection() {
  return (
    <section className="py-14 px-4 sm:px-6 bg-white border-t border-slate-100">
      <div className="max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        <div className="lg:col-span-7 space-y-4">
          <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-full">
            <Play className="w-3.5 h-3.5 fill-emerald-600 text-emerald-600" />
            DietBox Mutfağından
          </span>
          <h2 className="text-2xl sm:text-3xl font-black text-slate-900 leading-tight">
            DietBox Tanıtım Videosu
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            Diyetisyen kontrolünde hazırlanan günlük taze öğünlerimizin mutfaktan kapınıza uzanan
            hikâyesini kısa tanıtım videomuzda izleyebilirsiniz.
          </p>
          <div className="pt-1">
            <a
              href={REEL_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 bg-[#0d1f18] hover:bg-[#51a885] text-white text-xs font-bold px-5 py-3 rounded-full transition"
            >
              Instagram&apos;da İzle
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>

        <div className="lg:col-span-5 flex justify-center">
          <div className="w-full max-w-[340px] rounded-3xl overflow-hidden border border-slate-200 shadow-xl bg-slate-950">
            <iframe
              src={REEL_EMBED_URL}
              title="DietBox Tanıtım Videosu"
              className="w-full h-[520px] border-0"
              allow="autoplay; clipboard-write; encrypted-media; picture-in-picture; web-share"
              allowFullScreen
            />
          </div>
        </div>
      </div>
    </section>
  )
}