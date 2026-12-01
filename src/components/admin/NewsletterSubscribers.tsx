// src/components/admin/NewsletterSubscribers.tsx
'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Mail, Copy, Check, Trash2 } from 'lucide-react'

export default function NewsletterSubscribers() {
  const [subscribers, setSubscribers] = useState<any[]>([])
  const [copied, setCopied] = useState(false)

  const fetchSubscribers = async () => {
    const supabase = createClient()
    const { data } = await supabase
      .from('newsletter_subscribers')
      .select('*')
      .order('created_at', { ascending: false })
    setSubscribers(data || [])
  }

  useEffect(() => {
    fetchSubscribers()
  }, [])

  const handleCopyAll = async () => {
    const list = subscribers.map((s) => s.email).join(', ')
    if (!list) return
    await navigator.clipboard.writeText(list)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const handleDelete = async (id: string) => {
    if (!confirm('Bu aboneyi bülten listesinden silmek istiyor musunuz?')) return
    const supabase = createClient()
    await supabase.from('newsletter_subscribers').delete().eq('id', id)
    fetchSubscribers()
  }

  return (
    <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Mail className="w-5 h-5 text-emerald-600" />
          <h3 className="font-extrabold text-slate-900 text-base">
            Haber Bülteni Aboneleri ({subscribers.length})
          </h3>
        </div>

        {subscribers.length > 0 && (
          <button
            type="button"
            onClick={handleCopyAll}
            className="bg-slate-900 hover:bg-emerald-600 text-white text-xs font-bold px-3.5 py-2 rounded-xl inline-flex items-center gap-1.5 cursor-pointer transition"
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Tüm Mailler Kopyalandı!' : 'Tüm Mailleri Kopyala'}
          </button>
        )}
      </div>

      {subscribers.length === 0 ? (
        <p className="text-xs text-slate-500">Henüz haber bültenine kayıtlı abone bulunmuyor.</p>
      ) : (
        <div className="divide-y divide-slate-100 text-xs max-h-72 overflow-y-auto">
          {subscribers.map((s) => (
            <div key={s.id} className="py-2.5 flex items-center justify-between gap-3">
              <strong className="text-slate-900">{s.email}</strong>
              <div className="flex items-center gap-3">
                <span className="text-slate-400">
                  {new Date(s.created_at).toLocaleDateString('tr-TR')}
                </span>
                <button
                  type="button"
                  onClick={() => handleDelete(s.id)}
                  className="text-red-500 hover:bg-red-50 p-1 rounded cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}