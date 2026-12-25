// src/app/admin/page.tsx
'use client'

import { useEffect, useState, useMemo } from 'react'
import Link from 'next/link'
import { addDays, format, differenceInCalendarDays, isSaturday, parseISO } from 'date-fns'
import { tr } from 'date-fns/locale'
import { getIstanbulNow } from '@/lib/calendar-engine'
import { createClient } from '@/lib/supabase/client'
import { formatTRY } from '@/lib/pricing-engine'
import { exportStyledDispatchExcel } from '@/lib/dispatch-excel'
import { printDispatchLabels80x80 } from '@/lib/dispatch-labels'
import RichTextEditor from '@/components/RichTextEditor'
import SuppliersManager from '@/components/admin/SuppliersManager'
import TrackingManager from '@/components/admin/TrackingManager'
import BlogManager from '@/components/admin/BlogManager'
import MemberTrackingBoard from '@/components/admin/MemberTrackingBoard'
import ManualOrderModal from '@/components/admin/ManualOrderModal'
import OrderDetailModal from '@/components/admin/OrderDetailModal'
import PopupManager from '@/components/admin/PopupManager'
import AddonsManager from '@/components/admin/AddonsManager'
import CouponsManager from '@/components/admin/CouponsManager'
import WeeklyMenusManager from '@/components/admin/WeeklyMenusManager'
import NewsletterSubscribers from '@/components/admin/NewsletterSubscribers'
import {
  LayoutDashboard,
  Truck,
  Package,
  ShoppingBag,
  Users,
  MapPin,
  Menu as MenuIcon,
  CalendarOff,
  Settings,
  FileSpreadsheet,
  Printer,
  Snowflake,
  BellRing,
  Plus,
  Save,
  Trash2,
  Edit3,
  ExternalLink,
  X,
  Search,
  CheckCircle2,
  Globe,
  Images,
  ShieldAlert,
  LogOut,
  HelpCircle,
  Lock,
  Mail,
  FileText,
  Activity,
  Eye,
  ArrowUp,
  ArrowDown,
  Star,
  Award,
  BarChart3,
  BookOpen,
  ClipboardList,
  Megaphone,
  PlusCircle,
  Tag,
  ChevronLeft,
  ChevronRight,
  Archive,
  ArchiveRestore,
  Send,
  MessageSquare,
} from 'lucide-react'

type AdminSection =
  | 'dashboard'
  | 'member_board'
  | 'faqs'
  | 'dispatch'
  | 'products'
  | 'addons'
  | 'coupons'
  | 'weekly_menus'
  | 'sliders'
  | 'popups'
  | 'suppliers'
  | 'orders'
  | 'customers'
  | 'logs'
  | 'locations'
  | 'menus'
  | 'blog'
  | 'corporate'
  | 'calendar'
  | 'admins'
  | 'tracking'
  | 'settings'

function slugifyTR(text: string) {
  return text
    .toLowerCase()
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ı/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

function normalizeSearchTR(val?: string | null): string {
  return String(val || '')
    .replace(/İ/g, 'i')
    .replace(/I/g, 'i')
    .replace(/ı/g, 'i')
    .toLocaleLowerCase('tr-TR')
    .replace(/\u0307/g, '')
    .trim()
}

function formatDateTR(dateStr?: string | null): string {
  if (!dateStr) return '-'
  try {
    return format(parseISO(String(dateStr).slice(0, 10)), 'dd.MM.yyyy')
  } catch {
    return String(dateStr)
  }
}

function formatDayShortTR(dateStr?: string | null): string {
  if (!dateStr) return ''
  try {
    return format(parseISO(String(dateStr).slice(0, 10)), 'EEE', { locale: tr })
  } catch {
    return ''
  }
}

// Supabase 1.000 satır limitini aşmak için parçalı veri çekici
async function fetchAllRows(
  supabase: any,
  table: string,
  selectStr: string,
  orderCol?: string,
  ascending = true
) {
  const all: any[] = []
  const pageSize = 1000
  let from = 0
  while (true) {
    let q = supabase.from(table).select(selectStr).range(from, from + pageSize - 1)
    if (orderCol) q = q.order(orderCol, { ascending })
    const { data, error } = await q
    if (error || !data || data.length === 0) break
    all.push(...data)
    if (data.length < pageSize) break
    from += pageSize
  }
  return all
}

interface AdminDeliveryCard {
  cardKey: string
  deliveryId: string
  displayDate: string
  eligibilityDate: string
  packageQuantity: number
  status: string
  freezePart: 'full' | 'saturday' | 'sunday'
  subtitle: string
}

function buildAdminDeliveryCards(deliveries: any[]): AdminDeliveryCard[] {
  const sorted = [...(deliveries || [])].sort((a, b) =>
    String(a.delivery_date || '').localeCompare(String(b.delivery_date || ''))
  )

  const cards: AdminDeliveryCard[] = []

  for (const del of sorted) {
    const dateStr = del.delivery_date
    const isSat = isSaturday(parseISO(dateStr))
    const qty = Number(del.package_quantity || 1)
    const noteUpper = String(del.delivery_note || '').toLocaleUpperCase('tr-TR')
    const isSundayStartOnly =
      isSat && qty === 1 && noteUpper.includes('PAZAR BAŞLANGIÇ')
    const isSundayOnlyLeft =
      isSat &&
      del.status === 'scheduled' &&
      qty === 1 &&
      !isSundayStartOnly &&
      noteUpper.includes('CMT DONDURULDU')

    if (isSundayStartOnly) {
      const sunStr = format(addDays(parseISO(dateStr), 1), 'yyyy-MM-dd')
      cards.push({
        cardKey: `${del.id}-sun-start`,
        deliveryId: del.id,
        displayDate: sunStr,
        eligibilityDate: dateStr,
        packageQuantity: 1,
        status: del.status,
        freezePart: 'full',
        subtitle:
          del.status === 'pending_payment'
            ? '1 Paket • Pazar Menüsü (Havale Bekliyor)'
            : del.status === 'frozen'
            ? 'Pazar Donduruldu (Pazar Başlangıç)'
            : '1 Paket • Pazar Menüsü (Cmt Teslim)',
      })
    } else if (isSat && del.status === 'scheduled' && qty === 2) {
      const sunStr = format(addDays(parseISO(dateStr), 1), 'yyyy-MM-dd')
      cards.push({
        cardKey: `${del.id}-sat`,
        deliveryId: del.id,
        displayDate: dateStr,
        eligibilityDate: dateStr,
        packageQuantity: 1,
        status: 'scheduled',
        freezePart: 'saturday',
        subtitle: '1 Paket • Cmt Menüsü',
      })
      cards.push({
        cardKey: `${del.id}-sun`,
        deliveryId: del.id,
        displayDate: sunStr,
        eligibilityDate: dateStr,
        packageQuantity: 1,
        status: 'scheduled',
        freezePart: 'sunday',
        subtitle: '1 Paket • Pazar Menüsü (Cmt Teslim)',
      })
    } else if (isSundayOnlyLeft) {
      const sunStr = format(addDays(parseISO(dateStr), 1), 'yyyy-MM-dd')
      cards.push({
        cardKey: `${del.id}-sat-frozen`,
        deliveryId: del.id,
        displayDate: dateStr,
        eligibilityDate: dateStr,
        packageQuantity: 1,
        status: 'frozen',
        freezePart: 'saturday',
        subtitle: 'Cmt Menüsü Donduruldu',
      })
      cards.push({
        cardKey: `${del.id}-sun-active`,
        deliveryId: del.id,
        displayDate: sunStr,
        eligibilityDate: dateStr,
        packageQuantity: 1,
        status: 'scheduled',
        freezePart: 'sunday',
        subtitle: '1 Paket • Pazar Menüsü (Cmt Teslim)',
      })
    } else {
      cards.push({
        cardKey: del.id,
        deliveryId: del.id,
        displayDate: dateStr,
        eligibilityDate: dateStr,
        packageQuantity: qty,
        status: del.status,
        freezePart: 'full',
        subtitle:
          del.status === 'pending_payment'
            ? `${qty} Paket • Havale Bekliyor`
            : del.status === 'frozen'
            ? del.delivery_note || 'Donduruldu'
            : `${qty} Paket • ${del.status}`,
      })
    }
  }

  return cards.sort((a, b) => a.displayDate.localeCompare(b.displayDate))
}

export default function AdminDashboardPage() {
  const [adminUser, setAdminUser] = useState<any | null>(null)
  const [loginEmail, setLoginEmail] = useState('')
  const [loginPassword, setLoginPassword] = useState('')
  const [loginLoading, setLoginLoading] = useState(false)

  const [activeSection, setActiveSection] = useState<AdminSection>('dashboard')
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [loading, setLoading] = useState(true)
  const [selectedDate, setSelectedDate] = useState<string>('')
  const [manualOrderOpen, setManualOrderOpen] = useState(false)
  const [detailOrder, setDetailOrder] = useState<any | null>(null)

  const [packages, setPackages] = useState<any[]>([])
  const [sliders, setSliders] = useState<any[]>([])
  const [cities, setCities] = useState<any[]>([])
  const [districts, setDistricts] = useState<any[]>([])
  const [neighborhoods, setNeighborhoods] = useState<any[]>([])
  const [orders, setOrders] = useState<any[]>([])
  const [deliveries, setDeliveries] = useState<any[]>([])
  const [calendarBlocks, setCalendarBlocks] = useState<any[]>([])
  const [navMenus, setNavMenus] = useState<any[]>([])
  const [corporatePages, setCorporatePages] = useState<any[]>([])
  const [faqs, setFaqs] = useState<any[]>([])
  const [adminUsersList, setAdminUsersList] = useState<any[]>([])
  const [contactMessages, setContactMessages] = useState<any[]>([])
  const [profiles, setProfiles] = useState<any[]>([])
  const [activityLogs, setActivityLogs] = useState<any[]>([])

  const [generalSettings, setGeneralSettings] = useState<any>({
    site_title: 'DietBox | Adrese Teslim Diyet Yemekleri Servisi',
    phone: '0 216 367 24 13',
    whatsapp: '905421482021',
    whatsapp_display: '0 542 148 20 21',
    whatsapp_message:
      'Merhaba DietBox, diyet paketleriniz ve mahalle teslimat saatleriniz hakkında bilgi almak istiyorum.',
    email: 'info@dietboxtr.com',
    address: 'Aydınevler Mah. Kırçiçeği Cad. 34854 Maltepe / İstanbul',
    working_hours: 'Pazartesi - Cumartesi: 06:00 - 18:00',
    delivery_hours_info: 'Teslimat Saatleri : Sabah 06:00 - 09:30 Arasıdır',
    instagram_url: 'https://www.instagram.com/dietboxtr/',
    facebook_url: 'https://www.facebook.com/dietboxtr/',
    top_announcement: 'Teslimat Saatleri : Sabah 06:00 - 09:30 Arasıdır',
    footer_about:
      'Diet Box taze ve besleyici gıda sağlayan, güvenilir kapıda teslimat hizmeti veren kendini sağlıklı beslenme konusunda geliştirmiş bir firmadır.',
    footer_copyright: 'Diet Box. © 2026. Her Hakkı Saklıdır.',
  })

  const [posConfig, setPosConfig] = useState<any>({
    ziraat_active: false,
    paytr_active: true,
    bank_transfer_active: true,
  })

  const [orderNumberPrefix, setOrderNumberPrefix] = useState<string>('DB-')

  const [editingPkg, setEditingPkg] = useState<any | null>(null)
  const [editingSlide, setEditingSlide] = useState<any | null>(null)
  const [selectedCustomer, setSelectedCustomer] = useState<any | null>(null)
  const [logFilter, setLogFilter] = useState('')

  const [orderSearch, setOrderSearch] = useState('')
  const [orderStatusFilter, setOrderStatusFilter] = useState<
    'all' | 'active' | 'pending_payment' | 'completed' | 'cancelled' | 'archived'
  >('all')
  const [orderSort, setOrderSort] = useState<
    'newest' | 'oldest' | 'end_date_asc' | 'start_date_desc'
  >('newest')
  const [orderPage, setOrderPage] = useState(1)
  const [orderPageSize, setOrderPageSize] = useState(25)

  const [customerSearch, setCustomerSearch] = useState('')
  const [customerFilter, setCustomerFilter] = useState<'all' | 'with_orders' | 'no_orders'>('all')
  const [customerSort, setCustomerSort] = useState<
    'spent_desc' | 'orders_desc' | 'newest_desc' | 'name_asc'
  >('spent_desc')
  const [customerPage, setCustomerPage] = useState(1)
  const [customerPageSize, setCustomerPageSize] = useState(25)

  const [customerMessages, setCustomerMessages] = useState<any[]>([])
  const [custMsgType, setCustMsgType] = useState<'customer' | 'internal'>('customer')
  const [custMsgContent, setCustMsgContent] = useState('')
  const [savingCustMsg, setSavingCustMsg] = useState(false)

  const [selectedCityFilter, setSelectedCityFilter] = useState<number>(1)
  const [selectedDistrictFilter, setSelectedDistrictFilter] = useState<number>(1)
  const [neighSearch, setNeighSearch] = useState('')
  const [editingNeigh, setEditingNeigh] = useState<any | null>(null)
  const [newCityName, setNewCityName] = useState('')
  const [newDistrictName, setNewDistrictName] = useState('')
  const [newDistrictSide, setNewDistrictSide] = useState('Anadolu Yakası')

  const [menuForm, setMenuForm] = useState<{
    id?: number
    parent_id: string
    title: string
    url: string
    sort_order: number
    is_active: boolean
  }>({ parent_id: '', title: '', url: '', sort_order: 1, is_active: true })

  const [faqForm, setFaqForm] = useState<{
    id?: number
    category: string
    question: string
    answer: string
    sort_order: number
    is_active: boolean
  }>({ category: 'Sipariş & Teslimat', question: '', answer: '', sort_order: 1, is_active: true })

  const [corpForm, setCorpForm] = useState<{
    id?: number
    slug: string
    title: string
    subtitle: string
    content: string
    meta_title: string
    meta_description: string
    sort_order: number
    is_active: boolean
  }>({
    slug: '',
    title: '',
    subtitle: '',
    content: '',
    meta_title: '',
    meta_description: '',
    sort_order: 1,
    is_active: true,
  })

  const [newAdminForm, setNewAdminForm] = useState({
    full_name: '',
    email: '',
    password_plain: '',
    role: 'editor',
  })

  const [blockDateInput, setBlockDateInput] = useState('')
  const [blockReasonInput, setBlockReasonInput] = useState('Resmi Tatil / Bayram')
  const [blockTypeInput, setBlockTypeInput] = useState<'holiday' | 'quota_full'>('holiday')
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null)

  useEffect(() => {
    setSelectedDate(format(getIstanbulNow().istanbulDayStart, 'yyyy-MM-dd'))
    fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'check_admin_session' }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.authenticated && data?.adminUser) {
          sessionStorage.setItem('dietbox_admin_session', JSON.stringify(data.adminUser))
          setAdminUser(data.adminUser)
        } else {
          sessionStorage.removeItem('dietbox_admin_session')
          setAdminUser(null)
        }
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    setOrderPage(1)
  }, [orderSearch, orderStatusFilter, orderSort, orderPageSize])

  useEffect(() => {
    setCustomerPage(1)
  }, [customerSearch, customerFilter, customerSort, customerPageSize])

  const fetchCustomerMessages = async (customer: any) => {
    if (!customer) {
      setCustomerMessages([])
      return
    }
    const res = await fetch('/api/admin/operations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'get_customer_messages',
        payload: {
          customerEmail: customer.email || '',
          customerPhone: customer.phone || '',
        },
      }),
    })
    const data = await res.json().catch(() => ({}))
    if (res.ok) setCustomerMessages(data.messages || [])
  }

  useEffect(() => {
    setCustMsgContent('')
    setCustMsgType('customer')
    if (selectedCustomer) {
      fetchCustomerMessages(selectedCustomer)
    } else {
      setCustomerMessages([])
    }
  }, [selectedCustomer])

  const fetchAllData = async () => {
    setLoading(true)
    const supabase = createClient()

    const [
      pkgRes,
      faqRes,
      slideRes,
      citRes,
      distRes,
      allNeighborhoods,
      allOrders,
      allDeliveries,
      blkRes,
      menuRes,
      corpRes,
      admRes,
      msgRes,
      genSetRes,
      posSetRes,
      ordPrefixRes,
      allProfiles,
      logRes,
    ] = await Promise.all([
      supabase.from('packages').select('*').order('sort_order'),
      supabase.from('faqs').select('*').order('sort_order'),
      supabase.from('sliders').select('*').order('sort_order'),
      supabase.from('cities').select('*').order('id'),
      supabase.from('districts').select('*').order('side').order('name'),
      fetchAllRows(supabase, 'neighborhoods', '*', 'name', true),
      fetchAllRows(supabase, 'orders', '*', 'created_at', false),
      fetchAllRows(supabase, 'order_deliveries', '*, orders(*)', 'delivery_date', true),
      supabase.from('calendar_blocks').select('*').order('blocked_date'),
      supabase.from('navigation_menus').select('*').order('sort_order'),
      supabase.from('corporate_pages').select('*').order('sort_order'),
      supabase.from('admin_users').select('*').order('id'),
      supabase.from('contact_messages').select('*').order('created_at', { ascending: false }),
      supabase.from('system_settings').select('value').eq('key', 'general_settings').single(),
      supabase.from('system_settings').select('value').eq('key', 'pos_config').single(),
      supabase.from('system_settings').select('value').eq('key', 'order_number_config').single(),
      fetchAllRows(supabase, 'profiles', '*', 'created_at', false),
      supabase.from('activity_logs').select('*').order('created_at', { ascending: false }).limit(500),
    ])

    setPackages(pkgRes.data || [])
    setFaqs(faqRes.data || [])
    setSliders(slideRes.data || [])
    setCities(citRes.data || [])
    setDistricts(distRes.data || [])
    setNeighborhoods(allNeighborhoods || [])
    const profileByEmail = new Map<string, any>()
    const profileByPhone = new Map<string, any>()
    ;(allProfiles || []).forEach((p: any) => {
      const em = String(p.email || '').trim().toLowerCase()
      const ph = String(p.phone || '').replace(/\D/g, '').slice(-10)
      if (em && !profileByEmail.has(em)) profileByEmail.set(em, p)
      if (ph.length >= 7 && !profileByPhone.has(ph)) profileByPhone.set(ph, p)
    })

    const enrichOrderWithProfile = (ord: any) => {
      if (!ord) return ord
      const em = String(ord.customer_email || '').trim().toLowerCase()
      const ph = String(ord.customer_phone || '').replace(/\D/g, '').slice(-10)
      const prof = (em && profileByEmail.get(em)) || (ph.length >= 7 && profileByPhone.get(ph))
      if (!prof) return ord
      return {
        ...ord,
        age: ord.age || prof.age || null,
      }
    }

    setOrders((allOrders || []).map(enrichOrderWithProfile))
    setDeliveries(
      (allDeliveries || []).map((d: any) => ({
        ...d,
        orders: enrichOrderWithProfile(d.orders),
      }))
    )
    setCalendarBlocks(blkRes.data || [])
    setNavMenus(menuRes.data || [])
    setCorporatePages(corpRes.data || [])
    setAdminUsersList(admRes.data || [])
    setContactMessages(msgRes.data || [])
    setProfiles(allProfiles || [])

    try {
      const trackRes = await fetch('/api/track', { cache: 'no-store' })
      const trackJson = await trackRes.json()
      setActivityLogs(trackJson.logs || logRes.data || [])
    } catch {
      setActivityLogs(logRes.data || [])
    }

    if (genSetRes.data?.value) setGeneralSettings(genSetRes.data.value)
    if (posSetRes.data?.value) setPosConfig(posSetRes.data.value)
    if (ordPrefixRes.data?.value?.prefix) setOrderNumberPrefix(ordPrefixRes.data.value.prefix)

    setLoading(false)
  }

  useEffect(() => {
    if (adminUser) {
      fetchAllData()
    }
  }, [adminUser])

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoginLoading(true)
    try {
      const res = await fetch('/api/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'admin_login',
          payload: { email: loginEmail, password: loginPassword },
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        alert(data.error || 'Giriş yapılamadı.')
        setLoginLoading(false)
        return
      }
      sessionStorage.setItem('dietbox_admin_session', JSON.stringify(data.adminUser))
      setAdminUser(data.adminUser)
    } catch {
      alert('Sunucu bağlantı hatası.')
    } finally {
      setLoginLoading(false)
    }
  }

  const nonArchivedOrders = useMemo(
    () => orders.filter((o) => !o.is_archived),
    [orders]
  )

  const handleToggleArchiveOrder = async (order: any) => {
    const nextArchived = !order.is_archived
    const msg = nextArchived
      ? `${order.order_number} (${order.customer_name}) siparişini arşive kaldırmak istiyor musunuz?\nArşivlenen siparişler sevkiyat, ciro ve aktif listelerden gizlenir; istediğiniz zaman Arşiv sekmesinden geri alabilirsiniz.`
      : `${order.order_number} (${order.customer_name}) siparişini arşivden çıkarıp eski durumuna geri almak istiyor musunuz?`
    if (!confirm(msg)) return

    const res = await fetch('/api/admin/operations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'toggle_archive_order',
        payload: { orderId: order.id, isArchived: nextArchived },
      }),
    })
    if (res.ok) {
      fetchAllData()
    } else {
      const data = await res.json().catch(() => ({}))
      alert(data.error || 'Arşivleme işlemi yapılamadı.')
    }
  }

  const dailyDispatchList = useMemo(() => {
    return deliveries
      .filter(
        (d) =>
          d.delivery_date === selectedDate &&
          !d.orders?.is_archived &&
          ['scheduled', 'preparing', 'delivered'].includes(d.status)
      )
      .sort((a, b) => {
        const distA = a.orders?.district_name || ''
        const distB = b.orders?.district_name || ''
        if (distA !== distB) return distA.localeCompare(distB, 'tr')
        return (a.orders?.neighborhood_name || '').localeCompare(
          b.orders?.neighborhood_name || '',
          'tr'
        )
      })
  }, [deliveries, selectedDate])

  const orderStatusCounts = useMemo(() => {
    return {
      all: nonArchivedOrders.length,
      active: nonArchivedOrders.filter((o) => o.status === 'active').length,
      pending_payment: nonArchivedOrders.filter((o) => o.status === 'pending_payment').length,
      completed: nonArchivedOrders.filter((o) => o.status === 'completed').length,
      cancelled: nonArchivedOrders.filter((o) => o.status === 'cancelled').length,
      archived: orders.filter((o) => Boolean(o.is_archived)).length,
    }
  }, [orders, nonArchivedOrders])

  const filteredAndSortedOrders = useMemo(() => {
    const q = normalizeSearchTR(orderSearch)
    const filtered = orders.filter((o) => {
      if (orderStatusFilter === 'archived') {
        if (!o.is_archived) return false
      } else {
        if (o.is_archived) return false
        if (orderStatusFilter !== 'all' && o.status !== orderStatusFilter) return false
      }
      if (!q) return true
      return (
        normalizeSearchTR(o.order_number).includes(q) ||
        normalizeSearchTR(o.customer_name).includes(q) ||
        normalizeSearchTR(o.customer_phone).includes(q) ||
        normalizeSearchTR(o.customer_email).includes(q) ||
        normalizeSearchTR(o.package_title).includes(q) ||
        normalizeSearchTR(o.district_name).includes(q) ||
        normalizeSearchTR(o.neighborhood_name).includes(q)
      )
    })

    const sorted = [...filtered]
    if (orderSort === 'newest') {
      sorted.sort((a, b) => {
        const cCmp = String(b.created_at || '').localeCompare(String(a.created_at || ''))
        if (cCmp !== 0) return cCmp
        return String(b.order_number || '').localeCompare(String(a.order_number || ''), undefined, {
          numeric: true,
        })
      })
    } else if (orderSort === 'oldest') {
      sorted.sort((a, b) => {
        const cCmp = String(a.created_at || '').localeCompare(String(b.created_at || ''))
        if (cCmp !== 0) return cCmp
        return String(a.order_number || '').localeCompare(String(b.order_number || ''), undefined, {
          numeric: true,
        })
      })
    } else if (orderSort === 'end_date_asc') {
      sorted.sort((a, b) =>
        String(a.estimated_end_date || '9999-12-31').localeCompare(
          String(b.estimated_end_date || '9999-12-31')
        )
      )
    } else if (orderSort === 'start_date_desc') {
      sorted.sort((a, b) => String(b.start_date || '').localeCompare(String(a.start_date || '')))
    }

    return sorted
  }, [orders, orderSearch, orderStatusFilter, orderSort])

  const totalOrderPages = Math.max(1, Math.ceil(filteredAndSortedOrders.length / orderPageSize))
  const paginatedOrders = useMemo(() => {
    const start = (orderPage - 1) * orderPageSize
    return filteredAndSortedOrders.slice(start, start + orderPageSize)
  }, [filteredAndSortedOrders, orderPage, orderPageSize])

  const stats = useMemo(() => {
    const validRevenueOrders = nonArchivedOrders.filter(
      (o) =>
        o.status !== 'cancelled' &&
        !(o.payment_method === 'paytr' && (o.status === 'pending_payment' || o.payment_status === 'failed'))
    )
    const totalRevenue = validRevenueOrders.reduce((s, o) => s + Number(o.grand_total || 0), 0)
    const activeOrdersCount = nonArchivedOrders.filter((o) => o.status === 'active').length
    const todayPackages = dailyDispatchList.reduce((s, d) => s + Number(d.package_quantity || 1), 0)

    const today = new Date()
    const expiringSoon = nonArchivedOrders.filter((o) => {
      if (!o.estimated_end_date || o.status !== 'active') return false
      const diff = differenceInCalendarDays(parseISO(o.estimated_end_date), today)
      return diff >= 0 && diff <= 3
    })

    const customerMap = new Map<string, any>()
    const phoneKeyMap = new Map<string, string>()
    const emailKeyMap = new Map<string, string>()

    const getPhoneLast10 = (v?: string | null) => {
      const d = String(v || '').replace(/\D/g, '').slice(-10)
      return d.length >= 7 ? d : ''
    }

    validRevenueOrders.forEach((o) => {
      const em = String(o.customer_email || '').trim().toLowerCase()
      const ph = getPhoneLast10(o.customer_phone)
      const existingKey =
        (em && emailKeyMap.get(em)) || (ph && phoneKeyMap.get(ph)) || null
      const key = existingKey || em || ph || String(o.customer_name || '').toLowerCase()
      if (!key) return

      if (!customerMap.has(key)) {
        customerMap.set(key, {
          name: o.customer_name,
          phone: o.customer_phone,
          email: o.customer_email,
          district: o.district_name,
          neighborhood: o.neighborhood_name,
          address: o.full_address,
          height: o.height_cm,
          weight: o.weight_kg,
          notes: o.order_note,
          orderCount: 1,
          totalSpent: Number(o.grand_total || 0),
          createdAt: o.created_at || '',
        })
      } else {
        const existing = customerMap.get(key)
        existing.orderCount += 1
        existing.totalSpent += Number(o.grand_total || 0)
        if (!existing.email && o.customer_email) existing.email = o.customer_email
        if ((!existing.phone || existing.phone === '-') && o.customer_phone)
          existing.phone = o.customer_phone
        if (!existing.district && o.district_name) existing.district = o.district_name
        if (!existing.neighborhood && o.neighborhood_name) existing.neighborhood = o.neighborhood_name
        if (!existing.height && o.height_cm) existing.height = o.height_cm
        if (!existing.weight && o.weight_kg) existing.weight = o.weight_kg
      }

      if (em) emailKeyMap.set(em, key)
      if (ph) phoneKeyMap.set(ph, key)
    })

    profiles.forEach((p) => {
      const em = String(p.email || '').trim().toLowerCase()
      const ph = getPhoneLast10(p.phone)
      const existingKey =
        (em && emailKeyMap.get(em)) || (ph && phoneKeyMap.get(ph)) || null

      if (existingKey && customerMap.has(existingKey)) {
        const existing = customerMap.get(existingKey)
        if (!existing.email && p.email) existing.email = p.email
        if ((!existing.phone || existing.phone === '-') && p.phone) existing.phone = p.phone
        if (!existing.height && p.height_cm) existing.height = p.height_cm
        if (!existing.weight && p.weight_kg) existing.weight = p.weight_kg
        if (!existing.notes && (p.allergies || p.allergy_notes))
          existing.notes = p.allergies || p.allergy_notes
        return
      }

      const key = em || ph || String(p.full_name || p.id || '').toLowerCase()
      if (!key) return
      customerMap.set(key, {
        name: p.full_name || 'Kayıtlı Üye',
        phone: p.phone || '-',
        email: p.email || null,
        district: p.district || '-',
        neighborhood: p.neighborhood || '-',
        address: p.full_address || '-',
        height: p.height_cm || null,
        weight: p.weight_kg || null,
        notes: p.allergies || p.allergy_notes || null,
        orderCount: 0,
        totalSpent: 0,
        createdAt: p.created_at || '',
      })
      if (em) emailKeyMap.set(em, key)
      if (ph) phoneKeyMap.set(ph, key)
    })

    return {
      totalRevenue,
      activeOrdersCount,
      todayPackages,
      expiringSoon,
      customers: Array.from(customerMap.values()),
    }
  }, [nonArchivedOrders, profiles, dailyDispatchList])

  const filteredAndSortedCustomers = useMemo(() => {
    const q = normalizeSearchTR(customerSearch)
    const filtered = stats.customers.filter((c) => {
      if (customerFilter === 'with_orders' && (c.orderCount || 0) === 0) return false
      if (customerFilter === 'no_orders' && (c.orderCount || 0) > 0) return false
      if (!q) return true
      return (
        normalizeSearchTR(c.name).includes(q) ||
        normalizeSearchTR(c.phone).includes(q) ||
        normalizeSearchTR(c.email).includes(q) ||
        normalizeSearchTR(c.district).includes(q) ||
        normalizeSearchTR(c.neighborhood).includes(q)
      )
    })

    const sorted = [...filtered]
    if (customerSort === 'spent_desc') {
      sorted.sort((a, b) => (b.totalSpent || 0) - (a.totalSpent || 0))
    } else if (customerSort === 'orders_desc') {
      sorted.sort((a, b) => (b.orderCount || 0) - (a.orderCount || 0))
    } else if (customerSort === 'newest_desc') {
      sorted.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
    } else {
      sorted.sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'tr'))
    }
    return sorted
  }, [stats.customers, customerSearch, customerFilter, customerSort])

  const totalCustomerPages = Math.max(
    1,
    Math.ceil(filteredAndSortedCustomers.length / customerPageSize)
  )
  const paginatedCustomers = useMemo(() => {
    const start = (customerPage - 1) * customerPageSize
    return filteredAndSortedCustomers.slice(start, start + customerPageSize)
  }, [filteredAndSortedCustomers, customerPage, customerPageSize])

  const handleExportExcel = () => {
    exportStyledDispatchExcel(dailyDispatchList, selectedDate, deliveries)
  }

  const openEditPackageModal = (pkg?: any) => {
    if (pkg) {
      const defaultTiers =
        pkg.custom_duration_prices && pkg.custom_duration_prices.length > 0
          ? pkg.custom_duration_prices
          : [
              { days: 5, label: '5 Günlük Paket', total_price: pkg.daily_base_price * 5 },
              { days: 10, label: '10 Günlük Paket', total_price: pkg.daily_base_price * 10 },
              { days: 14, label: '14 Günlük Paket', total_price: pkg.daily_base_price * 14 },
              { days: 20, label: '20 Günlük Paket', total_price: pkg.daily_base_price * 20 },
              { days: 30, label: '30 Günlük Paket', total_price: pkg.daily_base_price * 30 },
            ]

      const defaultMenu =
        pkg.sample_menu_table && pkg.sample_menu_table.length > 0
          ? pkg.sample_menu_table
          : [
              {
                day: 'Örnek Günlük Menü',
                meals: [
                  { title: 'Sabah', desc: '', kcal: '' },
                  { title: 'Öğle', desc: '', kcal: '' },
                  { title: 'Akşam', desc: '', kcal: '' },
                ],
              },
            ]

      setEditingPkg({
        ...pkg,
        sort_order: pkg.sort_order ?? packages.length + 1,
        is_popular: Boolean(pkg.is_popular),
        meta_title: pkg.meta_title || '',
        meta_description: pkg.meta_description || '',
        custom_duration_prices: JSON.parse(JSON.stringify(defaultTiers)),
        sample_menu_table: JSON.parse(JSON.stringify(defaultMenu)),
      })
    } else {
      setEditingPkg({
        id: null,
        slug: '',
        title: '',
        category: 'Diyet Paketleri',
        daily_base_price: 1100,
        short_description: '',
        full_description: '',
        meta_title: '',
        meta_description: '',
        calories_range: '1200 / 1500 / 1800 kcal',
        protein_info: 'Dengeli Makro',
        meal_count_text: '3 Ana + 2 Ara Öğün',
        cover_image: '',
        sort_order: packages.length + 1,
        is_active: true,
        is_popular: false,
        custom_duration_prices: [
          { days: 5, label: '5 Günlük Paket', total_price: 5500 },
          { days: 10, label: '10 Günlük Paket', total_price: 11000 },
          { days: 14, label: '14 Günlük Paket', total_price: 15400 },
          { days: 20, label: '20 Günlük Paket', total_price: 22000 },
          { days: 30, label: '30 Günlük Paket', total_price: 33000 },
        ],
        sample_menu_table: [
          {
            day: 'Örnek Günlük Menü',
            meals: [
              { title: 'Sabah', desc: '', kcal: '' },
              { title: 'Öğle', desc: '', kcal: '' },
              { title: 'Akşam', desc: '', kcal: '' },
            ],
          },
        ],
      })
    }
  }

  const handleSavePackageModal = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!editingPkg) return
    const autoSlug = editingPkg.slug || slugifyTR(editingPkg.title)

    const res = await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'save_package_full',
        payload: { ...editingPkg, slug: autoSlug },
      }),
    })
    if (res.ok) {
      alert('Paket, kademeli fiyatlar ve örnek menü kaydedildi!')
      setEditingPkg(null)
      fetchAllData()
    } else {
      const err = await res.json()
      alert(err.error || 'Hata oluştu')
    }
  }

  const handleMovePackage = async (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction
    if (targetIdx < 0 || targetIdx >= packages.length) return

    const reordered = [...packages]
    const [moved] = reordered.splice(index, 1)
    reordered.splice(targetIdx, 0, moved)

    const items = reordered.map((p, idx) => ({ id: p.id, sort_order: idx + 1 }))
    setPackages(reordered.map((p, idx) => ({ ...p, sort_order: idx + 1 })))

    await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'reorder_packages',
        payload: { items },
      }),
    })
  }

  const handleTogglePopular = async (pkg: any) => {
    const nextVal = !pkg.is_popular
    setPackages((prev) =>
      prev.map((p) => (p.id === pkg.id ? { ...p, is_popular: nextVal } : p))
    )
    await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'toggle_package_popular',
        payload: { id: pkg.id, is_popular: nextVal },
      }),
    })
  }

  const navItems: { id: AdminSection; label: string; icon: any; badge?: number }[] = [
    { id: 'dashboard', label: 'Gösterge Paneli', icon: LayoutDashboard },
    { id: 'orders', label: 'Siparişler & Dondurma', icon: ShoppingBag, badge: nonArchivedOrders.length },
    { id: 'member_board', label: 'Üye Takip Panosu', icon: ClipboardList, badge: stats.activeOrdersCount },
    { id: 'dispatch', label: 'Günlük Sevkiyat & Excel', icon: Truck, badge: dailyDispatchList.length },
    { id: 'weekly_menus', label: 'Haftalık Menüler (Word)', icon: FileText },
    { id: 'calendar', label: 'Tatil & Kota Kapatma', icon: CalendarOff },
    { id: 'locations', label: 'İl / İlçe / Mahalle Lojistik', icon: MapPin, badge: neighborhoods.length },
    { id: 'products', label: 'Ürünler & Paket Fiyatları', icon: Package, badge: packages.length },
    { id: 'addons', label: 'Ek Ürünler (Add-ons)', icon: PlusCircle },
    { id: 'coupons', label: 'Kupon Kodları', icon: Tag },
    { id: 'customers', label: 'Müşteriler & Mesajlar', icon: Users, badge: stats.customers.length },
    { id: 'logs', label: 'Aktivite & Gezinme Logları', icon: Activity, badge: activityLogs.length },
    { id: 'sliders', label: 'Anasayfa Slider (Resim/Video)', icon: Images, badge: sliders.length },
    { id: 'popups', label: 'Popup Duyuru Yönetimi', icon: Megaphone },
    { id: 'suppliers', label: 'Tedarikçilerimiz (Logolar)', icon: Award },
    { id: 'faqs', label: 'Sıkça Sorulanlar (SSS)', icon: HelpCircle, badge: faqs.length },
    { id: 'blog', label: 'Blog & Kategoriler', icon: BookOpen },
    { id: 'menus', label: 'Menü Yöneticisi', icon: MenuIcon, badge: navMenus.length },
    { id: 'corporate', label: 'Kurumsal Sayfalar', icon: FileText, badge: corporatePages.length },
    { id: 'admins', label: 'Yetkili Kullanıcılar', icon: ShieldAlert, badge: adminUsersList.length },
    { id: 'settings', label: 'Genel Ayarlar & WhatsApp', icon: Settings },
    { id: 'tracking', label: 'SEO, Analitik & Piksel (Site Kit)', icon: BarChart3 },
  ]

  const filteredDistrictsByCity = useMemo(
    () => districts.filter((d) => d.city_id === selectedCityFilter),
    [districts, selectedCityFilter]
  )

  const filteredNeighborhoods = useMemo(() => {
    return neighborhoods.filter((n) => {
      const matchDist = n.district_id === selectedDistrictFilter
      const matchSearch =
        !neighSearch.trim() ||
        n.name.toLowerCase().includes(neighSearch.toLowerCase()) ||
        (n.delivery_time_note || '').toLowerCase().includes(neighSearch.toLowerCase())
      return matchDist && matchSearch
    })
  }, [neighborhoods, selectedDistrictFilter, neighSearch])

  const todayIstanbulStr = format(getIstanbulNow().istanbulDayStart, 'yyyy-MM-dd')

  if (!adminUser) {
    return (
      <main className="min-h-screen bg-slate-950 flex items-center justify-center p-4">
        <div className="bg-white rounded-3xl max-w-md w-full p-8 shadow-2xl space-y-6">
          <div className="text-center space-y-1">
            <div className="text-2xl font-black tracking-tight">
              <span className="text-[#51a885]">ELA</span>{' '}
              <span className="text-slate-900">Teknoloji &amp; Tasarım</span>
            </div>
            <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-slate-400">
              CYBER PANEL V2.0 • DietBox
            </p>
          </div>

          <form onSubmit={handleAdminLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Yetkili E-Posta Adresi
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                <input
                  type="email"
                  required
                  placeholder="admin@eladesign.org"
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  className="w-full border border-slate-300 rounded-xl pl-10 pr-4 py-2.5 text-sm text-slate-900"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Şifre</label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                <input
                  type="password"
                  required
                  placeholder="••••••••"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  className="w-full border border-slate-300 rounded-xl pl-10 pr-4 py-2.5 text-sm text-slate-900"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loginLoading}
              className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold py-3.5 rounded-xl text-sm transition cursor-pointer"
            >
              {loginLoading ? 'Doğrulanıyor...' : 'Panele Güvenli Giriş Yap'}
            </button>
          </form>

          <div className="text-center pt-2 border-t border-slate-100">
            <Link href="/" className="text-xs font-semibold text-slate-500 hover:text-emerald-600">
              &larr; Site Ön Yüzüne Dön
            </Link>
          </div>
        </div>
      </main>
    )
  }

  return (
    <div className="min-h-screen bg-slate-100 flex text-slate-900">
      {sidebarOpen && (
        <div
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 bg-slate-950/60 z-40 lg:hidden"
        />
      )}

      {/* SOL YAN MENÜ */}
      <aside
        className={`fixed lg:sticky lg:top-0 lg:h-screen shrink-0 inset-y-0 left-0 z-50 w-72 bg-slate-900 text-slate-200 flex flex-col transition-transform duration-300 print:hidden ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="p-5 border-b border-slate-800 flex items-center justify-between">
          <div className="space-y-1">
            <div className="text-base font-black tracking-tight leading-none">
              <span className="text-[#5ed3c6]">ELA</span>{' '}
              <span className="text-white">Teknoloji &amp; Tasarım</span>
            </div>
            <span className="block text-[10px] font-bold tracking-[0.22em] text-[#5ed3c6] uppercase">
              CYBER PANEL V2.0
            </span>
            <span className="block text-[11px] font-medium text-slate-400 pt-1">
              {adminUser.full_name} • DietBox
            </span>
          </div>
          <button
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden text-slate-400 hover:text-white p-1"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon
            const active = activeSection === item.id
            return (
              <button
                key={item.id}
                onClick={() => {
                  setActiveSection(item.id)
                  setSidebarOpen(false)
                }}
                className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                  active
                    ? 'bg-emerald-600 text-white shadow-lg'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="w-4 h-4 shrink-0" />
                  {item.label}
                </span>
                {item.badge !== undefined && (
                  <span
                    className={`text-[10px] px-2 py-0.5 rounded-full font-extrabold ${
                      active ? 'bg-white text-emerald-900' : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            )
          })}
        </nav>

        <div className="p-4 border-t border-slate-800 space-y-2">
          <Link
            href="/kurye"
            target="_blank"
            rel="noopener noreferrer"
            className="w-full bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 text-xs font-bold py-2.5 px-3 rounded-xl flex items-center justify-center gap-2 transition"
          >
            <Truck className="w-4 h-4" />
            Kurye Mobil Saha Ekranı
            <ExternalLink className="w-3.5 h-3.5" />
          </Link>
          <div className="grid grid-cols-2 gap-2">
            <Link
              href="/"
              target="_blank"
              rel="noopener noreferrer"
              className="bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold py-2 px-3 rounded-xl flex items-center justify-center gap-1.5"
            >
              <Globe className="w-3.5 h-3.5" />
              Siteyi Gör
            </Link>
            <button
              onClick={async () => {
                await fetch('/api/admin', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ action: 'admin_logout' }),
                }).catch(() => {})
                sessionStorage.removeItem('dietbox_admin_session')
                setAdminUser(null)
              }}
              className="bg-red-950/60 hover:bg-red-900 text-red-200 text-xs font-semibold py-2 px-3 rounded-xl flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Çıkış
            </button>
          </div>
        </div>
      </aside>

      {/* SAĞ ANA İÇERİK */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="bg-white border-b border-slate-200 h-16 px-4 sm:px-8 flex items-center justify-between sticky top-0 z-30 print:hidden">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-lg bg-slate-100 text-slate-700"
            >
              <MenuIcon className="w-5 h-5" />
            </button>
            <h1 className="text-base sm:text-lg font-extrabold text-slate-900">
              {navItems.find((i) => i.id === activeSection)?.label}
            </h1>
          </div>

          <div className="flex items-center gap-3 text-xs">
            <span className="hidden sm:inline-flex items-center gap-1.5 bg-emerald-50 text-emerald-800 border border-emerald-200 px-3 py-1.5 rounded-full font-semibold">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              {loading
                ? 'Veriler yükleniyor...'
                : `${packages.length} Paket • ${nonArchivedOrders.length} Sipariş • ${stats.customers.length} Müşteri`}
            </span>
          </div>
        </header>

        <main className="p-4 sm:p-8 space-y-6 max-w-7xl w-full mx-auto">
          {/* 1. GÖSTERGE PANELİ */}
          {activeSection === 'dashboard' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
                  <span className="text-xs font-bold text-slate-400 uppercase">Toplam Ciro</span>
                  <p className="text-2xl font-extrabold text-slate-900 mt-1">
                    {formatTRY(stats.totalRevenue)}
                  </p>
                  <span className="text-xs text-emerald-600 font-semibold">
                    {nonArchivedOrders.length} Toplam Sipariş
                  </span>
                </div>

                <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
                  <span className="text-xs font-bold text-slate-400 uppercase">
                    Seçili Gün ({formatDateTR(selectedDate)}) Sevkiyat
                  </span>
                  <p className="text-2xl font-extrabold text-emerald-600 mt-1">
                    {stats.todayPackages} Paket
                  </p>
                  <span className="text-xs text-slate-500">
                    {dailyDispatchList.length} Ayrı Adres
                  </span>
                </div>

                <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
                  <span className="text-xs font-bold text-slate-400 uppercase">
                    Kayıtlı Müşteri (CRM)
                  </span>
                  <p className="text-2xl font-extrabold text-slate-900 mt-1">
                    {stats.customers.length} Kişi
                  </p>
                  <span className="text-xs text-slate-500">
                    {stats.activeOrdersCount} Aktif Abonelik
                  </span>
                </div>

                <div className="bg-amber-50 p-5 rounded-2xl border border-amber-200 shadow-sm">
                  <span className="text-xs font-bold text-amber-800 uppercase flex items-center gap-1.5">
                    <BellRing className="w-4 h-4 text-amber-600" />
                    Paketi Bitecekler
                  </span>
                  <p className="text-2xl font-extrabold text-amber-900 mt-1">
                    {stats.expiringSoon.length} Müşteri
                  </p>
                  <span className="text-xs text-amber-700">Son 3 güne giren paketler</span>
                </div>
              </div>

              <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-extrabold text-slate-900">Güncel Aktif &amp; Bekleyen Siparişler</h3>
                  <button
                    onClick={() => setActiveSection('orders')}
                    className="text-xs font-bold text-emerald-600 hover:underline cursor-pointer"
                  >
                    Tüm Siparişleri Yönet &rarr;
                  </button>
                </div>
                <div className="divide-y divide-slate-100 text-xs">
                  {nonArchivedOrders
                    .filter((o) => o.status === 'active' || o.status === 'pending_payment')
                    .slice(0, 15)
                    .map((o) => (
                      <div key={o.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="font-extrabold text-slate-900">
                            {o.order_number} — {o.customer_name} ({o.customer_phone})
                          </span>
                          {o.status === 'pending_payment' && (
                            <span
                              className={`ml-2 text-[10px] font-extrabold px-2 py-0.5 rounded-full border ${
                                o.payment_method === 'paytr'
                                  ? 'bg-red-100 text-red-800 border-red-300'
                                  : 'bg-amber-100 text-amber-900 border-amber-300'
                              }`}
                            >
                              {o.payment_method === 'paytr'
                                ? 'Ödeme Tamamlanamadı (PayTR)'
                                : 'Havale Onayı Bekliyor'}
                            </span>
                          )}
                          <p className="text-slate-500 mt-0.5">
                            {o.package_title} ({o.duration_days} Gün) • {o.district_name} /{' '}
                            {o.neighborhood_name} • Başlangıç: {formatDateTR(o.start_date)}
                          </p>
                        </div>
                        <span className="font-extrabold text-emerald-700 text-sm">
                          {formatTRY(o.grand_total)}
                        </span>
                      </div>
                    ))}
                </div>
              </div>
            </div>
          )}

          {/* 1.5 ÜYE TAKİP PANOSU */}
          {activeSection === 'member_board' && (
            <MemberTrackingBoard
              orders={nonArchivedOrders}
              deliveries={deliveries.filter((d) => !d.orders?.is_archived)}
              packages={packages}
              onOpenManualOrder={() => setManualOrderOpen(true)}
              onRefresh={fetchAllData}
            />
          )}

          {/* 2. GÜNLÜK SEVKİYAT & EXCEL */}
          {activeSection === 'dispatch' && (
            <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
                <div>
                  <h2 className="text-lg font-extrabold text-slate-900">
                    Günlük Mutfak ve Kurye Sevkiyat Listesi
                  </h2>
                  <p className="text-xs text-slate-500">
                    Tarih seçerek o gün çıkacak paketleri görüntüleyebilir, 80x80mm termal etiket yazdırabilir veya renkli Excel (.xlsx) olarak indirebilirsiniz.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3 print:hidden">
                  <input
                    type="date"
                    value={selectedDate}
                    onChange={(e) => setSelectedDate(e.target.value)}
                    className="border border-slate-300 rounded-xl px-3.5 py-2 text-sm font-semibold"
                  />
                  <button
                    onClick={handleExportExcel}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-4 py-2.5 rounded-xl flex items-center gap-2 cursor-pointer"
                  >
                    <FileSpreadsheet className="w-4 h-4" />
                    Excel (.xlsx) İndir
                  </button>
                  <button
                    type="button"
                    onClick={() => printDispatchLabels80x80(dailyDispatchList, selectedDate, fetchAllData)}
                    disabled={dailyDispatchList.length === 0}
                    className="bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-white text-xs font-bold px-4 py-2.5 rounded-xl flex items-center gap-2 cursor-pointer"
                  >
                    <Tag className="w-4 h-4" />
                    Etiket Yazdır (80x80mm)
                  </button>
                  <button
                    onClick={() => window.print()}
                    className="bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold px-4 py-2.5 rounded-xl flex items-center gap-2 cursor-pointer"
                  >
                    <Printer className="w-4 h-4" />
                    PDF / Yazdır
                  </button>
                </div>
              </div>

              {dailyDispatchList.length === 0 ? (
                <div className="text-center py-12 text-slate-500 text-sm">
                  <strong>{formatDateTR(selectedDate)}</strong> tarihinde planlanmış sevkiyat bulunmuyor.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs sm:text-sm">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                        <th className="p-3">#</th>
                        <th className="p-3">İlçe / Mahalle</th>
                        <th className="p-3">Müşteri &amp; Telefon</th>
                        <th className="p-3">Diyet Paketi</th>
                        <th className="p-3">Adet</th>
                        <th className="p-3">Alerjen / Not</th>
                        <th className="p-3">Açık Adres</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {dailyDispatchList.map((item, idx) => (
                        <tr key={item.id} className="hover:bg-slate-50">
                          <td className="p-3 font-bold text-slate-500">{idx + 1}</td>
                          <td className="p-3">
                            <strong className="block text-slate-900">
                              {item.orders?.district_name}
                            </strong>
                            <span className="text-xs text-emerald-700 font-semibold">
                              {item.orders?.neighborhood_name}
                            </span>
                          </td>
                          <td className="p-3">
                            <strong className="block text-slate-900">
                              {item.orders?.customer_name}
                            </strong>
                            <span className="text-xs text-slate-500">
                              {item.orders?.customer_phone}
                            </span>
                          </td>
                          <td className="p-3 font-semibold">{item.orders?.package_title}</td>
                          <td className="p-3">
                            {item.package_quantity > 1 ? (
                              <span className="bg-amber-100 text-amber-900 border border-amber-300 font-extrabold px-2.5 py-1 rounded text-xs">
                                {item.package_quantity} PAKET (C.tesi Çift!)
                              </span>
                            ) : (
                              <span className="bg-emerald-50 text-emerald-700 font-semibold px-2.5 py-1 rounded text-xs">
                                1 Paket
                              </span>
                            )}
                          </td>
                          <td className="p-3 text-xs text-red-600 font-medium">
                            {item.orders?.order_note || '-'}
                          </td>
                          <td className="p-3 text-xs text-slate-600 max-w-xs">
                            {item.orders?.full_address}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* 3. ÜRÜNLER VE BAĞIMSIZ PERİYOT FİYATLARI */}
          {activeSection === 'products' && (
            <div className="space-y-6">
              <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-extrabold text-slate-900">
                    Diyet &amp; Detoks Paketleri ({packages.length} Ürün)
                  </h2>
                  <p className="text-xs text-slate-500">
                    Oklarla paket sırasını anlık değiştirebilir, yıldız ikonuyla popüler paketleri öne çıkarabilirsiniz.
                  </p>
                </div>
                <button
                  onClick={() => openEditPackageModal()}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-4 py-2.5 rounded-xl flex items-center gap-2 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Yeni Paket Ekle
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {packages.map((pkg, pkgIdx) => {
                  const tiers = pkg.custom_duration_prices || []
                  return (
                    <div
                      key={pkg.id}
                      className={`bg-white rounded-2xl p-5 border shadow-sm flex flex-col justify-between gap-4 ${
                        pkg.is_popular ? 'border-amber-400 ring-1 ring-amber-300' : 'border-slate-200'
                      }`}
                    >
                      <div className="flex items-start gap-4">
                        <img
                          src={
                            pkg.cover_image ||
                            'https://www.dietboxtr.com/wp-content/uploads/2020/07/dietbox-19.jpg'
                          }
                          alt={pkg.title}
                          className="w-20 h-20 rounded-xl object-cover bg-slate-100 shrink-0 border border-slate-200"
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[10px] font-black bg-slate-900 text-white px-2 py-0.5 rounded">
                              #{pkgIdx + 1}
                            </span>
                            <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded">
                              {pkg.category}
                            </span>
                            {pkg.is_popular && (
                              <span className="text-[10px] font-black bg-amber-300 text-slate-950 px-2 py-0.5 rounded inline-flex items-center gap-1">
                                <Star className="w-3 h-3 fill-slate-950" />
                                Popüler
                              </span>
                            )}
                          </div>
                          <h3 className="font-extrabold text-slate-900 text-base truncate mt-1">
                            {pkg.title}
                          </h3>
                          <p className="text-xs text-slate-500 line-clamp-2 mt-0.5">
                            {pkg.short_description}
                          </p>
                        </div>
                      </div>

                      <div className="bg-slate-50 p-3 rounded-xl border border-slate-200/80">
                        <span className="text-[11px] font-bold text-slate-500 block mb-1.5">
                          Tanımlı Periyot &amp; Paket Fiyatları:
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {tiers.map((t: any, idx: number) => (
                            <span
                              key={idx}
                              className="text-[11px] bg-white border border-slate-200 px-2.5 py-1 rounded-lg font-semibold text-slate-800"
                            >
                              <strong>{t.label || `${t.days} Gün`}:</strong> {formatTRY(t.total_price)}
                            </span>
                          ))}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={pkgIdx === 0}
                            onClick={() => handleMovePackage(pkgIdx, -1)}
                            title="Bir Sıra Yukarı Taşı"
                            className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={pkgIdx === packages.length - 1}
                            onClick={() => handleMovePackage(pkgIdx, 1)}
                            title="Bir Sıra Aşağı Taşı"
                            className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleTogglePopular(pkg)}
                            className={`text-[11px] font-bold px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1 cursor-pointer transition ${
                              pkg.is_popular
                                ? 'bg-amber-300 text-slate-950'
                                : 'bg-slate-100 text-slate-600 hover:bg-amber-100'
                            }`}
                          >
                            <Star className={`w-3.5 h-3.5 ${pkg.is_popular ? 'fill-slate-950' : ''}`} />
                            {pkg.is_popular ? 'Popüler' : 'Popüler Yap'}
                          </button>
                        </div>

                        <div className="flex items-center gap-2">
                          <span className="text-xs text-slate-500 hidden sm:inline">
                            Baz: <strong>{formatTRY(pkg.daily_base_price)}</strong>
                          </span>
                          <button
                            onClick={() => openEditPackageModal(pkg)}
                            className="bg-slate-900 hover:bg-emerald-600 text-white text-xs font-bold px-3.5 py-2 rounded-xl flex items-center gap-1.5 transition cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            Düzenle
                          </button>
                          <button
                            onClick={async () => {
                              if (!confirm('Bu paketi silmek istediğinize emin misiniz?')) return
                              await fetch('/api/admin', {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({
                                  action: 'delete_package',
                                  payload: { id: pkg.id },
                                }),
                              })
                              fetchAllData()
                            }}
                            className="text-red-500 hover:bg-red-50 p-2 rounded-xl cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {/* 3.5 EK ÜRÜNLER */}
          {activeSection === 'addons' && <AddonsManager />}
          {activeSection === 'coupons' && <CouponsManager packages={packages} />}
          {activeSection === 'weekly_menus' && <WeeklyMenusManager />}

          {/* 4. ANASAYFA SLIDER YÖNETİCİSİ */}
          {activeSection === 'sliders' && (
            <div className="space-y-6">
              <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-extrabold text-slate-900">
                    Anasayfa Gelişmiş Slider Yöneticisi
                  </h2>
                  <p className="text-xs text-slate-500">
                    Resim veya MP4 video yükleyebilir, fiyat etiketini, başlıkları ve yönlendirme butonunu değiştirebilirsiniz.
                  </p>
                </div>
                <button
                  onClick={() =>
                    setEditingSlide({
                      id: null,
                      badge_text: 'Adrese Teslim Paketler',
                      title: '',
                      subtitle: '',
                      price_highlight: "990 ₺'den başlayan fiyatlarla",
                      button_text: 'Paketi İncele',
                      button_url: '/paketler',
                      media_type: 'image',
                      media_url: '',
                      sort_order: sliders.length + 1,
                      is_active: true,
                    })
                  }
                  className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-4 py-2.5 rounded-xl flex items-center gap-2 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Yeni Slayt Ekle
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {sliders.map((s) => (
                  <div
                    key={s.id}
                    className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm flex flex-col justify-between gap-4"
                  >
                    <div className="flex items-start gap-4">
                      {s.media_type === 'video' ? (
                        <video
                          src={s.media_url}
                          className="w-28 h-20 rounded-xl object-cover bg-slate-900 shrink-0"
                          muted
                        />
                      ) : (
                        <img
                          src={s.media_url}
                          alt={s.title}
                          className="w-28 h-20 rounded-xl object-cover bg-slate-100 shrink-0 border border-slate-200"
                        />
                      )}
                      <div>
                        <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded">
                          {s.badge_text} ({s.media_type === 'video' ? 'Video' : 'Resim'})
                        </span>
                        <h3 className="font-extrabold text-slate-900 text-base mt-1">{s.title}</h3>
                        <span className="inline-block bg-amber-300 text-slate-950 font-black text-xs px-2 py-0.5 rounded mt-1">
                          {s.price_highlight}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                      <span className="text-xs text-slate-400">Sıra: {s.sort_order}</span>
                      <div className="flex gap-2">
                        <button
                          onClick={() => setEditingSlide(s)}
                          className="bg-slate-900 text-white text-xs font-bold px-3.5 py-1.5 rounded-xl cursor-pointer"
                        >
                          Düzenle
                        </button>
                        <button
                          onClick={async () => {
                            await fetch('/api/admin', {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({
                                action: 'delete_slider',
                                payload: { id: s.id },
                              }),
                            })
                            fetchAllData()
                          }}
                          className="text-red-500 p-1.5 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 4.2 POPUP DUYURU YÖNETİMİ */}
          {activeSection === 'popups' && <PopupManager />}

          {/* 4.5 TEDARİKÇİLERİMİZ */}
          {activeSection === 'suppliers' && (
            <div className="space-y-6">
              <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-extrabold text-slate-900">
                    Tedarikçilerimiz &amp; Logo Yönetimi
                  </h2>
                  <p className="text-xs text-slate-500">
                    Buradan eklediğiniz veya gizlediğiniz markalar hem footer üstü kayan barda hem de Tedarikçilerimiz sayfasında anlık güncellenir.
                  </p>
                </div>
                <Link
                  href="/tedarikcilerimiz"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="bg-slate-900 hover:bg-emerald-600 text-white text-xs font-bold px-4 py-2.5 rounded-xl inline-flex items-center gap-2 transition"
                >
                  Tedarikçilerimiz Sayfasını Gör
                  <ExternalLink className="w-3.5 h-3.5" />
                </Link>
              </div>

              <SuppliersManager />
            </div>
          )}

          {/* 5. SİPARİŞLER & DONDURMA (FİLTRE + ARŞİV + ARAMA + SAYFALAMA) */}
          {activeSection === 'orders' && (
            <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm space-y-5">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-100 pb-4">
                <div>
                  <h2 className="text-lg font-extrabold text-slate-900">
                    Tüm Siparişler ve Teslimat Günü Dondurma ({filteredAndSortedOrders.length}
                    {orderStatusFilter !== 'archived' &&
                    filteredAndSortedOrders.length !== nonArchivedOrders.length
                      ? ` / ${nonArchivedOrders.length}`
                      : ''}
                    )
                  </h2>
                  <p className="text-xs text-slate-500">
                    Durum filtresi, arama, sayfalama ve geri alınabilir arşivleme ile tüm siparişleri yönetebilirsiniz.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="relative flex-1 sm:w-72">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-2.5" />
                    <input
                      type="text"
                      placeholder="Müşteri, telefon, WC-/DB- no veya paket ara..."
                      value={orderSearch}
                      onChange={(e) => setOrderSearch(e.target.value)}
                      className="w-full border border-slate-300 rounded-xl pl-10 pr-8 py-2 text-xs focus:outline-none focus:border-emerald-600"
                    />
                    {orderSearch && (
                      <button
                        type="button"
                        onClick={() => setOrderSearch('')}
                        title="Aramayı Temizle"
                        className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <select
                    value={orderSort}
                    onChange={(e) => setOrderSort(e.target.value as any)}
                    className="border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold text-slate-700 bg-white focus:outline-none focus:border-emerald-600"
                  >
                    <option value="newest">Sırala: En Yeni Sipariş</option>
                    <option value="oldest">Sırala: En Eski Sipariş</option>
                    <option value="end_date_asc">Sırala: Bitiş Tarihi Yaklaşan</option>
                    <option value="start_date_desc">Sırala: Başlangıç Tarihine Göre</option>
                  </select>

                  <select
                    value={orderPageSize}
                    onChange={(e) => setOrderPageSize(Number(e.target.value))}
                    className="border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold text-slate-700 bg-white"
                  >
                    <option value={25}>25 / Sayfa</option>
                    <option value={50}>50 / Sayfa</option>
                    <option value={100}>100 / Sayfa</option>
                  </select>
                </div>
              </div>

              {/* HIZLI DURUM FİLTRE BUTONLARI + ARŞİV */}
              <div className="flex flex-wrap items-center gap-2">
                {[
                  { key: 'all', label: `Tümü (${orderStatusCounts.all})` },
                  { key: 'active', label: `Aktif (${orderStatusCounts.active})` },
                  {
                    key: 'pending_payment',
                    label: `Ödeme / Havale Bekliyor (${orderStatusCounts.pending_payment})`,
                  },
                  { key: 'completed', label: `Tamamlandı (${orderStatusCounts.completed})` },
                  { key: 'cancelled', label: `İptal (${orderStatusCounts.cancelled})` },
                  { key: 'archived', label: `Arşiv (${orderStatusCounts.archived})` },
                ].map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setOrderStatusFilter(tab.key as any)}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                      orderStatusFilter === tab.key
                        ? tab.key === 'archived'
                          ? 'bg-slate-800 text-white shadow-sm'
                          : 'bg-emerald-600 text-white shadow-sm'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="space-y-3">
                {paginatedOrders.map((order) => {
                  const orderDeliveries = deliveries.filter((d) => d.order_id === order.id)
                  const isExpanded = expandedOrderId === order.id
                  const isPendingPayment = order.status === 'pending_payment'
                  const isPaytrFailed =
                    order.payment_method === 'paytr' &&
                    (order.status === 'pending_payment' ||
                      order.payment_status === 'failed' ||
                      (order.status === 'cancelled' && order.payment_status !== 'paid'))

                  return (
                    <div
                      key={order.id}
                      className={`border rounded-2xl p-4 space-y-3 ${
                        order.is_archived
                          ? 'border-slate-300 bg-slate-50/70'
                          : isPaytrFailed
                          ? 'border-red-200 bg-red-50/30'
                          : isPendingPayment
                          ? 'border-amber-300 bg-amber-50/30'
                          : 'border-slate-200 bg-white'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-4">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-extrabold bg-slate-900 text-white px-2.5 py-0.5 rounded">
                              {order.order_number}
                            </span>
                            <span className="font-bold text-slate-900">{order.customer_name}</span>
                            <span className="text-xs text-slate-500">({order.customer_phone})</span>
                            {isPaytrFailed ? (
                              <span className="bg-red-100 text-red-800 border border-red-300 text-[10px] font-extrabold px-2.5 py-0.5 rounded-full">
                                Ödeme Tamamlanamadı (PayTR)
                              </span>
                            ) : isPendingPayment ? (
                              <span className="bg-amber-100 text-amber-900 border border-amber-300 text-[10px] font-extrabold px-2.5 py-0.5 rounded-full">
                                Havale Onayı Bekliyor
                              </span>
                            ) : order.status === 'cancelled' ? (
                              <span className="bg-red-50 text-red-700 border border-red-200 text-[10px] font-extrabold px-2 py-0.5 rounded-full">
                                İptal Edildi
                              </span>
                            ) : null}
                            {order.status === 'active' && (
                              <span className="bg-emerald-100 text-emerald-800 text-[10px] font-extrabold px-2 py-0.5 rounded-full">
                                Aktif
                              </span>
                            )}
                            {order.status === 'completed' && (
                              <span className="bg-slate-100 text-slate-600 text-[10px] font-bold px-2 py-0.5 rounded-full">
                                Tamamlandı
                              </span>
                            )}
                            {order.is_archived && (
                              <span className="bg-slate-800 text-white text-[10px] font-extrabold px-2.5 py-0.5 rounded-full">
                                Arşivde
                              </span>
                            )}
                            {Number(order.balance_due || 0) > 0 && (
                              <span className="bg-red-100 text-red-700 text-[10px] font-extrabold px-2 py-0.5 rounded-full">
                                Bakiye: {formatTRY(order.balance_due)}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-600 mt-1">
                            {order.package_title} ({order.duration_days} Gün) •{' '}
                            <strong>
                              {order.district_name} / {order.neighborhood_name}
                            </strong>{' '}
                            • Başlangıç: <strong>{formatDateTR(order.start_date)}</strong> • Bitiş:{' '}
                            <strong className="text-emerald-700">
                              {formatDateTR(order.estimated_end_date)}
                            </strong>
                          </p>
                          {order.payment_fail_reason && (isPaytrFailed || isPendingPayment) && (
                            <p className="text-[11px] font-bold text-red-700 bg-red-50 border border-red-200 rounded-lg px-2.5 py-1 mt-1.5 w-fit">
                              {order.payment_fail_reason}
                            </p>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-base font-extrabold text-emerald-700 mr-1">
                            {formatTRY(order.grand_total)}
                          </span>

                          {isPendingPayment && !order.is_archived && order.payment_method !== 'paytr' && (
                            <button
                              type="button"
                              onClick={async () => {
                                if (
                                  !confirm(
                                    `${order.order_number} numaralı siparişin havalesini onaylayıp sevkiyatı başlatmak istiyor musunuz?`
                                  )
                                )
                                  return
                                const res = await fetch('/api/admin/operations', {
                                  method: 'POST',
                                  headers: { 'Content-Type': 'application/json' },
                                  body: JSON.stringify({
                                    action: 'update_order_ops',
                                    payload: {
                                      orderId: order.id,
                                      status: 'active',
                                      payment_status: 'paid',
                                    },
                                  }),
                                })
                                if (res.ok) fetchAllData()
                                else alert('Onaylanamadı.')
                              }}
                              className="bg-amber-500 hover:bg-emerald-600 text-white text-xs font-extrabold px-3.5 py-2 rounded-xl inline-flex items-center gap-1.5 cursor-pointer transition"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Havale Geldi / Başlat
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => setDetailOrder(order)}
                            className="bg-slate-900 hover:bg-emerald-600 text-white text-xs font-bold px-3.5 py-2 rounded-xl inline-flex items-center gap-1.5 cursor-pointer transition"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Detay &amp; Notlar
                          </button>

                          <button
                            onClick={() => setExpandedOrderId(isExpanded ? null : order.id)}
                            className="bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold px-3.5 py-2 rounded-xl flex items-center gap-1.5 cursor-pointer"
                          >
                            <Snowflake className="w-3.5 h-3.5 text-blue-600" />
                            {isExpanded ? 'Takvimi Gizle' : 'Takvim / Dondur'}
                          </button>

                          <button
                            type="button"
                            onClick={() => handleToggleArchiveOrder(order)}
                            className={`text-xs font-bold px-3.5 py-2 rounded-xl inline-flex items-center gap-1.5 cursor-pointer transition ${
                              order.is_archived
                                ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                : 'bg-slate-100 hover:bg-red-50 text-slate-600 hover:text-red-700'
                            }`}
                          >
                            {order.is_archived ? (
                              <>
                                <ArchiveRestore className="w-3.5 h-3.5" />
                                Arşivden Çıkar
                              </>
                            ) : (
                              <>
                                <Archive className="w-3.5 h-3.5" />
                                Arşivle
                              </>
                            )}
                          </button>
                        </div>
                      </div>

                      {isExpanded && (
                        <div className="pt-3 border-t border-slate-100 grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2">
                          {buildAdminDeliveryCards(orderDeliveries).map((card) => {
                            const isPast = card.eligibilityDate < todayIstanbulStr

                            return (
                              <div
                                key={card.cardKey}
                                className={`p-2.5 rounded-xl border text-xs flex flex-col justify-between ${
                                  card.status === 'pending_payment'
                                    ? 'bg-amber-50 border-amber-200 text-amber-900'
                                    : card.status === 'frozen'
                                    ? 'bg-blue-50 border-blue-200 text-blue-800'
                                    : card.status === 'delivered'
                                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                    : isPast
                                    ? 'bg-slate-100 border-slate-200 text-slate-500'
                                    : card.freezePart === 'sunday'
                                    ? 'bg-emerald-50/40 border-emerald-200'
                                    : 'bg-white border-slate-200'
                                }`}
                              >
                                <div>
                                  <div className="flex items-center justify-between gap-1">
                                    <span className="font-bold block">
                                      {formatDateTR(card.displayDate)}
                                    </span>
                                    <span className="text-[10px] font-extrabold uppercase text-slate-400">
                                      {formatDayShortTR(card.displayDate)}
                                    </span>
                                  </div>
                                  <span className="text-[11px] opacity-80 block mt-0.5 leading-snug">
                                    {card.subtitle}
                                  </span>
                                </div>

                                {card.status === 'scheduled' && (
                                  <div className="mt-2 space-y-1">
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        const label =
                                          card.freezePart === 'sunday'
                                            ? `${formatDateTR(card.displayDate)} Pazar menüsünü`
                                            : card.freezePart === 'saturday'
                                            ? `${formatDateTR(card.displayDate)} Cumartesi menüsünü`
                                            : `${formatDateTR(card.displayDate)} teslimatını`

                                        if (
                                          !confirm(
                                            `${order.customer_name} için ${label} dondurup paket sonuna +1 gün eklemek istiyor musunuz?`
                                          )
                                        )
                                          return

                                        const res = await fetch('/api/admin', {
                                          method: 'POST',
                                          headers: { 'Content-Type': 'application/json' },
                                          body: JSON.stringify({
                                            action: 'freeze_delivery_day',
                                            payload: {
                                              deliveryId: card.deliveryId,
                                              orderId: order.id,
                                              freezePart: card.freezePart,
                                            },
                                          }),
                                        })
                                        const data = await res.json()
                                        if (res.ok) fetchAllData()
                                        else alert(data.error || 'İşlem yapılamadı.')
                                      }}
                                      className="w-full bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold py-1 rounded cursor-pointer"
                                    >
                                      {card.freezePart === 'sunday'
                                        ? 'Pazarı Dondur'
                                        : card.freezePart === 'saturday'
                                        ? 'Cmt Dondur'
                                        : 'Dondur'}
                                    </button>

                                    <button
                                      type="button"
                                      onClick={async () => {
                                        if (
                                          !confirm(
                                            `${order.customer_name} için ${formatDateTR(
                                              card.eligibilityDate
                                            )} tarihinden itibaren kalan TÜM teslimatları kalıcı olarak dondurmak istiyor musunuz?`
                                          )
                                        )
                                          return

                                        const res = await fetch('/api/admin', {
                                          method: 'POST',
                                          headers: { 'Content-Type': 'application/json' },
                                          body: JSON.stringify({
                                            action: 'freeze_from_date',
                                            payload: {
                                              orderId: order.id,
                                              fromDate: card.eligibilityDate,
                                            },
                                          }),
                                        })
                                        const data = await res.json()
                                        if (res.ok) {
                                          alert(
                                            `${data.frozenCount} teslimat günü kalıcı olarak donduruldu.`
                                          )
                                          fetchAllData()
                                        } else {
                                          alert(data.error || 'İşlem yapılamadı.')
                                        }
                                      }}
                                      className="w-full bg-slate-800 hover:bg-red-600 text-white text-[10px] font-bold py-1 px-1 rounded cursor-pointer transition"
                                    >
                                      Bu Tarihten İtibaren Dondur
                                    </button>
                                  </div>
                                )}

                                {card.status === 'frozen' && (
                                  <div className="mt-2 space-y-1">
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        if (
                                          !confirm(
                                            `${order.customer_name} için ${formatDateTR(
                                              card.displayDate
                                            )} dondurma işlemini geri alıp bu günü tekrar aktif etmek istiyor musunuz?`
                                          )
                                        )
                                          return

                                        const res = await fetch('/api/admin', {
                                          method: 'POST',
                                          headers: { 'Content-Type': 'application/json' },
                                          body: JSON.stringify({
                                            action: 'unfreeze_delivery_day',
                                            payload: {
                                              deliveryId: card.deliveryId,
                                              orderId: order.id,
                                              freezePart: card.freezePart,
                                            },
                                          }),
                                        })
                                        const data = await res.json()
                                        if (res.ok) fetchAllData()
                                        else alert(data.error || 'Geri alma başarısız.')
                                      }}
                                      className="w-full bg-white hover:bg-amber-50 text-amber-800 border border-amber-300 text-[10.5px] font-extrabold py-1 rounded cursor-pointer transition"
                                    >
                                      Geri Al
                                    </button>

                                    <button
                                      type="button"
                                      onClick={async () => {
                                        if (
                                          !confirm(
                                            `${order.customer_name} için ${formatDateTR(
                                              card.eligibilityDate
                                            )} tarihinden itibaren dondurulmuş TÜM günleri geri alıp tekrar aktif etmek istiyor musunuz?`
                                          )
                                        )
                                          return

                                        const res = await fetch('/api/admin', {
                                          method: 'POST',
                                          headers: { 'Content-Type': 'application/json' },
                                          body: JSON.stringify({
                                            action: 'unfreeze_from_date',
                                            payload: {
                                              orderId: order.id,
                                              fromDate: card.eligibilityDate,
                                            },
                                          }),
                                        })
                                        const data = await res.json()
                                        if (res.ok) {
                                          alert(
                                            `${data.unfrozenCount} gün geri alındı ve tekrar aktif edildi.`
                                          )
                                          fetchAllData()
                                        } else {
                                          alert(data.error || 'Toplu geri alma başarısız.')
                                        }
                                      }}
                                      className="w-full bg-amber-600 hover:bg-emerald-600 text-white text-[10px] font-bold py-1 px-1 rounded cursor-pointer transition"
                                    >
                                      Bu Tarihten İtibaren Geri Al
                                    </button>
                                  </div>
                                )}
                              </div>
                            )
                          })}
                        </div>
                      )}
                    </div>
                  )
                })}

                {filteredAndSortedOrders.length === 0 && (
                  <div className="text-center py-10 text-xs text-slate-400 border border-dashed border-slate-200 rounded-2xl">
                    Arama kriterine uygun sipariş bulunamadı.
                  </div>
                )}
              </div>

              {/* SİPARİŞLER SAYFALAMA ÇUBUĞU */}
              {totalOrderPages > 1 && (
                <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-100 text-xs">
                  <span className="text-slate-500 font-semibold">
                    Toplam <strong>{filteredAndSortedOrders.length}</strong> kayıttan{' '}
                    <strong>{(orderPage - 1) * orderPageSize + 1}</strong> –{' '}
                    <strong>
                      {Math.min(orderPage * orderPageSize, filteredAndSortedOrders.length)}
                    </strong>{' '}
                    arası gösteriliyor (Sayfa {orderPage} / {totalOrderPages})
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={orderPage <= 1}
                      onClick={() => setOrderPage((p) => Math.max(1, p - 1))}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" /> Önceki
                    </button>
                    <button
                      type="button"
                      disabled={orderPage >= totalOrderPages}
                      onClick={() => setOrderPage((p) => Math.min(totalOrderPages, p + 1))}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer"
                    >
                      Sonraki <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 6. MÜŞTERİLER (ARAMA + SIRALAMA + SAYFALAMA), MESAJLAR VE BÜLTEN */}
          {activeSection === 'customers' && (
            <div className="space-y-6">
              <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm space-y-4">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-100 pb-4">
                  <div>
                    <h2 className="text-lg font-extrabold text-slate-900">
                      Müşteri Listesi ({filteredAndSortedCustomers.length}
                      {filteredAndSortedCustomers.length !== stats.customers.length
                        ? ` / ${stats.customers.length}`
                        : ''}{' '}
                      Kişi)
                    </h2>
                    <p className="text-xs text-slate-500">
                      İsim, telefon, e-posta veya bölge ile anlık arama yapın; detay için satıra tıklayın.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <div className="relative flex-1 sm:w-72">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-2.5" />
                      <input
                        type="text"
                        placeholder="Müşteri adı, telefon, e-posta veya ilçe ara..."
                        value={customerSearch}
                        onChange={(e) => setCustomerSearch(e.target.value)}
                        className="w-full border border-slate-300 rounded-xl pl-10 pr-8 py-2 text-xs focus:outline-none focus:border-emerald-600"
                      />
                      {customerSearch && (
                        <button
                          type="button"
                          onClick={() => setCustomerSearch('')}
                          title="Aramayı Temizle"
                          className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    <select
                      value={customerSort}
                      onChange={(e) => setCustomerSort(e.target.value as any)}
                      className="border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold text-slate-700 bg-white"
                    >
                      <option value="spent_desc">Sırala: En Çok Harcayan</option>
                      <option value="orders_desc">Sırala: En Çok Sipariş</option>
                      <option value="newest_desc">Sırala: En Yeni Kayıt</option>
                      <option value="name_asc">Sırala: İsim (A-Z)</option>
                    </select>

                    <select
                      value={customerPageSize}
                      onChange={(e) => setCustomerPageSize(Number(e.target.value))}
                      className="border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold text-slate-700 bg-white"
                    >
                      <option value={25}>25 / Sayfa</option>
                      <option value={50}>50 / Sayfa</option>
                      <option value={100}>100 / Sayfa</option>
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {[
                    { key: 'all', label: `Tümü (${stats.customers.length})` },
                    {
                      key: 'with_orders',
                      label: `Sipariş Verenler (${
                        stats.customers.filter((c) => (c.orderCount || 0) > 0).length
                      })`,
                    },
                    {
                      key: 'no_orders',
                      label: `Sipariş Vermeyenler / Yeni Kayıtlar (${
                        stats.customers.filter((c) => (c.orderCount || 0) === 0).length
                      })`,
                    },
                  ].map((t) => (
                    <button
                      key={t.key}
                      type="button"
                      onClick={() => {
                        setCustomerFilter(t.key as any)
                        if (t.key === 'no_orders') setCustomerSort('newest_desc')
                      }}
                      className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                        customerFilter === t.key
                          ? 'bg-emerald-600 text-white shadow-sm'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs sm:text-sm">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                        <th className="p-3">Müşteri Adı</th>
                        <th className="p-3">Telefon &amp; E-Posta</th>
                        <th className="p-3">Bölge / Mahalle</th>
                        <th className="p-3">Boy / Kilo</th>
                        <th className="p-3">Alerjen / Not</th>
                        <th className="p-3">Toplam Harcama</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {paginatedCustomers.map((c, i) => (
                        <tr
                          key={`${c.email || c.phone || c.name}-${i}`}
                          onClick={() => setSelectedCustomer(c)}
                          className="hover:bg-emerald-50/50 cursor-pointer transition"
                        >
                          <td className="p-3 font-bold text-slate-900">
                            {c.name}
                            {c.orderCount > 0 && (
                              <span className="ml-2 text-[10px] font-bold bg-emerald-50 text-emerald-700 px-1.5 py-0.5 rounded">
                                {c.orderCount} sipariş
                              </span>
                            )}
                          </td>
                          <td className="p-3">
                            <span className="block font-semibold">{c.phone}</span>
                            <span className="text-xs text-slate-400">{c.email || '-'}</span>
                          </td>
                          <td className="p-3">
                            <span className="font-semibold block">{c.district || '-'}</span>
                            <span className="text-xs text-slate-500">{c.neighborhood || '-'}</span>
                          </td>
                          <td className="p-3 text-xs">
                            {c.height || '-'} cm / {c.weight || '-'} kg
                          </td>
                          <td className="p-3 text-xs text-red-600 max-w-[200px] truncate">
                            {c.notes || '-'}
                          </td>
                          <td className="p-3 font-extrabold text-emerald-700">
                            <div className="flex items-center justify-between gap-2">
                              <span>{formatTRY(c.totalSpent)}</span>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  setSelectedCustomer(c)
                                }}
                                className="bg-slate-900 hover:bg-emerald-600 text-white text-[11px] font-bold px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                Detay
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                      {paginatedCustomers.length === 0 && (
                        <tr>
                          <td colSpan={6} className="p-8 text-center text-slate-400 text-xs">
                            Arama kriterine uygun müşteri bulunamadı.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                {totalCustomerPages > 1 && (
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-100 text-xs">
                    <span className="text-slate-500 font-semibold">
                      Toplam <strong>{filteredAndSortedCustomers.length}</strong> müşteriden{' '}
                      <strong>{(customerPage - 1) * customerPageSize + 1}</strong> –{' '}
                      <strong>
                        {Math.min(
                          customerPage * customerPageSize,
                          filteredAndSortedCustomers.length
                        )}
                      </strong>{' '}
                      arası gösteriliyor (Sayfa {customerPage} / {totalCustomerPages})
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={customerPage <= 1}
                        onClick={() => setCustomerPage((p) => Math.max(1, p - 1))}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" /> Önceki
                      </button>
                      <button
                        type="button"
                        disabled={customerPage >= totalCustomerPages}
                        onClick={() => setCustomerPage((p) => Math.min(totalCustomerPages, p + 1))}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer"
                      >
                        Sonraki <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm space-y-4">
                <h3 className="font-extrabold text-slate-900 text-base">
                  İletişim Sayfasından Gelen Mesajlar ({contactMessages.length})
                </h3>
                {contactMessages.length === 0 ? (
                  <p className="text-xs text-slate-500">Henüz iletişim formu mesajı yok.</p>
                ) : (
                  <div className="divide-y divide-slate-100 text-xs">
                    {contactMessages.map((m) => (
                      <div key={m.id} className="py-3 space-y-1">
                        <div className="flex justify-between font-bold text-slate-900">
                          <span>
                            {m.full_name} — {m.phone} ({m.email})
                          </span>
                          <span className="text-slate-400">{formatDateTR(m.created_at)}</span>
                        </div>
                        <p className="text-slate-600">{m.message}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <NewsletterSubscribers />
            </div>
          )}

          {/* 7. AKTİVİTE & GEZİNME LOGLARI */}
          {activeSection === 'logs' && (
            <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-extrabold text-slate-900">
                    Müşteri &amp; Ziyaretçi Aktivite Logları ({activityLogs.length})
                  </h2>
                  <p className="text-xs text-slate-500">
                    Hangi müşteri veya ziyaretçi hangi sayfaya, hangi pakete ne zaman bakmış anlık takip edin.
                  </p>
                </div>

                <div className="flex items-center gap-2 w-full sm:w-auto">
                  <div className="relative flex-1 sm:w-80">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-2.5" />
                    <input
                      type="text"
                      placeholder="Müşteri adı, e-posta, sayfa veya paket ara..."
                      value={logFilter}
                      onChange={(e) => setLogFilter(e.target.value)}
                      className="w-full border border-slate-300 rounded-xl pl-10 pr-4 py-2 text-xs"
                    />
                  </div>
                  {logFilter && (
                    <button
                      type="button"
                      onClick={() => setLogFilter('')}
                      className="text-xs font-bold text-slate-500 hover:text-slate-900 px-2 py-2 cursor-pointer"
                    >
                      Temizle
                    </button>
                  )}
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                      <th className="p-3">Tarih / Saat</th>
                      <th className="p-3">Müşteri / Ziyaretçi</th>
                      <th className="p-3">İşlem Türü</th>
                      <th className="p-3">İncelenen Sayfa (URL)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {activityLogs
                      .filter((l) => {
                        const q = logFilter.trim().toLowerCase()
                        if (!q) return true
                        return (
                          (l.customer_name || '').toLowerCase().includes(q) ||
                          (l.customer_email || '').toLowerCase().includes(q) ||
                          (l.visitor_id || '').toLowerCase().includes(q) ||
                          (l.path || '').toLowerCase().includes(q)
                        )
                      })
                      .map((log) => (
                        <tr key={log.id} className="hover:bg-slate-50">
                          <td className="p-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                            {new Date(log.created_at).toLocaleString('tr-TR')}
                          </td>
                          <td className="p-3">
                            {log.customer_email ? (
                              <div>
                                <strong className="text-slate-900 block">
                                  {log.customer_name || 'Kayıtlı Üye'}
                                </strong>
                                <span className="text-[11px] text-emerald-700">
                                  {log.customer_email}
                                </span>
                              </div>
                            ) : (
                              <span className="text-slate-400 font-mono">
                                Misafir ({log.visitor_id || '-'})
                              </span>
                            )}
                          </td>
                          <td className="p-3">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                log.action_type === 'package_view'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : log.action_type === 'checkout_view'
                                  ? 'bg-amber-100 text-amber-800'
                                  : log.action_type === 'calculator_view'
                                  ? 'bg-sky-100 text-sky-800'
                                  : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              {log.action_type === 'package_view'
                                ? 'Paket İnceledi'
                                : log.action_type === 'checkout_view'
                                ? 'Ödeme Sayfası'
                                : log.action_type === 'calculator_view'
                                ? 'Kalori Hesapladı'
                                : 'Sayfa Görüntüleme'}
                            </span>
                          </td>
                          <td className="p-3 font-semibold text-slate-800">
                            <span className="block">{log.path}</span>
                            <span className="text-[11px] text-slate-400">{log.page_title}</span>
                          </td>
                        </tr>
                      ))}
                    {activityLogs.length === 0 && (
                      <tr>
                        <td colSpan={4} className="p-8 text-center text-slate-400">
                          Henüz kayıtlı aktivite logu bulunmuyor.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 8. İL, İLÇE VE MAHALLE LOJİSTİK YÖNETİMİ */}
          {activeSection === 'locations' && (
            <div className="space-y-6">
              <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h3 className="text-base font-extrabold text-slate-900">
                      1. Şehir (İl) Yönetimi (İstanbul Aktif, Ankara Pasif)
                    </h3>
                    <p className="text-xs text-slate-500">
                      Ankara ve ilçeleri yüklüdür; tek tıkla aktif edebilir veya yeni şehir ekleyebilirsiniz.
                    </p>
                  </div>

                  <form
                    onSubmit={async (e) => {
                      e.preventDefault()
                      if (!newCityName.trim()) return
                      await fetch('/api/admin', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                          action: 'save_city',
                          payload: { name: newCityName.trim(), is_active: true },
                        }),
                      })
                      setNewCityName('')
                      fetchAllData()
                    }}
                    className="flex items-center gap-2"
                  >
                    <input
                      type="text"
                      placeholder="Yeni İl Adı"
                      value={newCityName}
                      onChange={(e) => setNewCityName(e.target.value)}
                      className="border border-slate-300 rounded-xl px-3 py-2 text-xs"
                    />
                    <button
                      type="submit"
                      className="bg-slate-900 text-white text-xs font-bold px-3.5 py-2 rounded-xl cursor-pointer"
                    >
                      + İl Ekle
                    </button>
                  </form>
                </div>

                <div className="flex flex-wrap gap-3">
                  {cities.map((city) => (
                    <div
                      key={city.id}
                      onClick={() => {
                        setSelectedCityFilter(city.id)
                        const firstDist = districts.find((d) => d.city_id === city.id)
                        if (firstDist) setSelectedDistrictFilter(firstDist.id)
                      }}
                      className={`p-3.5 rounded-2xl border flex items-center justify-between gap-5 cursor-pointer ${
                        selectedCityFilter === city.id
                          ? 'border-emerald-600 bg-emerald-50/50'
                          : 'border-slate-200 bg-white'
                      }`}
                    >
                      <div>
                        <span className="font-extrabold text-slate-900 text-sm block">
                          {city.name}
                        </span>
                        <span className="text-[11px] text-slate-500">
                          {districts.filter((d) => d.city_id === city.id).length} İlçe
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={async (e) => {
                          e.stopPropagation()
                          await fetch('/api/admin', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({
                              action: 'save_city',
                              payload: {
                                id: city.id,
                                name: city.name,
                                is_active: !city.is_active,
                              },
                            }),
                          })
                          fetchAllData()
                        }}
                        className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                          city.is_active
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        {city.is_active ? 'Aktif' : 'Pasif'}
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-4 bg-white rounded-2xl p-5 border border-slate-200 shadow-sm space-y-4">
                  <h3 className="font-extrabold text-slate-900 text-sm">
                    2. İlçeler ({filteredDistrictsByCity.length})
                  </h3>

                  <form
                    onSubmit={async (e) => {
                      e.preventDefault()
                      if (!newDistrictName.trim()) return
                      await fetch('/api/admin', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                          action: 'save_district',
                          payload: {
                            city_id: selectedCityFilter,
                            side: newDistrictSide,
                            name: newDistrictName.trim(),
                            is_active: true,
                            default_daily_fee: 0,
                          },
                        }),
                      })
                      setNewDistrictName('')
                      fetchAllData()
                    }}
                    className="space-y-2 bg-slate-50 p-3 rounded-xl border border-slate-200"
                  >
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={newDistrictSide}
                        onChange={(e) => setNewDistrictSide(e.target.value)}
                        className="border border-slate-300 rounded-lg px-2 py-1.5 text-xs bg-white"
                      >
                        <option value="Anadolu Yakası">Anadolu Yakası</option>
                        <option value="Avrupa Yakası">Avrupa Yakası</option>
                        <option value="Merkez">Merkez</option>
                      </select>
                      <input
                        type="text"
                        placeholder="İlçe Adı"
                        value={newDistrictName}
                        onChange={(e) => setNewDistrictName(e.target.value)}
                        className="border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs bg-white"
                      />
                    </div>
                    <button
                      type="submit"
                      className="w-full bg-slate-900 text-white text-xs font-bold py-1.5 rounded-lg cursor-pointer"
                    >
                      + İlçeyi Kaydet
                    </button>
                  </form>

                  <div className="max-h-[500px] overflow-y-auto divide-y divide-slate-100">
                    {filteredDistrictsByCity.map((d) => {
                      const count = neighborhoods.filter((n) => n.district_id === d.id).length
                      const isSel = selectedDistrictFilter === d.id
                      return (
                        <div
                          key={d.id}
                          onClick={() => setSelectedDistrictFilter(d.id)}
                          className={`p-3 rounded-xl flex items-center justify-between cursor-pointer ${
                            isSel ? 'bg-emerald-600 text-white font-bold' : 'hover:bg-slate-50'
                          }`}
                        >
                          <div>
                            <span className="text-[10px] opacity-75 block">{d.side}</span>
                            <span className="text-sm">{d.name}</span>
                          </div>
                          <span
                            className={`text-xs px-2 py-0.5 rounded-full ${
                              isSel ? 'bg-white text-emerald-900' : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {count} Mah.
                          </span>
                        </div>
                      )
                    })}
                  </div>
                </div>

                <div className="lg:col-span-8 bg-white rounded-2xl p-6 border border-slate-200 shadow-sm space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h3 className="font-extrabold text-slate-900 text-base">
                      3. Mahalleler &amp; Ek Ücretler ({filteredNeighborhoods.length})
                    </h3>
                    <button
                      onClick={() =>
                        setEditingNeigh({
                          id: null,
                          district_id: selectedDistrictFilter,
                          name: '',
                          is_active: true,
                          custom_daily_fee: 0,
                          delivery_time_note: '06:30 - 09:00',
                          period_fees: { '5': 0, '10': 0, '14': 0, '20': 0, '30': 0 },
                        })
                      }
                      className="bg-emerald-600 text-white text-xs font-bold px-3.5 py-2 rounded-xl flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      Yeni Mahalle Ekle
                    </button>
                  </div>

                  <div className="relative">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                    <input
                      type="text"
                      placeholder="Mahalle ara..."
                      value={neighSearch}
                      onChange={(e) => setNeighSearch(e.target.value)}
                      className="w-full border border-slate-300 rounded-xl pl-10 pr-4 py-2 text-xs"
                    />
                  </div>

                  <div className="max-h-[500px] overflow-y-auto divide-y divide-slate-100">
                    {filteredNeighborhoods.map((n) => (
                      <div
                        key={n.id}
                        className="py-3 flex flex-wrap items-center justify-between gap-3"
                      >
                        <div>
                          <span className="font-bold text-slate-900 text-sm block">{n.name}</span>
                          <span className="text-xs text-slate-500">
                            {n.delivery_time_note} • Günlük Ek: {n.custom_daily_fee || 0} ₺
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => setEditingNeigh(n)}
                            className="bg-slate-100 text-slate-800 text-xs font-bold px-3 py-1.5 rounded-lg cursor-pointer"
                          >
                            Düzenle
                          </button>
                          <button
                            onClick={async () => {
                              await fetch('/api/admin', {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({
                                  action: 'save_neighborhood_full',
                                  payload: { ...n, is_active: !n.is_active },
                                }),
                              })
                              fetchAllData()
                            }}
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                              n.is_active
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-red-100 text-red-700'
                            }`}
                          >
                            {n.is_active ? 'Açık' : 'Kapalı'}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 8.5 BLOG & KATEGORİLER */}
          {activeSection === 'blog' && <BlogManager />}

          {/* 9. KURUMSAL SAYFALAR YÖNETİCİSİ */}
          {activeSection === 'corporate' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-6 bg-white rounded-2xl p-6 border border-slate-200 shadow-sm space-y-4 h-fit">
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-extrabold text-slate-900">
                    {corpForm.id ? 'Kurumsal Sayfayı Düzenle' : 'Yeni Kurumsal Sayfa Ekle'}
                  </h3>
                  {corpForm.id && (
                    <button
                      type="button"
                      onClick={() =>
                        setCorpForm({
                          slug: '',
                          title: '',
                          subtitle: '',
                          content: '',
                          meta_title: '',
                          meta_description: '',
                          sort_order: corporatePages.length + 1,
                          is_active: true,
                        })
                      }
                      className="text-xs font-bold text-slate-500 hover:text-slate-900 cursor-pointer"
                    >
                      + Yeni Sayfa Moduna Geç
                    </button>
                  )}
                </div>

                <form
                  onSubmit={async (e) => {
                    e.preventDefault()
                    const finalSlug = slugifyTR(corpForm.slug || corpForm.title)
                    const res = await fetch('/api/admin', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        action: 'save_corporate_page',
                        payload: { ...corpForm, slug: finalSlug },
                      }),
                    })
                    if (res.ok) {
                      alert(`Kurumsal sayfa kaydedildi! Adres: /kurumsal/${finalSlug}`)
                      setCorpForm({
                        slug: '',
                        title: '',
                        subtitle: '',
                        content: '',
                        meta_title: '',
                        meta_description: '',
                        sort_order: corporatePages.length + 1,
                        is_active: true,
                      })
                      fetchAllData()
                    } else {
                      const err = await res.json()
                      alert(err.error || 'Kurumsal sayfa kaydedilemedi.')
                    }
                  }}
                  className="space-y-3"
                >
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Sayfa Başlığı
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="Örn: Teslimat Saatleri & Bölgelerimiz"
                      value={corpForm.title}
                      onChange={(e) => {
                        const title = e.target.value
                        setCorpForm({
                          ...corpForm,
                          title,
                          slug: corpForm.id ? corpForm.slug : slugifyTR(title),
                        })
                      }}
                      className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-sm font-bold"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        URL Kısa Adı (Slug)
                      </label>
                      <div className="flex items-center border border-slate-300 rounded-xl overflow-hidden bg-slate-50">
                        <span className="px-2.5 text-xs text-slate-500 font-semibold border-r border-slate-200">
                          /kurumsal/
                        </span>
                        <input
                          type="text"
                          required
                          placeholder="teslimat-bilgisi"
                          value={corpForm.slug}
                          onChange={(e) =>
                            setCorpForm({ ...corpForm, slug: slugifyTR(e.target.value) })
                          }
                          className="flex-1 bg-white px-2.5 py-2 text-xs font-bold focus:outline-none"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Sıra</label>
                      <input
                        type="number"
                        value={corpForm.sort_order}
                        onChange={(e) =>
                          setCorpForm({ ...corpForm, sort_order: Number(e.target.value) })
                        }
                        className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Alt Başlık / Kısa Özet
                    </label>
                    <input
                      type="text"
                      placeholder="Örn: İstanbul genelinde sabah 06:00 - 09:30 arası teslimat."
                      value={corpForm.subtitle}
                      onChange={(e) => setCorpForm({ ...corpForm, subtitle: e.target.value })}
                      className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Sayfa İçeriği (Zengin Metin Editörü)
                    </label>
                    <RichTextEditor
                      value={corpForm.content}
                      onChange={(html) => setCorpForm({ ...corpForm, content: html })}
                    />
                  </div>

                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-2.5">
                    <span className="block text-[11px] font-extrabold text-slate-700">
                      SEO Ayarları (Google Meta)
                    </span>
                    <input
                      type="text"
                      maxLength={70}
                      placeholder="Meta Title (Boş bırakılırsa sayfa başlığı kullanılır)"
                      value={corpForm.meta_title}
                      onChange={(e) => setCorpForm({ ...corpForm, meta_title: e.target.value })}
                      className="w-full border border-slate-300 bg-white rounded-lg px-3 py-1.5 text-xs"
                    />
                    <textarea
                      rows={2}
                      maxLength={170}
                      placeholder="Meta Description (Google arama açıklaması)"
                      value={corpForm.meta_description}
                      onChange={(e) =>
                        setCorpForm({ ...corpForm, meta_description: e.target.value })
                      }
                      className="w-full border border-slate-300 bg-white rounded-lg px-3 py-1.5 text-xs"
                    />
                  </div>

                  <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={corpForm.is_active}
                      onChange={(e) => setCorpForm({ ...corpForm, is_active: e.target.checked })}
                      className="w-4 h-4 accent-emerald-600"
                    />
                    Sayfa Yayında (Aktif)
                  </label>

                  <button
                    type="submit"
                    className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-3 rounded-xl text-xs flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Save className="w-4 h-4" />
                    {corpForm.id ? 'Kurumsal Sayfayı Güncelle' : '+ Yeni Kurumsal Sayfa Oluştur'}
                  </button>
                </form>
              </div>

              <div className="lg:col-span-6 bg-white rounded-2xl p-6 border border-slate-200 shadow-sm space-y-4">
                <div>
                  <h3 className="text-base font-extrabold text-slate-900">
                    Kayıtlı Kurumsal Sayfalar ({corporatePages.length})
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Menü Yöneticisinde bu sayfalara bağlanmak için altlarında yazan <strong>/kurumsal/...</strong> adresini kullanın.
                  </p>
                </div>

                {corporatePages.length === 0 ? (
                  <p className="text-xs text-slate-500 py-8 text-center">
                    Henüz kayıtlı kurumsal sayfa yok.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {corporatePages.map((p) => (
                      <div
                        key={p.id}
                        className="border border-slate-200 rounded-2xl p-4 bg-slate-50/50 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-extrabold text-slate-900 text-sm">
                                {p.title}
                              </span>
                              <span
                                className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                  p.is_active
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : 'bg-slate-200 text-slate-600'
                                }`}
                              >
                                {p.is_active ? 'Aktif' : 'Taslak'}
                              </span>
                            </div>
                            <code className="text-[11px] text-emerald-700 font-bold block mt-1">
                              /kurumsal/{p.slug}
                            </code>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <a
                              href={`/kurumsal/${p.slug}`}
                              target="_blank"
                              rel="noreferrer"
                              title="Sayfayı Ön Yüzde Aç"
                              className="p-2 rounded-lg bg-white border border-slate-200 text-slate-600 hover:text-emerald-600"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                            <button
                              type="button"
                              onClick={() =>
                                setCorpForm({
                                  id: p.id,
                                  slug: p.slug,
                                  title: p.title,
                                  subtitle: p.subtitle || '',
                                  content: p.content || '',
                                  meta_title: p.meta_title || '',
                                  meta_description: p.meta_description || '',
                                  sort_order: p.sort_order || 1,
                                  is_active: p.is_active ?? true,
                                })
                              }
                              className="bg-slate-900 text-white text-xs font-bold px-3 py-1.5 rounded-lg cursor-pointer"
                            >
                              Düzenle
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                if (!confirm(`"${p.title}" sayfasını silmek istediğinize emin misiniz?`))
                                  return
                                await fetch('/api/admin', {
                                  method: 'POST',
                                  headers: { 'Content-Type': 'application/json' },
                                  body: JSON.stringify({
                                    action: 'delete_corporate_page',
                                    payload: { id: p.id },
                                  }),
                                })
                                fetchAllData()
                              }}
                              className="text-red-500 hover:bg-red-50 p-1.5 rounded-lg cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                        {p.subtitle && (
                          <p className="text-xs text-slate-500 line-clamp-2">{p.subtitle}</p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 10. SSS YÖNETİCİSİ */}
          {activeSection === 'faqs' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-5 bg-white rounded-2xl p-6 border border-slate-200 shadow-sm space-y-4 h-fit">
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-extrabold text-slate-900">
                    {faqForm.id ? 'Soruyu Düzenle' : 'Yeni SSS Maddesi Ekle'}
                  </h3>
                  {faqForm.id && (
                    <button
                      type="button"
                      onClick={() =>
                        setFaqForm({
                          category: 'Sipariş & Teslimat',
                          question: '',
                          answer: '',
                          sort_order: faqs.length + 1,
                          is_active: true,
                        })
                      }
                      className="text-xs font-bold text-slate-500 hover:text-slate-900 cursor-pointer"
                    >
                      + Yeni Soru
                    </button>
                  )}
                </div>

                <form
                  onSubmit={async (e) => {
                    e.preventDefault()
                    const res = await fetch('/api/admin', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ action: 'save_faq', payload: faqForm }),
                    })
                    if (res.ok) {
                      alert('Soru kaydedildi!')
                      setFaqForm({
                        category: 'Sipariş & Teslimat',
                        question: '',
                        answer: '',
                        sort_order: faqs.length + 1,
                        is_active: true,
                      })
                      fetchAllData()
                    } else {
                      const err = await res.json()
                      alert(err.error || 'Soru kaydedilemedi.')
                    }
                  }}
                  className="space-y-3"
                >
                  <div className="grid grid-cols-3 gap-2">
                    <div className="col-span-2">
                      <label className="block text-xs font-bold text-slate-700 mb-1">Kategori</label>
                      <select
                        value={faqForm.category}
                        onChange={(e) => setFaqForm({ ...faqForm, category: e.target.value })}
                        className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs"
                      >
                        <option value="Sipariş & Teslimat">Sipariş &amp; Teslimat</option>
                        <option value="Paketler & Beslenme">Paketler &amp; Beslenme</option>
                        <option value="Dondurma & İptal">Dondurma &amp; İptal</option>
                        <option value="Ödeme & Fatura">Ödeme &amp; Fatura</option>
                        <option value="Genel">Genel</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Sıra</label>
                      <input
                        type="number"
                        value={faqForm.sort_order}
                        onChange={(e) =>
                          setFaqForm({ ...faqForm, sort_order: Number(e.target.value) })
                        }
                        className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Soru</label>
                    <input
                      type="text"
                      required
                      placeholder="Örn: Paketlerim saat kaçta teslim ediliyor?"
                      value={faqForm.question}
                      onChange={(e) => setFaqForm({ ...faqForm, question: e.target.value })}
                      className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-sm font-bold"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Cevap</label>
                    <textarea
                      rows={5}
                      required
                      value={faqForm.answer}
                      onChange={(e) => setFaqForm({ ...faqForm, answer: e.target.value })}
                      className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-xs leading-relaxed"
                    />
                  </div>

                  <button
                    type="submit"
                    className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-2.5 rounded-xl text-xs cursor-pointer"
                  >
                    {faqForm.id ? 'Soruyu Güncelle' : '+ Soruyu Ekle'}
                  </button>
                </form>
              </div>

              <div className="lg:col-span-7 bg-white rounded-2xl p-6 border border-slate-200 shadow-sm space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-extrabold text-slate-900">
                    Kayıtlı Sorular ({faqs.length})
                  </h3>
                  <a
                    href="/sikca-sorulan-sorular"
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs font-bold text-emerald-700 hover:underline flex items-center gap-1"
                  >
                    SSS Sayfasını Gör <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>

                <div className="space-y-2.5">
                  {faqs.map((f) => (
                    <div
                      key={f.id}
                      className="border border-slate-200 rounded-2xl p-4 bg-slate-50/50 flex items-start justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <span className="text-[10px] font-extrabold text-emerald-700 uppercase">
                          {f.category} • Sıra {f.sort_order}
                        </span>
                        <h4 className="text-sm font-bold text-slate-900">{f.question}</h4>
                        <p className="text-xs text-slate-600 line-clamp-2">{f.answer}</p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => setFaqForm(f)}
                          className="bg-slate-900 text-white text-xs font-bold px-3 py-1.5 rounded-lg cursor-pointer"
                        >
                          Düzenle
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            if (!confirm('Bu soruyu silmek istediğinize emin misiniz?')) return
                            await fetch('/api/admin', {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({ action: 'delete_faq', payload: { id: f.id } }),
                            })
                            fetchAllData()
                          }}
                          className="text-red-500 p-1.5 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* 11. MENÜ YÖNETİCİSİ */}
          {activeSection === 'menus' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-5 bg-white rounded-2xl p-6 border border-slate-200 shadow-sm space-y-4 h-fit">
                <h3 className="text-base font-extrabold text-slate-900">
                  {menuForm.id ? 'Menü Öğesini Düzenle' : 'Yeni Üst / Alt Menü Ekle'}
                </h3>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault()
                    const res = await fetch('/api/admin', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        action: 'save_menu_item',
                        payload: menuForm,
                      }),
                    })
                    if (res.ok) {
                      alert('Menü başarıyla kaydedildi!')
                      setMenuForm({
                        parent_id: '',
                        title: '',
                        url: '',
                        sort_order: 1,
                        is_active: true,
                      })
                      fetchAllData()
                    } else {
                      const err = await res.json()
                      alert(err.error || 'Menü eklenemedi')
                    }
                  }}
                  className="space-y-3"
                >
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Üst Menü Seçin (Ana Menü ise boş bırakın)
                    </label>
                    <select
                      value={menuForm.parent_id}
                      onChange={(e) => setMenuForm({ ...menuForm, parent_id: e.target.value })}
                      className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm"
                    >
                      <option value="">-- Ana Üst Menü Olarak Ekle --</option>
                      {navMenus
                        .filter((m) => !m.parent_id)
                        .map((m) => (
                          <option key={m.id} value={m.id}>
                            Alt Menü Olarak Bağla: {m.title}
                          </option>
                        ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Menü Başlığı
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="Örn: Kalori Hesaplama veya Fiyatlarımız"
                      value={menuForm.title}
                      onChange={(e) => setMenuForm({ ...menuForm, title: e.target.value })}
                      className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Hedef Link (URL)
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="Örn: /kalori-hesaplama veya /tedarikcilerimiz"
                      value={menuForm.url}
                      onChange={(e) => setMenuForm({ ...menuForm, url: e.target.value })}
                      className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Sıralama</label>
                    <input
                      type="number"
                      value={menuForm.sort_order}
                      onChange={(e) =>
                        setMenuForm({ ...menuForm, sort_order: Number(e.target.value) })
                      }
                      className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm"
                    />
                  </div>

                  <button
                    type="submit"
                    className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-2.5 rounded-xl text-xs cursor-pointer"
                  >
                    {menuForm.id ? 'Menüyü Güncelle' : '+ Menüyü Ekle'}
                  </button>
                </form>
              </div>

              <div className="lg:col-span-7 bg-white rounded-2xl p-6 border border-slate-200 shadow-sm space-y-4">
                <h3 className="text-base font-extrabold text-slate-900">
                  Mevcut Üst Menü ve Açılır Alt Menü Ağacı
                </h3>
                <div className="space-y-3">
                  {navMenus
                    .filter((m) => !m.parent_id)
                    .map((parent) => {
                      const children = navMenus.filter((c) => c.parent_id === parent.id)
                      return (
                        <div
                          key={parent.id}
                          className="border border-slate-200 rounded-2xl p-4 space-y-2 bg-slate-50/40"
                        >
                          <div className="flex items-center justify-between">
                            <div>
                              <span className="font-extrabold text-slate-900 text-sm">
                                {parent.title}
                              </span>
                              <span className="text-xs text-slate-400 ml-2">({parent.url})</span>
                            </div>
                            <div className="flex items-center gap-2">
                              <button
                                onClick={() =>
                                  setMenuForm({
                                    id: parent.id,
                                    parent_id: '',
                                    title: parent.title,
                                    url: parent.url,
                                    sort_order: parent.sort_order,
                                    is_active: parent.is_active,
                                  })
                                }
                                className="text-xs font-bold text-emerald-700 cursor-pointer"
                              >
                                Düzenle
                              </button>
                              <button
                                onClick={async () => {
                                  await fetch('/api/admin', {
                                    method: 'POST',
                                    headers: { 'Content-Type': 'application/json' },
                                    body: JSON.stringify({
                                      action: 'delete_menu_item',
                                      payload: { id: parent.id },
                                    }),
                                  })
                                  fetchAllData()
                                }}
                                className="text-red-500 p-1 cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>

                          {children.length > 0 && (
                            <div className="pl-4 border-l-2 border-emerald-500 space-y-1.5 pt-1">
                              {children.map((ch) => (
                                <div
                                  key={ch.id}
                                  className="flex items-center justify-between text-xs bg-white p-2 rounded-lg border border-slate-200"
                                >
                                  <span>
                                    &rarr; <strong>{ch.title}</strong>{' '}
                                    <span className="text-slate-400">({ch.url})</span>
                                  </span>
                                  <div className="flex items-center gap-2">
                                    <button
                                      onClick={() =>
                                        setMenuForm({
                                          id: ch.id,
                                          parent_id: String(ch.parent_id || ''),
                                          title: ch.title,
                                          url: ch.url,
                                          sort_order: ch.sort_order,
                                          is_active: ch.is_active,
                                        })
                                      }
                                      className="text-emerald-700 font-bold cursor-pointer"
                                    >
                                      Düzenle
                                    </button>
                                    <button
                                      onClick={async () => {
                                        await fetch('/api/admin', {
                                          method: 'POST',
                                          headers: { 'Content-Type': 'application/json' },
                                          body: JSON.stringify({
                                            action: 'delete_menu_item',
                                            payload: { id: ch.id },
                                          }),
                                        })
                                        fetchAllData()
                                      }}
                                      className="text-red-500 font-bold cursor-pointer"
                                    >
                                      Sil
                                    </button>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )
                    })}
                </div>
              </div>
            </div>
          )}

          {/* 12. TATİL & KOTA KAPATMA */}
          {activeSection === 'calendar' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-5 bg-white rounded-2xl p-6 border border-slate-200 shadow-sm space-y-4">
                <h3 className="text-base font-extrabold text-slate-900">
                  Resmi Tatil / Özel Gün Kapatma
                </h3>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault()
                    if (!blockDateInput) return
                    const res = await fetch('/api/admin', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        action: 'add_calendar_block',
                        payload: {
                          blockedDate: blockDateInput,
                          reason: blockReasonInput,
                          blockType: blockTypeInput,
                        },
                      }),
                    })
                    if (res.ok) {
                      setBlockDateInput('')
                      fetchAllData()
                    }
                  }}
                  className="space-y-3"
                >
                  <input
                    type="date"
                    required
                    value={blockDateInput}
                    onChange={(e) => setBlockDateInput(e.target.value)}
                    className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-sm"
                  />
                  <select
                    value={blockTypeInput}
                    onChange={(e) => setBlockTypeInput(e.target.value as any)}
                    className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-sm"
                  >
                    <option value="holiday">Resmi Tatil (Aktif Aboneleri +1 Gün Kaydır)</option>
                    <option value="quota_full">Kota Dolu (Sadece Yeni Siparişe Kapat)</option>
                  </select>
                  <input
                    type="text"
                    required
                    value={blockReasonInput}
                    onChange={(e) => setBlockReasonInput(e.target.value)}
                    className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-sm"
                  />
                  <button
                    type="submit"
                    className="w-full bg-red-600 text-white font-bold py-2.5 rounded-xl text-xs cursor-pointer"
                  >
                    Tarihi Kapat
                  </button>
                </form>
              </div>

              <div className="lg:col-span-7 bg-white rounded-2xl p-6 border border-slate-200 shadow-sm space-y-4">
                <h3 className="text-base font-extrabold text-slate-900">Kapalı Günler</h3>
                <div className="divide-y divide-slate-100">
                  {calendarBlocks.map((b) => (
                    <div key={b.id} className="py-3 flex items-center justify-between">
                      <div>
                        <strong className="text-sm block">{formatDateTR(b.blocked_date)}</strong>
                        <span className="text-xs text-slate-500">{b.reason}</span>
                      </div>
                      <button
                        onClick={async () => {
                          await fetch('/api/admin', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({
                              action: 'delete_calendar_block',
                              payload: { id: b.id },
                            }),
                          })
                          fetchAllData()
                        }}
                        className="text-red-600 p-2 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* 13. YETKİLİ KULLANICILAR */}
          {activeSection === 'admins' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-5 bg-white rounded-2xl p-6 border border-slate-200 shadow-sm space-y-4 h-fit">
                <h3 className="text-base font-extrabold text-slate-900">
                  Yeni Yetkili Kullanıcı Ekle
                </h3>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault()
                    const res = await fetch('/api/admin', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        action: 'save_admin_user',
                        payload: newAdminForm,
                      }),
                    })
                    if (res.ok) {
                      alert('Yetkili kullanıcı kaydedildi!')
                      setNewAdminForm({
                        full_name: '',
                        email: '',
                        password_plain: '',
                        role: 'editor',
                      })
                      fetchAllData()
                    }
                  }}
                  className="space-y-3"
                >
                  <input
                    type="text"
                    required
                    placeholder="Ad Soyad (Örn: Merve Hanım)"
                    value={newAdminForm.full_name}
                    onChange={(e) =>
                      setNewAdminForm({ ...newAdminForm, full_name: e.target.value })
                    }
                    className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-sm"
                  />
                  <input
                    type="email"
                    required
                    placeholder="E-Posta Adresi"
                    value={newAdminForm.email}
                    onChange={(e) => setNewAdminForm({ ...newAdminForm, email: e.target.value })}
                    className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-sm"
                  />
                  <input
                    type="text"
                    required
                    placeholder="Giriş Şifresi"
                    value={newAdminForm.password_plain}
                    onChange={(e) =>
                      setNewAdminForm({ ...newAdminForm, password_plain: e.target.value })
                    }
                    className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-sm"
                  />
                  <select
                    value={newAdminForm.role}
                    onChange={(e) => setNewAdminForm({ ...newAdminForm, role: e.target.value })}
                    className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-sm"
                  >
                    <option value="super_admin">Tam Yetkili Yönetici (Super Admin)</option>
                    <option value="editor">Operasyon &amp; Diyetisyen (Editör)</option>
                    <option value="kitchen">Mutfak &amp; Sevkiyat Sorumlusu</option>
                  </select>
                  <button
                    type="submit"
                    className="w-full bg-emerald-600 text-white font-bold py-2.5 rounded-xl text-xs cursor-pointer"
                  >
                    + Yetkili Kullanıcıyı Kaydet
                  </button>
                </form>
              </div>

              <div className="lg:col-span-7 bg-white rounded-2xl p-6 border border-slate-200 shadow-sm space-y-4">
                <h3 className="text-base font-extrabold text-slate-900">
                  Kayıtlı Panel Yöneticileri ({adminUsersList.length})
                </h3>
                <div className="divide-y divide-slate-100">
                  {adminUsersList.map((u) => (
                    <div key={u.id} className="py-3 flex items-center justify-between">
                      <div>
                        <strong className="text-sm text-slate-900 block">{u.full_name}</strong>
                        <span className="text-xs text-slate-500">
                          {u.email} • Yetki: <strong>{u.role}</strong>
                        </span>
                      </div>
                      {adminUsersList.length > 1 && (
                        <button
                          onClick={async () => {
                            await fetch('/api/admin', {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({
                                action: 'delete_admin_user',
                                payload: { id: u.id },
                              }),
                            })
                            fetchAllData()
                          }}
                          className="text-red-500 p-2 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* 13.5 SEO, ANALİTİK & PİKSEL */}
          {activeSection === 'tracking' && <TrackingManager />}

          {/* 14. GENEL AYARLAR */}
          {activeSection === 'settings' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <form
                onSubmit={async (e) => {
                  e.preventDefault()
                  await fetch('/api/admin', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      action: 'save_system_setting',
                      payload: { key: 'general_settings', value: generalSettings },
                    }),
                  })
                  alert('Genel iletişim, telefon ve WhatsApp ayarları kaydedildi!')
                }}
                className="lg:col-span-7 bg-white rounded-2xl p-6 border border-slate-200 shadow-sm space-y-4"
              >
                <h3 className="text-base font-extrabold text-slate-900">
                  Genel Site, İletişim ve Yüzen WhatsApp / Arama Ayarları
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Site Başlığı
                    </label>
                    <input
                      type="text"
                      value={generalSettings.site_title || ''}
                      onChange={(e) =>
                        setGeneralSettings({ ...generalSettings, site_title: e.target.value })
                      }
                      className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Hemen Ara / Canlı Destek Telefonu
                    </label>
                    <input
                      type="text"
                      value={generalSettings.phone || ''}
                      onChange={(e) =>
                        setGeneralSettings({ ...generalSettings, phone: e.target.value })
                      }
                      className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-sm font-bold"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      WhatsApp Numarası (90542...)
                    </label>
                    <input
                      type="text"
                      value={generalSettings.whatsapp || ''}
                      onChange={(e) =>
                        setGeneralSettings({ ...generalSettings, whatsapp: e.target.value })
                      }
                      className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-sm font-bold"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold text-emerald-800 mb-1">
                      Yüzen WhatsApp Butonu Hazır Mesaj Metni
                    </label>
                    <input
                      type="text"
                      value={generalSettings.whatsapp_message || ''}
                      onChange={(e) =>
                        setGeneralSettings({
                          ...generalSettings,
                          whatsapp_message: e.target.value,
                        })
                      }
                      className="w-full border border-emerald-300 bg-emerald-50/40 rounded-xl px-3.5 py-2 text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Kurumsal E-Posta
                    </label>
                    <input
                      type="email"
                      value={generalSettings.email || ''}
                      onChange={(e) =>
                        setGeneralSettings({ ...generalSettings, email: e.target.value })
                      }
                      className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Üst Duyuru Bandı (Teslimat Saatleri)
                    </label>
                    <input
                      type="text"
                      value={generalSettings.top_announcement || ''}
                      onChange={(e) =>
                        setGeneralSettings({
                          ...generalSettings,
                          top_announcement: e.target.value,
                        })
                      }
                      className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-sm"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Merkez / İletişim Adresi
                    </label>
                    <input
                      type="text"
                      value={generalSettings.address || ''}
                      onChange={(e) =>
                        setGeneralSettings({ ...generalSettings, address: e.target.value })
                      }
                      className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-sm"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-6 py-3 rounded-xl text-xs flex items-center gap-2 cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  Tüm Ayarları Kaydet
                </button>
              </form>

              <div className="lg:col-span-5 space-y-6">
                <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm space-y-3">
                  <h3 className="text-base font-extrabold text-slate-900">
                    Ardışık Sipariş Numarası Ön Eki
                  </h3>
                  <p className="text-xs text-slate-500">
                    Yeni siparişler 10001&apos;den başlayarak sıralı üretilir (Örn: {orderNumberPrefix}10001).
                  </p>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={orderNumberPrefix}
                      onChange={(e) => setOrderNumberPrefix(e.target.value)}
                      placeholder="DB-"
                      className="flex-1 border border-slate-300 rounded-xl px-3.5 py-2 text-sm font-extrabold"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        await fetch('/api/admin', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({
                            action: 'save_system_setting',
                            payload: {
                              key: 'order_number_config',
                              value: { prefix: orderNumberPrefix.trim() || 'DB-' },
                            },
                          }),
                        })
                        alert('Sipariş numarası ön eki kaydedildi!')
                      }}
                      className="bg-slate-900 hover:bg-emerald-600 text-white font-bold px-4 py-2.5 rounded-xl text-xs cursor-pointer transition"
                    >
                      Kaydet
                    </button>
                  </div>
                </div>

                <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm space-y-5 h-fit">
                  <h3 className="text-base font-extrabold text-slate-900">
                    Ödeme Yöntemleri (PayTR &amp; Havale)
                  </h3>

                  <div className="space-y-2.5">
                    {[
                      { key: 'paytr_active', label: 'PayTR Sanal POS (Kredi / Banka Kartı)' },
                      { key: 'bank_transfer_active', label: 'Banka Havalesi / EFT' },
                      { key: 'ziraat_active', label: 'Ziraat Bankası Sanal POS (Yakında)' },
                    ].map((item) => (
                      <label
                        key={item.key}
                        className="flex items-center justify-between p-3 rounded-xl border border-slate-200 cursor-pointer"
                      >
                        <span className="text-xs font-bold text-slate-800">{item.label}</span>
                        <input
                          type="checkbox"
                          checked={Boolean(posConfig[item.key])}
                          onChange={(e) =>
                            setPosConfig({ ...posConfig, [item.key]: e.target.checked })
                          }
                          className="w-5 h-5 accent-emerald-600"
                        />
                      </label>
                    ))}
                  </div>

                  <div className="pt-3 border-t border-slate-100 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-extrabold text-slate-800">
                        Havale / EFT Banka Hesapları
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const list = Array.isArray(posConfig.bank_accounts)
                            ? posConfig.bank_accounts
                            : []
                          setPosConfig({
                            ...posConfig,
                            bank_accounts: [
                              ...list,
                              {
                                id: `bank-${Date.now()}`,
                                bank_name: '',
                                account_name: '',
                                iban: '',
                              },
                            ],
                          })
                        }}
                        className="bg-emerald-600 text-white text-[11px] font-bold px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" /> Hesap Ekle
                      </button>
                    </div>

                    <div className="space-y-2.5">
                      {(Array.isArray(posConfig.bank_accounts) ? posConfig.bank_accounts : []).map(
                        (acc: any, idx: number, arr: any[]) => (
                          <div
                            key={acc.id || idx}
                            className="bg-slate-50 p-3 rounded-xl border border-slate-200 space-y-2"
                          >
                            <div className="flex items-center gap-2">
                              <input
                                type="text"
                                placeholder="Banka Adı (Örn: ZİRAAT BANKASI)"
                                value={acc.bank_name || ''}
                                onChange={(e) => {
                                  const next = arr.map((a, i) =>
                                    i === idx ? { ...a, bank_name: e.target.value } : a
                                  )
                                  setPosConfig({ ...posConfig, bank_accounts: next })
                                }}
                                className="flex-1 border border-slate-300 bg-white rounded-lg px-2.5 py-1.5 text-xs font-bold"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  const next = arr.filter((_, i) => i !== idx)
                                  setPosConfig({ ...posConfig, bank_accounts: next })
                                }}
                                className="text-red-500 p-1 cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                            <input
                              type="text"
                              placeholder="Hesap Sahibi Ünvanı"
                              value={acc.account_name || ''}
                              onChange={(e) => {
                                const next = arr.map((a, i) =>
                                  i === idx ? { ...a, account_name: e.target.value } : a
                                )
                                setPosConfig({ ...posConfig, bank_accounts: next })
                              }}
                              className="w-full border border-slate-300 bg-white rounded-lg px-2.5 py-1.5 text-xs"
                            />
                            <input
                              type="text"
                              placeholder="IBAN (TR..)"
                              value={acc.iban || ''}
                              onChange={(e) => {
                                const next = arr.map((a, i) =>
                                  i === idx ? { ...a, iban: e.target.value } : a
                                )
                                setPosConfig({ ...posConfig, bank_accounts: next })
                              }}
                              className="w-full border border-slate-300 bg-white rounded-lg px-2.5 py-1.5 text-xs font-mono"
                            />
                          </div>
                        )
                      )}
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        Havale Talimatı (Ödeme &amp; Teşekkür Ekranında Görünür)
                      </label>
                      <textarea
                        rows={2}
                        value={posConfig.bank_transfer_instructions || ''}
                        onChange={(e) =>
                          setPosConfig({ ...posConfig, bank_transfer_instructions: e.target.value })
                        }
                        className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs"
                      />
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={async () => {
                      await fetch('/api/admin', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                          action: 'save_system_setting',
                          payload: { key: 'pos_config', value: posConfig },
                        }),
                      })
                      alert('Ödeme yöntemleri ve havale bilgileri kaydedildi!')
                    }}
                    className="w-full bg-slate-900 hover:bg-emerald-600 text-white font-bold py-2.5 rounded-xl text-xs flex items-center justify-center gap-2 cursor-pointer transition"
                  >
                    <Save className="w-4 h-4" />
                    Ödeme &amp; Havale Ayarlarını Kaydet
                  </button>
                </div>
              </div>

              {/* SOSYAL MEDYA */}
              <div className="lg:col-span-6 bg-white rounded-2xl p-6 border border-slate-200 shadow-sm space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-base font-extrabold text-slate-900">Sosyal Medya Hesapları</h3>
                    <p className="text-xs text-slate-500">
                      Eklediğiniz hesaplar hem Footer&apos;da hem sağ kenardaki yüzen barda otomatik görünür.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const current = Array.isArray(generalSettings.social_links)
                        ? generalSettings.social_links
                        : [
                            {
                              id: 'ig',
                              platform: 'instagram',
                              label: 'Instagram',
                              url: generalSettings.instagram_url || 'https://www.instagram.com/dietboxtr/',
                            },
                            {
                              id: 'fb',
                              platform: 'facebook',
                              label: 'Facebook',
                              url: generalSettings.facebook_url || 'https://www.facebook.com/dietboxtr/',
                            },
                          ]
                      setGeneralSettings({
                        ...generalSettings,
                        social_links: [
                          ...current,
                          { id: `soc-${Date.now()}`, platform: 'instagram', label: 'Instagram', url: '' },
                        ],
                      })
                    }}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-3 py-2 rounded-xl flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <Plus className="w-4 h-4" />
                    Hesap Ekle
                  </button>
                </div>

                <div className="space-y-2.5">
                  {(Array.isArray(generalSettings.social_links)
                    ? generalSettings.social_links
                    : [
                        {
                          id: 'ig',
                          platform: 'instagram',
                          label: 'Instagram',
                          url: generalSettings.instagram_url || 'https://www.instagram.com/dietboxtr/',
                        },
                        {
                          id: 'fb',
                          platform: 'facebook',
                          label: 'Facebook',
                          url: generalSettings.facebook_url || 'https://www.facebook.com/dietboxtr/',
                        },
                      ]
                  ).map((soc: any, idx: number, arr: any[]) => (
                    <div
                      key={soc.id || idx}
                      className="grid grid-cols-12 gap-2 items-center bg-slate-50 p-2.5 rounded-xl border border-slate-200"
                    >
                      <select
                        value={soc.platform}
                        onChange={(e) => {
                          const p = e.target.value
                          const labels: Record<string, string> = {
                            instagram: 'Instagram',
                            facebook: 'Facebook',
                            youtube: 'YouTube',
                            tiktok: 'TikTok',
                            x: 'X (Twitter)',
                            linkedin: 'LinkedIn',
                            other: 'Diğer',
                          }
                          const next = arr.map((item, i) =>
                            i === idx ? { ...item, platform: p, label: labels[p] || 'Sosyal Medya' } : item
                          )
                          setGeneralSettings({ ...generalSettings, social_links: next })
                        }}
                        className="col-span-4 border border-slate-300 bg-white rounded-lg px-2 py-1.5 text-xs font-bold"
                      >
                        <option value="instagram">Instagram</option>
                        <option value="facebook">Facebook</option>
                        <option value="youtube">YouTube</option>
                        <option value="tiktok">TikTok</option>
                        <option value="x">X (Twitter)</option>
                        <option value="linkedin">LinkedIn</option>
                        <option value="other">Diğer</option>
                      </select>

                      <input
                        type="url"
                        placeholder="https://..."
                        value={soc.url || ''}
                        onChange={(e) => {
                          const next = arr.map((item, i) =>
                            i === idx ? { ...item, url: e.target.value } : item
                          )
                          setGeneralSettings({ ...generalSettings, social_links: next })
                        }}
                        className="col-span-7 border border-slate-300 bg-white rounded-lg px-2.5 py-1.5 text-xs"
                      />

                      <button
                        type="button"
                        onClick={() => {
                          const next = arr.filter((_, i) => i !== idx)
                          setGeneralSettings({ ...generalSettings, social_links: next })
                        }}
                        className="col-span-1 text-red-500 hover:bg-red-50 p-1.5 rounded-lg flex justify-center cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={async () => {
                    await fetch('/api/admin', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        action: 'save_system_setting',
                        payload: { key: 'general_settings', value: generalSettings },
                      }),
                    })
                    alert('Sosyal medya hesapları kaydedildi!')
                  }}
                  className="bg-slate-900 hover:bg-emerald-600 text-white font-bold px-5 py-2.5 rounded-xl text-xs flex items-center gap-2 cursor-pointer transition"
                >
                  <Save className="w-4 h-4" />
                  Sosyal Medya Linklerini Kaydet
                </button>
              </div>

              {/* GOOGLE YORUMLARI */}
              <div className="lg:col-span-6 bg-white rounded-2xl p-6 border border-slate-200 shadow-sm space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-base font-extrabold text-slate-900">Google Yorumları Yönetimi</h3>
                    <p className="text-xs text-slate-500">
                      Google puanınızı ve öne çıkarmak istediğiniz müşteri yorumlarını buradan yönetin.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const current = Array.isArray(generalSettings.google_reviews)
                        ? generalSettings.google_reviews
                        : []
                      setGeneralSettings({
                        ...generalSettings,
                        google_reviews: [
                          ...current,
                          { id: `rev-${Date.now()}`, author: '', rating: 5, dateText: 'Yeni', text: '' },
                        ],
                      })
                    }}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-3 py-2 rounded-xl flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <Plus className="w-4 h-4" />
                    Yorum Ekle
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">Google Puanı</label>
                    <input
                      type="text"
                      value={generalSettings.google_rating || '4.6'}
                      onChange={(e) =>
                        setGeneralSettings({ ...generalSettings, google_rating: e.target.value })
                      }
                      className="w-full border border-slate-300 rounded-xl px-3 py-1.5 text-xs font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">Toplam Yorum</label>
                    <input
                      type="text"
                      value={generalSettings.google_review_count || '14'}
                      onChange={(e) =>
                        setGeneralSettings({
                          ...generalSettings,
                          google_review_count: e.target.value,
                        })
                      }
                      className="w-full border border-slate-300 rounded-xl px-3 py-1.5 text-xs font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">Google Maps Linki</label>
                    <input
                      type="text"
                      value={generalSettings.google_maps_url || 'https://maps.app.goo.gl/SWfPdg6TxhcJ2LYK9'}
                      onChange={(e) =>
                        setGeneralSettings({
                          ...generalSettings,
                          google_maps_url: e.target.value,
                        })
                      }
                      className="w-full border border-slate-300 rounded-xl px-3 py-1.5 text-xs"
                    />
                  </div>
                </div>

                <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
                  {(!Array.isArray(generalSettings.google_reviews) ||
                    generalSettings.google_reviews.length === 0) && (
                    <p className="text-xs text-slate-500 bg-slate-50 border border-dashed border-slate-300 rounded-xl p-3">
                      Henüz özel yorum eklenmedi (ön yüzde varsayılan 3 yorum gösteriliyor).
                    </p>
                  )}
                  {(Array.isArray(generalSettings.google_reviews)
                    ? generalSettings.google_reviews
                    : []
                  ).map((rev: any, idx: number, arr: any[]) => (
                    <div
                      key={rev.id || idx}
                      className="bg-slate-50 p-3 rounded-xl border border-slate-200 space-y-2"
                    >
                      <div className="grid grid-cols-12 gap-2 items-center">
                        <input
                          type="text"
                          placeholder="Müşteri Adı (Örn: Ayşe K.)"
                          value={rev.author || ''}
                          onChange={(e) => {
                            const next = arr.map((r, i) =>
                              i === idx ? { ...r, author: e.target.value } : r
                            )
                            setGeneralSettings({ ...generalSettings, google_reviews: next })
                          }}
                          className="col-span-5 border border-slate-300 bg-white rounded-lg px-2.5 py-1.5 text-xs font-bold"
                        />
                        <input
                          type="text"
                          placeholder="Tarih (Örn: 2 hafta önce)"
                          value={rev.dateText || ''}
                          onChange={(e) => {
                            const next = arr.map((r, i) =>
                              i === idx ? { ...r, dateText: e.target.value } : r
                            )
                            setGeneralSettings({ ...generalSettings, google_reviews: next })
                          }}
                          className="col-span-4 border border-slate-300 bg-white rounded-lg px-2.5 py-1.5 text-xs"
                        />
                        <input
                          type="number"
                          min={1}
                          max={5}
                          value={rev.rating ?? 5}
                          onChange={(e) => {
                            const next = arr.map((r, i) =>
                              i === idx ? { ...r, rating: Number(e.target.value) } : r
                            )
                            setGeneralSettings({ ...generalSettings, google_reviews: next })
                          }}
                          className="col-span-2 border border-slate-300 bg-white rounded-lg px-2.5 py-1.5 text-xs font-bold text-center"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const next = arr.filter((_, i) => i !== idx)
                            setGeneralSettings({ ...generalSettings, google_reviews: next })
                          }}
                          className="col-span-1 text-red-500 flex justify-center cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                      <textarea
                        rows={2}
                        placeholder="Yorum metni..."
                        value={rev.text || ''}
                        onChange={(e) => {
                          const next = arr.map((r, i) =>
                            i === idx ? { ...r, text: e.target.value } : r
                          )
                          setGeneralSettings({ ...generalSettings, google_reviews: next })
                        }}
                        className="w-full border border-slate-300 bg-white rounded-lg px-2.5 py-1.5 text-xs"
                      />
                    </div>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={async () => {
                    await fetch('/api/admin', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        action: 'save_system_setting',
                        payload: { key: 'general_settings', value: generalSettings },
                      }),
                    })
                    alert('Google yorumları kaydedildi!')
                  }}
                  className="bg-slate-900 hover:bg-emerald-600 text-white font-bold px-5 py-2.5 rounded-xl text-xs flex items-center gap-2 cursor-pointer transition"
                >
                  <Save className="w-4 h-4" />
                  Google Yorumlarını Kaydet
                </button>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* MODAL 1: ÜRÜN DÜZENLEME */}
      {editingPkg && (
        <div className="fixed inset-0 bg-slate-950/70 z-50 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSavePackageModal}
            className="bg-white rounded-3xl max-w-4xl w-full p-6 sm:p-8 space-y-6 max-h-[92vh] overflow-y-auto shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-4">
              <h3 className="text-xl font-extrabold text-slate-900">
                {editingPkg.id ? `${editingPkg.title} — Düzenle` : 'Yeni Diyet Paketi Oluştur'}
              </h3>
              <button
                type="button"
                onClick={() => setEditingPkg(null)}
                className="p-2 rounded-full hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-700 mb-1">Paket Adı</label>
                <input
                  type="text"
                  required
                  value={editingPkg.title}
                  onChange={(e) => setEditingPkg({ ...editingPkg, title: e.target.value })}
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-sm font-bold"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Kategori</label>
                <select
                  value={editingPkg.category || 'Diyet Paketleri'}
                  onChange={(e) => setEditingPkg({ ...editingPkg, category: e.target.value })}
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-sm"
                >
                  <option value="Diyet Paketleri">Diyet Paketleri</option>
                  <option value="Detoks Paketleri">Detoks Paketleri</option>
                  <option value="Sporcu Paketleri">Sporcu Paketleri</option>
                  <option value="Ofis Paketleri">Ofis Paketleri</option>
                  <option value="Tek Öğün">Tek Öğün</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Vitrin Başlangıç / Günlük Baz Fiyatı (TL)
                </label>
                <input
                  type="number"
                  required
                  value={editingPkg.daily_base_price}
                  onChange={(e) =>
                    setEditingPkg({ ...editingPkg, daily_base_price: Number(e.target.value) })
                  }
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-sm font-bold"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Kalori Aralığı</label>
                <input
                  type="text"
                  value={editingPkg.calories_range || ''}
                  onChange={(e) => setEditingPkg({ ...editingPkg, calories_range: e.target.value })}
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Öğün Sayısı</label>
                <input
                  type="text"
                  value={editingPkg.meal_count_text || ''}
                  onChange={(e) =>
                    setEditingPkg({ ...editingPkg, meal_count_text: e.target.value })
                  }
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Sıra No</label>
                <input
                  type="number"
                  min={1}
                  value={editingPkg.sort_order ?? 1}
                  onChange={(e) =>
                    setEditingPkg({ ...editingPkg, sort_order: Number(e.target.value) })
                  }
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-sm font-bold"
                />
              </div>

              <div className="sm:col-span-2 flex items-end pb-2">
                <label className="flex items-center gap-2 text-xs font-bold text-amber-900 bg-amber-50 border border-amber-200 px-3.5 py-2.5 rounded-xl cursor-pointer w-full">
                  <input
                    type="checkbox"
                    checked={Boolean(editingPkg.is_popular)}
                    onChange={(e) =>
                      setEditingPkg({ ...editingPkg, is_popular: e.target.checked })
                    }
                    className="w-4 h-4 accent-amber-500"
                  />
                  <Star className="w-4 h-4 text-amber-500 fill-amber-400" />
                  Popüler Paket Olarak İşaretle (Ön yüzde &quot;Popüler&quot; rozeti çıkar)
                </label>
              </div>

              <div className="sm:col-span-3 space-y-2">
                <label className="block text-xs font-bold text-slate-700">
                  Paket Kapak Görseli (Bilgisayardan Yükle veya URL Gir)
                </label>
                <div className="flex flex-col sm:flex-row items-center gap-3">
                  {editingPkg.cover_image && (
                    <img
                      src={editingPkg.cover_image}
                      alt="Önizleme"
                      className="w-16 h-16 rounded-xl object-cover border border-slate-300 shrink-0"
                    />
                  )}
                  <input
                    type="text"
                    placeholder="Görsel URL veya sağdaki butondan bilgisayarınızdan yükleyin"
                    value={editingPkg.cover_image || ''}
                    onChange={(e) => setEditingPkg({ ...editingPkg, cover_image: e.target.value })}
                    className="flex-1 w-full border border-slate-300 rounded-xl px-3.5 py-2 text-xs"
                  />
                  <label className="bg-slate-900 hover:bg-emerald-600 text-white text-xs font-bold px-4 py-2.5 rounded-xl cursor-pointer shrink-0 transition">
                    Bilgisayardan Resim Seç
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0]
                        if (!file) return
                        const fd = new FormData()
                        fd.append('file', file)
                        const res = await fetch('/api/upload', { method: 'POST', body: fd })
                        const data = await res.json()
                        if (res.ok && data.url) {
                          setEditingPkg({ ...editingPkg, cover_image: data.url })
                        } else {
                          alert(data.error || 'Görsel yüklenemedi')
                        }
                      }}
                    />
                  </label>
                </div>
              </div>

              <div className="sm:col-span-3">
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Kısa Açıklama
                </label>
                <textarea
                  rows={2}
                  value={editingPkg.short_description || ''}
                  onChange={(e) =>
                    setEditingPkg({ ...editingPkg, short_description: e.target.value })
                  }
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-xs"
                />
              </div>

              <div className="sm:col-span-3 bg-slate-50 border border-slate-200 rounded-xl p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    SEO Meta Title (Opsiyonel)
                  </label>
                  <input
                    type="text"
                    maxLength={70}
                    placeholder="Örn: Glutensiz Diyet Paketi | DietBox"
                    value={editingPkg.meta_title || ''}
                    onChange={(e) => setEditingPkg({ ...editingPkg, meta_title: e.target.value })}
                    className="w-full border border-slate-300 bg-white rounded-lg px-3 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    SEO Meta Description (Opsiyonel)
                  </label>
                  <input
                    type="text"
                    maxLength={170}
                    placeholder="Google aramalarında görünecek paket açıklaması..."
                    value={editingPkg.meta_description || ''}
                    onChange={(e) =>
                      setEditingPkg({ ...editingPkg, meta_description: e.target.value })
                    }
                    className="w-full border border-slate-300 bg-white rounded-lg px-3 py-1.5 text-xs"
                  />
                </div>
              </div>
            </div>

            <div className="bg-emerald-50/60 border border-emerald-200 rounded-2xl p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="font-extrabold text-emerald-950 text-sm">
                    Gün Periyoduna Göre Bağımsız Paket Fiyatları
                  </h4>
                  <p className="text-xs text-emerald-800">
                    Her seçeneğin başlığını, gün sayısını ve toplam fiyatını bağımsız değiştirebilirsiniz.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const next = [
                      ...(editingPkg.custom_duration_prices || []),
                      {
                        days: 5,
                        label: '5 Günlük Paket',
                        total_price: editingPkg.daily_base_price * 5,
                      },
                    ]
                    setEditingPkg({ ...editingPkg, custom_duration_prices: next })
                  }}
                  className="bg-emerald-600 text-white text-xs font-bold px-3 py-1.5 rounded-lg cursor-pointer"
                >
                  + Yeni Seçenek / Periyot Ekle
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                {(editingPkg.custom_duration_prices || []).map((tier: any, idx: number) => (
                  <div
                    key={idx}
                    className="bg-white p-3 rounded-xl border border-emerald-200 space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold text-slate-500">
                        Seçenek #{idx + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const next = editingPkg.custom_duration_prices.filter(
                            (_: any, i: number) => i !== idx
                          )
                          setEditingPkg({ ...editingPkg, custom_duration_prices: next })
                        }}
                        className="text-red-500 text-xs font-bold"
                      >
                        Kaldır
                      </button>
                    </div>

                    <div>
                      <label className="block text-[10px] text-slate-400">Görünür Etiket</label>
                      <input
                        type="text"
                        value={tier.label || ''}
                        onChange={(e) => {
                          const next = [...editingPkg.custom_duration_prices]
                          next[idx].label = e.target.value
                          setEditingPkg({ ...editingPkg, custom_duration_prices: next })
                        }}
                        className="w-full border border-slate-300 rounded-lg px-2 py-1 text-xs"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] text-slate-400">Gün Sayısı</label>
                        <input
                          type="number"
                          value={tier.days}
                          onChange={(e) => {
                            const next = [...editingPkg.custom_duration_prices]
                            next[idx].days = Number(e.target.value)
                            setEditingPkg({ ...editingPkg, custom_duration_prices: next })
                          }}
                          className="w-full border border-slate-300 rounded-lg px-2 py-1 text-xs font-bold"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-400">Toplam Fiyat (TL)</label>
                        <input
                          type="number"
                          value={tier.total_price}
                          onChange={(e) => {
                            const next = [...editingPkg.custom_duration_prices]
                            next[idx].total_price = Number(e.target.value)
                            setEditingPkg({ ...editingPkg, custom_duration_prices: next })
                          }}
                          className="w-full border border-emerald-400 rounded-lg px-2 py-1 text-xs font-extrabold text-emerald-800"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="font-extrabold text-slate-900 text-sm">Örnek Menü İçeriği</h4>
                <button
                  type="button"
                  onClick={() => {
                    const nextMenu = [...(editingPkg.sample_menu_table || [])]
                    if (nextMenu.length === 0) {
                      nextMenu.push({ day: 'Örnek Günlük Menü', meals: [] })
                    }
                    nextMenu[0].meals.push({ title: 'Yeni Öğün', desc: '', kcal: '' })
                    setEditingPkg({ ...editingPkg, sample_menu_table: nextMenu })
                  }}
                  className="bg-slate-900 text-white text-xs font-bold px-3 py-1.5 rounded-lg cursor-pointer"
                >
                  + Öğün Satırı Ekle
                </button>
              </div>

              {(editingPkg.sample_menu_table?.[0]?.meals || []).map((meal: any, mIdx: number) => (
                <div key={mIdx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                  <input
                    type="text"
                    placeholder="Öğün (Sabah / Öğle)"
                    value={meal.title}
                    onChange={(e) => {
                      const nextMenu = [...editingPkg.sample_menu_table]
                      nextMenu[0].meals[mIdx].title = e.target.value
                      setEditingPkg({ ...editingPkg, sample_menu_table: nextMenu })
                    }}
                    className="sm:col-span-3 border border-slate-300 bg-white rounded-lg px-3 py-1.5 text-xs font-bold"
                  />
                  <input
                    type="text"
                    placeholder="Menü İçeriği"
                    value={meal.desc}
                    onChange={(e) => {
                      const nextMenu = [...editingPkg.sample_menu_table]
                      nextMenu[0].meals[mIdx].desc = e.target.value
                      setEditingPkg({ ...editingPkg, sample_menu_table: nextMenu })
                    }}
                    className="sm:col-span-8 border border-slate-300 bg-white rounded-lg px-3 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const nextMenu = [...editingPkg.sample_menu_table]
                      nextMenu[0].meals.splice(mIdx, 1)
                      setEditingPkg({ ...editingPkg, sample_menu_table: nextMenu })
                    }}
                    className="sm:col-span-1 text-red-500 p-1"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>

            <div className="flex justify-end gap-3 pt-4 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setEditingPkg(null)}
                className="px-5 py-2.5 rounded-xl border border-slate-300 text-xs font-bold"
              >
                Vazgeç
              </button>
              <button
                type="submit"
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-6 py-2.5 rounded-xl text-xs flex items-center gap-2 cursor-pointer"
              >
                <Save className="w-4 h-4" />
                Paketi Kaydet
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL 2: SLIDER */}
      {editingSlide && (
        <div className="fixed inset-0 bg-slate-950/70 z-50 flex items-center justify-center p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              await fetch('/api/admin', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  action: 'save_slider',
                  payload: editingSlide,
                }),
              })
              setEditingSlide(null)
              fetchAllData()
            }}
            className="bg-white rounded-3xl max-w-xl w-full p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="font-extrabold text-slate-900">
                {editingSlide.id ? 'Slaytı Düzenle' : 'Yeni Slayt Ekle'}
              </h3>
              <button type="button" onClick={() => setEditingSlide(null)}>
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Üst Rozet</label>
                <input
                  type="text"
                  value={editingSlide.badge_text || ''}
                  onChange={(e) =>
                    setEditingSlide({ ...editingSlide, badge_text: e.target.value })
                  }
                  className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Sarı Fiyat Vurgusu
                </label>
                <input
                  type="text"
                  value={editingSlide.price_highlight || ''}
                  onChange={(e) =>
                    setEditingSlide({ ...editingSlide, price_highlight: e.target.value })
                  }
                  className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Ana Başlık</label>
              <input
                type="text"
                required
                value={editingSlide.title}
                onChange={(e) => setEditingSlide({ ...editingSlide, title: e.target.value })}
                className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-sm font-bold"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Alt Açıklama</label>
              <textarea
                rows={2}
                value={editingSlide.subtitle || ''}
                onChange={(e) => setEditingSlide({ ...editingSlide, subtitle: e.target.value })}
                className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Medya Türü</label>
                <select
                  value={editingSlide.media_type}
                  onChange={(e) =>
                    setEditingSlide({ ...editingSlide, media_type: e.target.value })
                  }
                  className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs"
                >
                  <option value="image">Fotoğraf / Görsel</option>
                  <option value="video">MP4 Video</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Buton Linki</label>
                <input
                  type="text"
                  value={editingSlide.button_url || ''}
                  onChange={(e) =>
                    setEditingSlide({ ...editingSlide, button_url: e.target.value })
                  }
                  className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">
                Görsel / Video URL veya Bilgisayardan Yükle
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  required
                  value={editingSlide.media_url || ''}
                  onChange={(e) => setEditingSlide({ ...editingSlide, media_url: e.target.value })}
                  className="flex-1 border border-slate-300 rounded-xl px-3 py-2 text-xs"
                />
                <label className="bg-slate-900 text-white text-xs font-bold px-3.5 py-2 rounded-xl cursor-pointer shrink-0">
                  Dosya Seç
                  <input
                    type="file"
                    accept="image/*,video/*"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0]
                      if (!file) return
                      const fd = new FormData()
                      fd.append('file', file)
                      const res = await fetch('/api/upload', { method: 'POST', body: fd })
                      const data = await res.json()
                      if (res.ok && data.url) {
                        setEditingSlide({ ...editingSlide, media_url: data.url })
                      }
                    }}
                  />
                </label>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingSlide(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold"
              >
                İptal
              </button>
              <button
                type="submit"
                className="bg-emerald-600 text-white font-bold px-5 py-2 rounded-xl text-xs cursor-pointer"
              >
                Slaytı Kaydet
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL 3: MAHALLE */}
      {editingNeigh && (
        <div className="fixed inset-0 bg-slate-950/70 z-50 flex items-center justify-center p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              await fetch('/api/admin', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  action: 'save_neighborhood_full',
                  payload: editingNeigh,
                }),
              })
              setEditingNeigh(null)
              fetchAllData()
            }}
            className="bg-white rounded-3xl max-w-lg w-full p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="font-extrabold text-slate-900">Mahalle Lojistik Ayarları</h3>
              <button type="button" onClick={() => setEditingNeigh(null)}>
                <X className="w-5 h-5" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Mahalle Adı</label>
              <input
                type="text"
                required
                value={editingNeigh.name}
                onChange={(e) => setEditingNeigh({ ...editingNeigh, name: e.target.value })}
                className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-sm font-bold"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Teslimat Saati / Bilgi Notu
              </label>
              <input
                type="text"
                value={editingNeigh.delivery_time_note || ''}
                onChange={(e) =>
                  setEditingNeigh({ ...editingNeigh, delivery_time_note: e.target.value })
                }
                className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Günlük Ek Lojistik Ücreti (TL)
              </label>
              <input
                type="number"
                value={editingNeigh.custom_daily_fee ?? 0}
                onChange={(e) => {
                  const daily = Number(e.target.value)
                  setEditingNeigh({
                    ...editingNeigh,
                    custom_daily_fee: daily,
                    period_fees: {
                      '5': daily * 5,
                      '10': daily * 10,
                      '14': daily * 14,
                      '20': daily * 20,
                      '30': daily * 30,
                    },
                  })
                }}
                className="w-full border border-slate-300 rounded-xl px-3.5 py-2 text-sm font-bold"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingNeigh(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold"
              >
                İptal
              </button>
              <button
                type="submit"
                className="bg-emerald-600 text-white font-bold px-5 py-2 rounded-xl text-xs cursor-pointer"
              >
                Kaydet
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL 4: MÜŞTERİ DETAY */}
      {selectedCustomer && (
        <div className="fixed inset-0 bg-slate-950/70 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-3xl w-full p-6 sm:p-8 max-h-[90vh] overflow-y-auto shadow-2xl space-y-6">
            <div className="flex items-start justify-between border-b border-slate-200 pb-4">
              <div>
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full">
                  Müşteri Kartı (CRM)
                </span>
                <h3 className="text-xl font-black text-slate-900 mt-1.5">{selectedCustomer.name}</h3>
                <p className="text-xs text-slate-500">
                  {selectedCustomer.phone} • {selectedCustomer.email || 'E-posta yok'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedCustomer(null)}
                className="p-2 rounded-full hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="bg-slate-50 p-3.5 rounded-2xl border border-slate-200">
                <span className="text-slate-400 font-bold block">Toplam Harcama</span>
                <strong className="text-lg font-black text-emerald-700">
                  {formatTRY(selectedCustomer.totalSpent)}
                </strong>
                <span className="block text-slate-500">{selectedCustomer.orderCount} Sipariş</span>
              </div>
              <div className="bg-slate-50 p-3.5 rounded-2xl border border-slate-200">
                <span className="text-slate-400 font-bold block">Boy / Kilo</span>
                <strong className="text-base font-extrabold text-slate-900">
                  {selectedCustomer.height || '-'} cm / {selectedCustomer.weight || '-'} kg
                </strong>
                <span className="block text-red-600 mt-0.5">
                  Not: {selectedCustomer.notes || 'Yok'}
                </span>
              </div>
              <div className="bg-slate-50 p-3.5 rounded-2xl border border-slate-200">
                <span className="text-slate-400 font-bold block">Teslimat Adresi</span>
                <strong className="text-slate-900 block">
                  {selectedCustomer.district} / {selectedCustomer.neighborhood}
                </strong>
                <span className="text-slate-500 line-clamp-2">{selectedCustomer.address}</span>
              </div>
            </div>

            {(() => {
              const selPhone10 = String(selectedCustomer.phone || '').replace(/\D/g, '').slice(-10)
              const selEmail = String(selectedCustomer.email || '').trim().toLowerCase()
              const customerOrders = nonArchivedOrders.filter((o) => {
                const oPhone10 = String(o.customer_phone || '').replace(/\D/g, '').slice(-10)
                const oEmail = String(o.customer_email || '').trim().toLowerCase()
                return (
                  (selPhone10.length >= 7 && oPhone10 === selPhone10) ||
                  (selEmail && oEmail === selEmail)
                )
              })

              return (
                <div className="space-y-2.5">
                  <h4 className="font-extrabold text-slate-900 text-sm">
                    Sipariş Geçmişi ({customerOrders.length})
                  </h4>
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl overflow-hidden text-xs">
                    {customerOrders.map((o) => (
                      <div
                        key={o.id}
                        className="p-3.5 flex flex-wrap items-center justify-between gap-2 bg-white"
                      >
                        <div>
                          <strong className="text-slate-900">
                            {o.order_number} — {o.package_title} ({o.duration_days} Gün)
                          </strong>
                          <span className="block text-slate-500">
                            Başlangıç: {formatDateTR(o.start_date)} • Bitiş:{' '}
                            {formatDateTR(o.estimated_end_date)} • Durum: {o.status}
                          </span>
                        </div>
                        <strong className="text-emerald-700 font-extrabold">
                          {formatTRY(o.grand_total)}
                        </strong>
                      </div>
                    ))}
                    {customerOrders.length === 0 && (
                      <p className="p-4 text-slate-400 text-center">
                        Bu üyenin henüz tamamlanmış siparişi bulunmuyor.
                      </p>
                    )}
                  </div>
                </div>
              )
            })()}

            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h4 className="font-extrabold text-slate-900 text-sm">
                  Son İncelediği Sayfalar &amp; Aktivite Geçmişi
                </h4>
                {selectedCustomer.email && (
                  <button
                    type="button"
                    onClick={() => {
                      setLogFilter(selectedCustomer.email)
                      setSelectedCustomer(null)
                      setActiveSection('logs')
                    }}
                    className="text-xs font-bold text-emerald-700 hover:underline cursor-pointer"
                  >
                    Tüm Loglarda Filtrele &rarr;
                  </button>
                )}
              </div>

              <div className="border border-slate-200 rounded-2xl divide-y divide-slate-100 max-h-56 overflow-y-auto text-xs">
                {activityLogs
                  .filter(
                    (l) =>
                      selectedCustomer.email &&
                      l.customer_email?.toLowerCase() === selectedCustomer.email.toLowerCase()
                  )
                  .slice(0, 20)
                  .map((log) => (
                    <div key={log.id} className="p-3 flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-800">{log.path}</span>
                      <span className="text-[11px] text-slate-400 font-mono">
                        {new Date(log.created_at).toLocaleString('tr-TR')}
                      </span>
                    </div>
                  ))}
                {(!selectedCustomer.email ||
                  activityLogs.filter(
                    (l) =>
                      l.customer_email?.toLowerCase() === selectedCustomer.email.toLowerCase()
                  ).length === 0) && (
                  <p className="p-4 text-slate-400 text-center">
                    Bu müşteri için henüz kayıtlı gezinme logu bulunmuyor.
                  </p>
                )}
              </div>
            </div>

            {/* MÜŞTERİYE MESAJ / BİLDİRİM NOTU */}
            <div className="space-y-4 border-t border-slate-200 pt-4">
              <h4 className="font-extrabold text-slate-900 text-sm flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-emerald-600" />
                Müşteriye Mesaj &amp; Notlar
              </h4>

              <form
                onSubmit={async (e) => {
                  e.preventDefault()
                  if (!custMsgContent.trim()) return
                  setSavingCustMsg(true)
                  try {
                    const res = await fetch('/api/admin/operations', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        action: 'add_customer_message',
                        payload: {
                          customerEmail: selectedCustomer.email || '',
                          customerPhone: selectedCustomer.phone || '',
                          customerName: selectedCustomer.name || '',
                          noteType: custMsgType,
                          content: custMsgContent.trim(),
                          createdBy: adminUser?.full_name || 'DietBox',
                        },
                      }),
                    })
                    if (res.ok) {
                      setCustMsgContent('')
                      fetchCustomerMessages(selectedCustomer)
                    } else {
                      alert('Mesaj kaydedilemedi.')
                    }
                  } finally {
                    setSavingCustMsg(false)
                  }
                }}
                className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center gap-3">
                  <label className="flex items-center gap-1.5 text-xs font-bold cursor-pointer">
                    <input
                      type="radio"
                      checked={custMsgType === 'customer'}
                      onChange={() => setCustMsgType('customer')}
                    />
                    Müşteriye Bildirim Notu
                  </label>
                  <label className="flex items-center gap-1.5 text-xs font-bold cursor-pointer">
                    <input
                      type="radio"
                      checked={custMsgType === 'internal'}
                      onChange={() => setCustMsgType('internal')}
                    />
                    Özel İç Not (Sadece Admin Görür)
                  </label>
                </div>

                <textarea
                  rows={2}
                  required
                  placeholder="Örn: Merhaba, size uygun kalori planınız ve paket önerimiz hakkında bilgi vermek isteriz..."
                  value={custMsgContent}
                  onChange={(e) => setCustMsgContent(e.target.value)}
                  className="w-full border border-slate-300 bg-white rounded-xl px-3.5 py-2 text-xs"
                />

                <div className="flex flex-wrap items-center justify-between gap-2">
                  {(() => {
                    const cleanP = String(selectedCustomer.phone || '').replace(/\D/g, '')
                    const waP = cleanP.startsWith('90')
                      ? cleanP
                      : cleanP.startsWith('0')
                      ? `9${cleanP}`
                      : `90${cleanP}`
                    const waText = custMsgContent.trim()
                      ? `Merhaba ${selectedCustomer.name}, DietBox: ${custMsgContent.trim()}`
                      : `Merhaba ${selectedCustomer.name}, DietBox olarak sizinle iletişime geçiyoruz.`

                    return waP.length >= 10 ? (
                      <a
                        href={`https://wa.me/${waP}?text=${encodeURIComponent(waText)}`}
                        target="_blank"
                        rel="noreferrer"
                        className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-3.5 py-2 rounded-xl inline-flex items-center gap-1.5 transition"
                      >
                        WhatsApp&apos;tan Gönder <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    ) : (
                      <span className="text-[11px] text-slate-400">
                        WhatsApp için geçerli telefon kayıtlı değil
                      </span>
                    )
                  })()}

                  <button
                    type="submit"
                    disabled={savingCustMsg}
                    className="bg-slate-900 hover:bg-emerald-600 text-white font-bold px-4 py-2 rounded-xl text-xs inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    {savingCustMsg ? 'Kaydediliyor...' : 'Mesajı Kaydet'}
                  </button>
                </div>
              </form>

              <div className="space-y-2 max-h-56 overflow-y-auto">
                {customerMessages.map((m) => (
                  <div
                    key={m.id}
                    className={`p-3 rounded-xl border text-xs ${
                      m.note_type === 'customer'
                        ? 'bg-emerald-50/60 border-emerald-200 text-emerald-950'
                        : 'bg-slate-50 border-slate-200 text-slate-800'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[10px] font-bold mb-1">
                      <span className="opacity-75">
                        {m.note_type === 'customer' ? 'MÜŞTERİ NOTU' : 'İÇ NOT'} • {m.created_by}
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="opacity-75">
                          {new Date(m.created_at).toLocaleString('tr-TR')}
                        </span>
                        {m.note_type === 'customer' && (() => {
                          const cleanP = String(selectedCustomer.phone || '').replace(/\D/g, '')
                          const waP = cleanP.startsWith('90')
                            ? cleanP
                            : cleanP.startsWith('0')
                            ? `9${cleanP}`
                            : `90${cleanP}`
                          return waP.length >= 10 ? (
                            <a
                              href={`https://wa.me/${waP}?text=${encodeURIComponent(
                                `Merhaba ${selectedCustomer.name}, DietBox: ${m.content}`
                              )}`}
                              target="_blank"
                              rel="noreferrer"
                              className="bg-emerald-600 hover:bg-emerald-700 text-white px-2 py-0.5 rounded font-bold inline-flex items-center gap-1"
                            >
                              WhatsApp <ExternalLink className="w-3 h-3" />
                            </a>
                          ) : null
                        })()}
                        <button
                          type="button"
                          onClick={async () => {
                            if (!confirm('Bu mesajı silmek istediğinize emin misiniz?')) return
                            const res = await fetch('/api/admin/operations', {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({
                                action: 'delete_customer_message',
                                payload: { messageId: m.id },
                              }),
                            })
                            if (res.ok) {
                              setCustomerMessages((prev) => prev.filter((x) => x.id !== m.id))
                            }
                          }}
                          title="Mesajı Sil"
                          className="text-red-500 hover:text-red-700 hover:bg-red-50 p-1 rounded cursor-pointer transition"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <p>{m.content}</p>
                  </div>
                ))}
                {customerMessages.length === 0 && (
                  <p className="text-xs text-slate-400 text-center py-3">
                    Bu müşteri için henüz kayıtlı mesaj bulunmuyor.
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 5: MANUEL SİPARİŞ */}
      {manualOrderOpen && (
        <ManualOrderModal
          packages={packages}
          districts={districts}
          neighborhoods={neighborhoods}
          existingCustomers={stats.customers}
          onClose={() => setManualOrderOpen(false)}
          onSuccess={fetchAllData}
        />
      )}

      {/* MODAL 6: SİPARİŞ DETAY */}
      {detailOrder &&
        (() => {
          const detPhone10 = String(detailOrder.customer_phone || '').replace(/\D/g, '').slice(-10)
          const detEmail = String(detailOrder.customer_email || '').trim().toLowerCase()
          const matchedProf = profiles.find((p) => {
            const pPhone10 = String(p.phone || '').replace(/\D/g, '').slice(-10)
            const pEmail = String(p.email || '').trim().toLowerCase()
            return (
              (detEmail && pEmail === detEmail) ||
              (detPhone10.length >= 7 && pPhone10 === detPhone10)
            )
          })
          return (
            <OrderDetailModal
              order={detailOrder}
              deliveries={deliveries.filter((d) => d.order_id === detailOrder.id)}
              customerAge={matchedProf?.age || null}
              adminName={adminUser?.full_name || 'Admin'}
              onClose={() => setDetailOrder(null)}
              onRefresh={fetchAllData}
            />
          )
        })()}
    </div>
  )
}