// src/app/giris/page.tsx
'use client'

import { useState, useEffect, Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import SiteHeader from '@/components/SiteHeader'
import SiteFooter from '@/components/SiteFooter'
import {
  User,
  Phone,
  Mail,
  Lock,
  ArrowRight,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  Eye,
  EyeOff,
  KeyRound,
  ArrowLeft,
} from 'lucide-react'

type AuthMode = 'login' | 'register' | 'forgot' | 'reset'

function translateAuthError(message?: string): string {
  const msg = String(message || '').toLowerCase()
  if (msg.includes('email not confirmed')) {
    return 'E-posta adresiniz henüz onaylanmamış. Lütfen gelen kutunuzdaki (veya spam klasöründeki) onay bağlantısına tıklayın.'
  }
  if (msg.includes('invalid login credentials')) {
    return 'E-posta adresi veya şifre hatalı. Şifrenizi hatırlamıyorsanız "Şifremi Unuttum" seçeneğini kullanabilirsiniz.'
  }
  if (msg.includes('user already registered') || msg.includes('already been registered')) {
    return 'Bu e-posta adresiyle zaten kayıtlı bir üyelik bulunuyor. "Üye Girişi" sekmesinden giriş yapabilirsiniz.'
  }
  if (msg.includes('password should be at least')) {
    return 'Şifreniz en az 6 karakter uzunluğunda olmalıdır.'
  }
  if (msg.includes('rate limit') || msg.includes('too many requests')) {
    return 'Çok fazla deneme yapıldı. Lütfen birkaç dakika bekleyip tekrar deneyin.'
  }
  if (msg.includes('same password')) {
    return 'Yeni şifreniz mevcut şifrenizden farklı olmalıdır.'
  }
  return message || 'İşlem sırasında beklenmeyen bir hata oluştu. Lütfen tekrar deneyin.'
}

function CustomerAuthContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const redirectTarget = searchParams.get('redirect') || '/hesabim'
  const urlMode = searchParams.get('mode')
  const initialMode: AuthMode =
    urlMode === 'register'
      ? 'register'
      : urlMode === 'forgot'
      ? 'forgot'
      : urlMode === 'reset'
      ? 'reset'
      : 'login'

  const [menus, setMenus] = useState<any[]>([])
  const [settings, setSettings] = useState<any>({})
  const [mode, setMode] = useState<AuthMode>(initialMode)

  const [fullName, setFullName] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')

  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [successMsg, setSuccessMsg] = useState('')
  const [errorMsg, setErrorMsg] = useState('')

  useEffect(() => {
    setMode(initialMode)
  }, [initialMode])

  useEffect(() => {
    const supabase = createClient()

    // Şifre sıfırlama mailinden gelindiyse reset modunu aç
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') {
        setMode('reset')
        setErrorMsg('')
        setSuccessMsg('Şifre sıfırlama bağlantınız doğrulandı. Lütfen yeni şifrenizi belirleyin.')
      }
    })

    if (initialMode !== 'reset') {
      supabase.auth.getUser().then(({ data }) => {
        if (data?.user) router.replace(redirectTarget)
      })
    }

    Promise.all([
      supabase.from('navigation_menus').select('*').eq('is_active', true).order('sort_order'),
      supabase.from('system_settings').select('value').eq('key', 'general_settings').single(),
    ]).then(([mRes, sRes]) => {
      setMenus(mRes.data || [])
      if (sRes.data?.value) setSettings(sRes.data.value)
    })

    return () => {
      subscription.unsubscribe()
    }
  }, [router, redirectTarget, initialMode])

  const switchMode = (next: AuthMode) => {
    setMode(next)
    setErrorMsg('')
    setSuccessMsg('')
    setShowPassword(false)
    setShowConfirmPassword(false)
  }

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setErrorMsg('')
    setSuccessMsg('')

    const supabase = createClient()
    const cleanEmail = email.trim().toLowerCase()

    try {
      if (mode === 'register') {
        if (password.length < 6) {
          setErrorMsg('Şifreniz en az 6 karakter olmalıdır.')
          setLoading(false)
          return
        }

        const { data, error } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: {
            data: { full_name: fullName.trim(), phone: phone.trim() },
          },
        })

        if (error) {
          setErrorMsg(translateAuthError(error.message))
          setLoading(false)
          return
        }

        if (data?.user) {
          await supabase.from('profiles').upsert(
            {
              id: data.user.id,
              full_name: fullName.trim(),
              email: cleanEmail,
              phone: phone.trim(),
            },
            { onConflict: 'id' }
          )
        }

        try {
          await fetch('/api/mail/welcome', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              fullName: fullName.trim(),
              email: cleanEmail,
              phone: phone.trim(),
            }),
          })
        } catch {
          // Mail hatası üyelik akışını engellemesin
        }

        // Kayıt sonrası oturum otomatik açıldıysa bile kullanıcı şifresini teyit ederek giriş yapsın
        if (data?.session) {
          await supabase.auth.signOut()
        }

        setEmail(cleanEmail)
        setPassword('')
        setShowPassword(false)
        setMode('login')
        setSuccessMsg(
          'Üyeliğiniz başarıyla oluşturuldu! Güvenliğiniz için şifrenizi tekrar girerek giriş yapabilirsiniz.'
        )
        setLoading(false)
        return
      }

      if (mode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        })

        if (error) {
          setErrorMsg(translateAuthError(error.message))
          setLoading(false)
          return
        }

        router.push(redirectTarget)
        return
      }

      if (mode === 'forgot') {
        if (!cleanEmail) {
          setErrorMsg('Lütfen kayıtlı e-posta adresinizi girin.')
          setLoading(false)
          return
        }

        const redirectTo = `${window.location.origin}/giris?mode=reset`
        const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
          redirectTo,
        })

        if (error) {
          setErrorMsg(translateAuthError(error.message))
          setLoading(false)
          return
        }

        setSuccessMsg(
          'Şifre yenileme bağlantısı e-posta adresinize gönderildi. Lütfen gelen kutunuzu (ve spam klasörünü) kontrol edin.'
        )
        setLoading(false)
        return
      }

      if (mode === 'reset') {
        if (password.length < 6) {
          setErrorMsg('Yeni şifreniz en az 6 karakter olmalıdır.')
          setLoading(false)
          return
        }
        if (password !== confirmPassword) {
          setErrorMsg('Girdiğiniz şifreler birbiriyle eşleşmiyor.')
          setLoading(false)
          return
        }

        const { error } = await supabase.auth.updateUser({ password })
        if (error) {
          setErrorMsg(translateAuthError(error.message))
          setLoading(false)
          return
        }

        await supabase.auth.signOut()
        setPassword('')
        setConfirmPassword('')
        setMode('login')
        setSuccessMsg('Şifreniz başarıyla güncellendi! Yeni şifrenizle giriş yapabilirsiniz.')
        setLoading(false)
      }
    } catch {
      setErrorMsg('Sunucu bağlantı hatası oluştu. Lütfen tekrar deneyin.')
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-[#f4f8f6] flex flex-col justify-between">
      <SiteHeader menus={menus} generalSettings={settings} />

      <main className="max-w-md w-full mx-auto px-4 py-12 sm:py-16">
        <div className="bg-white rounded-[2rem] p-7 sm:p-9 border border-slate-200/90 shadow-[0_24px_60px_rgba(13,31,24,0.08)] space-y-6">
          {/* Üst Başlık */}
          <div className="text-center space-y-1.5">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#3b8265] bg-[#51a885]/12 px-3 py-1 rounded-full">
              {mode === 'forgot' || mode === 'reset' ? (
                <>
                  <KeyRound className="w-3.5 h-3.5" /> Şifre İşlemleri
                </>
              ) : (
                <>
                  <ShieldCheck className="w-3.5 h-3.5" /> DietBox Üyelik
                </>
              )}
            </span>
            <h1 className="text-2xl font-black text-slate-900">
              {mode === 'login'
                ? 'Hesabınıza Giriş Yapın'
                : mode === 'register'
                ? 'Yeni Üyelik Oluşturun'
                : mode === 'forgot'
                ? 'Şifremi Unuttum'
                : 'Yeni Şifre Belirleyin'}
            </h1>
            <p className="text-xs text-slate-500">
              {mode === 'login'
                ? 'Siparişlerinizi, teslimat günlerinizi ve gelişiminizi tek yerden yönetin.'
                : mode === 'register'
                ? 'Hızlı sipariş, gün dondurma ve adres yönetimi için saniyeler içinde üye olun.'
                : mode === 'forgot'
                ? 'Kayıtlı e-posta adresinizi girin, şifre yenileme bağlantısı gönderelim.'
                : 'Hesabınız için en az 6 karakterli yeni bir şifre belirleyin.'}
            </p>
          </div>

          {redirectTarget === '/odeme' && (mode === 'login' || mode === 'register') && (
            <div className="bg-emerald-50 border border-emerald-200 rounded-2xl px-4 py-3 text-xs text-emerald-900 font-semibold text-center">
              Giriş veya üyelik sonrası sepetinizdeki paketle ödeme ekranına otomatik döneceksiniz.
            </div>
          )}

          {/* Giriş / Kayıt Sekmeleri */}
          {(mode === 'login' || mode === 'register') && (
            <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1.5 rounded-2xl">
              <button
                type="button"
                onClick={() => switchMode('login')}
                className={`py-2.5 rounded-xl text-xs font-extrabold transition cursor-pointer ${
                  mode === 'login'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                Üye Girişi
              </button>
              <button
                type="button"
                onClick={() => switchMode('register')}
                className={`py-2.5 rounded-xl text-xs font-extrabold transition cursor-pointer ${
                  mode === 'register'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                Yeni Üyelik
              </button>
            </div>
          )}

          {/* Başarı Mesajı */}
          {successMsg && (
            <div className="bg-emerald-50 border border-emerald-200 text-emerald-950 p-4 rounded-2xl text-xs font-semibold flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* Hata Mesajı */}
          {errorMsg && (
            <div className="bg-red-50 border border-red-200 text-red-800 p-4 rounded-2xl text-xs font-semibold flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <form onSubmit={handleAuth} className="space-y-4">
            {mode === 'register' && (
              <>
                <div className="space-y-1">
                  <label className="block text-xs font-bold text-slate-700">Ad Soyad</label>
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                    <input
                      type="text"
                      required
                      autoComplete="name"
                      placeholder="Adınız Soyadınız"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className="w-full border border-slate-200 focus:border-[#51a885] focus:ring-2 focus:ring-[#51a885]/15 rounded-xl pl-10 pr-4 py-3 text-sm outline-none transition"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-bold text-slate-700">Telefon Numarası</label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                    <input
                      type="tel"
                      required
                      autoComplete="tel"
                      placeholder="05XX XXX XX XX"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="w-full border border-slate-200 focus:border-[#51a885] focus:ring-2 focus:ring-[#51a885]/15 rounded-xl pl-10 pr-4 py-3 text-sm outline-none transition"
                    />
                  </div>
                </div>
              </>
            )}

            {mode !== 'reset' && (
              <div className="space-y-1">
                <label className="block text-xs font-bold text-slate-700">E-Posta Adresi</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    placeholder="ornek@eposta.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full border border-slate-200 focus:border-[#51a885] focus:ring-2 focus:ring-[#51a885]/15 rounded-xl pl-10 pr-4 py-3 text-sm outline-none transition"
                  />
                </div>
              </div>
            )}

            {mode !== 'forgot' && (
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-bold text-slate-700">
                    {mode === 'reset' ? 'Yeni Şifre' : 'Şifre'}
                  </label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => switchMode('forgot')}
                      className="text-[11px] font-bold text-[#3b8265] hover:underline cursor-pointer"
                    >
                      Şifremi Unuttum?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    placeholder="En az 6 karakter"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full border border-slate-200 focus:border-[#51a885] focus:ring-2 focus:ring-[#51a885]/15 rounded-xl pl-10 pr-11 py-3 text-sm outline-none transition"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Şifreyi Gizle' : 'Şifreyi Göster'}
                    title={showPassword ? 'Şifreyi Gizle' : 'Şifreyi Göster'}
                    className="absolute right-3 top-3 text-slate-400 hover:text-slate-700 p-0.5 cursor-pointer transition"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}

            {mode === 'reset' && (
              <div className="space-y-1">
                <label className="block text-xs font-bold text-slate-700">Yeni Şifre (Tekrar)</label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                  <input
                    type={showConfirmPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    autoComplete="new-password"
                    placeholder="Yeni şifrenizi tekrar yazın"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full border border-slate-200 focus:border-[#51a885] focus:ring-2 focus:ring-[#51a885]/15 rounded-xl pl-10 pr-11 py-3 text-sm outline-none transition"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword((prev) => !prev)}
                    aria-label={showConfirmPassword ? 'Şifreyi Gizle' : 'Şifreyi Göster'}
                    className="absolute right-3 top-3 text-slate-400 hover:text-slate-700 p-0.5 cursor-pointer transition"
                  >
                    {showConfirmPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-[#51a885] hover:bg-[#3f8d6d] disabled:opacity-60 text-white font-extrabold py-3.5 rounded-xl text-sm transition flex items-center justify-center gap-2 shadow-sm cursor-pointer"
            >
              <span>
                {loading
                  ? 'İşleniyor...'
                  : mode === 'login'
                  ? 'Giriş Yap'
                  : mode === 'register'
                  ? 'Üyeliğimi Oluştur'
                  : mode === 'forgot'
                  ? 'Şifre Yenileme Bağlantısı Gönder'
                  : 'Yeni Şifremi Kaydet'}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          {(mode === 'forgot' || mode === 'reset') && (
            <button
              type="button"
              onClick={() => switchMode('login')}
              className="w-full text-xs font-bold text-slate-600 hover:text-slate-900 flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Üye Girişi Ekranına Dön
            </button>
          )}

          <div className="pt-4 border-t border-slate-100 text-center space-y-2">
            {redirectTarget === '/odeme' && (
              <Link
                href="/odeme"
                className="block text-xs font-bold text-slate-500 hover:text-slate-900"
              >
                &larr; Üye Olmadan Ödemeye Geri Dön
              </Link>
            )}
            <Link href="/hesabim" className="block text-xs font-bold text-[#3b8265] hover:underline">
              Üye Olmadan Sipariş No / Telefon ile Paket Takibi &rarr;
            </Link>
          </div>
        </div>
      </main>

      <SiteFooter generalSettings={settings} />
    </div>
  )
}

export default function CustomerAuthPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#f4f8f6]" />}>
      <CustomerAuthContent />
    </Suspense>
  )
}