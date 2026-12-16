import { useEffect, useRef, useState, useMemo } from 'react'
import {
  View, Text, ScrollView, StyleSheet, TouchableOpacity, TextInput,
  Image, RefreshControl, StatusBar, Modal, Dimensions, ActivityIndicator,
  KeyboardAvoidingView, Platform
} from 'react-native'
import { collection, query, where, onSnapshot, doc, deleteDoc, addDoc, serverTimestamp } from 'firebase/firestore'
import { auth, db } from '../lib/firebase'
import { COLORS, FONTS } from '../lib/theme'
import { useTheme } from '../lib/ThemeContext'
import { useContact } from '../lib/ContactContext'
import { useNavigation } from '@react-navigation/native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Megaphone, Calendar, MapPin, Clock, Wifi, BookOpen, ChevronDown, ChevronUp, ChevronLeft, ChevronRight, Bell, ArrowLeft, Check, Trash2, Building2, DoorClosed, MessageSquare, Send, X, Mail } from 'lucide-react-native'
import { sanitizeText } from '../lib/validation'
import { checkRateLimit, resetRateLimit, formatRetryAfter } from '../lib/rateLimit'
import { useAlert } from '../components/AlertModal'
import Svg, { Rect, Line, Circle, Defs, RadialGradient, Stop } from 'react-native-svg'
import { BlurView } from 'expo-blur'

// Single door — for Collaborative Rooms (small)
function SingleDoorIcon({ size = 20, color = COLORS.primary }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect x="4" y="2" width="16" height="20" rx="1.5" stroke={color} strokeWidth="2" />
      <Circle cx="14.5" cy="12" r="1.2" fill={color} />
    </Svg>
  )
}

// Double door — for Makers' Space (larger), two panels sharing a center line.
function DoubleDoorIcon({ size = 20, color = COLORS.primary }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect x="2" y="2" width="20" height="20" rx="1.5" stroke={color} strokeWidth="2" />
      <Line x1="12" y1="2" x2="12" y2="22" stroke={color} strokeWidth="2" />
      <Circle cx="9.5" cy="12" r="1.2" fill={color} />
      <Circle cx="14.5" cy="12" r="1.2" fill={color} />
    </Svg>
  )
}

const localISO = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

const STATUS_META = (isDark) => ({
  Pending: { bg: isDark ? 'rgba(245,158,11,0.15)' : '#FEF3C7', text: isDark ? '#FBBF24' : '#92400E', stripe: '#F59E0B' },
  Confirmed: { bg: isDark ? 'rgba(16,185,129,0.15)' : '#D1FAE5', text: isDark ? '#34D399' : '#065F46', stripe: '#10B981' },
  'Checked-In': { bg: isDark ? 'rgba(59,130,246,0.15)' : '#DBEAFE', text: isDark ? '#60A5FA' : '#1E40AF', stripe: '#3B82F6' },
  Cancelled: { bg: isDark ? 'rgba(239,68,68,0.15)' : '#FEE2E2', text: isDark ? '#F87171' : '#991B1B', stripe: '#EF4444' },
})

// Facilities overview — mirrors the website's "Available Facilities" section.
const FACILITY_ROOMS = [
  { id: 'collab-001', name: 'Collaborative Room 1', capacity: '4 – 6 people', icon: SingleDoorIcon, type: 'collaborative' },
  { id: 'collab-002', name: 'Collaborative Room 2', capacity: '4 – 6 people', icon: SingleDoorIcon, type: 'collaborative' },
  { id: 'makers-001', name: "Innovative Makers' Space 1", capacity: '6 – 8 people', icon: DoubleDoorIcon, type: 'makers' },
  { id: 'makers-002', name: "Innovative Makers' Space 2", capacity: '6 – 8 people', icon: DoubleDoorIcon, type: 'makers' },
]

const OPERATING_START_MIN = 8 * 60
const OPERATING_END_MIN = 16 * 60

function parseSingleTimeMin(str) {
  const m = String(str || '').trim().match(/^(\d{1,2})(?::(\d{2}))?\s*(AM|PM)$/i)
  if (!m) return null
  let h = parseInt(m[1], 10)
  const mm = m[2] ? parseInt(m[2], 10) : 0
  const period = m[3].toUpperCase()
  if (period === 'PM' && h !== 12) h += 12
  if (period === 'AM' && h === 12) h = 0
  return h * 60 + mm
}

function parseRangeMin(timeStr) {
  if (!timeStr) return null
  const parts = String(timeStr).replace(/\u2013|\u2014|\u2012/g, '-').split('-').map(s => s.trim())
  if (parts.length < 2) return null
  const startMin = parseSingleTimeMin(parts[0])
  const endMin = parseSingleTimeMin(parts[1])
  if (startMin === null || endMin === null || endMin <= startMin) return null
  return { startMin, endMin }
}

function fmtMin12(mins) {
  const h24 = Math.floor(mins / 60)
  const mm = mins % 60
  const period = h24 >= 12 ? 'PM' : 'AM'
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12
  return `${h12}:${String(mm).padStart(2, '0')} ${period}`
}

function buildRoomTimeline(timeStrings = []) {
  const booked = timeStrings
    .map(t => ({ time: t, range: parseRangeMin(t) }))
    .filter(x => x.range)
    .sort((a, b) => a.range.startMin - b.range.startMin)

  const timeline = []
  let cursor = OPERATING_START_MIN
  for (const b of booked) {
    if (b.range.startMin > cursor) {
      timeline.push({ label: `${fmtMin12(cursor)} \u2013 ${fmtMin12(b.range.startMin)}`, type: 'Available' })
    }
    timeline.push({ label: b.time, type: 'Reserved' })
    if (b.range.endMin > cursor) cursor = b.range.endMin
  }
  if (cursor < OPERATING_END_MIN) {
    timeline.push({ label: `${fmtMin12(cursor)} \u2013 ${fmtMin12(OPERATING_END_MIN)}`, type: 'Available' })
  }
  return timeline
}

const SLOT_STATUS_META = (isDark) => ({
  Available: { bg: isDark ? 'rgba(34,197,94,0.15)' : '#DCFCE7', text: isDark ? '#4ADE80' : '#15803D' },
  Reserved: { bg: isDark ? 'rgba(239,68,68,0.15)' : '#FEE2E2', text: isDark ? '#F87171' : '#B91C1C' },
})
// Facility cards: ~76% of screen width, centered with adjacent cards peeking on both sides.
const SCREEN_W = Dimensions.get('window').width
const FAC_CARD_GAP = 12
const FAC_CARD_W = Math.min(Math.round(SCREEN_W * 0.76), 310)
const FAC_SIDE_PAD = Math.round((SCREEN_W - FAC_CARD_W) / 2)
const FAC_PAGE_W = FAC_CARD_W + FAC_CARD_GAP

function FrostedCard({ children, style }) {
  return <View style={style}>{children}</View>
}

export default function HomeScreen({ profile, route }) {
  const { theme } = useTheme()
  const { contactOpen, setContactOpen } = useContact()
  const isDark = theme.type === 'dark'
  const navigation = useNavigation()
  const [bookings, setBookings] = useState([])
  const [facilitySlots, setFacilitySlots] = useState({}) // { room_id: Set(taken slot strings) }
  const [facPage, setFacPage] = useState(0)
  const [showLCInfo, setShowLCInfo] = useState(false)
  const { showAlert, AlertHost } = useAlert()

  const today = localISO(new Date())

  // Mon - Fri weekday generator for the current week
  const weekDays = useMemo(() => {
    const result = []
    const d = new Date()
    const day = d.getDay()
    const diffToMon = day === 0 ? 1 : day === 6 ? 2 : 1 - day
    const mon = new Date(d)
    mon.setDate(d.getDate() + diffToMon)
    for (let i = 0; i < 5; i++) {
      const w = new Date(mon)
      w.setDate(mon.getDate() + i)
      result.push({
        iso: localISO(w),
        shortDay: w.toLocaleDateString('en-US', { weekday: 'short' }),
        fullDay: w.toLocaleDateString('en-US', { weekday: 'long' }),
        dayNum: w.getDate(),
        month: w.toLocaleDateString('en-US', { month: 'short' })
      })
    }
    return result
  }, [])

  const [selectedDayISO, setSelectedDayISO] = useState(today)

  // Contact Administration popup
  const [cSubject, setCSubject] = useState('')
  const [cBody, setCBody] = useState('')
  const [cSending, setCSending] = useState(false)

  async function handleContactSend() {
    const cleanSubject = sanitizeText(cSubject)
    const cleanBody = sanitizeText(cBody)
    if (!cleanSubject || !cleanBody) { showAlert('Missing', 'Fill in both subject and message.'); return }
    if (cleanSubject.length < 2 || cleanBody.length < 2) { showAlert('Too Short', 'Subject and message are too short.'); return }
    const rl = await checkRateLimit('message')
    if (!rl.allowed) {
      showAlert('Too Many Messages', `Please wait ${formatRetryAfter(rl.retryAfterMs)} before sending another.`)
      return
    }
    setCSending(true)
    try {
      await addDoc(collection(db, 'admin_messages'), {
        subject: cleanSubject,
        message: cleanBody,
        direction: 'from_student',
        sender_uid: auth.currentUser.uid,
        sender_name: profile?.name || 'Student',
        sender_student_id: profile?.student_id || '',
        recipient_id: 'admin',
        recipient_uid: 'admin',
        type: 'student_message',
        created_at: serverTimestamp(),
      })
      setCSubject(''); setCBody(''); setContactOpen(false)
      resetRateLimit('message')
      showAlert('Sent', 'Your message was sent to administration.')
    } catch { showAlert('Error', 'Failed to send message. Please try again.') }
    setCSending(false)
  }

  const facScrollRef = useRef(null)

  function goToFacPage(i) {
    const clamped = Math.max(0, Math.min(FACILITY_ROOMS.length - 1, i))
    facScrollRef.current?.scrollTo({ x: clamped * FAC_PAGE_W, animated: true })
    setFacPage(clamped)
  }

  const [announcements, setAnnouncements] = useState([])
  const [refreshing, setRefreshing] = useState(false)
  const [expandedAnno, setExpandedAnno] = useState(null)
  const [announcementIdx, setAnnouncementIdx] = useState(0)
  const [showNotifs, setShowNotifs] = useState(false)

  useEffect(() => {
    if (route?.params?.openNotifs) {
      setShowNotifs(true)
    }
  }, [route?.params?.openNotifs])
  const [readIds, setReadIds] = useState([])
  const [expandedNotif, setExpandedNotif] = useState(null)
  const [dismissedIds, setDismissedIds] = useState([])
  const [headerTab, setHeaderTab] = useState('forYou') // 'forYou' | 'post'

  const firstName = (profile?.preferred_name || profile?.name || 'Student').split(' ')[0]
  const strikeCount = profile?.strike_count ?? 0
  const isStrikeDanger = strikeCount >= 2
  const isStrikeWarn = strikeCount === 1
  const avatar = profile?.photo_url ||
    `https://ui-avatars.com/api/?name=${encodeURIComponent(profile?.name || 'S')}&background=152243&color=F5C900&size=64&rounded=true`

  const todayBooking = bookings.find(b =>
    b.booking_date === today && ['Pending', 'Confirmed', 'Checked-In', 'Active'].includes(b.status)
  )
  // Upcoming = future Pending reservations only (still awaiting admin approval)
  const upcoming = bookings.filter(b => {
    if (!b.booking_date || b.booking_date === today) return false
    if (b.status !== 'Pending') return false
    return new Date(b.booking_date + 'T00:00') > new Date()
  }).slice(0, 3)

  useEffect(() => {
    const uid = auth.currentUser?.uid
    if (!uid) return
    const unsub1 = onSnapshot(
      query(collection(db, 'bookings'), where('user_id', '==', uid)),
      snap => setBookings(
        snap.docs
          .map(d => ({ ...d.data(), docId: d.id }))
          .filter(b => !b.hidden_for_student)
          .sort((a, b) => (b.booking_date || '').localeCompare(a.booking_date || ''))
      )
    )
    const unsub2 = onSnapshot(
      query(collection(db, 'announcements')),
      snap => setAnnouncements(
        snap.docs.map(d => ({ id: d.id, ...d.data() }))
          .sort((a, b) => (b.created_at?.seconds || 0) - (a.created_at?.seconds || 0))
          .slice(0, 5)
      )
    )
    return () => { unsub1(); unsub2() }
  }, [])

  // Auto-rotate announcements every 5s (matches web). Pauses while one is expanded.
  useEffect(() => {
    if (announcements.length <= 1 || expandedAnno) return
    const t = setInterval(() => {
      setAnnouncementIdx(prev => (prev + 1) % announcements.length)
    }, 5000)
    return () => clearInterval(t)
  }, [announcements, expandedAnno])

  // Selected day's bookings → compute per-room slot availability.
  useEffect(() => {
    const ACTIVE = ['Pending', 'Confirmed', 'Checked-In', 'Active']
    const unsub = onSnapshot(
      query(collection(db, 'bookings'), where('booking_date', '==', selectedDayISO)),
      snap => {
        const map = {}
        snap.docs.forEach(d => {
          const b = d.data()
          if (!ACTIVE.includes(b.status)) return
          if (!map[b.room_id]) map[b.room_id] = []
          if (b.time && !map[b.room_id].includes(b.time)) map[b.room_id].push(b.time)
        })
        setFacilitySlots(map)
      },
      () => { }
    )
    return unsub
  }, [selectedDayISO])

  // Build notification list from announcements + admin messages
  const [adminMessages, setAdminMessages] = useState([])

  useEffect(() => {
    const uid = auth.currentUser?.uid
    if (!uid) return
    return onSnapshot(
      query(collection(db, 'admin_messages'), where('recipient_uid', '==', uid)),
      snap => setAdminMessages(snap.docs.map(d => ({ id: d.id, ...d.data() })))
    )
  }, [])

  const notifications = [
    ...announcements.map(a => ({ id: `ann_${a.id}`, title: a.title, body: a.content, type: 'announcement', ts: a.created_at?.seconds || 0 })),
    ...adminMessages.map(m => ({ id: `msg_${m.id}`, title: m.subject, body: m.message, type: 'message', msgType: m.type, sessionId: m.session_id, ts: m.created_at?.seconds || 0 })),
  ].filter(n => !dismissedIds.includes(n.id)).sort((a, b) => b.ts - a.ts)

  const unreadCount = notifications.filter(n => !readIds.includes(n.id)).length

  function markRead(id) { setReadIds(prev => prev.includes(id) ? prev : [...prev, id]) }
  function markAllRead() { setReadIds(notifications.map(n => n.id)) }

  async function deleteNotif(n) {
    if (n.type === 'message') {
      try { await deleteDoc(doc(db, 'admin_messages', n.id.replace('msg_', ''))) } catch { }
    } else {
      setDismissedIds(prev => [...prev, n.id])
    }
    if (expandedNotif === n.id) setExpandedNotif(null)
  }

  const fmtTs = ts => ts ? new Date(ts * 1000).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : ''

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <SafeAreaView style={[s.safe, { backgroundColor: theme.bg }]} edges={['top']}>
        <StatusBar
          barStyle={theme.type === 'dark' ? 'light-content' : 'dark-content'}
          backgroundColor={theme.bg}
        />

        {/* ── Scrollable Area with Native Sticky Liquid Glass Header ── */}
        <ScrollView
          style={[s.scroll, { backgroundColor: theme.bg }]}
          stickyHeaderIndices={[0]}
          refreshControl={<RefreshControl refreshing={refreshing} tintColor={COLORS.accent} />}
          showsVerticalScrollIndicator={false}
        >
          {/* ── Index 0: Sticky Liquid Glass Header ── */}
          <View style={[s.stickyHeaderOuter, { borderBottomColor: theme.type === 'dark' ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.08)' }]}>
            <BlurView
              intensity={theme.type === 'dark' ? 65 : 85}
              tint={theme.type === 'dark' ? 'dark' : 'light'}
              style={s.headerBlur}
            >
              <View style={[s.headerInner, { backgroundColor: theme.type === 'dark' ? 'rgba(11,13,26,0.75)' : 'rgba(240,242,248,0.75)' }]}>
                <View style={s.headerRow}>
                  {/* Left: School Logo */}
                  <View style={s.schoolLogoWrap}>
                    <Image source={require('../../assets/school-logo.png')} style={s.schoolLogo} resizeMode="contain" />
                  </View>

                  {/* Center: For You / Post (Liquid Glass — same pattern as nav bar) */}
                  <View style={s.segmentedPillOuterWrap} pointerEvents="box-none">
                    <View style={[s.segmentPillGlassOuter, {
                      borderColor: theme.type === 'dark' ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.85)'
                    }]}>
                      <BlurView
                        intensity={theme.type === 'dark' ? 65 : 85}
                        tint={theme.type === 'dark' ? 'dark' : 'light'}
                        style={s.segmentPillBlur}
                      >
                        <View style={[s.segmentPillGlassInner, {
                          backgroundColor: theme.type === 'dark' ? 'rgba(15,17,32,0.65)' : 'rgba(255,255,255,0.55)'
                        }]}>
                          <TouchableOpacity
                            onPress={() => setHeaderTab('forYou')}
                            style={[
                              s.segmentBtn,
                              headerTab === 'forYou' && s.segmentBtnActive,
                            ]}
                            activeOpacity={0.8}
                          >
                            <Text style={[
                              s.segmentText,
                              { color: headerTab === 'forYou' ? COLORS.primary : theme.text }
                            ]}>For You</Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            onPress={() => setHeaderTab('post')}
                            style={[
                              s.segmentBtn,
                              headerTab === 'post' && s.segmentBtnActive,
                            ]}
                            activeOpacity={0.8}
                          >
                            <Text style={[
                              s.segmentText,
                              { color: headerTab === 'post' ? COLORS.primary : theme.text }
                            ]}>Post</Text>
                          </TouchableOpacity>
                        </View>
                      </BlurView>
                    </View>
                  </View>

                  {/* Right: Liquid Glass Circle Bell + Profile Avatar */}
                  <View style={s.headerRightActions}>
                    <View style={s.bellWrap}>
                      <View style={[s.bellGlassOuter, {
                        borderColor: theme.type === 'dark' ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.85)'
                      }]}>
                        <BlurView
                          intensity={theme.type === 'dark' ? 65 : 85}
                          tint={theme.type === 'dark' ? 'dark' : 'light'}
                          style={s.bellGlassBlur}
                        >
                          <TouchableOpacity
                            onPress={() => setShowNotifs(true)}
                            style={[s.bellGlassInner, {
                              backgroundColor: theme.type === 'dark' ? 'rgba(15,17,32,0.65)' : 'rgba(255,255,255,0.55)'
                            }]}
                            activeOpacity={0.8}
                          >
                            <Bell size={17} color={theme.text} />
                          </TouchableOpacity>
                        </BlurView>
                      </View>
                      {unreadCount > 0 && (
                        <View pointerEvents="none" style={[s.bellBadge, { borderColor: theme.bg }]}>
                          <Text style={s.bellBadgeText}>{unreadCount > 9 ? '9+' : unreadCount}</Text>
                        </View>
                      )}
                    </View>
                    <TouchableOpacity
                      onPress={() => navigation.navigate('Profile')}
                      style={s.avatarWrap}
                      activeOpacity={0.8}
                    >
                      <Image source={{ uri: avatar }} style={s.avatar} />
                      <View style={s.avatarRing} />
                    </TouchableOpacity>
                  </View>
                </View>
              </View>
            </BlurView>
          </View>

          {/* ── Index 1: Body Content ── */}
          <View style={s.body}>

            {/* ── FOR YOU TAB ── */}
            {headerTab === 'forYou' && (
              <>
                {/* ── Greeting + Website-style Strike Status Indicator ── */}
                <View style={s.standingRow}>
                  <Text style={[s.standingGreeting, { color: theme.text }]} numberOfLines={1}>
                    Hi, {firstName}
                  </Text>
                  <TouchableOpacity
                    onPress={() => navigation.navigate('Profile', { openModal: 'appeal', ts: Date.now() })}
                    style={[
                      s.strikePill,
                      {
                        backgroundColor: theme.card,
                        borderColor: isStrikeDanger
                          ? 'rgba(239,68,68,0.35)'
                          : isStrikeWarn
                            ? 'rgba(245,158,11,0.35)'
                            : theme.cardBorder,
                      },
                    ]}
                    activeOpacity={0.75}
                  >
                    <Text style={[s.strikePillLabel, { color: theme.textSub }]}>Strikes</Text>
                    <View style={s.strikePips}>
                      {[1, 2, 3].map(i => {
                        const filled = i <= strikeCount
                        return (
                          <View
                            key={i}
                            style={[
                              s.strikePip,
                              {
                                backgroundColor: filled
                                  ? (isStrikeDanger ? '#EF4444' : '#F59E0B')
                                  : (isDark ? 'rgba(255,255,255,0.16)' : '#E5E7EB'),
                              },
                            ]}
                          />
                        )
                      })}
                    </View>
                    <Text
                      style={[
                        s.strikePillCount,
                        { color: isStrikeDanger ? '#EF4444' : isStrikeWarn ? '#D97706' : theme.text },
                      ]}
                    >
                      {strikeCount}/3
                    </Text>
                  </TouchableOpacity>
                </View>

                {/* ── My Reservations (Information viewing only) ── */}
                <View style={s.section}>
                  <Text style={[s.sectionLabel, { color: theme.label }]}>My Reservations</Text>

                  {todayBooking || upcoming.length > 0 ? (
                    <View style={{ gap: 10 }}>
                      {/* Today's Active / Confirmed Booking */}
                      {todayBooking && (
                        <View style={[s.bookingCard, { backgroundColor: theme.card }]}>
                          <View style={[s.bookingStripe, { backgroundColor: STATUS_META(isDark)[todayBooking.status]?.stripe || COLORS.primary }]} />
                          <View style={s.bookingContent}>
                            <View style={s.bookingTop}>
                              <View style={{ flex: 1 }}>
                                <Text style={[s.bookingRoom, { color: theme.text }]}>{todayBooking.room_name}</Text>
                                <Text style={s.bookingTime}>Today · {todayBooking.time}</Text>
                              </View>
                              <View style={[s.statusBadge, { backgroundColor: STATUS_META(isDark)[todayBooking.status]?.bg || COLORS.gray100 }]}>
                                <Text style={[s.statusText, { color: STATUS_META(isDark)[todayBooking.status]?.text || COLORS.gray700 }]}>
                                  {todayBooking.status}
                                </Text>
                              </View>
                            </View>
                          </View>
                        </View>
                      )}

                      {/* Upcoming Pending Reservations */}
                      {upcoming.map(b => {
                        const sm = STATUS_META(isDark)[b.status] || { bg: COLORS.gray100, text: COLORS.gray500, stripe: COLORS.gray300 }
                        return (
                          <View key={b.docId} style={[s.upcomingCard, { backgroundColor: theme.card }]}>
                            <View style={[s.upcomingStripe, { backgroundColor: sm.stripe }]} />
                            <View style={s.upcomingContent}>
                              <View style={{ flex: 1 }}>
                                <Text style={[s.upcomingRoom, { color: theme.text }]}>{b.room_name}</Text>
                                <Text style={s.upcomingDate}>{b.booking_date} · {b.time}</Text>
                              </View>
                              <View style={[s.statusBadge, { backgroundColor: sm.bg }]}>
                                <Text style={[s.statusText, { color: sm.text }]}>{b.status}</Text>
                              </View>
                            </View>
                          </View>
                        )
                      })}
                    </View>
                  ) : (
                    <View style={[s.emptyCard, { backgroundColor: theme.card }]}>
                      <View style={s.emptyIconWrap}>
                        <Calendar size={22} color={COLORS.primary} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={[s.emptyTitle, { color: theme.text }]}>No Active Reservations</Text>
                        <Text style={s.emptySubtitle}>You currently have no active or upcoming reservations</Text>
                      </View>
                    </View>
                  )}
                </View>

                {/* ── Available Facilities ── */}
                <View style={s.section}>
                  <View style={s.facHeaderRow}>
                    <Text style={[s.sectionLabel, { color: theme.label, marginBottom: 0 }]}>Available Facilities</Text>
                    <TouchableOpacity onPress={() => navigation.navigate('Reserve')} style={s.facReserveLink} activeOpacity={0.7}>
                      <Text style={s.facReserveLinkText}>Reserve</Text>
                      <ChevronRight size={13} color={COLORS.primary} />
                    </TouchableOpacity>
                  </View>
                  {/* Mon – Fri Day selector */}
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.facCatRow} style={{ marginBottom: 14 }}>
                    {weekDays.map(d => {
                      const active = selectedDayISO === d.iso
                      const isPast = d.iso < today
                      const textColor = active ? COLORS.white : (theme.type === 'dark' ? theme.text : COLORS.primary)
                      return (
                        <TouchableOpacity
                          key={d.iso}
                          disabled={isPast}
                          onPress={() => !isPast && setSelectedDayISO(d.iso)}
                          style={[s.facCatItem, isPast && { opacity: 0.35 }]}
                          activeOpacity={0.75}
                        >
                          <View style={[s.facCatCircle, { backgroundColor: theme.metaChip }, active && s.facCatCircleActive]}>
                            <Text style={[s.facDayCircleText, { color: textColor }]}>{d.shortDay.toUpperCase()}</Text>
                          </View>
                          <Text style={[s.facCatLabel, active && s.facCatLabelActive, { color: active ? (theme.type === 'dark' ? COLORS.accent : COLORS.primary) : theme.textSub }]}>
                            {d.fullDay}
                          </Text>
                        </TouchableOpacity>
                      )
                    })}
                  </ScrollView>

                  <View style={s.facSliderWrap}>
                    <ScrollView
                      ref={facScrollRef}
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      decelerationRate="fast"
                      disableIntervalMomentum
                      snapToInterval={FAC_PAGE_W}
                      snapToAlignment="start"
                      contentContainerStyle={{ paddingHorizontal: FAC_SIDE_PAD, gap: FAC_CARD_GAP }}
                      onScroll={e => {
                        const x = e.nativeEvent.contentOffset.x
                        const p = Math.max(0, Math.min(FACILITY_ROOMS.length - 1, Math.round(x / FAC_PAGE_W)))
                        if (p !== facPage) setFacPage(p)
                      }}
                      scrollEventThrottle={16}
                    >
                      {FACILITY_ROOMS.map(r => {
                        const RoomIcon = r.icon
                        const isPastDay = selectedDayISO < today
                        const selectedDayLabel = selectedDayISO === today
                          ? "TODAY'S SCHEDULE"
                          : `${(weekDays.find(w => w.iso === selectedDayISO)?.shortDay || '').toUpperCase()}'S SCHEDULE`
                        const timeline = buildRoomTimeline(facilitySlots[r.id] || [])
                        return (
                          <FrostedCard key={r.id} style={[s.facCard, { width: FAC_CARD_W, backgroundColor: theme.card, borderColor: theme.cardBorder, borderWidth: 1 }]}>
                            <View style={s.facTop}>
                              <View style={[s.facIconWrap, { backgroundColor: theme.metaChip }]}>
                                <RoomIcon size={18} color={COLORS.primary} />
                              </View>
                              <View style={{ flex: 1 }}>
                                <Text style={[s.facName, { color: theme.text }]}>{r.name}</Text>
                                <Text style={s.facCapacity}>{r.capacity}</Text>
                              </View>
                            </View>
                            <Text style={s.facSlotsLabel}>{selectedDayLabel}</Text>
                            <View style={s.facSlotList}>
                              {timeline.map((item, idx) => {
                                const meta = SLOT_STATUS_META(isDark)[item.type]
                                return (
                                  <View key={idx} style={s.facSlotRow}>
                                    <Text style={[s.facSlotLabel, { color: theme.textSub }]}>{item.label}</Text>
                                    <View style={[s.facSlotPill, { backgroundColor: meta.bg }]}>
                                      <Text style={[s.facSlotPillText, { color: meta.text }]}>{item.type}</Text>
                                    </View>
                                  </View>
                                )
                              })}
                            </View>
                            <TouchableOpacity
                              disabled={isPastDay}
                              onPress={() => !isPastDay && navigation.navigate('Reserve', { roomId: r.id, ts: Date.now() })}
                              style={[s.facReserveBtn, { backgroundColor: theme.metaChip }, isPastDay && { opacity: 0.45 }]}
                              activeOpacity={0.85}
                            >
                              <Text style={s.facReserveBtnText}>{isPastDay ? 'Closed' : 'Reserve'}</Text>
                            </TouchableOpacity>
                          </FrostedCard>
                        )
                      })}
                    </ScrollView>
                  </View>

                  {/* Page dots */}
                  <View style={s.facDots}>
                    {FACILITY_ROOMS.map((_, i) => (
                      <View key={i} style={[s.facDot, i === facPage && s.facDotActive]} />
                    ))}
                  </View>
                </View>
              </>
            )}

            {/* ── POST TAB ── */}
            {headerTab === 'post' && (
              <View style={s.section}>
                <Text style={[s.sectionLabel, { color: theme.label }]}>All Posts & Announcements</Text>
                {announcements.length === 0 ? (
                  <View style={s.annoEmptyWrap}>
                    <Megaphone size={32} color={COLORS.gray300} />
                    <Text style={[s.annoEmptyTitle, { color: theme.textSub }]}>No posts yet</Text>
                    <Text style={[s.annoEmptySubtitle, { color: theme.textMuted }]}>Admin posts will appear here</Text>
                  </View>
                ) : announcements.map((a, idx) => {
                  const ts = a.created_at?.seconds
                    ? new Date(a.created_at.seconds * 1000).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
                    : ''
                  const isLast = idx === announcements.length - 1
                  return (
                    <View
                      key={a.id}
                      style={[
                        s.postFeedItem,
                        !isLast && { borderBottomWidth: 1, borderBottomColor: theme.type === 'dark' ? 'rgba(255,255,255,0.1)' : COLORS.gray200 }
                      ]}
                    >
                      <View style={s.postHeaderRow}>
                        <View style={[s.postIconWrap, { backgroundColor: isDark ? 'rgba(245,201,0,0.15)' : '#FEF9C3' }]}>
                          <Megaphone size={16} color={COLORS.primary} />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={[s.postTitle, { color: theme.text }]}>{a.title}</Text>
                          {ts !== '' && <Text style={[s.postDate, { color: theme.textMuted }]}>{ts}</Text>}
                        </View>
                      </View>
                      <Text style={[s.postBodyText, { color: theme.textSub }]}>
                        {a.content}
                      </Text>
                    </View>
                  )
                })}
              </View>
            )}

          </View>
        </ScrollView>



        {/* ── Contact Administration popup ── */}
        <Modal visible={contactOpen} transparent animationType="slide" onRequestClose={() => setContactOpen(false)}>
          <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={s.contactOverlay}>
            <TouchableOpacity style={{ flex: 1 }} activeOpacity={1} onPress={() => setContactOpen(false)} />
            <View style={[s.contactSheet, { backgroundColor: theme.modal }]}>

              {/* Navy header */}
              <View style={s.contactHeader}>
                <View style={s.contactHeaderIcon}>
                  <MessageSquare size={22} color={COLORS.accent} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.contactTitle}>Contact Administration</Text>
                  <Text style={s.contactSubtitle}>Send a message — replies arrive in your Mail</Text>
                </View>
                <TouchableOpacity onPress={() => setContactOpen(false)} style={s.contactClose}>
                  <X size={18} color="rgba(255,255,255,0.7)" />
                </TouchableOpacity>
              </View>

              <ScrollView contentContainerStyle={s.contactBody} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
                <Text style={[s.contactLabel, { color: theme.textSub }]}>SUBJECT</Text>
                <TextInput
                  style={[s.contactInput, { backgroundColor: theme.input, borderColor: theme.inputBorder, color: theme.text }]}
                  value={cSubject}
                  onChangeText={setCSubject}
                  placeholder="What is this about?"
                  placeholderTextColor={COLORS.gray400}
                />
                <Text style={[s.contactLabel, { color: theme.textSub }]}>MESSAGE</Text>
                <TextInput
                  style={[s.contactTextarea, { backgroundColor: theme.input, borderColor: theme.inputBorder, color: theme.text }]}
                  value={cBody}
                  onChangeText={v => setCBody(v.slice(0, 1000))}
                  placeholder="Write your message to administration..."
                  placeholderTextColor={COLORS.gray400}
                  multiline
                  textAlignVertical="top"
                />
                <Text style={[s.contactCount, { color: theme.textMuted }]}>{cBody.length}/1000</Text>

                <View style={s.contactActions}>
                  <TouchableOpacity onPress={handleContactSend} style={[s.contactSendBtn, cSending && { opacity: 0.6 }]} disabled={cSending} activeOpacity={0.85}>
                    {cSending
                      ? <><ActivityIndicator color={COLORS.primary} /><Text style={[s.contactSendText, { marginLeft: 6 }]}>Sending…</Text></>
                      : <><Send size={15} color={COLORS.primary} /><Text style={s.contactSendText}>Send Message</Text></>
                    }
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => setContactOpen(false)} style={[s.contactCancelBtn, { borderColor: theme.cardBorder }]} activeOpacity={0.85}>
                    <Text style={[s.contactCancelText, { color: theme.textSub }]}>Cancel</Text>
                  </TouchableOpacity>
                </View>

                <TouchableOpacity onPress={() => { setContactOpen(false); navigation.navigate('Mail') }} style={s.contactViewAll} activeOpacity={0.7}>
                  <Mail size={14} color={COLORS.primary} />
                  <Text style={s.contactViewAllText}>View all messages{adminMessages.length ? ` (${adminMessages.length})` : ''}</Text>
                </TouchableOpacity>
              </ScrollView>
            </View>
          </KeyboardAvoidingView>
        </Modal>

        {/* ── Notification bottom sheet ── */}
        <Modal visible={showNotifs} transparent animationType="slide" onRequestClose={() => setShowNotifs(false)}>
          <View style={s.sheetOverlay}>
            {/* Tap the empty space above the sheet to close */}
            <TouchableOpacity style={{ flex: 1 }} activeOpacity={1} onPress={() => setShowNotifs(false)} />
            <View style={[s.notifSheet, { backgroundColor: theme.modal }]}>
              <View style={s.notifHandleArea}>
                <View style={[s.sheetHandle, { backgroundColor: theme.cardBorder }]} />
              </View>

              {/* Header */}
              <View style={[s.notifSheetHeader, { borderBottomColor: theme.cardBorder }]}>
                <View>
                  <Text style={[s.notifTitle, { color: theme.text }]}>Notifications</Text>
                  {unreadCount > 0 && <Text style={s.notifSubtitle}>{unreadCount} unread</Text>}
                </View>
                {unreadCount > 0 && (
                  <TouchableOpacity onPress={markAllRead} style={[s.markAllBtn, { backgroundColor: theme.metaChip }]}>
                    <Text style={s.markAllText}>Mark all read</Text>
                  </TouchableOpacity>
                )}
              </View>

              <ScrollView contentContainerStyle={s.notifList} showsVerticalScrollIndicator={false}>
                {notifications.length === 0 ? (
                  <View style={s.notifEmpty}>
                    <Bell size={28} color={COLORS.gray200} />
                    <Text style={s.notifEmptyText}>No notifications yet</Text>
                  </View>
                ) : notifications.map(n => {
                  const isRead = readIds.includes(n.id)
                  const isExpanded = expandedNotif === n.id
                  return (
                    <TouchableOpacity
                      key={n.id}
                      style={[s.notifItem, { backgroundColor: theme.card }, isRead && s.notifItemRead]}
                      onPress={() => { setExpandedNotif(isExpanded ? null : n.id); markRead(n.id) }}
                      activeOpacity={0.75}
                    >
                      {!isRead && <View style={s.notifDot} />}
                      <View style={[s.notifIconWrap, { backgroundColor: n.type === 'message' ? (isDark ? 'rgba(59,130,246,0.15)' : '#DBEAFE') : theme.metaChip }]}>
                        {n.type === 'message'
                          ? <Bell size={14} color="#3B82F6" />
                          : <Megaphone size={14} color={COLORS.primary} />}
                      </View>
                      <View style={{ flex: 1 }}>
                        <View style={s.notifItemTop}>
                          <Text style={[s.notifItemTitle, { color: theme.text }, isRead && s.notifItemTitleRead]} numberOfLines={1}>{n.title}</Text>
                          <Text style={s.notifItemDate}>{fmtTs(n.ts)}</Text>
                        </View>
                        <Text style={[s.notifItemBody, { color: theme.textMuted }, isExpanded && { color: theme.textSub }]}
                          numberOfLines={isExpanded ? undefined : 2}>{n.body}</Text>
                        {isExpanded && (
                          <View style={s.notifActions}>
                            {n.msgType === 'session_invite' && n.sessionId && (
                              <TouchableOpacity
                                onPress={() => {
                                  setShowNotifs(false)
                                  navigation.navigate('Cyberspace', { inviteId: n.sessionId })
                                }}
                                style={[s.notifActionBtn, { backgroundColor: COLORS.primary }]}
                              >
                                <Text style={[s.notifActionText, { color: COLORS.white }]}>Join Cyberspace</Text>
                              </TouchableOpacity>
                            )}
                            {!isRead && (
                              <TouchableOpacity onPress={() => markRead(n.id)} style={[s.notifActionBtn, { backgroundColor: theme.metaChip }]}>
                                <Check size={13} color={COLORS.primary} />
                                <Text style={s.notifActionText}>Mark as read</Text>
                              </TouchableOpacity>
                            )}
                            <TouchableOpacity onPress={() => deleteNotif(n)} style={[s.notifActionBtn, s.notifDeleteBtn]}>
                              <Trash2 size={13} color={COLORS.red} />
                              <Text style={[s.notifActionText, { color: COLORS.red }]}>Delete</Text>
                            </TouchableOpacity>
                          </View>
                        )}
                      </View>
                    </TouchableOpacity>
                  )
                })}
              </ScrollView>
            </View>
          </View>
        </Modal>

        <AlertHost />
      </SafeAreaView>
    </View>
  )
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.primary },
  scroll: { flex: 1, backgroundColor: '#F0F2F8' },

  stickyHeaderOuter: {
    width: '100%',
    zIndex: 50,
    borderBottomWidth: 1,
  },
  headerBlur: {
    width: '100%',
  },
  headerInner: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 10,
  },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', position: 'relative', minHeight: 44 },
  schoolLogoWrap: { width: 44, alignItems: 'flex-start', zIndex: 2 },
  schoolLogo: { width: 38, height: 38, borderRadius: 9 },

  // Segmented Pill — Liquid Glass (same pattern as nav bar)
  segmentedPillOuterWrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center', justifyContent: 'center', zIndex: 1 },
  segmentPillGlassOuter: { borderRadius: 22, borderWidth: 1.5, overflow: 'hidden', shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 6 },
  segmentPillBlur: { borderRadius: 22, overflow: 'hidden' },
  segmentPillGlassInner: { flexDirection: 'row', alignItems: 'center', padding: 3 },
  segmentBtn: { paddingHorizontal: 14, paddingVertical: 6, borderRadius: 18 },
  segmentBtnActive: { backgroundColor: COLORS.accent },
  segmentText: { fontSize: 13, ...FONTS.bold },

  // Bell — Liquid Glass Circle (same pattern as nav bar message circle)
  headerRightActions: { flexDirection: 'row', alignItems: 'center', gap: 10, zIndex: 2 },
  bellWrap: { position: 'relative' },
  bellGlassOuter: { width: 36, height: 36, borderRadius: 18, borderWidth: 1.5, overflow: 'hidden', shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 6 },
  bellGlassBlur: { flex: 1, borderRadius: 18, overflow: 'hidden' },
  bellGlassInner: { flex: 1, justifyContent: 'center', alignItems: 'center', position: 'relative' },
  avatarWrap: { position: 'relative' },
  avatar: { width: 34, height: 34, borderRadius: 17 },
  avatarRing: { position: 'absolute', top: -2, left: -2, right: -2, bottom: -2, borderRadius: 19, borderWidth: 2, borderColor: COLORS.accent },

  body: { padding: 16, paddingBottom: 104 },

  standingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16, gap: 12 },
  standingGreeting: { fontSize: 18, ...FONTS.extrabold, flex: 1 },
  strikePill: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 11, paddingVertical: 6, borderRadius: 20, borderWidth: 1, shadowColor: '#000', shadowOpacity: 0.04, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 1 },
  strikePillLabel: { fontSize: 11, ...FONTS.semibold },
  strikePips: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  strikePip: { width: 7, height: 7, borderRadius: 3.5 },
  strikePillCount: { fontSize: 11.5, ...FONTS.bold, fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace' },

  // Floating Mail button (matches web)
  mailFab: { position: 'absolute', right: 16, bottom: 92, width: 54, height: 54, borderRadius: 18, backgroundColor: COLORS.accent, justifyContent: 'center', alignItems: 'center', shadowColor: COLORS.accent, shadowOpacity: 0.4, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 10 },
  mailFabBadge: { position: 'absolute', top: -4, right: -4, minWidth: 20, height: 20, borderRadius: 10, backgroundColor: COLORS.red, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 5, borderWidth: 2, borderColor: '#F0F2F8' },
  mailFabBadgeText: { fontSize: 10, ...FONTS.bold, color: COLORS.white },

  // Contact Administration popup
  contactOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  contactSheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, overflow: 'hidden', paddingBottom: 24, maxHeight: '88%' },
  contactHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: COLORS.primary, paddingHorizontal: 16, paddingVertical: 16 },
  contactHeaderIcon: { width: 42, height: 42, borderRadius: 13, backgroundColor: COLORS.accent, justifyContent: 'center', alignItems: 'center' },
  contactTitle: { fontSize: 16, ...FONTS.extrabold, color: COLORS.white },
  contactSubtitle: { fontSize: 11, color: 'rgba(255,255,255,0.6)', marginTop: 2 },
  contactClose: { width: 30, height: 30, justifyContent: 'center', alignItems: 'center' },
  contactBody: { padding: 18 },
  contactLabel: { fontSize: 10, ...FONTS.bold, letterSpacing: 1, marginBottom: 8 },
  contactInput: { borderWidth: 1.5, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, fontSize: 14, marginBottom: 16 },
  contactTextarea: { borderWidth: 1.5, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, fontSize: 14, minHeight: 120, marginBottom: 4 },
  contactCount: { fontSize: 11, textAlign: 'right', marginBottom: 14 },
  contactActions: { flexDirection: 'row', gap: 10 },
  contactSendBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: COLORS.accent, borderRadius: 14, paddingVertical: 14 },
  contactSendText: { fontSize: 14, ...FONTS.bold, color: COLORS.primary },
  contactCancelBtn: { paddingHorizontal: 22, justifyContent: 'center', alignItems: 'center', borderRadius: 14, borderWidth: 1.5 },
  contactCancelText: { fontSize: 14, ...FONTS.semibold },
  contactViewAll: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 16 },
  contactViewAllText: { fontSize: 13, ...FONTS.semibold, color: COLORS.primary },
  section: { marginBottom: 20 },
  sectionLabel: { fontSize: 11, ...FONTS.bold, color: '#8B90A0', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 10 },

  // Available Facilities — horizontal slider
  facHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  facReserveLink: { flexDirection: 'row', alignItems: 'center', gap: 1 },
  facReserveLinkText: { fontSize: 12, ...FONTS.bold, color: COLORS.primary },
  facCatRow: { flexDirection: 'row', gap: 20, paddingHorizontal: 4 },
  facCatItem: { alignItems: 'center', gap: 6 },
  facCatCircle: { width: 56, height: 56, borderRadius: 28, backgroundColor: '#EEF0FA', justifyContent: 'center', alignItems: 'center', borderWidth: 2, borderColor: 'transparent' },
  facCatCircleActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  facDayCircleText: { fontSize: 13, ...FONTS.extrabold, letterSpacing: 0.5 },
  facCatLabel: { fontSize: 11, ...FONTS.semibold, color: COLORS.gray500, textAlign: 'center' },
  facCatLabelActive: { color: COLORS.primary, ...FONTS.bold },

  facSliderWrap: { position: 'relative', marginHorizontal: -16 },
  facCard: { borderRadius: 18, padding: 16, width: FAC_CARD_W, minHeight: 240, justifyContent: 'space-between' },
  facDots: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6, marginTop: 12 },
  facDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: COLORS.gray300 },
  facDotActive: { width: 18, backgroundColor: COLORS.primary },
  facTop: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
  facIconWrap: { width: 34, height: 34, borderRadius: 10, backgroundColor: '#EEF0FA', justifyContent: 'center', alignItems: 'center' },
  facName: { fontSize: 13, ...FONTS.bold, color: COLORS.gray900 },
  facCapacity: { fontSize: 11, color: COLORS.gray400, marginTop: 1 },
  facSlotsLabel: { fontSize: 9, ...FONTS.bold, color: COLORS.gray400, textTransform: 'uppercase', letterSpacing: 0.8, marginBottom: 8 },
  facSlotList: { gap: 7, marginBottom: 12 },
  facSlotRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  facSlotLabel: { fontSize: 12, ...FONTS.medium, color: COLORS.gray600 },
  facSlotPill: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 20, minWidth: 72, alignItems: 'center' },
  facSlotPillText: { fontSize: 11, ...FONTS.bold },
  facReserveBtn: { backgroundColor: '#EEF0FA', borderRadius: 12, paddingVertical: 11, alignItems: 'center' },
  facReserveBtnText: { fontSize: 13, ...FONTS.bold, color: COLORS.primary },

  annoCard: { backgroundColor: COLORS.primary, borderRadius: 16, padding: 16, flexDirection: 'row', alignItems: 'flex-start', gap: 14, borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)' },
  annoIconWrap: { width: 40, height: 40, borderRadius: 12, backgroundColor: 'rgba(245,201,0,0.15)', justifyContent: 'center', alignItems: 'center' },
  annoTitle: { fontSize: 14, ...FONTS.bold, color: COLORS.white },
  annoBody: { fontSize: 12, color: 'rgba(255,255,255,0.5)', lineHeight: 18 },
  annoReadMore: { fontSize: 11, ...FONTS.semibold, color: COLORS.accent, marginTop: 2 },
  annoDots: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 5, marginTop: 10 },
  annoDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: COLORS.gray300 },
  annoDotActive: { width: 16, backgroundColor: COLORS.primary },

  // Announcement empty state
  annoEmptyWrap: { alignItems: 'center', paddingVertical: 50, gap: 10 },
  annoEmptyTitle: { fontSize: 15, ...FONTS.semibold, color: COLORS.gray700 },
  annoEmptySubtitle: { fontSize: 12, color: COLORS.gray400 },

  // Redesigned Post Feed Items (Unboxed with single divider line)
  postFeedItem: { paddingVertical: 14, paddingHorizontal: 4 },
  postHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 10 },
  postIconWrap: { width: 36, height: 36, borderRadius: 10, justifyContent: 'center', alignItems: 'center' },
  postTitle: { fontSize: 15, ...FONTS.bold },
  postDate: { fontSize: 11, marginTop: 2 },
  postBodyText: { fontSize: 13, lineHeight: 20, ...FONTS.regular },

  bookingCard: { backgroundColor: COLORS.white, borderRadius: 16, overflow: 'hidden', flexDirection: 'row', shadowColor: '#000', shadowOpacity: 0.07, shadowRadius: 10, elevation: 3 },
  bookingStripe: { width: 5, backgroundColor: COLORS.primary },
  bookingContent: { flex: 1, padding: 16 },
  bookingTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  bookingRoom: { fontSize: 15, ...FONTS.bold, color: COLORS.gray900, marginBottom: 4 },
  bookingTime: { fontSize: 12, color: COLORS.gray400, ...FONTS.medium },
  bookingFooter: { marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: COLORS.gray100 },
  bookingId: { fontSize: 11, color: COLORS.gray400, fontFamily: 'monospace' },
  statusBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 20, flexShrink: 0 },
  statusText: { fontSize: 11, ...FONTS.bold },

  emptyCard: { backgroundColor: COLORS.white, borderRadius: 16, padding: 20, flexDirection: 'row', alignItems: 'center', gap: 14, shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 8, elevation: 2 },
  emptyIconWrap: { width: 44, height: 44, borderRadius: 12, backgroundColor: COLORS.gray100, justifyContent: 'center', alignItems: 'center' },
  emptyTitle: { fontSize: 14, ...FONTS.semibold, color: COLORS.gray700 },
  emptySubtitle: { fontSize: 12, color: COLORS.gray400, marginTop: 2 },

  upcomingCard: { backgroundColor: COLORS.white, borderRadius: 14, overflow: 'hidden', flexDirection: 'row', marginBottom: 8, shadowColor: '#000', shadowOpacity: 0.04, shadowRadius: 6, elevation: 1 },
  upcomingStripe: { width: 4 },
  upcomingContent: { flex: 1, flexDirection: 'row', alignItems: 'center', padding: 14, gap: 8 },
  upcomingRoom: { fontSize: 13, ...FONTS.semibold, color: COLORS.gray900 },
  upcomingDate: { fontSize: 11, color: COLORS.gray400, marginTop: 2 },

  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  bellBtn: { justifyContent: 'center', alignItems: 'center', position: 'relative', padding: 4 },
  bellBadge: { position: 'absolute', top: -4, right: -4, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: COLORS.red, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 4, borderWidth: 1.5, borderColor: COLORS.primary, zIndex: 10 },
  bellBadgeText: { fontSize: 10, ...FONTS.extrabold, color: COLORS.white, lineHeight: 12 },

  // Bottom sheet shared
  sheetOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  sheetHandle: { width: 38, height: 4, borderRadius: 2, alignSelf: 'center', marginBottom: 14, backgroundColor: COLORS.gray200 },

  // Notification sheet
  notifSheet: { backgroundColor: COLORS.white, borderTopLeftRadius: 24, borderTopRightRadius: 24, maxHeight: Dimensions.get('window').height * 0.72, paddingBottom: 24 },
  notifHandleArea: { alignItems: 'center', paddingTop: 10, paddingBottom: 6, paddingHorizontal: 60 },
  notifSheetHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', paddingHorizontal: 18, paddingBottom: 14, borderBottomWidth: 1, marginBottom: 4 },
  notifTitle: { fontSize: 17, ...FONTS.extrabold, color: COLORS.gray900 },
  notifSubtitle: { fontSize: 12, color: COLORS.gray400, marginTop: 2 },
  notifHeaderRight: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  markAllBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 10, backgroundColor: '#EEF0FA' },
  markAllText: { fontSize: 12, ...FONTS.semibold, color: COLORS.primary },
  notifCloseBtn: { width: 32, height: 32, borderRadius: 10, backgroundColor: COLORS.gray100, justifyContent: 'center', alignItems: 'center' },

  notifList: { padding: 16, gap: 2, paddingBottom: 40 },
  notifEmpty: { alignItems: 'center', paddingVertical: 60, gap: 12 },
  notifEmptyText: { fontSize: 14, color: COLORS.gray400, ...FONTS.medium },

  notifItem: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, padding: 14, borderRadius: 14, backgroundColor: COLORS.white },
  notifItemRead: { opacity: 0.55 },
  notifDot: { width: 7, height: 7, borderRadius: 3.5, backgroundColor: COLORS.primary, marginTop: 5, flexShrink: 0 },
  notifIconWrap: { width: 36, height: 36, borderRadius: 10, justifyContent: 'center', alignItems: 'center', flexShrink: 0 },
  notifItemTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 3 },
  notifItemTitle: { fontSize: 13, ...FONTS.bold, color: COLORS.gray900, flex: 1, marginRight: 8 },
  notifItemTitleRead: { ...FONTS.medium, color: COLORS.gray500 },
  notifItemDate: { fontSize: 11, color: COLORS.gray400 },
  notifItemBody: { fontSize: 12, color: COLORS.gray400, lineHeight: 17 },

  notifActions: { flexDirection: 'row', gap: 8, marginTop: 10, flexWrap: 'wrap' },
  notifActionBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, backgroundColor: COLORS.gray100 },
  notifActionText: { fontSize: 12, ...FONTS.semibold, color: COLORS.primary },
  notifDeleteBtn: { backgroundColor: '#FEE2E2' },

  notifBackBtn: { width: 40, height: 40, borderRadius: 12, backgroundColor: COLORS.gray100, justifyContent: 'center', alignItems: 'center', marginRight: 12 },


  infoCard: { backgroundColor: COLORS.white, borderRadius: 14, padding: 16, shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 8, elevation: 2, borderLeftWidth: 4, borderLeftColor: COLORS.primary },
  infoDesc: { fontSize: 12, color: COLORS.gray500, lineHeight: 18, marginBottom: 12 },
  infoDivider: { height: 1, backgroundColor: COLORS.gray100, marginBottom: 12 },
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 },
  infoIconCircle: { width: 24, height: 24, borderRadius: 6, backgroundColor: '#EEF0FA', justifyContent: 'center', alignItems: 'center' },
  infoRowText: { fontSize: 12, color: COLORS.gray600 || COLORS.gray500, ...FONTS.medium },
})
