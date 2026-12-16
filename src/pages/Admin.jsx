import { useState, useEffect, useMemo, Fragment } from 'react'
import { useNavigate } from 'react-router-dom'
import { initializeApp, deleteApp } from 'firebase/app'
import { collection, onSnapshot, doc, getDoc, updateDoc, addDoc, setDoc, deleteDoc, getDocs, query, orderBy, where, limit, serverTimestamp, increment, deleteField } from 'firebase/firestore'
import { createUserWithEmailAndPassword, sendPasswordResetEmail, signOut, onAuthStateChanged, getAuth } from 'firebase/auth'
import { adminDb as db, adminAuth as auth, firebaseConfig } from '../lib/firebase'
import {
  Shield, Clock, CheckCircle2, Users, Building2, LogOut,
  Search, Upload, UserPlus, Monitor, BookOpen, RotateCcw,
  Trash2, Activity, AlertCircle, ChevronRight, FileText,
  Mic, Camera, ScreenShare, PhoneOff, Wrench, Megaphone, Settings, Check, Lock, Key,
  Mail, MailOpen, HelpCircle, Send, Eye, EyeOff, Folder, X, UserX, UserCheck,
  BarChart2, TrendingUp, TrendingDown, ArrowUpRight, Users2, GraduationCap, CalendarCheck, Scale, Archive, Zap,
  Database, User, Settings2, Info, RefreshCw, Download, Printer, Plus
} from 'lucide-react'
import LoadingScreen from '../components/LoadingScreen'
import AlertModal from '../components/AlertModal'
import { sanitizeText } from '../lib/validation'
import { sha256, genId } from '../lib/crypto'
import {
  OPERATING_START_MIN,
  OPERATING_END_MIN,
  MAX_BOOKING_MINS,
  ORDERED_ROOMS,
  getRoomOrderIndex,
  time24ToMinutes,
  minutesToTime24,
  parseTimeRangeToMinutes,
  rangesOverlap,
  formatDurationLabel,
  getActiveBookingsForRoomDate,
  validateOpenTimeBooking,
  getRoomFreeIntervals,
} from '../lib/timeRules'

function downloadCSVFile(filename, headers, rows) {
  const esc = v => `"${String(v ?? '').replace(/"/g, '""')}"`
  const csv = [headers.map(esc).join(','), ...rows.map(r => r.map(esc).join(','))].join('\r\n')
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}

function openPrintableReport(title, subtitle, bodyHtml) {
  const w = window.open('', '_blank', 'width=960,height=720')
  if (!w) return
  w.document.write(`<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${title}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #111827; padding: 32px; margin: 0; }
    h1 { color: #262367; font-size: 22px; margin: 0 0 4px; }
    .sub { color: #6b7280; font-size: 12px; margin-bottom: 20px; }
    .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 20px; }
    .card { border: 1px solid #e5e7eb; border-radius: 10px; padding: 12px; }
    .card .lbl { font-size: 11px; color: #6b7280; text-transform: uppercase; letter-spacing: .04em; }
    .card .val { font-size: 22px; font-weight: 700; color: #262367; margin-top: 4px; }
    h2 { font-size: 14px; color: #262367; margin: 22px 0 8px; border-bottom: 1px solid #e5e7eb; padding-bottom: 4px; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; margin-top: 8px; }
    th { text-align: left; background: #f9fafb; color: #4b5563; font-size: 10px; text-transform: uppercase; padding: 8px; border-bottom: 1px solid #e5e7eb; }
    td { padding: 7px 8px; border-bottom: 1px solid #f3f4f6; }
    .foot { margin-top: 28px; font-size: 11px; color: #9ca3af; text-align: right; }
    @media print { body { padding: 16px; } }
  </style>
</head>
<body>
  <h1>${title}</h1>
  <div class="sub">${subtitle} · Generated ${new Date().toLocaleString()}</div>
  ${bodyHtml}
  <div class="foot">USPF Learning Commons Space (LCspace) — Official Report</div>
  <script>window.onload = () => { window.print(); }</script>
</body>
</html>`)
  w.document.close()
}

const STATUS_STYLES = {
  Confirmed: 'bg-blue-50 text-blue-700',
  'Checked-In': 'bg-green-50 text-green-700',
  Active: 'bg-green-50 text-green-700',
  Done: 'bg-emerald-100 text-emerald-700',
  Cancelled: 'bg-gray-100 text-gray-500',
  'No-Show': 'bg-orange-50 text-orange-700',
  Pending: 'bg-yellow-50 text-yellow-700',
}

const localISO = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

// Parse '8:00 AM – 10:00 AM' into { startMs, endMs } for a given booking date
function parseSlot(timeStr, isoDate) {
  if (!timeStr || !isoDate) return null
  const parts = timeStr.replace(/–|—|‒/g, '-').split('-').map(s => s.trim())
  if (parts.length < 2) return null
  const toMs = (str) => {
    const m = str.match(/(\d+):(\d+)\s*(AM|PM)/i)
    if (!m) return null
    let h = parseInt(m[1], 10); const min = parseInt(m[2], 10)
    const period = m[3].toUpperCase()
    if (period === 'PM' && h !== 12) h += 12
    if (period === 'AM' && h === 12) h = 0
    // Use manual parsing to avoid timezone shifts
    const [y, mon, dd] = isoDate.split('-').map(Number)
    const d = new Date(y, mon - 1, dd)
    d.setHours(h, min, 0, 0)
    return d.getTime()
  }
  const startMs = toMs(parts[0]); const endMs = toMs(parts[1])
  if (!startMs || !endMs) return null
  return { startMs, endMs }
}

export default function Admin() {
  const navigate = useNavigate()
  const [view, setView] = useState('command')
  const [bookings, setBookings] = useState([])
  const [adminProfile, setAdminProfile] = useState(() => JSON.parse(sessionStorage.getItem('admin_user') || '{}'))
  const [alertConfig, setAlertConfig] = useState(null)
  const [loading, setLoading] = useState(true)
  const [bookingsError, setBookingsError] = useState(null)

  useEffect(() => {
    if (!sessionStorage.getItem('admin_user')) {
      navigate('/admin-login')
      return
    }
    // Real-time Firestore listener — updates the table whenever a booking changes.
    // Listen to the whole collection (no orderBy → no field/index dependency) and
    // sort newest-first on the client so every booking always appears.
    let unsubBookings = null
    const attach = () => {
      if (unsubBookings) { unsubBookings(); unsubBookings = null }
      unsubBookings = onSnapshot(collection(db, 'bookings'), snap => {
        const rows = snap.docs.map(d => ({ firestoreId: d.id, ...d.data() }))
        rows.sort((a, b) => {
          const ta = a.created_at?.seconds ? a.created_at.seconds * 1000 : new Date(a.created_at || 0).getTime()
          const tb = b.created_at?.seconds ? b.created_at.seconds * 1000 : new Date(b.created_at || 0).getTime()
          return tb - ta
        })
        setBookings(rows)
        setBookingsError(null)
        setLoading(false)
      }, err => {
        console.warn('Bookings listener error:', err.code, err.message)
        setBookingsError(err.code || err.message)
        setBookings(JSON.parse(localStorage.getItem('lcspace_bookings_v1') || '[]'))
        setLoading(false)
      })
    }

    // Attach immediately (covers a warm session); also react to admin auth state.
    attach()
    const unsubAuth = onAuthStateChanged(auth, user => {
      if (user) {
        // Auth confirmed/restored — (re)attach so reads are permitted.
        attach()
      } else {
        // The admin UI was reached with a stale sessionStorage entry but NO live
        // Firebase session, so every Firestore read is denied. Force a real re-login.
        sessionStorage.removeItem('admin_user')
        navigate('/admin-login')
      }
    })

    return () => { if (unsubBookings) unsubBookings(); unsubAuth() }
  }, [navigate])

  async function updateStatus(firestoreId, newStatus) {
    try {
      const payload = { status: newStatus }
      if (newStatus === 'Done') payload.done_at = serverTimestamp()
      await updateDoc(doc(db, 'bookings', firestoreId), payload)
    } catch (err) {
      console.error('Status update failed:', err.message)
    }
  }

  // Auto-mark sessions as Done once their reserved time has fully passed
  useEffect(() => {
    const tick = () => {
      const now = Date.now()
      bookings.forEach(b => {
        if (b.status !== 'Confirmed' && b.status !== 'Checked-In' && b.status !== 'Active') return
        const slot = parseSlot(b.time, b.booking_date)
        if (slot && now > slot.endMs && b.firestoreId) {
          updateDoc(doc(db, 'bookings', b.firestoreId), {
            status: 'Done',
            done_at: serverTimestamp(),
            auto_done: true,
          }).catch(() => { })
        }
      })
    }
    tick()
    const t = setInterval(tick, 60 * 1000) // re-check every minute
    return () => clearInterval(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookings])

  function markNoShow(booking) {
    const studentName = booking.student_name || booking.name || 'this student'
    setAlertConfig({
      type: 'confirm',
      title: 'Mark as No-Show',
      message: `Mark ${studentName}'s booking (${booking.id}) as No-Show? This will add 1 strike to their account. At 3 strikes their account is suspended.`,
      confirmLabel: 'Mark No-Show',
      danger: true,
      onConfirm: async () => {
        try {
          // Mark booking as No-Show
          await updateDoc(doc(db, 'bookings', booking.firestoreId), { status: 'No-Show' })

          // Find the student's user doc by user_id or student_id
          let userDocId = booking.user_id || null
          if (!userDocId) {
            const snap = await getDocs(query(collection(db, 'users'), where('student_id', '==', booking.student_id)))
            if (!snap.empty) userDocId = snap.docs[0].id
          }

          if (userDocId) {
            const userRef = doc(db, 'users', userDocId)
            const userSnap = await getDocs(query(collection(db, 'users'), where('__name__', '==', userDocId)))
            const currentStrikes = userSnap.empty ? 0 : (userSnap.docs[0].data().strike_count || 0)
            const newStrikes = currentStrikes + 1

            if (newStrikes >= 3) {
              await updateDoc(userRef, { strike_count: increment(1), status: 'SUSPENDED' })
              // Notify student their account is suspended
              await addDoc(collection(db, 'admin_messages'), {
                subject: 'Account Suspended',
                message: `Your LCspace account has been suspended after receiving 3 strikes. Your booking (${booking.id}) for ${booking.room_name || booking.facility} on ${booking.date || booking.booking_date} was marked as No-Show, resulting in your 3rd strike.\n\nPlease visit the admin desk to appeal or resolve this matter.`,
                recipient_uid: booking.user_id || userDocId,
                recipient_id: booking.student_id || userDocId,
                type: 'alert',
                sender_uid: 'system',
                created_at: serverTimestamp(),
              })
            } else {
              await updateDoc(userRef, { strike_count: increment(1) })
              // Notify student of the strike
              await addDoc(collection(db, 'admin_messages'), {
                subject: `No-Show Strike (${newStrikes}/3)`,
                message: `You have received a strike for missing your booking (${booking.id}) for ${booking.room_name || booking.facility} on ${booking.date || booking.booking_date} at ${booking.time}.\n\nYou now have ${newStrikes} of 3 strikes. Reaching 3 strikes will result in account suspension. If you believe this is a mistake, please contact the admin desk.`,
                recipient_uid: booking.user_id || userDocId,
                recipient_id: booking.student_id || userDocId,
                type: 'alert',
                sender_uid: 'system',
                created_at: serverTimestamp(),
              })
            }
          }
        } catch (err) {
          console.error('No-Show mark failed:', err.message)
        }
      }
    })
  }

  function deleteBooking(firestoreId) {
    setAlertConfig({
      type: 'confirm',
      title: 'Delete Reservation',
      message: 'Are you sure you want to permanently delete this reservation?',
      onConfirm: async () => {
        try {
          await deleteDoc(doc(db, 'bookings', firestoreId))
        } catch (err) {
          console.error('Delete failed:', err.message)
        }
      }
    })
  }

  // Bulk-delete every reservation on a given date (YYYY-MM-DD). Used to reset a
  // day's slots. Admin-authenticated, so Firestore rules permit the deletes.
  function clearBookingsForDate(dateStr) {
    if (!dateStr) return
    const label = (() => {
      const [y, m, d] = dateStr.split('-').map(Number)
      return new Date(y, m - 1, d).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })
    })()
    const targets = bookings.filter(b => b.booking_date === dateStr)
    if (targets.length === 0) {
      setAlertConfig({ type: 'alert', title: 'Nothing to clear', message: `There are no reservations dated ${label}.` })
      return
    }
    setAlertConfig({
      type: 'confirm',
      variant: 'danger',
      destructive: true,
      title: `Clear ${targets.length} reservation${targets.length === 1 ? '' : 's'}?`,
      message: `This permanently deletes ALL ${targets.length} reservation(s) dated ${label} (every student, every status). This frees the slots and cannot be undone.`,
      confirmLabel: 'Delete all',
      onConfirm: async () => {
        for (const b of targets) {
          if (!b.firestoreId) continue
          try {
            await deleteDoc(doc(db, 'bookings', b.firestoreId))
            await deleteDoc(doc(db, 'cyberspace_tokens', b.firestoreId)).catch(() => { })
          } catch (err) {
            console.warn('Bulk delete failed for', b.firestoreId, err.message)
          }
        }
      }
    })
  }

  function handleSignOut() {
    sessionStorage.removeItem('admin_user')
    signOut(auth).catch(() => { })
    navigate('/admin-login')
  }

  const todayStr = localISO(new Date())
  const shortToday = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) // e.g. "May 18, 2026"

  // Robust today-check: matches booking_date (YYYY-MM-DD), date ("May 18, 2026"), or created_at timestamp
  function isToday(b) {
    if (b.booking_date && b.booking_date === todayStr) return true
    if (b.date && b.date.includes(shortToday)) return true
    if (!b.booking_date && !b.date && b.created_at) {
      const cat = b.created_at?.seconds ? new Date(b.created_at.seconds * 1000) : new Date(b.created_at || 0)
      return localISO(cat) === todayStr
    }
    return false
  }

  const todayBookingsList = bookings.filter(isToday)

  const stats = {
    total: todayBookingsList.length,
    confirmed: todayBookingsList.filter(b => b.status === 'Confirmed').length,
    checkedIn: todayBookingsList.filter(b => b.status === 'Checked-In' || b.status === 'Active').length,
    noShows: todayBookingsList.filter(b => b.status === 'No-Show').length,
    occupancy: Math.min(100, Math.floor((todayBookingsList.filter(b => b.status === 'Checked-In' || b.status === 'Active').length / 20) * 100)),
  }

  const [pendingCount, setPendingCount] = useState(0)
  const [appealCount, setAppealCount] = useState(0)

  useEffect(() => {
    const q1 = query(collection(db, 'users'), where('status', '==', 'pending'), where('role', '==', 'student'))
    const unsub1 = onSnapshot(q1, snap => setPendingCount(snap.size), err => console.warn('Pending count error:', err.message))

    const q2 = query(collection(db, 'appeals'), where('status', '==', 'pending'))
    const unsub2 = onSnapshot(q2, snap => setAppealCount(snap.size), err => console.warn('Appeal count error:', err.message))

    return () => { unsub1(); unsub2() }
  }, [])

  // Section-grouped navigation — scannable, ordered operations → comms → management → insights.
  const NAV_SECTIONS = [
    {
      label: 'Operations',
      items: [
        { key: 'command', Icon: Shield, label: 'Overview' },
        { key: 'checkin', Icon: UserCheck, label: 'Check-In Desk' },
        { key: 'approvals', Icon: Clock, label: 'Approvals', badge: pendingCount },
        { key: 'appeals', Icon: Scale, label: 'Strike Appeals', badge: appealCount },
      ],
    },
    {
      label: 'Communication',
      items: [
        { key: 'mail', Icon: Mail, label: 'Mail System' },
        { key: 'help', Icon: HelpCircle, label: 'Help Tickets' },
        { key: 'announcements', Icon: Megaphone, label: 'Announcements' },
      ],
    },
    {
      label: 'Management',
      items: [
        { key: 'registry', Icon: Users, label: 'Registry' },
        { key: 'facilities', Icon: Building2, label: 'Facilities' },
        { key: 'cyberspace', Icon: Monitor, label: 'Cyberspace' },
      ],
    },
    {
      label: 'Insights',
      items: [
        { key: 'analytics', Icon: BarChart2, label: 'Analytics' },
        { key: 'history', Icon: Archive, label: 'History' },
      ],
    },
  ]

  // Title + subtitle shown in the top bar for each view.
  const VIEW_META = {
    command: { label: 'Overview', subtitle: "Today's activity at a glance" },
    checkin: { label: 'Check-In Desk', subtitle: 'Process student arrivals and no-shows' },
    approvals: { label: 'Approvals', subtitle: 'Review and approve new registrations' },
    appeals: { label: 'Strike Appeals', subtitle: 'Review strike-reset requests' },
    mail: { label: 'Mail System', subtitle: 'Messages to and from students' },
    help: { label: 'Help Tickets', subtitle: 'Respond to student support requests' },
    announcements: { label: 'Announcements', subtitle: 'Broadcast campus-wide notices' },
    registry: { label: 'Registry', subtitle: 'Student accounts and records' },
    facilities: { label: 'Facilities', subtitle: 'Rooms and availability' },
    cyberspace: { label: 'Cyberspace', subtitle: 'Virtual session access codes' },
    analytics: { label: 'Analytics', subtitle: 'Usage trends and insights' },
    history: { label: 'History', subtitle: 'Past reservations and outcomes' },
    settings: { label: 'Account Settings', subtitle: 'Manage your administrator profile' },
  }

  if (loading) return <LoadingScreen type="admin" />

  return (
    <div className="flex h-screen bg-[#F0F4FF] overflow-hidden">
      {/* ── Admin Sidebar ── */}
      <aside className="w-64 bg-[#262367] flex flex-col fixed inset-y-0 left-0 z-30 border-r border-white/10">

        {/* Brand */}
        <div className="h-[60px] flex items-center gap-3 px-5 border-b border-white/10 flex-shrink-0">
          <img
            src="/assets/img/Schoollogo.png" alt="USPF"
            className="w-8 h-8 object-contain flex-shrink-0"
            onError={e => { e.target.style.display = 'none' }}
          />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-white leading-tight">LCspace <span className="text-white">Admin</span></p>
            <p className="text-[10px] text-[#F5C900] leading-tight mt-0.5">Administration Panel</p>
          </div>
        </div>

        {/* Nav — grouped into labeled sections */}
        <nav className="flex-1 px-3 py-3 overflow-y-auto">
          {NAV_SECTIONS.map(section => (
            <div key={section.label} className="mb-4">
              <p className="px-3 mb-1 text-[10px] font-semibold uppercase tracking-wider text-white/30">
                {section.label}
              </p>
              <div className="space-y-0.5">
                {section.items.map(({ key, Icon, label, badge }) => (
                  <button key={key} onClick={() => setView(key)}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm transition-colors text-left ${view === key
                      ? 'bg-white/10 text-white font-medium'
                      : 'text-white/50 hover:text-white/80 hover:bg-white/[0.05]'
                      }`}>
                    <Icon size={15} className={`flex-shrink-0 ${view === key ? 'text-[#F5C900]' : ''}`} />
                    <span className="flex-1">{label}</span>
                    {badge > 0 && (
                      <span className="bg-[#F5C900] text-[#262367] text-[10px] font-bold px-1.5 py-0.5 rounded-full leading-none">
                        {badge}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          ))}
          {/* Account Settings (standalone, as before) */}
          <div className="space-y-0.5">
            <button onClick={() => setView('settings')}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm transition-colors text-left ${view === 'settings'
                ? 'bg-white/10 text-white font-medium'
                : 'text-white/50 hover:text-white/80 hover:bg-white/[0.05]'
                }`}>
              <Settings size={15} className={`flex-shrink-0 ${view === 'settings' ? 'text-[#F5C900]' : ''}`} />
              <span className="flex-1">Account Settings</span>
            </button>
          </div>
        </nav>

        {/* Log out */}
        <div className="px-3 py-3 border-t border-white/10 flex-shrink-0">
          <button onClick={handleSignOut}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm text-white/50 hover:text-white hover:bg-white/[0.05] transition-colors">
            <LogOut size={15} className="flex-shrink-0" />
            Log Out
          </button>
        </div>

      </aside>

      {/* ── Main Content ── */}
      <div className="ml-64 flex-1 flex flex-col overflow-hidden">
        {/* TopBar */}
        <header className="h-[60px] bg-white border-b border-gray-200 flex items-center justify-between px-8 flex-shrink-0">
          <h1 className="text-sm font-semibold text-gray-900">
            {VIEW_META[view]?.label || 'Dashboard'}
          </h1>
          <div className="flex items-center gap-3">
            <div className="text-right">
              <p className="text-xs font-semibold text-gray-800 leading-tight">{adminProfile.name || 'Admin'}</p>
              <p className="text-[10px] text-gray-400">Administrator</p>
            </div>
            <img
              src={`https://ui-avatars.com/api/?name=${encodeURIComponent(adminProfile.name || 'Admin')}&background=F5C900&color=262367&size=40&rounded=true`}
              className="w-8 h-8 rounded-full border border-gray-200"
              alt="Admin"
            />
          </div>
        </header>

        <main className="flex-1 overflow-auto p-8">
          <div className="max-w-6xl mx-auto animate-in fade-in duration-300">
            {bookingsError && (
              <div className="mb-5 flex items-start gap-3 bg-red-50 border border-red-200 rounded-2xl px-4 py-3">
                <AlertCircle className="w-5 h-5 text-red-500 flex-shrink-0 mt-0.5" />
                <div className="flex-1">
                  <p className="text-sm font-bold text-red-700">Couldn't load reservations from the server</p>
                  <p className="text-xs text-red-600 mt-0.5">
                    Reason: <span className="font-mono">{bookingsError}</span>. Showing locally cached data only.
                    Try logging out and back in.
                  </p>
                </div>
                <button onClick={handleSignOut} className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-bold hover:bg-red-700 transition flex-shrink-0">
                  Re-login
                </button>
              </div>
            )}
            {view === 'command' && <CommandCenter stats={stats} bookings={bookings} updateStatus={updateStatus} deleteBooking={deleteBooking} markNoShow={markNoShow} clearBookingsForDate={clearBookingsForDate} />}
            {view === 'approvals' && <Approvals setAlertConfig={setAlertConfig} />}
            {view === 'appeals' && <StrikeAppeals setAlertConfig={setAlertConfig} />}
            {view === 'registry' && <Registry setAlertConfig={setAlertConfig} />}
            {view === 'facilities' && <Facilities bookings={bookings} />}
            {view === 'announcements' && <Announcements setAlertConfig={setAlertConfig} />}
            {view === 'mail' && <AdminMail setAlertConfig={setAlertConfig} />}
            {view === 'help' && <AdminHelp setAlertConfig={setAlertConfig} />}
            {view === 'checkin' && <CheckInDesk bookings={bookings} updateStatus={updateStatus} markNoShow={markNoShow} />}
            {view === 'analytics' && <Analytics bookings={bookings} />}
            {view === 'history' && <BookingHistory bookings={bookings} />}
            {view === 'cyberspace' && <CyberspaceAccess />}
            {view === 'settings' && <AccountSettings profile={adminProfile} setProfile={setAdminProfile} />}
          </div>
        </main>
      </div>

      <AlertModal config={alertConfig} onClose={() => setAlertConfig(null)} />
    </div>
  )
}

// ─────────────────────────────────────────────────────────────
// COMMAND CENTER
// ─────────────────────────────────────────────────────────────

function CommandCenter({ stats, bookings, updateStatus, deleteBooking, markNoShow, clearBookingsForDate }) {
  const [rejectModal, setRejectModal] = useState(null) // { booking, reason, submitting }
  const [confirmingId, setConfirmingId] = useState(null)
  const [renewalActionId, setRenewalActionId] = useState(null)
  const [roomOverviewDate, setRoomOverviewDate] = useState(() => localISO(new Date()))
  const [walkInModal, setWalkInModal] = useState(false)
  const [walkInForm, setWalkInForm] = useState({
    student_name: '',
    student_id: '',
    room_id: ORDERED_ROOMS[0].id,
    booking_date: localISO(new Date()),
    startTime24: '08:00',
    endTime24: '10:00',
    purpose: '',
    group_size: 2,
    status: 'Checked-In',
  })
  const [walkInSubmitting, setWalkInSubmitting] = useState(false)
  const [walkInError, setWalkInError] = useState('')
  const [clearDate, setClearDate] = useState(() => {
    const t = new Date(); t.setDate(t.getDate() + 1)
    return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`
  })
  const [selectedDay, setSelectedDay] = useState(() => localISO(new Date()))

  const walkInValidation = useMemo(() => validateOpenTimeBooking({
    startMin: time24ToMinutes(walkInForm.startTime24),
    endMin: time24ToMinutes(walkInForm.endTime24),
    dateStr: walkInForm.booking_date,
    roomId: walkInForm.room_id,
    allBookings: bookings,
    isAdmin: true,
  }), [walkInForm.startTime24, walkInForm.endTime24, walkInForm.booking_date, walkInForm.room_id, bookings])

  async function handleWalkInSubmit(e) {
    e.preventDefault()
    setWalkInError('')
    const cleanName = sanitizeText(walkInForm.student_name)
    const cleanPurpose = sanitizeText(walkInForm.purpose)
    if (!cleanName) { setWalkInError('Please enter the student name.'); return }
    if (!cleanPurpose || cleanPurpose.length < 3) { setWalkInError('Please enter the purpose of reservation.'); return }
    if (!walkInValidation.valid) { setWalkInError(walkInValidation.error); return }

    setWalkInSubmitting(true)
    try {
      const room = ORDERED_ROOMS.find(r => r.id === walkInForm.room_id) || ORDERED_ROOMS[0]
      const bookingId = 'WI-' + Math.random().toString(36).slice(2, 6).toUpperCase()
      const displayDate = new Date(walkInForm.booking_date + 'T00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
      await addDoc(collection(db, 'bookings'), {
        id: bookingId,
        user_id: 'walk-in',
        student_id: walkInForm.student_id.trim() || 'WALK-IN',
        student_name: cleanName,
        name: cleanName,
        room_id: room.id,
        room_name: room.name,
        facility: room.name,
        booking_date: walkInForm.booking_date,
        date: displayDate,
        time: walkInValidation.formattedTime,
        purpose: cleanPurpose,
        group_size: Math.min(Math.max(parseInt(walkInForm.group_size, 10) || 1, 1), 8),
        status: walkInForm.status || 'Checked-In',
        source: 'walk-in',
        confirmed_at: serverTimestamp(),
        created_at: new Date().toISOString(),
      })
      setWalkInModal(false)
      setWalkInForm({
        student_name: '',
        student_id: '',
        room_id: ORDERED_ROOMS[0].id,
        booking_date: localISO(new Date()),
        startTime24: '08:00',
        endTime24: '10:00',
        purpose: '',
        group_size: 2,
        status: 'Checked-In',
      })
    } catch (err) {
      console.error('Walk-in booking failed:', err)
      setWalkInError(err?.message || 'Failed to create walk-in reservation.')
    }
    setWalkInSubmitting(false)
  }

  async function handleRenewalDecision(booking, approve) {
    setRenewalActionId(booking.firestoreId)
    try {
      if (approve) {
        const newRange = parseTimeRangeToMinutes(booking.renewal_requested_time)
        const dateStr = booking.booking_date || booking.date
        if (newRange) {
          const existing = getActiveBookingsForRoomDate(bookings, booking.room_id || booking.room_name || booking.facility, dateStr, booking.firestoreId)
          const conflict = existing.find(other => rangesOverlap(newRange.startMin, newRange.endMin, other._range.startMin, other._range.endMin))
          if (conflict) {
            alert(`Cannot approve renewal: overlaps with ${conflict.student_name || 'another reservation'} (${conflict.time}).`)
            setRenewalActionId(null)
            return
          }
        }
        await updateDoc(doc(db, 'bookings', booking.firestoreId), {
          time: booking.renewal_requested_time,
          renewed: true,
          renewal_status: 'Approved',
          renewal_resolved_at: serverTimestamp(),
        })
        if (booking.user_id && booking.user_id !== 'walk-in') {
          await addDoc(collection(db, 'admin_messages'), {
            recipient_uid: booking.user_id,
            recipient_id: booking.student_id || '',
            subject: `Renewal Approved — ${booking.room_name || booking.facility}`,
            message: `Your 1-time renewal request for ${booking.room_name || booking.facility} on ${booking.date || booking.booking_date} has been approved. Updated time: ${booking.renewal_requested_time}.`,
            type: 'renewal_approved',
            read: false,
            created_at: serverTimestamp(),
          }).catch(() => {})
        }
      } else {
        await updateDoc(doc(db, 'bookings', booking.firestoreId), {
          renewal_status: 'Rejected',
          renewal_resolved_at: serverTimestamp(),
        })
        if (booking.user_id && booking.user_id !== 'walk-in') {
          await addDoc(collection(db, 'admin_messages'), {
            recipient_uid: booking.user_id,
            recipient_id: booking.student_id || '',
            subject: `Renewal Declined — ${booking.room_name || booking.facility}`,
            message: `Your renewal request for ${booking.room_name || booking.facility} on ${booking.date || booking.booking_date} could not be approved. Your original schedule (${booking.time}) remains active.`,
            type: 'renewal_rejected',
            read: false,
            created_at: serverTimestamp(),
          }).catch(() => {})
        }
      }
    } catch (err) {
      console.error('Renewal decision failed:', err)
    }
    setRenewalActionId(null)
  }

  async function handleConfirm(booking) {
    setConfirmingId(booking.firestoreId)
    try {
      const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
      let token = ''
      for (let i = 0; i < 6; i++) token += chars[Math.floor(Math.random() * chars.length)]
      const hash = await sha256(token)
      const todayStr = new Date().toISOString().slice(0, 10)
      await Promise.all([
        updateDoc(doc(db, 'bookings', booking.firestoreId), {
          status: 'Confirmed',
          cyberspace_token_hash: hash,
          confirmed_at: serverTimestamp(),
        }),
        setDoc(doc(db, 'cyberspace_tokens', booking.firestoreId), {
          token,
          student_name: booking.student_name || booking.name || 'Student',
          student_id: booking.student_id || '',
          room_name: booking.room_name || booking.facility || '',
          time: booking.time || '',
          date: todayStr,
          created_at: serverTimestamp(),
        }),
      ])
    } catch (err) {
      console.error('Confirm failed:', err.message)
    }
    setConfirmingId(null)
  }

  async function confirmReject() {
    if (!rejectModal || !rejectModal.reason.trim()) return
    const b = rejectModal.booking
    const reason = rejectModal.reason.trim()
    setRejectModal(prev => ({ ...prev, submitting: true }))
    try {
      await updateDoc(doc(db, 'bookings', b.firestoreId), {
        status: 'Cancelled',
        rejection_reason: reason,
        rejected_at: serverTimestamp(),
      })
      try { await deleteDoc(doc(db, 'cyberspace_tokens', b.firestoreId)) } catch { }
      await addDoc(collection(db, 'admin_messages'), {
        subject: 'Booking Request Declined',
        message: `Hi ${b.student_name || b.name || 'Student'},\n\nYour reservation request for ${b.room_name || b.facility} on ${b.date || b.booking_date} at ${b.time} has been declined.\n\nReason: ${reason}\n\n— LCspace Administration`,
        recipient_id: b.student_id,
        recipient_uid: b.user_id || null,
        type: 'booking_rejected',
        created_at: serverTimestamp(),
      })
      setRejectModal(null)
    } catch (err) {
      console.error('Reject failed:', err)
      setRejectModal(prev => ({ ...prev, submitting: false }))
    }
  }

  const STAT_CARDS = [
    { label: "Today's Traffic", value: stats.total, sub: 'Total reservations', Icon: Activity, iconColor: 'text-[#262367]', iconBg: 'bg-[#262367]/10' },
    { label: 'Currently Checked-In', value: stats.checkedIn, sub: 'Active sessions', Icon: CheckCircle2, iconColor: 'text-emerald-600', iconBg: 'bg-emerald-50' },
    { label: 'No-Show Alerts', value: stats.noShows, sub: 'Action required', Icon: AlertCircle, iconColor: 'text-rose-600', iconBg: 'bg-rose-50' },
    { label: 'Occupancy', value: `${stats.occupancy}%`, sub: 'Current capacity', Icon: Users, iconColor: 'text-amber-600', iconBg: 'bg-amber-50' },
  ]

  const todayStr = localISO(new Date())
  const shortToday = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })

  // Robust filter: matches YYYY-MM-DD, human-readable date, or created_at fallback
  const todayBookings = bookings.filter(b => {
    if (b.booking_date && b.booking_date === todayStr) return true
    if (b.date && b.date.includes(shortToday)) return true
    if (!b.booking_date && !b.date && b.created_at) {
      const cat = b.created_at?.seconds ? new Date(b.created_at.seconds * 1000) : new Date(b.created_at || 0)
      return localISO(cat) === todayStr
    }
    return false
  })

  // The queue shows today's bookings PLUS every still-actionable booking of ANY date
  // (pending approvals, upcoming confirmed sessions) — so a newly created reservation
  // for a future date always appears and can be approved.
  const ACTIONABLE = ['pending', 'confirmed', 'checked-in', 'active']
  const seen = new Set()
  const displayBookings = [
    ...todayBookings,
    ...bookings.filter(b => b.status && ACTIONABLE.includes(b.status.toLowerCase())),
  ].filter(b => {
    const k = b.firestoreId || b.id
    if (seen.has(k)) return false
    seen.add(k)
    return true
  })
  const pendingCount = displayBookings.filter(b => b.status === 'Pending').length
  const queueLabel = `${displayBookings.length} ${displayBookings.length === 1 ? 'booking' : 'bookings'}${pendingCount > 0 ? ` · ${pendingCount} pending` : ''}`

  // Group the queue by day so the admin always sees which date they're acting on.
  const dayGroups = {}
  displayBookings.forEach(b => {
    const key = b.booking_date || b.date || 'Unscheduled'
    if (!dayGroups[key]) dayGroups[key] = []
    dayGroups[key].push(b)
  })
  const isIso = k => /^\d{4}-\d{2}-\d{2}$/.test(k)
  // Show every operating day (Mon–Fri) from TODAY through the week of the latest
  // booking — past days are hidden, and a reservation always lands under its weekday.
  const _t = new Date()
  const today0 = new Date(_t); today0.setHours(0, 0, 0, 0)
  const todayKey = localISO(today0)
  const monday = new Date(today0); monday.setDate(today0.getDate() - ((today0.getDay() + 6) % 7))
  let endDate = new Date(monday); endDate.setDate(monday.getDate() + 4) // this Friday
  const bookingDates = Object.keys(dayGroups).filter(isIso).sort()
  const maxBooking = bookingDates[bookingDates.length - 1]
  if (maxBooking) {
    const mb = new Date(maxBooking + 'T00:00')
    const mbFri = new Date(mb); mbFri.setDate(mb.getDate() - ((mb.getDay() + 6) % 7) + 4) // Friday of booking's week
    if (mbFri > endDate) endDate = mbFri
  }
  const dayKeys = []
  for (let cur = new Date(today0); cur <= endDate; cur.setDate(cur.getDate() + 1)) {
    const dow = cur.getDay()
    if (dow >= 1 && dow <= 5) dayKeys.push(localISO(cur)) // Mon–Fri, today onward
  }
  // Append future booking dates outside the range; drop past dates entirely.
  const extraKeys = Object.keys(dayGroups).filter(k => !dayKeys.includes(k))
  const sortedDayKeys = [
    ...dayKeys,
    ...extraKeys.filter(k => isIso(k) && k >= todayKey).sort(),
    ...extraKeys.filter(k => !isIso(k)),
  ]
  const fmtDayHeader = key => {
    // key is YYYY-MM-DD; render a clear weekday + date label
    const d = /^\d{4}-\d{2}-\d{2}$/.test(key) ? new Date(key + 'T00:00') : null
    if (!d || isNaN(d)) return { weekday: '', label: key }
    return {
      weekday: d.toLocaleDateString('en-US', { weekday: 'long' }),
      label: d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }),
    }
  }

  return (
    <div>
      <h2 className="text-2xl font-bold text-gray-900 mb-6">Overview</h2>

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        {STAT_CARDS.map(({ label, value, sub, Icon, iconColor, iconBg }) => (
          <div key={label} className="bg-white rounded-2xl border border-gray-100 p-5">
            <div className="flex items-start justify-between mb-3">
              <div className={`w-10 h-10 rounded-xl ${iconBg} flex items-center justify-center`}>
                <Icon className={`w-5 h-5 ${iconColor}`} />
              </div>
            </div>
            <p className="text-xs text-gray-500">{label}</p>
            <p className="text-3xl font-bold text-gray-900 mt-1">{value}</p>
            <p className="text-[10px] text-gray-400 mt-2">{sub}</p>
          </div>
        ))}
      </div>

      {/* ── 4 Room Overview Containers (Collab 1 & 2, Makerspace 1 & 2) ── */}
      <div className="mb-6">
        <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
          <div>
            <h3 className="font-bold text-gray-900">Room Availability Overview</h3>
            <p className="text-xs text-gray-400">Live reserved schedules & available windows across all 4 rooms (8:00 AM – 4:00 PM)</p>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="date"
              value={roomOverviewDate}
              onChange={e => setRoomOverviewDate(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-gray-200 bg-white text-xs font-semibold text-gray-700 focus:outline-none focus:border-[#262367] focus:ring-1 focus:ring-[#262367]"
            />
            <button
              type="button"
              onClick={() => {
                setWalkInError('')
                setWalkInForm(prev => ({ ...prev, booking_date: roomOverviewDate }))
                setWalkInModal(true)
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#262367] hover:bg-[#35318c] text-white text-xs font-bold transition shadow-sm"
            >
              <Plus className="w-3.5 h-3.5" /> Walk-In Reservation
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {ORDERED_ROOMS.map(room => {
            const roomBookings = getActiveBookingsForRoomDate(bookings, room.id, roomOverviewDate)
            const freeWindows = getRoomFreeIntervals(roomBookings)
            const isTodayView = roomOverviewDate === localISO(new Date())
            const nowMins = new Date().getHours() * 60 + new Date().getMinutes()
            const currentBooking = isTodayView
              ? roomBookings.find(b => b._range && nowMins >= b._range.startMin && nowMins < b._range.endMin)
              : null
            const isFull = freeWindows.length === 0

            const timeline = [
              ...roomBookings.map(b => ({ startMin: b._range.startMin, type: 'booked', booking: b })),
              ...freeWindows.map(fw => ({ startMin: fw.startMin, type: 'open', label: fw.label })),
            ].sort((a, b) => a.startMin - b.startMin)

            return (
              <div
                key={room.id}
                className="bg-white rounded-2xl border border-gray-100 p-4 flex flex-col justify-between"
              >
                <div>
                  {/* Room header */}
                  <div className="flex items-start justify-between gap-2 mb-3">
                    <div className="min-w-0">
                      <p className="font-bold text-sm text-gray-900 truncate">{room.name}</p>
                      <p className="text-[11px] text-gray-400">{room.capacityLabel}</p>
                    </div>
                    <span className={`inline-flex items-center gap-1 text-[11px] font-semibold flex-shrink-0 ${
                      currentBooking ? 'text-red-600' : isFull ? 'text-amber-600' : 'text-emerald-600'
                    }`}>
                      <span className={`w-1.5 h-1.5 rounded-full ${currentBooking ? 'bg-red-500' : isFull ? 'bg-amber-500' : 'bg-emerald-500'}`} />
                      {currentBooking ? 'In Use' : isFull ? 'Full' : 'Available'}
                    </span>
                  </div>

                  {/* Chronological schedule list */}
                  <div className="divide-y divide-gray-100 max-h-48 overflow-y-auto pr-0.5">
                    {timeline.map((item, idx) => (
                      item.type === 'booked' ? (
                        <div key={item.booking.firestoreId || item.booking.id || idx} className="py-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-gray-900">{item.booking.time}</span>
                            <span className={`text-[10px] font-semibold ${item.booking.status === 'Pending' ? 'text-amber-600' : 'text-[#262367]'}`}>
                              {item.booking.status}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2 mt-0.5 text-[11px] text-gray-500">
                            <span className="truncate">{item.booking.student_name || item.booking.name || 'Student'}</span>
                            {item.booking.source === 'walk-in' && (
                              <span className="text-[10px] font-semibold text-gray-400 flex-shrink-0">Walk-In</span>
                            )}
                          </div>
                        </div>
                      ) : (
                        <div key={`open-${idx}`} className="py-2 flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-gray-600">{item.label}</span>
                          <span className="text-[10px] font-semibold text-emerald-700">Available</span>
                        </div>
                      )
                    ))}
                  </div>
                </div>

                {/* Quick walk-in for this room */}
                <button
                  type="button"
                  disabled={isFull}
                  onClick={() => {
                    const firstFree = freeWindows[0]
                    const startM = firstFree ? firstFree.startMin : OPERATING_START_MIN
                    const endM = firstFree ? Math.min(startM + MAX_BOOKING_MINS, firstFree.endMin) : Math.min(startM + MAX_BOOKING_MINS, OPERATING_END_MIN)
                    setWalkInError('')
                    setWalkInForm(prev => ({
                      ...prev,
                      room_id: room.id,
                      booking_date: roomOverviewDate,
                      startTime24: minutesToTime24(startM),
                      endTime24: minutesToTime24(endM),
                    }))
                    setWalkInModal(true)
                  }}
                  className="mt-3 w-full py-2 rounded-xl border border-gray-200 text-[#262367] hover:bg-[#262367] hover:text-white hover:border-[#262367] text-xs font-semibold transition disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  + Walk-In ({room.shortName})
                </button>
              </div>
            )
          })}
        </div>
      </div>

      {/* Booking stream */}
      <div className="bg-white rounded-2xl border border-gray-100 p-5">
        <div className="flex items-center justify-between mb-4 flex-wrap gap-3">
          <div>
            <h3 className="font-bold text-gray-900">Operating Queue</h3>
            <span className="text-xs text-gray-400">{queueLabel} · Ordered Collab 1 &amp; 2 → Makerspace 1 &amp; 2</span>
          </div>
          {/* Reset tool — bulk-delete all reservations on a chosen date (defaults to tomorrow) */}
          <div className="flex items-center gap-2 flex-wrap">
            <input
              type="date"
              value={clearDate}
              onChange={e => setClearDate(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-gray-200 text-xs text-gray-700 focus:outline-none focus:border-[#262367] focus:ring-1 focus:ring-[#262367]"
            />
            <button
              onClick={() => clearBookingsForDate?.(clearDate)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-50 text-red-600 border border-red-200 text-xs font-bold hover:bg-red-100 transition"
              title="Delete all reservations on the selected date"
            >
              <Trash2 className="w-3.5 h-3.5" /> Clear day
            </button>
          </div>
        </div>
        {(
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-[10px] font-bold text-gray-400 uppercase tracking-wider border-b border-gray-100">
                  {['ID', 'Student', 'Facility', 'Purpose', 'Students', 'Date', 'Time', 'Status', 'Action'].map(h => (
                    <th key={h} className="text-left pb-3 pr-4">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {sortedDayKeys.map((dateKey, gi) => {
                  const dh = fmtDayHeader(dateKey)
                  const isTodayGroup = dateKey === todayStr
                  const group = [...(dayGroups[dateKey] || [])].sort((a, b) => {
                    const rDiff = getRoomOrderIndex(a) - getRoomOrderIndex(b)
                    if (rDiff !== 0) return rDiff
                    const tA = parseTimeRangeToMinutes(a.time)?.startMin ?? 0
                    const tB = parseTimeRangeToMinutes(b.time)?.startMin ?? 0
                    return tA - tB
                  })
                  return (
                  <Fragment key={dateKey}>
                    {/* Day separator — horizontal divider + clear date label */}
                    <tr>
                      <td colSpan={9} className="pt-5 pb-3 border-t-2 border-gray-200">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className={`px-2.5 py-1 rounded-lg text-xs font-extrabold ${isTodayGroup ? 'bg-[#262367] text-white' : 'bg-gray-100 text-gray-700'}`}>
                            {dh.weekday || 'Unscheduled'}
                          </span>
                          <span className="text-xs text-gray-500 font-semibold">{dh.label}</span>
                          {isTodayGroup && (
                            <span className="px-2 py-0.5 rounded-full bg-[#F5C900] text-[#262367] text-[10px] font-extrabold uppercase tracking-wide">Today</span>
                          )}
                          <span className="text-[11px] text-gray-400 ml-auto">
                            {group.length} booking{group.length !== 1 ? 's' : ''}
                          </span>
                        </div>
                      </td>
                    </tr>
                    {group.length === 0 ? (
                      <tr><td colSpan={9} className="py-3 text-xs text-gray-300 italic">No reservations</td></tr>
                    ) : group.map(b => (
                  <tr key={b.firestoreId || b.id} className="hover:bg-gray-50/50">
                    <td className="py-3 pr-4 font-mono text-xs font-bold text-[#262367] whitespace-nowrap">
                      <div>{b.id || '—'}</div>
                      {b.source === 'walk-in' && (
                        <span className="inline-block mt-0.5 px-1.5 py-0.2 rounded bg-purple-50 text-purple-700 border border-purple-200 text-[9px] font-extrabold uppercase">
                          Walk-In
                        </span>
                      )}
                    </td>
                    <td className="py-3 pr-4 font-medium text-gray-800 whitespace-nowrap">{b.student_name || b.name || 'Student'}</td>
                    <td className="py-3 pr-4 text-gray-700 font-medium whitespace-nowrap">{b.room_name || b.facility || '—'}</td>
                    <td className="py-3 pr-4 text-gray-600 text-xs max-w-[160px] truncate" title={b.purpose || ''}>
                      {b.purpose || '—'}
                    </td>
                    <td className="py-3 pr-4 text-gray-700 text-xs font-semibold whitespace-nowrap">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-gray-100 text-gray-700">
                        <Users className="w-3 h-3 text-gray-500" /> {b.group_size || 1}
                      </span>
                    </td>
                    <td className="py-3 pr-4 text-gray-500 text-xs whitespace-nowrap">{b.date || b.booking_date || '—'}</td>
                    <td className="py-3 pr-4 text-gray-500 text-xs whitespace-nowrap">
                      <div>{b.time || '—'}</div>
                      {b.renewed && (
                        <span className="inline-block mt-0.5 px-1.5 py-0.2 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[9px] font-bold">
                          Renewed
                        </span>
                      )}
                      {b.renewal_status === 'Pending' && (
                        <div className="mt-1 px-2 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-bold">
                          Renewal Req: {b.renewal_requested_time}
                        </div>
                      )}
                    </td>
                    <td className="py-3 pr-4">
                      <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${STATUS_STYLES[b.status] || 'bg-gray-100 text-gray-600'}`}>
                        {b.status}
                      </span>
                      {b.rejection_reason && (
                        <p className="text-[10px] text-gray-400 mt-0.5 max-w-[120px] truncate" title={b.rejection_reason}>
                          {b.rejection_reason}
                        </p>
                      )}
                    </td>
                    <td className="py-3 flex flex-wrap gap-1.5 items-center">
                      {b.renewal_status === 'Pending' && (
                        <>
                          <button
                            onClick={() => handleRenewalDecision(b, true)}
                            disabled={renewalActionId === b.firestoreId}
                            className="px-2.5 py-1.5 bg-amber-500 hover:bg-amber-600 text-white rounded-lg text-[11px] font-bold transition disabled:opacity-50"
                            title="Approve 1-time renewal request"
                          >
                            Approve Renewal
                          </button>
                          <button
                            onClick={() => handleRenewalDecision(b, false)}
                            disabled={renewalActionId === b.firestoreId}
                            className="px-2.5 py-1.5 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-lg text-[11px] font-bold transition disabled:opacity-50"
                            title="Decline renewal request"
                          >
                            Decline
                          </button>
                        </>
                      )}
                      {b.status === 'Confirmed' && (
                        <>
                          <button onClick={() => updateStatus(b.firestoreId, 'Checked-In')}
                            className="px-3 py-1.5 bg-green-50 hover:bg-green-100 text-green-700 rounded-lg text-xs font-bold transition">
                            Check-In
                          </button>
                          <button onClick={() => markNoShow(b)}
                            className="px-3 py-1.5 bg-red-50 hover:bg-red-100 text-red-600 rounded-lg text-xs font-bold transition">
                            No-Show
                          </button>
                        </>
                      )}
                      {(b.status === 'Checked-In' || b.status === 'Active') && (
                        <button onClick={() => updateStatus(b.firestoreId, 'Done')}
                          className="px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 rounded-lg text-xs font-bold transition flex items-center gap-1">
                          <Check className="w-3 h-3" /> Done
                        </button>
                      )}
                      {b.status === 'Done' && (
                        <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-50 text-emerald-700 text-xs font-bold" title={b.auto_done ? 'Auto-completed when time slot ended' : 'Marked done by admin'}>
                          <Check className="w-3.5 h-3.5" /> Completed{b.auto_done ? ' · auto' : ''}
                        </span>
                      )}
                      {b.status === 'Pending' && (
                        <>
                          <button onClick={() => handleConfirm(b)} disabled={confirmingId === b.firestoreId}
                            className="px-3 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded-lg text-xs font-bold transition disabled:opacity-50 flex items-center gap-1">
                            {confirmingId === b.firestoreId
                              ? <div className="w-3 h-3 border-2 border-blue-300 border-t-blue-700 rounded-full animate-spin" />
                              : 'Confirm'}
                          </button>
                          <button onClick={() => setRejectModal({ booking: b, reason: '', submitting: false })}
                            className="px-3 py-1.5 bg-orange-50 hover:bg-orange-100 text-orange-600 rounded-lg text-xs font-bold transition">
                            Reject
                          </button>
                        </>
                      )}
                      <button onClick={() => deleteBooking(b.firestoreId)}
                        className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition ml-auto" title="Delete Booking">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                    ))}
                  </Fragment>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ── Walk-In Reservation Modal ── */}
      {walkInModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden">
            <div className="px-6 py-4 bg-[#262367] text-white flex items-center justify-between">
              <div>
                <h3 className="font-bold text-base">Manual / Walk-In Reservation</h3>
                <p className="text-[11px] text-white/60 mt-0.5">Live conflict check against online bookings · 2 hrs max</p>
              </div>
              <button
                type="button"
                onClick={() => setWalkInModal(false)}
                className="p-1.5 rounded-lg text-white/70 hover:text-white hover:bg-white/10 transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleWalkInSubmit} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-600 mb-1">Student Name <span className="text-red-500">*</span></label>
                  <input
                    type="text"
                    required
                    value={walkInForm.student_name}
                    onChange={e => setWalkInForm(p => ({ ...p, student_name: e.target.value }))}
                    placeholder="e.g. Juan Dela Cruz"
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-sm focus:outline-none focus:bg-white focus:border-[#262367]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-600 mb-1">Student ID (Optional)</label>
                  <input
                    type="text"
                    value={walkInForm.student_id}
                    onChange={e => setWalkInForm(p => ({ ...p, student_id: e.target.value }))}
                    placeholder="e.g. 2023-00188"
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-sm focus:outline-none focus:bg-white focus:border-[#262367]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-600 mb-1">Facility <span className="text-red-500">*</span></label>
                  <select
                    value={walkInForm.room_id}
                    onChange={e => setWalkInForm(p => ({ ...p, room_id: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-sm focus:outline-none focus:bg-white focus:border-[#262367]"
                  >
                    {ORDERED_ROOMS.map(r => (
                      <option key={r.id} value={r.id}>{r.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-600 mb-1">Date <span className="text-red-500">*</span></label>
                  <input
                    type="date"
                    required
                    value={walkInForm.booking_date}
                    onChange={e => setWalkInForm(p => ({ ...p, booking_date: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-sm focus:outline-none focus:bg-white focus:border-[#262367]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-600 mb-1">Start Time <span className="text-red-500">*</span></label>
                  <input
                    type="time"
                    min="08:00"
                    max="15:30"
                    required
                    value={walkInForm.startTime24}
                    onChange={e => {
                      const val = e.target.value
                      const sm = time24ToMinutes(val)
                      setWalkInForm(p => {
                        const em = time24ToMinutes(p.endTime24)
                        const nextEnd = (sm !== null && (em === null || em <= sm || em - sm > MAX_BOOKING_MINS))
                          ? minutesToTime24(Math.min(sm + MAX_BOOKING_MINS, OPERATING_END_MIN))
                          : p.endTime24
                        return { ...p, startTime24: val, endTime24: nextEnd }
                      })
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-sm font-semibold focus:outline-none focus:bg-white focus:border-[#262367]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-600 mb-1">End Time (2 hrs max) <span className="text-red-500">*</span></label>
                  <input
                    type="time"
                    min={walkInForm.startTime24 || '08:30'}
                    max="16:00"
                    required
                    value={walkInForm.endTime24}
                    onChange={e => setWalkInForm(p => ({ ...p, endTime24: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-sm font-semibold focus:outline-none focus:bg-white focus:border-[#262367]"
                  />
                </div>
              </div>

              {/* Live conflict feedback */}
              {walkInValidation.valid ? (
                <div className="px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
                  <span>Slot available: <strong>{walkInValidation.formattedTime}</strong> ({formatDurationLabel(walkInValidation.durationMins)})</span>
                </div>
              ) : (
                <div className="px-3 py-2 rounded-xl bg-red-50 border border-red-200 text-red-600 text-xs font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 flex-shrink-0" />
                  <span>{walkInValidation.error}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-gray-600 mb-1">Purpose <span className="text-red-500">*</span></label>
                  <input
                    type="text"
                    required
                    value={walkInForm.purpose}
                    onChange={e => setWalkInForm(p => ({ ...p, purpose: e.target.value }))}
                    placeholder="e.g. Group Study, Thesis Meeting"
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-sm focus:outline-none focus:bg-white focus:border-[#262367]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-600 mb-1">Students (1–8)</label>
                  <input
                    type="number"
                    min={1}
                    max={8}
                    value={walkInForm.group_size}
                    onChange={e => setWalkInForm(p => ({ ...p, group_size: Math.min(8, Math.max(1, +e.target.value || 1)) }))}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-sm focus:outline-none focus:bg-white focus:border-[#262367]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-600 mb-1">Initial Status</label>
                <div className="flex gap-2">
                  {['Checked-In', 'Confirmed'].map(st => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setWalkInForm(p => ({ ...p, status: st }))}
                      className={`flex-1 py-2 rounded-xl text-xs font-bold border transition ${
                        walkInForm.status === st
                          ? 'bg-[#262367] text-white border-[#262367]'
                          : 'bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>

              {walkInError && (
                <p className="text-xs text-red-600 font-semibold">{walkInError}</p>
              )}

              <div className="flex gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setWalkInModal(false)}
                  disabled={walkInSubmitting}
                  className="flex-1 py-2.5 rounded-xl border border-gray-200 text-xs font-bold text-gray-600 hover:bg-gray-50 transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!walkInValidation.valid || walkInSubmitting}
                  className="flex-1 py-2.5 rounded-xl bg-[#262367] hover:bg-[#35318c] text-white text-xs font-bold transition disabled:opacity-40"
                >
                  {walkInSubmitting ? 'Saving…' : 'Save Walk-In Reservation'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Rejection reason modal ── */}
      {rejectModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
            <div className="px-6 pt-6 pb-4 border-b border-gray-100">
              <h3 className="font-bold text-gray-900 text-lg">Decline Reservation</h3>
              <p className="text-xs text-gray-500 mt-1">
                <span className="font-mono font-bold text-[#262367]">{rejectModal.booking.id}</span>
                {' · '}{rejectModal.booking.student_name || rejectModal.booking.name}
                {' · '}{rejectModal.booking.room_name || rejectModal.booking.facility}
              </p>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">
                  Reason for declining <span className="text-red-500">*</span>
                </label>
                <textarea
                  value={rejectModal.reason}
                  onChange={e => setRejectModal(prev => ({ ...prev, reason: e.target.value }))}
                  placeholder="e.g. Room unavailable for maintenance, time slot already reserved, invalid request details…"
                  rows={3}
                  autoFocus
                  disabled={rejectModal.submitting}
                  className="w-full rounded-xl border border-gray-200 bg-gray-50 text-sm px-3.5 py-2.5 text-gray-900 placeholder-gray-400 focus:outline-none focus:bg-white focus:border-[#262367] focus:ring-2 focus:ring-[#262367]/15 transition resize-none"
                />
                <p className="text-[11px] text-gray-400 mt-1.5">This reason will be sent to the student's inbox and shown on their booking.</p>
              </div>
              <div className="flex gap-3">
                <button
                  onClick={() => setRejectModal(null)}
                  disabled={rejectModal.submitting}
                  className="flex-1 py-2.5 rounded-xl border border-gray-200 text-sm font-semibold text-gray-700 hover:bg-gray-50 transition disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  onClick={confirmReject}
                  disabled={!rejectModal.reason.trim() || rejectModal.submitting}
                  className="flex-1 py-2.5 rounded-xl bg-red-500 hover:bg-red-600 text-white text-sm font-bold transition disabled:opacity-40 flex items-center justify-center gap-2"
                >
                  {rejectModal.submitting
                    ? <><div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" /> Processing…</>
                    : 'Decline & Notify Student'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// ─────────────────────────────────────────────────────────────
// APPROVALS
// ─────────────────────────────────────────────────────────────



function Approvals({ setAlertConfig }) {
  const [pending, setPending] = useState([])

  useEffect(() => {
    const q = query(collection(db, 'users'), where('status', '==', 'pending'), where('role', '==', 'student'))
    const unsub = onSnapshot(q, snap => {
      setPending(snap.docs.map(d => ({ uid: d.id, ...d.data() })))
    }, err => console.warn('Approvals error:', err.message))
    return unsub
  }, [])

  async function handleApprove(user) {
    try {
      await updateDoc(doc(db, 'users', user.uid), { status: 'ACTIVE' })
      // Sync department to csv_data registry so admin views stay consistent (non-blocking)
      try {
        if (user.department && user.student_id) {
          const csvSnap = await getDocs(query(
            collection(db, 'csv_data'),
            where('student_id', '==', user.student_id),
            limit(1)
          ))
          if (!csvSnap.empty) {
            await updateDoc(doc(db, 'csv_data', csvSnap.docs[0].id), {
              department: user.department,
              name: user.name || csvSnap.docs[0].data().name || '',
              email: user.email || csvSnap.docs[0].data().email || '',
            })
          }
        }
      } catch (csvErr) {
        console.warn('csv_data sync warning:', csvErr)
      }
    } catch (err) {
      console.error('Approve user error:', err)
      setAlertConfig({ type: 'alert', variant: 'danger', title: 'Approval failed', message: err?.message || 'Unable to approve this student. Please try again.' })
    }
  }

  function handleReject(uid) {
    setAlertConfig({
      type: 'confirm',
      variant: 'danger',
      destructive: true,
      title: 'Reject this registration?',
      message: 'The student will not be able to log in. This can be undone later by changing their status.',
      confirmLabel: 'Reject',
      onConfirm: async () => {
        try {
          await updateDoc(doc(db, 'users', uid), { status: 'rejected' })
        } catch (err) {
          console.error(err)
          setAlertConfig({ type: 'alert', variant: 'danger', title: 'Rejection failed', message: 'Unable to reject this student. Please try again.' })
        }
      }
    })
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-2xl font-bold text-gray-900">Pending Approvals</h2>
        {pending.length > 0 && (
          <span className="px-3 py-1 bg-[#FEF9C3] text-[#262367] rounded-full text-sm font-bold border border-[#F5C900]">
            {pending.length} awaiting approval
          </span>
        )}
      </div>

      <div className="bg-white rounded-2xl border border-gray-100 overflow-hidden">
        {pending.length === 0 ? (
          <p className="text-center py-16 text-gray-400 text-sm">No pending approvals. All caught up!</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-100">
              <tr>
                {['Student ID', 'Full Name', 'Email', 'Submitted', 'Actions'].map(h => (
                  <th key={h} className="text-left px-5 py-3.5 text-xs font-bold text-gray-500 uppercase tracking-wider">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {pending.map(u => (
                <tr key={u.uid} className="hover:bg-gray-50/50">
                  <td className="px-5 py-4 font-mono text-xs font-bold text-[#262367]">{u.student_id}</td>
                  <td className="px-5 py-4 font-medium text-gray-900">{u.name}</td>
                  <td className="px-5 py-4 text-gray-500 text-xs">{u.email}</td>
                  <td className="px-5 py-4 text-gray-400 text-xs">
                    {u.created_at ? new Date(u.created_at.seconds * 1000).toLocaleDateString() : '—'}
                  </td>
                  <td className="px-5 py-4">
                    <div className="flex items-center gap-2">
                      <button onClick={() => handleApprove(u)}
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-green-50 hover:bg-green-100 text-green-700 rounded-lg text-xs font-bold transition">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                      </button>
                      <button onClick={() => handleReject(u.uid)}
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-red-50 hover:bg-red-100 text-red-600 rounded-lg text-xs font-bold transition">
                        <AlertCircle className="w-3.5 h-3.5" /> Reject
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}

// ─────────────────────────────────────────────────────────────
// STRIKE APPEALS
// ─────────────────────────────────────────────────────────────

function StrikeAppeals({ setAlertConfig }) {
  const [appeals, setAppeals] = useState([])
  const [loading, setLoading] = useState(true)

  const [processing, setProcessing] = useState(null)

  useEffect(() => {
    // Filter by status only (no orderBy) so no composite index is required;
    // sort newest-first on the client.
    const q = query(collection(db, 'appeals'), where('status', '==', 'pending'))
    const unsub = onSnapshot(q, snap => {
      const rows = snap.docs.map(d => ({ docId: d.id, ...d.data() }))
      rows.sort((a, b) => (b.created_at?.seconds || 0) - (a.created_at?.seconds || 0))
      setAppeals(rows)
      setLoading(false)
    }, err => {
      console.warn('Appeals error:', err.message)
      setLoading(false)
    })
    return unsub
  }, [])

  async function handleAction(appeal, action) {
    const title = action === 'approved' ? 'Accept Appeal' : 'Reject Appeal'
    const message = action === 'approved'
      ? `Accept ${appeal.student_name}'s appeal? This will reset their strike count to 0 and reactivate their account.`
      : `Reject ${appeal.student_name}'s appeal? Their strikes will remain unchanged.`

    setAlertConfig({
      type: 'confirm',
      title,
      message,
      onConfirm: async () => {
        setProcessing(appeal.docId)
        try {
          if (action === 'approved') {
            const userSnap = await getDocs(query(collection(db, 'users'), where('student_id', '==', appeal.student_id)))
            if (!userSnap.empty) {
              const userRef = doc(db, 'users', userSnap.docs[0].id)
              await updateDoc(userRef, { strike_count: 0, status: 'ACTIVE' })
            }
            await addDoc(collection(db, 'admin_messages'), {
              subject: 'Strike Appeal Accepted',
              message: `Hi ${appeal.student_name},\n\nYour appeal has been accepted. Your strike count has been reset to 0 and your account is now fully active.\n\n— LCspace Administration`,
              recipient_id: appeal.student_id,
              recipient_uid: appeal.user_id,
              type: 'alert',
              sender_uid: 'system',
              created_at: serverTimestamp(),
              is_active: true
            })
          } else {
            await addDoc(collection(db, 'admin_messages'), {
              subject: 'Strike Appeal Declined',
              message: `Hi ${appeal.student_name},\n\nAfter careful review, your strike appeal has been declined. Your strikes remain on your account.\n\n— LCspace Administration`,
              recipient_id: appeal.student_id,
              recipient_uid: appeal.user_id,
              type: 'alert',
              sender_uid: 'system',
              created_at: serverTimestamp(),
              is_active: true
            })
          }

          await updateDoc(doc(db, 'appeals', appeal.docId), {
            status: action,
            resolved_at: serverTimestamp()
          })

        } catch (err) {
          console.error(err)
          setAlertConfig({ type: 'alert', title: 'Action failed', message: 'Something went wrong. Please try again.' })
        } finally {
          setProcessing(null)
        }
      }
    })
  }

  const fmtDate = (ts) => ts
    ? new Date(ts.seconds * 1000).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
    : '—'
  const fmtTime = (ts) => ts
    ? new Date(ts.seconds * 1000).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
    : ''

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-2xl font-bold text-gray-900">Strike Appeals</h2>
        {appeals.length > 0 && (
          <span className="px-3 py-1 bg-[#FEF9C3] text-[#262367] rounded-full text-sm font-bold border border-[#F5C900]">
            {appeals.length} pending {appeals.length === 1 ? 'appeal' : 'appeals'}
          </span>
        )}
      </div>

      <div className="bg-white rounded-2xl border border-gray-100 overflow-hidden">
        {loading ? (
          <p className="text-center py-16 text-gray-400 text-sm">Loading appeals…</p>
        ) : appeals.length === 0 ? (
          <p className="text-center py-16 text-gray-400 text-sm">No pending appeals. All caught up!</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 border-b border-gray-100">
                <tr>
                  {['Student ID', 'Full Name', 'Strikes', 'Appeal Reason', 'Submitted', 'Actions'].map(h => (
                    <th key={h} className="text-left px-5 py-3.5 text-xs font-bold text-gray-500 uppercase tracking-wider whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {appeals.map(a => {
                  const busy = processing === a.docId
                  const strikes = a.strike_count || 0
                  return (
                    <tr key={a.docId} className="hover:bg-gray-50/50 align-top">
                      <td className="px-5 py-4 font-mono text-xs font-bold text-[#262367] whitespace-nowrap">{a.student_id || '—'}</td>
                      <td className="px-5 py-4 whitespace-nowrap">
                        <p className="font-medium text-gray-900">{a.student_name || 'Unknown Student'}</p>
                        {a.student_email && <p className="text-[11px] text-gray-400">{a.student_email}</p>}
                      </td>
                      <td className="px-5 py-4 whitespace-nowrap">
                        <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-red-50 text-red-600 border border-red-100 text-xs font-bold">
                          {strikes} / 3
                        </span>
                      </td>
                      <td className="px-5 py-4 text-gray-600 max-w-xs">
                        <p className="line-clamp-2 italic" title={a.reason}>"{a.reason}"</p>
                      </td>
                      <td className="px-5 py-4 text-gray-400 text-xs whitespace-nowrap">
                        {fmtDate(a.created_at)}{fmtTime(a.created_at) ? <span className="block text-gray-300">{fmtTime(a.created_at)}</span> : ''}
                      </td>
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-2">
                          <button onClick={() => handleAction(a, 'approved')} disabled={busy}
                            className="flex items-center gap-1.5 px-3 py-1.5 bg-green-50 hover:bg-green-100 text-green-700 rounded-lg text-xs font-bold transition disabled:opacity-50 whitespace-nowrap">
                            {busy ? <RotateCcw className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />} Approve & Reset
                          </button>
                          <button onClick={() => handleAction(a, 'rejected')} disabled={busy}
                            className="flex items-center gap-1.5 px-3 py-1.5 bg-red-50 hover:bg-red-100 text-red-600 rounded-lg text-xs font-bold transition disabled:opacity-50 whitespace-nowrap">
                            <AlertCircle className="w-3.5 h-3.5" /> Reject
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}

// ─────────────────────────────────────────────────────────────
// BOOKING HISTORY  — grouped by month
// ─────────────────────────────────────────────────────────────

function BookingHistory({ bookings }) {
  const [tab, setTab] = useState('all')
  const [search, setSearch] = useState('')
  // Which month-folder keys are expanded (YYYY-MM)
  const currentMonthKey = (() => { const n = new Date(); return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}` })()
  const [expandedMonths, setExpandedMonths] = useState(new Set([currentMonthKey]))
  const [exportScope, setExportScope] = useState('monthly') // 'monthly' | 'annual' | 'all'
  const [exportMonth, setExportMonth] = useState(currentMonthKey)
  const [exportYear, setExportYear] = useState(String(new Date().getFullYear()))

  const categorize = (b) => {
    if (b.status === 'Done') return 'done'
    if (b.status === 'No-Show') return 'noshow'
    if (b.status === 'Cancelled') return b.rejection_reason ? 'rejected' : 'cancelled'
    return null
  }

  const whenMs = (b) => {
    const ts = b.done_at || b.resolved_at || b.rejected_at || b.cancelled_at || b.created_at
    if (!ts) return 0
    return ts.seconds ? ts.seconds * 1000 : new Date(ts).getTime() || 0
  }
  const fmtWhen = (b) => {
    const ms = whenMs(b)
    return ms ? new Date(ms).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '—'
  }

  const history = bookings
    .map(b => ({ ...b, _cat: categorize(b) }))
    .filter(b => b._cat)
    .sort((a, b) => whenMs(b) - whenMs(a))

  // Group history into month buckets
  const monthMap = {}
  history.forEach(b => {
    const ms = whenMs(b)
    const d = ms ? new Date(ms) : null
    const key = d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` : 'Unknown'
    if (!monthMap[key]) monthMap[key] = []
    monthMap[key].push(b)
  })
  const sortedMonthKeys = Object.keys(monthMap).sort((a, b) => b.localeCompare(a)) // newest first

  const fmtMonthLabel = (key) => {
    if (key === 'Unknown') return 'Unknown Date'
    const [y, m] = key.split('-')
    return new Date(Number(y), Number(m) - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
  }

  const TABS = [['all', 'All'], ['done', 'Completed'], ['cancelled', 'Cancelled'], ['rejected', 'Rejected'], ['noshow', 'No-Show']]

  const badgeFor = (cat) => {
    const map = {
      done:      ['Completed', 'bg-emerald-50 text-emerald-700 border-emerald-200'],
      cancelled: ['Cancelled', 'bg-gray-100 text-gray-600 border-gray-200'],
      rejected:  ['Rejected', 'bg-orange-50 text-orange-700 border-orange-200'],
      noshow:    ['No-Show', 'bg-red-50 text-red-600 border-red-200'],
    }
    const [label, cls] = map[cat] || ['—', 'bg-gray-100 text-gray-600 border-gray-200']
    return <span className={`inline-block px-2.5 py-1 rounded-full text-xs font-bold border ${cls}`}>{label}</span>
  }

  const catColor = { done: 'text-emerald-600', cancelled: 'text-gray-500', rejected: 'text-orange-600', noshow: 'text-red-500' }

  function toggleMonth(key) {
    setExpandedMonths(prev => {
      const next = new Set(prev)
      next.has(key) ? next.delete(key) : next.add(key)
      return next
    })
  }

  const q = search.trim().toLowerCase()

  // Global counts (for tab badges — across all months)
  const globalCounts = {
    all: history.length,
    done: history.filter(b => b._cat === 'done').length,
    cancelled: history.filter(b => b._cat === 'cancelled').length,
    rejected: history.filter(b => b._cat === 'rejected').length,
    noshow: history.filter(b => b._cat === 'noshow').length,
  }

  const availableYears = Array.from(new Set([
    String(new Date().getFullYear()),
    ...sortedMonthKeys.filter(k => /^\d{4}-/.test(k)).map(k => k.slice(0, 4)),
  ])).sort((a, b) => b.localeCompare(a))

  function getExportHistoryRows() {
    return history.filter(b => {
      if (tab !== 'all' && b._cat !== tab) return false
      const ms = whenMs(b)
      const d = ms ? new Date(ms) : null
      const mk = d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` : ''
      if (exportScope === 'monthly') return mk === exportMonth
      if (exportScope === 'annual') return mk.startsWith(exportYear + '-')
      return true
    })
  }

  function handleExportHistoryCSV() {
    const rows = getExportHistoryRows()
    const scopeTag = exportScope === 'monthly' ? exportMonth : exportScope === 'annual' ? exportYear : 'all'
    downloadCSVFile(
      `LCspace_History_${scopeTag}.csv`,
      ['Booking ID', 'Student Name', 'Student ID', 'Facility', 'Purpose', 'Students', 'Source', 'Date', 'Time', 'Renewed', 'Status', 'Recorded At'],
      rows.map(b => [
        b.id || '',
        b.student_name || b.name || '',
        b.student_id || '',
        b.room_name || b.facility || '',
        b.purpose || '',
        b.group_size || 1,
        b.source === 'walk-in' ? 'Walk-In' : 'Online',
        b.date || b.booking_date || '',
        b.time || '',
        b.renewed ? 'Yes' : 'No',
        b.status || '',
        fmtWhen(b),
      ])
    )
  }

  function handlePrintHistoryReport() {
    const rows = getExportHistoryRows()
    const scopeLabel = exportScope === 'monthly'
      ? `Monthly Report — ${fmtMonthLabel(exportMonth)}`
      : exportScope === 'annual'
        ? `Annual Report — ${exportYear}`
        : 'All-Time History Report'
    const doneC = rows.filter(b => b._cat === 'done').length
    const cancelC = rows.filter(b => b._cat === 'cancelled').length
    const rejC = rows.filter(b => b._cat === 'rejected').length
    const nsC = rows.filter(b => b._cat === 'noshow').length
    const tableRows = rows.map(b => `<tr>
      <td>${b.id || '—'}</td>
      <td>${b.student_name || b.name || '—'}</td>
      <td>${b.room_name || b.facility || '—'}</td>
      <td>${b.purpose || '—'}</td>
      <td>${b.group_size || 1}</td>
      <td>${b.source === 'walk-in' ? 'Walk-In' : 'Online'}</td>
      <td>${b.date || b.booking_date || '—'}</td>
      <td>${b.time || '—'}</td>
      <td>${b.status || '—'}</td>
    </tr>`).join('')
    openPrintableReport(
      'LCspace Booking History Report',
      scopeLabel,
      `<div class="grid">
        <div class="card"><div class="lbl">Total Records</div><div class="val">${rows.length}</div></div>
        <div class="card"><div class="lbl">Completed</div><div class="val">${doneC}</div></div>
        <div class="card"><div class="lbl">Cancelled / Rejected</div><div class="val">${cancelC + rejC}</div></div>
        <div class="card"><div class="lbl">No-Show</div><div class="val">${nsC}</div></div>
      </div>
      <h2>Reservation Records (${rows.length})</h2>
      <table>
        <thead><tr><th>ID</th><th>Student</th><th>Facility</th><th>Purpose</th><th>Pax</th><th>Source</th><th>Date</th><th>Time</th><th>Status</th></tr></thead>
        <tbody>${tableRows || '<tr><td colspan="9" style="text-align:center;color:#9ca3af;padding:20px;">No records in this period.</td></tr>'}</tbody>
      </table>`
    )
  }

  return (
    <div>
      {/* Header */}
      <div className="flex items-start justify-between mb-6 flex-wrap gap-3">
        <div>
          <h2 className="text-2xl font-bold text-gray-900">Booking History</h2>
          <p className="text-sm text-gray-500 mt-0.5">Completed, cancelled, rejected, and no-show reservations — organized by month</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
            <input value={search} onChange={e => setSearch(e.target.value)}
              placeholder="Search student, ID, room…"
              className="pl-9 pr-3 py-2 rounded-xl border border-gray-200 text-sm w-52 focus:outline-none focus:border-[#262367] focus:ring-1 focus:ring-[#262367]" />
          </div>
          {/* Export controls (Monthly / Annual / All) */}
          <div className="flex items-center gap-1.5 bg-white border border-gray-200 rounded-xl px-2 py-1.5">
            <select
              value={exportScope}
              onChange={e => setExportScope(e.target.value)}
              className="text-xs font-semibold text-gray-700 bg-transparent focus:outline-none pr-1"
            >
              <option value="monthly">Monthly</option>
              <option value="annual">Annual</option>
              <option value="all">All Time</option>
            </select>
            {exportScope === 'monthly' && (
              <input
                type="month"
                value={exportMonth}
                onChange={e => setExportMonth(e.target.value)}
                className="text-xs font-semibold text-[#262367] bg-gray-50 border border-gray-200 rounded-lg px-2 py-1 focus:outline-none"
              />
            )}
            {exportScope === 'annual' && (
              <select
                value={exportYear}
                onChange={e => setExportYear(e.target.value)}
                className="text-xs font-semibold text-[#262367] bg-gray-50 border border-gray-200 rounded-lg px-2 py-1 focus:outline-none"
              >
                {availableYears.map(y => <option key={y} value={y}>{y}</option>)}
              </select>
            )}
            <button
              type="button"
              onClick={handleExportHistoryCSV}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#262367] hover:bg-[#35318c] text-white text-xs font-bold transition"
              title="Export filtered report as CSV"
            >
              <Download size={12} /> CSV
            </button>
            <button
              type="button"
              onClick={handlePrintHistoryReport}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-bold transition"
              title="Print or Save as PDF"
            >
              <Printer size={12} /> PDF
            </button>
          </div>
        </div>
      </div>

      {/* Outcome filter tabs */}
      <div className="flex gap-1 bg-gray-100 rounded-lg p-1 mb-5 w-fit flex-wrap">
        {TABS.map(([key, label]) => (
          <button key={key} onClick={() => setTab(key)}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all ${tab === key ? 'bg-white text-[#262367] shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}>
            {label} <span className="text-gray-400">({globalCounts[key]})</span>
          </button>
        ))}
      </div>

      {history.length === 0 ? (
        <div className="bg-white rounded-2xl border border-gray-100 py-20 text-center">
          <Archive className="w-12 h-12 text-gray-200 mx-auto mb-3" />
          <p className="text-sm font-medium text-gray-400">No history yet</p>
          <p className="text-xs text-gray-300 mt-1">Completed, cancelled, and no-show bookings appear here</p>
        </div>
      ) : (
        <div className="space-y-3">
          {sortedMonthKeys.map(monthKey => {
            const monthBookings = monthMap[monthKey]
            const isExpanded = expandedMonths.has(monthKey)
            const isCurrent = monthKey === currentMonthKey

            // Filter within this month
            const filtered = monthBookings.filter(b => {
              if (tab !== 'all' && b._cat !== tab) return false
              if (!q) return true
              return (
                (b.student_name || b.name || '').toLowerCase().includes(q) ||
                (b.student_id || '').toLowerCase().includes(q) ||
                (b.id || '').toLowerCase().includes(q) ||
                (b.room_name || b.facility || '').toLowerCase().includes(q)
              )
            })

            const monthCounts = {
              done: monthBookings.filter(b => b._cat === 'done').length,
              cancelled: monthBookings.filter(b => b._cat === 'cancelled').length,
              rejected: monthBookings.filter(b => b._cat === 'rejected').length,
              noshow: monthBookings.filter(b => b._cat === 'noshow').length,
            }

            return (
              <div key={monthKey} className="bg-white rounded-2xl border border-gray-100 overflow-hidden">
                {/* Month folder header */}
                <button onClick={() => toggleMonth(monthKey)}
                  className="w-full flex items-center gap-3 px-5 py-4 hover:bg-gray-50/70 transition-colors text-left">
                  <div className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 ${isCurrent ? 'bg-[#262367]' : 'bg-gray-100'}`}>
                    <Folder className={`w-4 h-4 ${isCurrent ? 'text-[#F5C900]' : 'text-gray-500'}`} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={`text-sm font-bold ${isCurrent ? 'text-[#262367]' : 'text-gray-800'}`}>
                        {fmtMonthLabel(monthKey)}
                      </span>
                      {isCurrent && (
                        <span className="px-2 py-0.5 rounded-full bg-[#F5C900] text-[#262367] text-[10px] font-extrabold uppercase tracking-wide">Current</span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 mt-1 flex-wrap">
                      <span className="text-xs text-gray-400">{monthBookings.length} records</span>
                      {monthCounts.done > 0 && <span className="text-[10px] font-semibold text-emerald-600 bg-emerald-50 px-1.5 py-0.5 rounded">{monthCounts.done} done</span>}
                      {monthCounts.cancelled > 0 && <span className="text-[10px] font-semibold text-gray-500 bg-gray-100 px-1.5 py-0.5 rounded">{monthCounts.cancelled} cancelled</span>}
                      {monthCounts.rejected > 0 && <span className="text-[10px] font-semibold text-orange-600 bg-orange-50 px-1.5 py-0.5 rounded">{monthCounts.rejected} rejected</span>}
                      {monthCounts.noshow > 0 && <span className="text-[10px] font-semibold text-red-500 bg-red-50 px-1.5 py-0.5 rounded">{monthCounts.noshow} no-show</span>}
                    </div>
                  </div>
                  <ChevronRight className={`w-4 h-4 text-gray-400 transition-transform flex-shrink-0 ${isExpanded ? 'rotate-90' : ''}`} />
                </button>

                {/* Month records table */}
                {isExpanded && (
                  <div className="border-t border-gray-100">
                    {filtered.length === 0 ? (
                      <p className="text-center py-10 text-gray-400 text-sm">
                        {q || tab !== 'all' ? 'No records match the current filter.' : 'No records in this month.'}
                      </p>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                          <thead className="bg-gray-50/80 border-b border-gray-100">
                            <tr>
                              {['Booking ID', 'Student', 'Facility', 'Date', 'Time', 'Outcome', 'Resolved'].map(h => (
                                <th key={h} className="text-left px-5 py-3 text-xs font-bold text-gray-500 uppercase tracking-wider whitespace-nowrap">{h}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-gray-50">
                            {filtered.map(b => (
                              <tr key={b.firestoreId || b.id} className="hover:bg-gray-50/50 align-top">
                                <td className="px-5 py-4 font-mono text-xs font-bold text-[#262367] whitespace-nowrap">{b.id || '—'}</td>
                                <td className="px-5 py-4 whitespace-nowrap">
                                  <p className="font-medium text-gray-900">{b.student_name || b.name || '—'}</p>
                                  {b.student_id && <p className="text-[11px] text-gray-400 font-mono">{b.student_id}</p>}
                                </td>
                                <td className="px-5 py-4 text-gray-600 whitespace-nowrap">{b.room_name || b.facility || '—'}</td>
                                <td className="px-5 py-4 text-gray-500 text-xs whitespace-nowrap">{b.date || b.booking_date || '—'}</td>
                                <td className="px-5 py-4 text-gray-500 text-xs whitespace-nowrap">{b.time || '—'}</td>
                                <td className="px-5 py-4">
                                  {badgeFor(b._cat)}
                                  {b._cat === 'rejected' && b.rejection_reason && (
                                    <p className="text-[10px] text-gray-400 mt-1 max-w-[200px] italic truncate" title={b.rejection_reason}>"{b.rejection_reason}"</p>
                                  )}
                                </td>
                                <td className="px-5 py-4 text-gray-400 text-xs whitespace-nowrap">{fmtWhen(b)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}


// ─────────────────────────────────────────────────────────────
// REGISTRY
// ─────────────────────────────────────────────────────────────

const PROGRAMS = [
  'BSIT',
  'BSCS',
  'BSIS',
  'BSCE',
  'BSEE',
  'BSME',
  'BSBA',
  'BSA',
  'BSHM',
  'BSTM',
  'BSN',
  'BS Pharmacy',
  'BSCRIM',
  'BSED',
  'BEED',
  'AB Psychology',
  'Juris Doctor',
  'SHS',
]

const DEPARTMENTS = [
  'College of Computer Studies',
  'College of Engineering',
  'College of Business Administration',
  'College of Arts and Sciences',
  'College of Education',
  'College of Health and Sciences',
  'College of Criminal Justice',
  'College of Hospitality Management',
  'Senior High School',
]

function Registry({ setAlertConfig }) {

  const [tab, setTab] = useState('list')
  const [selectedProgram, setSelectedProgram] = useState('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [shownPasswords, setShownPasswords] = useState(new Set())
  const [passwordModal, setPasswordModal] = useState(null)
  const [manualPassword, setManualPassword] = useState('')
  const [savingPassword, setSavingPassword] = useState(false)
  const [showManualPass, setShowManualPass] = useState(false)
  const [programModal, setProgramModal] = useState(null)
  const [programValue, setProgramValue] = useState('')
  const [savingProgram, setSavingProgram] = useState(false)
  // student_credentials: { [uid]: string } — stored separately from user docs
  const [credentialsMap, setCredentialsMap] = useState({})

  useEffect(() => {
    const unsub = onSnapshot(collection(db, 'student_credentials'), snap => {
      const map = {}
      snap.forEach(d => { map[d.id] = d.data().password || '' })
      setCredentialsMap(map)
    }, () => { })
    return unsub
  }, [])

  function togglePassword(studentId) {
    setShownPasswords(prev => {
      const next = new Set(prev)
      next.has(studentId) ? next.delete(studentId) : next.add(studentId)
      return next
    })
  }

  async function handleSetPassword() {
    if (!manualPassword.trim() || !passwordModal) return
    setSavingPassword(true)
    try {
      const userDoc = registeredDocs.find(u => u.student_id === passwordModal.student_id)
      if (userDoc) {
        // Store in student_credentials collection — NOT in the user doc
        await setDoc(doc(db, 'student_credentials', userDoc.uid), { password: manualPassword.trim() })
      }
      // Also update in csv_data if present
      const csvRow = csvData.find(c => c.student_id === passwordModal.student_id)
      if (csvRow) {
        await updateDoc(doc(db, 'csv_data', csvRow.firestoreId), {
          student_password: manualPassword.trim(),
          password: manualPassword.trim()
        })
      }
      setPasswordModal(null)
      setManualPassword('')
      setShowManualPass(false)
    } catch (err) {
      console.error(err)
      setAlertConfig({ type: 'alert', title: 'Error', message: 'Failed to save password. Please try again.' })
    } finally {
      setSavingPassword(false)
    }
  }

  async function handleSendPassword(student) {
    const recipientDoc = registeredDocs.find(u => u.student_id === student.student_id)
    const password = recipientDoc
      ? (credentialsMap[recipientDoc.uid] || recipientDoc.student_password || null)
      : null
    if (!password) {
      setAlertConfig({ type: 'alert', title: 'No Password on File', message: 'No password is recorded for this student. Use "Set" to add one first.' })
      return
    }
    try {
      await addDoc(collection(db, 'admin_messages'), {
        subject: 'Your Account Password',
        message: `Hello ${student.name},\n\nYour registered account password is:\n\n${password}\n\nPlease keep this confidential and consider changing your password after logging in.\n\n— LCspace Administration`,
        recipient_id: student.student_id,
        recipient_uid: recipientDoc?.uid || null,
        type: 'password_reset',
        created_at: serverTimestamp()
      })
      setAlertConfig({ type: 'alert', title: 'Password Sent', message: `Password has been sent to ${student.name}'s inbox.` })
    } catch (err) {
      console.error(err)
      setAlertConfig({ type: 'alert', title: 'Error', message: 'Failed to send password.' })
    }
  }
  async function handleSaveProgram() {
    if (!programModal) return
    setSavingProgram(true)
    const cleanProgram = programValue.trim()
    try {
      const userDoc = registeredDocs.find(u => u.student_id === programModal.student_id)
      if (userDoc) {
        await updateDoc(doc(db, 'users', userDoc.uid), { program: cleanProgram })
      }
      const csvRow = csvData.find(c => c.student_id === programModal.student_id)
      if (csvRow) {
        await updateDoc(doc(db, 'csv_data', csvRow.firestoreId), { program: cleanProgram })
      }
      setProgramModal(null)
      setProgramValue('')
    } catch (err) {
      console.error(err)
      setAlertConfig({ type: 'alert', title: 'Error', message: 'Failed to save program. Please try again.' })
    } finally {
      setSavingProgram(false)
    }
  }

  const [csvData, setCsvData] = useState([])
  const [registeredIds, setRegisteredIds] = useState(new Set())
  const [registeredDocs, setRegisteredDocs] = useState([])
  const [uploading, setUploading] = useState(false)
  const [uploadResult, setUploadResult] = useState(null)
  const [newStudent, setNewStudent] = useState({ student_id: '', name: '', email: '', department: '', password: '' })
  const [showAddPass, setShowAddPass] = useState(false)
  const [adding, setAdding] = useState(false)
  const [msg, setMsg] = useState('')

  useEffect(() => {
    const unsubCsv = onSnapshot(collection(db, 'csv_data'), snap => {
      setCsvData(snap.docs.map(d => ({ firestoreId: d.id, ...d.data() })))
    })
    const q = query(collection(db, 'users'), where('role', '==', 'student'))
    const unsubUsers = onSnapshot(q, snap => {
      // Rejected/declined accounts are hidden from the registry entirely.
      const docs = snap.docs
        .map(d => ({ uid: d.id, ...d.data() }))
        .filter(u => u.status !== 'rejected')
      setRegisteredIds(new Set(docs.map(d => d.student_id)))
      setRegisteredDocs(docs)
    })
    return () => { unsubCsv(); unsubUsers() }
  }, [])

  // RFC 4180-compliant CSV parser — handles quoted commas, CRLF, escaped double-quotes
  function parseCSV(text) {
    const rows = []
    let row = [], cell = '', inQuotes = false
    const push = () => { row.push(cell); cell = '' }
    for (let i = 0; i < text.length; i++) {
      const ch = text[i], next = text[i + 1]
      if (inQuotes) {
        if (ch === '"' && next === '"') { cell += '"'; i++ }
        else if (ch === '"') inQuotes = false
        else cell += ch
      } else {
        if (ch === '"') { inQuotes = true }
        else if (ch === ',') { push() }
        else if (ch === '\r' && next === '\n') { push(); rows.push(row); row = []; i++ }
        else if (ch === '\n' || ch === '\r') { push(); rows.push(row); row = [] }
        else cell += ch
      }
    }
    push(); if (row.length > 0 && row.some(c => c !== '')) rows.push(row)
    return rows
  }

  async function handleCSVUpload(e) {
    const file = e.target.files[0]
    if (!file) return
    setUploading(true)
    setUploadResult(null)
    try {
      const text = await file.text()
      const allRows = parseCSV(text)
      if (allRows.length < 2) { setUploadResult({ error: 'File has no data rows.' }); setUploading(false); return }

      const rawHeaders = allRows[0].map(h => h.trim().toLowerCase().replace(/[\s-]/g, '_'))
      const dataRows = allRows.slice(1).filter(r => r.some(c => c.trim()))

      // Detect column indices
      const col = (aliases) => aliases.map(a => rawHeaders.indexOf(a)).find(i => i >= 0) ?? -1
      const idxId   = col(['student_id','id','studentid','student id'])
      const idxName = col(['name','full_name','fullname','student_name'])
      const idxEmail= col(['email','email_address'])
      const idxProg = col(['program','course','degree','strand','program_code'])
      const idxDept = col(['department','college','dept'])

      if (idxId === -1) { setUploadResult({ error: 'CSV is missing a student_id column.' }); setUploading(false); return }

      // Parse rows into objects
      const parsedRows = dataRows.map(r => ({
        student_id: (r[idxId] || '').trim(),
        name:       idxName  >= 0 ? (r[idxName]  || '').trim() : '',
        email:      idxEmail >= 0 ? (r[idxEmail] || '').trim() : '',
        program:    idxProg  >= 0 ? (r[idxProg]  || '').trim() : '',
        department: idxDept  >= 0 ? (r[idxDept]  || '').trim() : '',
      }))

      let added = 0, updated = 0, skipped = 0, invalid = 0
      const existingIds = new Set(csvData.map(c => c.student_id))

      // Write in batches of up to 499
      const { writeBatch } = await import('firebase/firestore')
      let batch = writeBatch(db)
      let batchCount = 0
      const flushBatch = async () => { if (batchCount > 0) { await batch.commit(); batch = writeBatch(db); batchCount = 0 } }

      for (const row of parsedRows) {
        if (!row.student_id) { invalid++; continue }
        if (existingIds.has(row.student_id)) {
          // Update name/program/dept/email if changed
          const existing = csvData.find(c => c.student_id === row.student_id)
          const changed = (row.name && row.name !== existing.name) || (row.program && row.program !== existing.program) || (row.department && row.department !== existing.department) || (row.email && row.email !== existing.email)
          if (changed) {
            const ref = doc(db, 'csv_data', existing.firestoreId)
            const patch = {}
            if (row.name && row.name !== existing.name) patch.name = row.name
            if (row.program && row.program !== existing.program) patch.program = row.program
            if (row.department && row.department !== existing.department) patch.department = row.department
            if (row.email && row.email !== existing.email) patch.email = row.email
            batch.update(ref, patch)
            batchCount++; updated++
          } else { skipped++ }
        } else {
          const ref = doc(collection(db, 'csv_data'))
          batch.set(ref, { student_id: row.student_id, name: row.name, email: row.email, program: row.program, department: row.department })
          existingIds.add(row.student_id)
          batchCount++; added++
        }
        if (batchCount >= 499) await flushBatch()
      }
      await flushBatch()
      setUploadResult({ added, updated, skipped, invalid, total: parsedRows.length })
    } catch (err) {
      console.error('CSV import error:', err)
      setUploadResult({ error: err.message || 'Import failed. Check file format.' })
    }
    setUploading(false)
    e.target.value = ''
  }

  async function handleAddStudent(e) {
    e.preventDefault()
    setMsg('')
    const cleanId = (newStudent.student_id || '').trim()
    if (!cleanId) { setMsg('Student ID is required.'); return }
    const exists = csvData.find(c => c.student_id === cleanId) || registeredDocs.find(u => u.student_id === cleanId)
    if (exists) { setMsg('Student ID already in registry or student accounts.'); return }
    setAdding(true)
    try {
      const email = (newStudent.email || '').trim() || `${cleanId.toLowerCase().replace(/[^a-z0-9]/g, '')}@uspf.edu.ph`
      const password = (newStudent.password || '').trim()

      let createdUid = null
      if (password && email) {
        try {
          const tempApp = initializeApp(firebaseConfig, 'tempProvision-' + Date.now())
          const tempAuth = getAuth(tempApp)
          const cred = await createUserWithEmailAndPassword(tempAuth, email, password)
          createdUid = cred.user.uid
          await signOut(tempAuth)
          deleteApp(tempApp).catch(() => {})
        } catch (authErr) {
          console.warn('Auth account creation note:', authErr.message)
        }
      }

      if (createdUid) {
        await setDoc(doc(db, 'users', createdUid), {
          student_id: cleanId,
          name: (newStudent.name || '').trim() || 'Student',
          email,
          program: (newStudent.program || '').trim(),
          department: newStudent.department || '',
          role: 'student',
          status: 'ACTIVE',
          strike_count: 0,
          created_at: serverTimestamp(),
        })
        await setDoc(doc(db, 'student_credentials', createdUid), {
          password: password,
          updated_at: serverTimestamp(),
        })
      }

      await addDoc(collection(db, 'csv_data'), {
        student_id: cleanId,
        name: (newStudent.name || '').trim(),
        email: (newStudent.email || '').trim(),
        program: (newStudent.program || '').trim(),
        department: newStudent.department || '',
        student_password: password || '',
        password: password || '',
        created_at: serverTimestamp(),
      })

      setNewStudent({ student_id: '', name: '', email: '', program: '', department: '', password: '' })
      setShowAddPass(false)
      setMsg(createdUid ? 'Student account created and activated with password!' : 'Student added to registry with password.')
    } catch (err) {
      console.error('Failed to add student:', err)
      setMsg('Failed to add student: ' + err.message)
    } finally {
      setAdding(false)
    }
  }

  function handleRemove(firestoreId) {
    setAlertConfig({
      type: 'confirm',
      variant: 'danger',
      destructive: true,
      title: 'Remove from registry?',
      message: 'This student will be removed from the enrollment registry and will no longer be able to register an account.',
      confirmLabel: 'Remove',
      onConfirm: async () => { await deleteDoc(doc(db, 'csv_data', firestoreId)) }
    })
  }

  function handleDeleteAccount(student) {
    const userDoc = registeredDocs.find(u => u.student_id === student.student_id)
    if (!userDoc) return
    setAlertConfig({
      type: 'confirm',
      variant: 'danger',
      destructive: true,
      title: 'Delete Student Account?',
      message: `This will permanently delete ${student.name || 'this student'}'s account. They will no longer be able to log in. This cannot be undone.`,
      confirmLabel: 'Delete Account',
      onConfirm: async () => {
        await deleteDoc(doc(db, 'users', userDoc.uid))
        if (student.firestoreId && !student.isUsersOnly) {
          await deleteDoc(doc(db, 'csv_data', student.firestoreId))
        }
      }
    })
  }

  function handleResetRegistration(studentId) {
    const userDoc = registeredDocs.find(u => u.student_id === studentId)
    if (!userDoc) return
    setAlertConfig({
      type: 'confirm',
      variant: 'warning',
      title: `Reset registration for ${studentId}?`,
      message: 'Their account will be deleted from the system, and the student can register again from scratch.',
      confirmLabel: 'Reset registration',
      onConfirm: async () => { await deleteDoc(doc(db, 'users', userDoc.uid)) }
    })
  }

  async function handlePasswordReset(email) {
    if (!email) {
      window.alert('No email address is listed for this student.')
      return
    }
    if (!window.confirm(`Send a password reset email to ${email}?`)) return
    try {
      await sendPasswordResetEmail(auth, email)
      window.alert('Password reset link sent successfully.')
    } catch (err) {
      console.error(err)
      window.alert('Failed to send reset email. Ensure the student has registered their account.')
    }
  }

  function handleResetPhotoCooldown(student) {
    const userDoc = registeredDocs.find(u => u.student_id === student.student_id)
    if (!userDoc) {
      setAlertConfig({ type: 'alert', variant: 'warning', title: 'Not registered', message: 'This student does not have a registered account yet.' })
      return
    }
    setAlertConfig({
      type: 'confirm',
      variant: 'warning',
      title: `Reset photo cooldown for ${student.name || student.student_id}?`,
      message: 'The student will be able to upload a new profile photo immediately. The 3-month cooldown will restart from their next upload.',
      confirmLabel: 'Reset cooldown',
      onConfirm: async () => {
        try {
          await updateDoc(doc(db, 'users', userDoc.uid), {
            photo_url: null,
            photo_updated_at: null,
          })
          setAlertConfig({ type: 'alert', variant: 'success', title: 'Cooldown reset', message: `${student.name || student.student_id} can now upload a new photo.` })
        } catch (err) {
          console.error(err)
          setAlertConfig({ type: 'alert', variant: 'danger', title: 'Reset failed', message: 'Unable to reset photo cooldown. Please try again.' })
        }
      }
    })
  }

  const TABS = [
    { key: 'list', Icon: Users, label: 'Enrollment List' },
    { key: 'upload', Icon: Upload, label: 'Upload CSV' },
    { key: 'add', Icon: UserPlus, label: 'Add Student' },
  ]

  return (
    <div>
      <div className="flex items-center justify-between mb-6 flex-wrap gap-3">
        <h2 className="text-2xl font-bold text-gray-900">Student Registry</h2>
        <div className="flex gap-2">
          {TABS.map(({ key, Icon: TabIcon, label }) => (
            <button key={key} onClick={() => { setTab(key); setMsg(''); setUploadResult(null) }}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition ${tab === key ? 'bg-[#262367] text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}>
              <TabIcon className="w-4 h-4" />
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* ── Upload CSV ── */}
      {tab === 'upload' && (
        <div className="bg-white rounded-2xl border border-gray-100 p-8 max-w-2xl">
          <h3 className="font-bold text-gray-900 mb-1">Bulk Import from CSV</h3>
          <p className="text-sm text-gray-500 mb-4">
            Required column: <code className="bg-gray-100 px-1 rounded text-xs">student_id</code> — Optional:
            <code className="bg-gray-100 px-1 rounded text-xs ml-1">name</code>,
            <code className="bg-gray-100 px-1 rounded text-xs ml-1">email</code>,
            <code className="bg-gray-100 px-1 rounded text-xs ml-1">department</code>.
            Quoted fields with commas are supported. Duplicate IDs are skipped.
          </p>

          {/* Format example */}
          <div className="mb-5 bg-gray-50 rounded-xl p-4 font-mono text-xs text-gray-500 leading-relaxed border border-gray-100">
            <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-2">Example format</p>
            student_id,name,email,department<br />
            2023-00001,"Juan dela Cruz",juan@uspf.edu.ph,College of Computer Studies<br />
            2023-00002,"Maria, Santos",maria@uspf.edu.ph,College of Engineering
          </div>

          {/* Drop zone */}
          <label className={`flex flex-col items-center justify-center w-full h-36 border-2 border-dashed rounded-xl cursor-pointer transition ${
            uploading ? 'border-gray-200 bg-gray-50 cursor-not-allowed' : 'border-[#262367]/30 hover:border-[#262367] hover:bg-[#262367]/5'
          }`}>
            {uploading
              ? <div className="w-8 h-8 border-3 border-[#262367]/20 border-t-[#262367] rounded-full animate-spin mb-3" />
              : <Upload className="w-8 h-8 text-[#262367]/40 mb-2" />}
            <span className="text-sm font-semibold text-gray-600">{uploading ? 'Importing…' : 'Click to select .csv file'}</span>
            <span className="text-xs text-gray-400 mt-1">RFC 4180 compliant — quoted commas supported</span>
            <input type="file" accept=".csv,.txt" className="hidden" onChange={handleCSVUpload} disabled={uploading} />
          </label>

          {/* Result panel */}
          {uploadResult && (
            uploadResult.error ? (
              <div className="mt-5 p-4 bg-red-50 border border-red-100 rounded-xl">
                <p className="font-bold text-red-700 mb-1 flex items-center gap-2"><AlertCircle className="w-4 h-4" /> Import Failed</p>
                <p className="text-sm text-red-600">{uploadResult.error}</p>
              </div>
            ) : (
              <div className="mt-5 p-4 bg-green-50 border border-green-100 rounded-xl">
                <p className="font-bold text-green-700 mb-3 flex items-center gap-2"><CheckCircle2 className="w-4 h-4" /> Import Complete — {uploadResult.total} rows processed</p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {[
                    { label: 'Added', value: uploadResult.added, color: 'text-emerald-700 bg-emerald-50 border-emerald-200' },
                    { label: 'Updated', value: uploadResult.updated, color: 'text-blue-700 bg-blue-50 border-blue-200' },
                    { label: 'Skipped', value: uploadResult.skipped, color: 'text-gray-600 bg-gray-100 border-gray-200' },
                    { label: 'Invalid', value: uploadResult.invalid, color: 'text-red-600 bg-red-50 border-red-200' },
                  ].map(({ label, value, color }) => (
                    <div key={label} className={`rounded-lg border px-3 py-2 text-center ${color}`}>
                      <p className="text-xl font-bold tabular-nums">{value}</p>
                      <p className="text-[11px] font-semibold mt-0.5">{label}</p>
                    </div>
                  ))}
                </div>
                {uploadResult.invalid > 0 && <p className="text-xs text-red-500 mt-2">Invalid rows are missing a student_id and were skipped.</p>}
                {uploadResult.updated > 0 && <p className="text-xs text-blue-500 mt-1">Updated rows had changed name, email, or department in existing records.</p>}
              </div>
            )
          )}
        </div>
      )}

      {/* ── Add Individual ── */}
      {tab === 'add' && (
        <div className="bg-white rounded-2xl border border-gray-100 p-8 max-w-md">
          <h3 className="font-bold text-gray-900 mb-6">Add Individual Student</h3>
          {msg && (
            <div className={`mb-4 p-3 rounded-xl text-sm font-medium flex items-center gap-2 ${msg.includes('added') || msg.includes('created') ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-600'}`}>
              {msg.includes('added') || msg.includes('created') ? <CheckCircle2 className="w-4 h-4 flex-shrink-0" /> : <AlertCircle className="w-4 h-4 flex-shrink-0" />}
              {msg}
            </div>
          )}
          <form onSubmit={handleAddStudent} className="space-y-4">
            {/* Decoys to prevent browser autofill */}
            <input type="text" autoComplete="username" aria-hidden="true" style={{ display: 'none' }} readOnly tabIndex={-1} />
            <input type="password" autoComplete="current-password" aria-hidden="true" style={{ display: 'none' }} readOnly tabIndex={-1} />

            {[
              { key: 'student_id', label: 'Student ID', placeholder: '2023-00001', required: true },
              { key: 'name', label: 'Full Name', placeholder: 'Juan dela Cruz', required: false },
              { key: 'email', label: 'Email (optional)', placeholder: 'juan@uspf.edu.ph', required: false },
            ].map(f => (
              <div key={f.key}>
                <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1.5">{f.label}</label>
                <input
                  value={newStudent[f.key]}
                  onChange={e => setNewStudent(p => ({ ...p, [f.key]: e.target.value }))}
                  required={f.required}
                  placeholder={f.placeholder}
                  className="w-full px-4 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm focus:outline-none focus:ring-2 focus:ring-[#262367]"
                />
              </div>
            ))}
            <div>
              <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1.5">Program (e.g. BSIT, BSCS, BSN)</label>
              <input
                list="uspf-programs-list"
                value={newStudent.program || ''}
                onChange={e => setNewStudent(p => ({ ...p, program: e.target.value }))}
                placeholder="Select or type program…"
                className="w-full px-4 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm focus:outline-none focus:ring-2 focus:ring-[#262367]"
              />
              <datalist id="uspf-programs-list">
                {PROGRAMS.map(pr => <option key={pr} value={pr} />)}
              </datalist>
            </div>
            <div>
              <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1.5">Department (optional)</label>
              <select
                value={newStudent.department}
                onChange={e => setNewStudent(p => ({ ...p, department: e.target.value }))}
                className="w-full px-4 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm focus:outline-none focus:ring-2 focus:ring-[#262367]"
              >
                <option value="">— Unassigned —</option>
                {DEPARTMENTS.map(d => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            </div>

            {/* Password input with Generate and Toggle */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider">Account Password (Optional)</label>
                <button
                  type="button"
                  onClick={() => {
                    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789!@#'
                    let pw = ''
                    for (let i = 0; i < 10; i++) pw += chars[Math.floor(Math.random() * chars.length)]
                    setNewStudent(p => ({ ...p, password: pw }))
                    setShowAddPass(true)
                  }}
                  className="flex items-center gap-1 text-[11px] font-bold text-[#262367] hover:text-[#35318c] transition"
                >
                  <RefreshCw size={11} /> Generate
                </button>
              </div>
              <div className="relative">
                <input
                  type={showAddPass ? 'text' : 'password'}
                  value={newStudent.password || ''}
                  onChange={e => setNewStudent(p => ({ ...p, password: e.target.value }))}
                  placeholder="Set initial password (e.g. Welcome123!)"
                  autoComplete="new-password"
                  className="w-full pl-4 pr-10 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm focus:outline-none focus:ring-2 focus:ring-[#262367]"
                />
                <button
                  type="button"
                  onClick={() => setShowAddPass(p => !p)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 transition"
                >
                  {showAddPass ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              <p className="text-[11px] text-gray-400 mt-1">
                Enter or generate a password. The student can use this password to log in.
              </p>
            </div>

            <button type="submit" disabled={adding}
              className="w-full bg-[#262367] text-white py-3 rounded-xl font-semibold text-sm hover:bg-[#35318c] transition disabled:opacity-50">
              {adding ? 'Adding…' : 'Add to Registry'}
            </button>
          </form>
        </div>
      )}

      {/* ── Enrollment List ── */}
      {tab === 'list' && (() => {
        const csvStudentIds = new Set(csvData.map(c => c.student_id))
        const combinedData = csvData.map(csvUser => {
          const registeredUser = registeredDocs.find(u => u.student_id === csvUser.student_id)
          return {
            ...csvUser,
            name: registeredUser ? registeredUser.name : csvUser.name,
            email: registeredUser ? registeredUser.email : csvUser.email,
            program: registeredUser?.program || csvUser.program || registeredUser?.course || csvUser.course || '',
            department: registeredUser?.department || csvUser.department || '',
            // Read from new secure collection first, fall back to csvUser password or legacy field
            student_password: registeredUser
              ? (credentialsMap[registeredUser.uid] || registeredUser.student_password || csvUser.student_password || csvUser.password || null)
              : (csvUser.student_password || csvUser.password || null)
          }
        })

        registeredDocs.forEach(user => {
          if (!csvStudentIds.has(user.student_id)) {
            combinedData.push({
              firestoreId: user.uid,
              student_id: user.student_id,
              name: user.name,
              email: user.email,
              program: user.program || user.course || '',
              department: user.department || '',
              student_password: credentialsMap[user.uid] || user.student_password || null,
              isUsersOnly: true
            })
          }
        })

        // Program counts for folder badges (separate folder for each program, not department)
        const programCounts = combinedData.reduce((acc, s) => {
          const k = (s.program || '').trim() || 'Unassigned'
          acc[k] = (acc[k] || 0) + 1
          return acc
        }, {})

        // Build complete ordered list of program folders (default PROGRAMS + any custom programs in data)
        const dynamicPrograms = Array.from(new Set([
          ...PROGRAMS,
          ...combinedData.map(s => (s.program || '').trim()).filter(Boolean),
        ]))

        // Filter by program + search query
        const q = searchQuery.trim().toLowerCase()
        const filtered = combinedData.filter(s => {
          const sProg = (s.program || '').trim() || 'Unassigned'
          const progMatch = selectedProgram === 'all' ? true : sProg === selectedProgram
          if (!progMatch) return false
          if (!q) return true
          return (
            (s.student_id || '').toLowerCase().includes(q) ||
            (s.name || '').toLowerCase().includes(q) ||
            (s.email || '').toLowerCase().includes(q) ||
            (s.program || '').toLowerCase().includes(q)
          )
        })

        return (
          <div className="space-y-5">
            {/* Header: title + search */}
            <div className="flex items-center justify-between gap-4 flex-wrap">
              <div>
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Browse by</p>
                <h3 className="text-lg font-bold text-gray-900 mt-0.5">Academic Programs</h3>
              </div>
              <div className="relative w-full sm:w-80">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  placeholder="Search by ID, name, program, or email…"
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck="false"
                  className="w-full pl-10 pr-9 py-2.5 rounded-xl border border-gray-200 bg-white text-sm shadow-sm focus:outline-none focus:border-[#262367] focus:ring-2 focus:ring-[#262367]/15 transition"
                />
                {searchQuery && (
                  <button onClick={() => setSearchQuery('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 p-1 rounded-md hover:bg-gray-100 transition">
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Program folder grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-2">
              {[
                { key: 'all', label: 'All Students', abbr: 'ALL', count: combinedData.length },
                ...dynamicPrograms.map(pr => ({ key: pr, label: pr, abbr: pr, count: programCounts[pr] || 0 })),
                ...(programCounts['Unassigned'] ? [{ key: 'Unassigned', label: 'Unassigned Program', abbr: 'Unassigned', count: programCounts['Unassigned'] }] : []),
              ].map(({ key, label, abbr, count }) => {
                const active = selectedProgram === key
                return (
                  <button
                    key={key}
                    onClick={() => setSelectedProgram(key)}
                    title={label}
                    className={`group flex flex-col items-center justify-center text-center px-2 py-2.5 rounded-lg border transition-all ${active
                      ? 'bg-[#262367] border-[#262367] shadow-sm'
                      : 'bg-white border-gray-200 hover:border-[#262367]/40'
                      }`}
                  >
                    <div className="flex items-center gap-1.5 mb-0.5 max-w-full">
                      <Folder className={`w-3.5 h-3.5 flex-shrink-0 ${active ? 'text-[#F5C900]' : 'text-[#262367]'}`} />
                      <span className={`text-[11px] font-bold tracking-wider truncate ${active ? 'text-[#F5C900]' : 'text-gray-700'}`}>
                        {abbr}
                      </span>
                      <span className={`text-[9px] font-bold px-1 rounded flex-shrink-0 ${active ? 'bg-white/20 text-white' : 'bg-gray-100 text-gray-500'
                        }`}>
                        {count}
                      </span>
                    </div>
                  </button>
                )
              })}
            </div>

            <div className="bg-white rounded-2xl border border-gray-100 overflow-hidden">
              <div className="px-5 py-3.5 bg-gray-50 border-b border-gray-100 flex items-center justify-between">
                <p className="text-sm font-bold text-gray-700">
                  {filtered.length} showing
                  {selectedProgram !== 'all' && <span className="text-gray-400 font-normal"> · {selectedProgram}</span>}
                  {q && <span className="text-gray-400 font-normal"> · "{searchQuery}"</span>}
                </p>
                <p className="text-xs text-gray-400">{combinedData.length} total · {registeredIds.size} registered</p>
              </div>
              {filtered.length === 0 ? (
                <p className="text-center py-16 text-gray-400 text-sm">
                  {combinedData.length === 0
                    ? 'No students in registry yet. Upload a CSV or add students manually.'
                    : 'No students match the current filters.'}
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr>
                        {['Student ID', 'Name', 'Program', 'Email', 'Password', 'Registration', 'Actions'].map(h => (
                          <th key={h} className="text-left px-4 py-3 text-xs font-bold text-gray-500 uppercase tracking-wider whitespace-nowrap">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-50">
                      {filtered.map(s => {
                        const isRegistered = registeredIds.has(s.student_id)
                        const userDoc = registeredDocs.find(d => d.student_id === s.student_id)
                        const isPending = userDoc && userDoc.status === 'pending'

                        return (
                          <tr key={s.firestoreId} className="hover:bg-gray-50/50">
                            <td className="px-4 py-3 font-mono text-xs font-bold text-[#262367] whitespace-nowrap">{s.student_id}</td>
                            <td className="px-4 py-3 font-medium text-gray-900 whitespace-nowrap">{s.name || '—'}</td>
                            <td className="px-4 py-3 text-gray-600 text-xs whitespace-nowrap">
                              <button
                                onClick={() => { setProgramModal(s); setProgramValue(s.program || '') }}
                                title="Click to assign or edit program"
                                className="inline-flex items-center gap-1.5 rounded-md hover:ring-1 hover:ring-[#262367]/30 transition"
                              >
                                {s.program
                                  ? <span className="inline-flex items-center gap-1.5 text-[#262367] font-semibold bg-[#262367]/5 px-1.5 py-0.5 rounded whitespace-nowrap">
                                    <Folder className="w-3 h-3" /> {s.program}
                                  </span>
                                  : <span className="text-blue-600 font-semibold flex items-center gap-1 whitespace-nowrap"><Folder className="w-3 h-3" /> Assign</span>}
                              </button>
                            </td>
                            <td className="px-4 py-3 text-gray-500 text-xs whitespace-nowrap">{s.email || '—'}</td>
                            <td className="px-4 py-3 whitespace-nowrap">
                              {s.student_password ? (
                                <button onClick={() => { setPasswordModal(s); setManualPassword(s.student_password); setShowManualPass(false) }}
                                  className="group flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 hover:bg-emerald-100 transition">
                                  <Key size={11} className="flex-shrink-0" />
                                  <span className="text-[11px] font-bold">Password Set</span>
                                  <span className="text-[10px] text-emerald-500 font-mono ml-1">
                                    {shownPasswords.has(s.student_id) ? s.student_password : '••••'}
                                  </span>
                                  <button onClick={(e) => { e.stopPropagation(); togglePassword(s.student_id) }}
                                    className="text-emerald-400 hover:text-emerald-600 transition ml-0.5 flex-shrink-0">
                                    {shownPasswords.has(s.student_id) ? <EyeOff size={11} /> : <Eye size={11} />}
                                  </button>
                                </button>
                              ) : (
                                <button onClick={() => { setPasswordModal(s); setManualPassword(''); setShowManualPass(false) }}
                                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-700 hover:bg-amber-100 transition">
                                  <Key size={11} className="flex-shrink-0" />
                                  <span className="text-[11px] font-bold">No Password</span>
                                </button>
                              )}
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap">
                              {isRegistered
                                ? isPending
                                  ? <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-yellow-50 text-yellow-700">Pending</span>
                                  : <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-green-50 text-green-700">Registered</span>
                                : <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-gray-100 text-gray-500">Not Yet</span>
                              }
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap">
                              <div className="flex items-center gap-1.5">
                                {isRegistered && (
                                  <>
                                    <button onClick={() => handleSendPassword(s)}
                                      className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded-lg text-xs font-bold transition">
                                      <Send className="w-3.5 h-3.5" /> Send
                                    </button>
                                    <button onClick={() => handleDeleteAccount(s)}
                                      className="flex items-center gap-1.5 px-3 py-1.5 bg-red-50 hover:bg-red-100 text-red-600 rounded-lg text-xs font-bold transition"
                                      title="Delete student account">
                                      <UserX className="w-3.5 h-3.5" /> Delete
                                    </button>
                                  </>
                                )}
                                {!s.isUsersOnly && (
                                  <button onClick={() => handleRemove(s.firestoreId)}
                                    className="flex items-center gap-1.5 px-3 py-1.5 bg-red-50 hover:bg-red-100 text-red-600 rounded-lg text-xs font-bold transition">
                                    <Trash2 className="w-3.5 h-3.5" /> Remove
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )
      })()}

      {/* Assign / Edit Program Modal */}
      {programModal && (
        <div className="fixed inset-0 bg-black/30 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-sm border border-gray-200">
            <div className="px-6 py-4 border-b border-gray-100">
              <h3 className="text-sm font-semibold text-gray-900">
                {programModal.program ? 'Edit Program' : 'Assign Program'}
              </h3>
              <p className="text-xs text-gray-400 mt-0.5">{programModal.name || '—'} · {programModal.student_id}</p>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1.5">Academic Program</label>
                <input
                  list="edit-uspf-programs-list"
                  value={programValue}
                  onChange={e => setProgramValue(e.target.value)}
                  placeholder="e.g. BSIT, BSCS, BSBA, BSN…"
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm focus:outline-none focus:ring-1 focus:ring-[#262367] focus:border-[#262367] transition"
                  autoFocus
                />
                <datalist id="edit-uspf-programs-list">
                  {PROGRAMS.map(pr => (
                    <option key={pr} value={pr} />
                  ))}
                </datalist>
              </div>
              <div className="flex gap-3 pt-1">
                <button onClick={() => { setProgramModal(null); setProgramValue('') }}
                  className="flex-1 px-4 py-2 rounded-lg border border-gray-200 text-sm text-gray-600 hover:bg-gray-50 transition">
                  Cancel
                </button>
                <button onClick={handleSaveProgram} disabled={savingProgram}
                  className="flex-1 px-4 py-2 rounded-lg bg-[#262367] text-white text-sm font-semibold hover:bg-[#35318c] transition disabled:opacity-50">
                  {savingProgram ? 'Saving…' : 'Save'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Set / Edit Password Modal */}
      {passwordModal && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm border border-gray-100">
            <div className="px-6 py-4 border-b border-gray-100">
              <h3 className="text-base font-bold text-gray-900">
                {passwordModal.student_password ? 'Edit Cyberspace Password' : 'Set Cyberspace Password'}
              </h3>
              <p className="text-xs text-gray-400 mt-0.5">{passwordModal.name} · <span className="font-mono">{passwordModal.student_id}</span></p>
            </div>
            <div className="p-6 space-y-4">
              {/* Hidden decoys — prevent browser from injecting admin credentials */}
              <input type="text" autoComplete="username" aria-hidden="true" style={{ display: 'none' }} readOnly tabIndex={-1} />
              <input type="password" autoComplete="current-password" aria-hidden="true" style={{ display: 'none' }} readOnly tabIndex={-1} />
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-gray-700">Password</label>
                  <button type="button"
                    onClick={() => {
                      const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789!@#'
                      let pw = ''
                      for (let i = 0; i < 10; i++) pw += chars[Math.floor(Math.random() * chars.length)]
                      setManualPassword(pw)
                      setShowManualPass(true)
                    }}
                    className="flex items-center gap-1 text-[11px] font-bold text-[#262367] hover:text-[#35318c] transition">
                    <RefreshCw size={11} /> Generate
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={showManualPass ? 'text' : 'password'}
                    value={manualPassword}
                    onChange={e => setManualPassword(e.target.value)}
                    placeholder="Enter or generate a password"
                    autoComplete="new-password"
                    className="w-full pr-9 pl-3 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm focus:outline-none focus:ring-1 focus:ring-[#262367] focus:border-[#262367] focus:bg-white transition font-mono"
                    autoFocus
                  />
                  <button type="button" onClick={() => setShowManualPass(v => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 transition">
                    {showManualPass ? <EyeOff size={14} /> : <Eye size={14} />}
                  </button>
                </div>
                {/* Password strength bar */}
                {manualPassword && (() => {
                  const len = manualPassword.length
                  const hasUpper = /[A-Z]/.test(manualPassword)
                  const hasNum = /[0-9]/.test(manualPassword)
                  const hasSym = /[^A-Za-z0-9]/.test(manualPassword)
                  const score = (len >= 8 ? 1 : 0) + (hasUpper ? 1 : 0) + (hasNum ? 1 : 0) + (hasSym ? 1 : 0)
                  const labels = ['Weak', 'Fair', 'Good', 'Strong']
                  const colors = ['bg-red-400', 'bg-amber-400', 'bg-blue-400', 'bg-emerald-500']
                  return (
                    <div className="mt-2">
                      <div className="flex gap-1">
                        {[1,2,3,4].map(i => (
                          <div key={i} className={`h-1 flex-1 rounded-full transition-all ${i <= score ? colors[score-1] : 'bg-gray-200'}`} />
                        ))}
                      </div>
                      <p className={`text-[10px] font-semibold mt-1 ${['text-red-500','text-amber-500','text-blue-500','text-emerald-600'][score-1] || 'text-gray-400'}`}>
                        {score > 0 ? labels[score-1] : ''}
                      </p>
                    </div>
                  )
                })()}
              </div>
              <div className="flex gap-3 pt-1">
                <button onClick={() => { setPasswordModal(null); setManualPassword(''); setShowManualPass(false) }}
                  className="flex-1 px-4 py-2.5 rounded-xl border border-gray-200 text-sm font-semibold text-gray-700 hover:bg-gray-50 transition">
                  Cancel
                </button>
                <button onClick={handleSetPassword} disabled={savingPassword || !manualPassword.trim()}
                  className="flex-1 px-4 py-2.5 rounded-xl bg-[#262367] text-white text-sm font-bold hover:bg-[#35318c] transition disabled:opacity-40 flex items-center justify-center gap-1.5">
                  {savingPassword ? <><div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" /> Saving…</> : <><Key size={13} /> Save Password</>}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

    </div>
  )
}

// ─────────────────────────────────────────────────────────────
// FACILITIES
// ─────────────────────────────────────────────────────────────

function SingleDoor({ size = 18, className = '' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <rect x="4" y="2" width="16" height="20" rx="1.5" />
      <circle cx="14.5" cy="12" r="1.2" fill="currentColor" stroke="none" />
    </svg>
  )
}

function DoubleDoor({ size = 18, className = '' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <rect x="2" y="2" width="20" height="20" rx="1.5" />
      <line x1="12" y1="2" x2="12" y2="22" />
      <circle cx="9.5" cy="12" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="14.5" cy="12" r="1.2" fill="currentColor" stroke="none" />
    </svg>
  )
}

const ROOMS_INFO = [
  { name: 'Collaborative Room 1', location: 'Medium Capacity', capacity: 20, Icon: SingleDoor },
  { name: 'Collaborative Room 2', location: 'Medium Capacity', capacity: 20, Icon: SingleDoor },
  { name: "Innovative Makers' Space 1", location: 'Large Capacity', capacity: 30, Icon: DoubleDoor },
  { name: "Innovative Makers' Space 2", location: 'Large Capacity', capacity: 30, Icon: DoubleDoor },
]

function Facilities({ bookings }) {
  return (
    <div>
      <h2 className="text-2xl font-bold text-gray-900 mb-6">Facilities Status</h2>
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {ROOMS_INFO.map(room => {
          const active = bookings.filter(b =>
            (b.room_name === room.name || b.facility === room.name) &&
            (b.status === 'Checked-In' || b.status === 'Active')
          ).length
          const confirmed = bookings.filter(b =>
            (b.room_name === room.name || b.facility === room.name) && b.status === 'Confirmed'
          ).length
          const pct = Math.min(100, Math.round((active / room.capacity) * 100))
          const isOccupied = active > 0

          return (
            <div key={room.name} className="bg-white rounded-2xl border border-gray-100 p-5">
              <div className="flex items-start justify-between mb-3">
                <div className="w-10 h-10 rounded-xl bg-[#262367]/10 flex items-center justify-center">
                  <room.Icon className="w-5 h-5 text-[#262367]" />
                </div>
                <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${isOccupied ? 'bg-orange-50 text-orange-600' : 'bg-green-50 text-green-600'}`}>
                  {isOccupied ? 'OCCUPIED' : 'VACANT'}
                </span>
              </div>
              <p className="font-bold text-gray-900">{room.name}</p>
              <p className="text-xs text-gray-500 mt-1">{room.location}</p>

              <div className="mt-4 space-y-1.5">
                <div className="flex justify-between text-xs text-gray-500">
                  <span>Active Sessions</span><span className="font-bold text-gray-700">{active}</span>
                </div>
                <div className="flex justify-between text-xs text-gray-500">
                  <span>Upcoming</span><span className="font-bold text-gray-700">{confirmed}</span>
                </div>
                <div className="flex justify-between text-xs text-gray-500">
                  <span>Capacity</span><span className="font-bold text-gray-700">{room.capacity}</span>
                </div>
              </div>

              <div className="mt-3 h-1.5 bg-gray-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#F5C900] rounded-full transition-all"
                  style={{ width: `${pct}%` }}
                />
              </div>
              <p className="text-[10px] text-gray-400 mt-1">{pct}% utilization</p>
            </div>
          )
        })}
      </div>
    </div>
  )
}

// ─────────────────────────────────────────────────────────────
// ANNOUNCEMENTS
// ─────────────────────────────────────────────────────────────

function Announcements({ setAlertConfig }) {
  const [announcements, setAnnouncements] = useState([])
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [posting, setPosting] = useState(false)

  useEffect(() => {
    const localFallback = JSON.parse(localStorage.getItem('lcspace_announcements') || '[]')

    const q = query(collection(db, 'announcements'), orderBy('created_at', 'desc'))
    const unsub = onSnapshot(q, snap => {
      setAnnouncements(snap.docs.map(d => ({ id: d.id, ...d.data() })))
    }, err => {
      console.warn('Firestore permissions denied. Using local storage for announcements.')
      setAnnouncements(localFallback)

      // Listen for cross-tab updates
      const handleStorage = (e) => {
        if (e.key === 'lcspace_announcements') setAnnouncements(JSON.parse(e.newValue || '[]'))
      }
      window.addEventListener('storage', handleStorage)
      return () => window.removeEventListener('storage', handleStorage)
    })
    return () => unsub()
  }, [])

  async function handlePost(e) {
    e.preventDefault()
    if (!title.trim() || !content.trim()) return
    const cleanTitle = sanitizeText(title, 150)
    const cleanContent = sanitizeText(content, 3000)
    setPosting(true)
    try {
      await addDoc(collection(db, 'announcements'), {
        title: cleanTitle,
        content: cleanContent,
        created_at: serverTimestamp()
      })
      setTitle('')
      setContent('')
    } catch (err) {
      console.warn('Firebase blocked write. Falling back to local storage.')
      const local = JSON.parse(localStorage.getItem('lcspace_announcements') || '[]')
      const updated = [{ id: 'local_' + Date.now(), title: cleanTitle, content: cleanContent, created_at: new Date().toISOString() }, ...local]
      localStorage.setItem('lcspace_announcements', JSON.stringify(updated))
      setAnnouncements(updated)

      setTitle('')
      setContent('')
      setAlertConfig({
        type: 'alert',
        title: 'Offline Mode Active',
        message: 'Your Firestore security rules are blocking writes, so this announcement was saved to local storage instead. It will still show up for students on this device!'
      })
    } finally {
      setPosting(false)
    }
  }

  function handleDelete(id) {
    setAlertConfig({
      type: 'confirm',
      title: 'Delete Announcement',
      message: 'Are you sure you want to delete this announcement?',
      onConfirm: async () => {
        if (id.toString().startsWith('local_')) {
          const local = JSON.parse(localStorage.getItem('lcspace_announcements') || '[]')
          const updated = local.filter(a => a.id !== id)
          localStorage.setItem('lcspace_announcements', JSON.stringify(updated))
          setAnnouncements(updated)
        } else {
          try {
            await deleteDoc(doc(db, 'announcements', id))
          } catch (err) {
            console.error('Delete blocked', err)
          }
        }
      }
    })
  }

  return (
    <div>
      <h2 className="text-2xl font-bold text-gray-900 mb-6">Announcements</h2>
      <div className="bg-white rounded-2xl border border-gray-100 p-6 mb-6 shadow-sm">
        <h3 className="font-bold text-gray-900 mb-4 flex items-center gap-2">
          <Megaphone className="w-5 h-5 text-[#262367]" /> Post New Announcement
        </h3>
        <form onSubmit={handlePost} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1.5">Title</label>
            <input value={title} onChange={e => setTitle(e.target.value)} required placeholder="e.g. System Maintenance" className="w-full px-4 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm focus:outline-none focus:ring-2 focus:ring-[#262367]" />
          </div>
          <div>
            <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1.5">Message</label>
            <textarea value={content} onChange={e => setContent(e.target.value)} required rows={3} placeholder="Write your announcement here..." className="w-full px-4 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm focus:outline-none focus:ring-2 focus:ring-[#262367]" />
          </div>
          <button type="submit" disabled={posting} className="bg-[#262367] text-white px-6 py-2.5 rounded-xl font-bold text-sm hover:bg-[#35318c] transition disabled:opacity-50">
            {posting ? 'Posting...' : 'Post Announcement'}
          </button>
        </form>
      </div>

      <div className="space-y-4">
        {announcements.map(a => (
          <div key={a.id} className="bg-white rounded-2xl border border-gray-100 p-5 flex items-start justify-between shadow-sm">
            <div>
              <p className="font-bold text-gray-900">{a.title}</p>
              <p className="text-sm text-gray-600 mt-1">{a.content}</p>
              <p className="text-xs text-gray-400 mt-2">{a.created_at ? new Date(a.created_at.seconds * 1000).toLocaleString() : 'Just now'}</p>
            </div>
            <button onClick={() => handleDelete(a.id)} className="text-red-400 hover:text-red-600 p-2"><Trash2 className="w-4 h-4" /></button>
          </div>
        ))}
        {announcements.length === 0 && (
          <p className="text-center py-8 text-gray-400 text-sm">No announcements posted yet.</p>
        )}
      </div>
    </div>
  )
}

// ─────────────────────────────────────────────────────────────
// CHECK-IN DESK
// ─────────────────────────────────────────────────────────────

function CheckInDesk({ bookings, updateStatus, markNoShow }) {
  const [search, setSearch] = useState('')
  const [confirming, setConfirming] = useState(null)

  const todayStr = new Date().toISOString().split('T')[0]
  const shortToday = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
  const dateLabel = new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })

  function isToday(b) {
    if (b.booking_date && b.booking_date === todayStr) return true
    if (b.date && b.date.includes(shortToday)) return true
    return false
  }

  const todayBookings = bookings.filter(isToday)
  const confirmed = todayBookings.filter(b => b.status === 'Confirmed')
  const checkedIn = todayBookings.filter(b => b.status === 'Checked-In' || b.status === 'Active')

  const q = search.trim().toLowerCase()
  function matches(b) {
    if (!q) return true
    return (
      (b.student_name || b.name || '').toLowerCase().includes(q) ||
      (b.student_id || '').toLowerCase().includes(q) ||
      (b.firestoreId || '').toLowerCase().includes(q) ||
      (b.id || '').toLowerCase().includes(q)
    )
  }

  async function handleCheckIn(b) {
    setConfirming(b.firestoreId)
    await updateStatus(b.firestoreId, 'Checked-In')
    setConfirming(null)
  }

  function BookingRow({ b, done, index }) {
    return (
      <div className="flex items-center gap-4 px-5 py-3.5 border-b border-gray-100 last:border-0 hover:bg-gray-50/70 transition-colors">
        <span className="text-xs font-medium text-gray-300 w-5 text-right flex-shrink-0 tabular-nums">{index + 1}</span>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-gray-900 truncate">{b.student_name || b.name || '—'}</p>
          <p className="text-[11px] text-gray-400 mt-0.5 truncate">
            ID&nbsp;{b.student_id || '—'}&ensp;·&ensp;{b.room_name || b.facility || '—'}&ensp;·&ensp;{b.time || '—'}
          </p>
        </div>
        {done ? (
          <div className="flex items-center gap-1.5 text-xs font-medium text-emerald-600 flex-shrink-0">
            <CheckCircle2 size={14} />
            Checked In
          </div>
        ) : (
          <div className="flex items-center gap-2 flex-shrink-0">
            <button
              onClick={() => handleCheckIn(b)}
              disabled={confirming === b.firestoreId}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#262367] text-white text-xs font-semibold hover:bg-[#35318c] disabled:opacity-50 transition-colors"
            >
              {confirming === b.firestoreId
                ? <span className="w-3 h-3 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                : <Check size={12} />
              }
              Check In
            </button>
            <button
              onClick={() => markNoShow(b)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-50 text-red-600 text-xs font-semibold hover:bg-red-100 transition-colors"
            >
              No-Show
            </button>
          </div>
        )}
      </div>
    )
  }

  const filteredConfirmed = confirmed.filter(matches)
  const filteredCheckedIn = checkedIn.filter(matches)

  return (
    <div className="space-y-5">

      {/* Page header */}
      <div>
        <h2 className="text-lg font-bold text-gray-900">Check-In Desk</h2>
        <p className="text-sm text-gray-500 mt-0.5">{dateLabel}</p>
      </div>

      {/* Summary stat row */}
      <div className="grid grid-cols-3 gap-3">
        {[
          { label: 'Total Today', value: todayBookings.length, icon: CalendarCheck },
          { label: 'Awaiting', value: confirmed.length, icon: Clock },
          { label: 'Checked In', value: checkedIn.length, icon: CheckCircle2 },
        ].map(({ label, value, icon: Icon }) => (
          <div key={label} className="bg-white border border-gray-200 rounded-xl p-4">
            <div className="flex items-center gap-2 mb-2">
              <Icon size={14} className="text-gray-400" />
              <span className="text-xs font-medium text-gray-500">{label}</span>
            </div>
            <p className="text-2xl font-bold text-gray-900 tabular-nums leading-none">{value}</p>
          </div>
        ))}
      </div>

      {/* Search */}
      <div className="relative">
        <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
        <input
          type="text"
          placeholder="Search by name, student ID, or booking ID…"
          value={search}
          onChange={e => setSearch(e.target.value)}
          className="w-full pl-9 pr-4 py-2.5 text-sm border border-gray-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#262367]/20 focus:border-[#262367]/40"
        />
      </div>

      {/* Awaiting check-in */}
      <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3 border-b border-gray-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Clock size={13} className="text-gray-400" />
            <span className="text-sm font-semibold text-gray-800">Awaiting Check-In</span>
          </div>
          <span className="text-xs font-semibold text-gray-500 tabular-nums">{filteredConfirmed.length}</span>
        </div>
        {filteredConfirmed.length === 0 ? (
          <div className="px-5 py-10 text-center">
            <p className="text-sm text-gray-400">{q ? 'No matches found.' : 'All clear — no one is waiting.'}</p>
          </div>
        ) : (
          filteredConfirmed.map((b, i) => <BookingRow key={b.firestoreId} b={b} done={false} index={i} />)
        )}
      </div>

      {/* Already checked in */}
      <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3 border-b border-gray-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CheckCircle2 size={13} className="text-gray-400" />
            <span className="text-sm font-semibold text-gray-800">Checked In</span>
          </div>
          <span className="text-xs font-semibold text-gray-500 tabular-nums">{filteredCheckedIn.length}</span>
        </div>
        {filteredCheckedIn.length === 0 ? (
          <div className="px-5 py-10 text-center">
            <p className="text-sm text-gray-400">{q ? 'No matches found.' : 'No students checked in yet today.'}</p>
          </div>
        ) : (
          filteredCheckedIn.map((b, i) => <BookingRow key={b.firestoreId} b={b} done={true} index={i} />)
        )}
      </div>
    </div>
  )
}

// ─────────────────────────────────────────────────────────────
// ANALYTICS
// ─────────────────────────────────────────────────────────────

function Analytics({ bookings }) {
  const [users, setUsers] = useState([])
  const [period, setPeriod] = useState('monthly') // '7d' | '30d' | 'monthly' | 'annual' | 'all'
  const [selectedMonth, setSelectedMonth] = useState(() => {
    const n = new Date()
    return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}`
  })
  const [selectedYear, setSelectedYear] = useState(() => String(new Date().getFullYear()))
  const [tab, setTab] = useState('overview')

  useEffect(() => {
    const unsub = onSnapshot(collection(db, 'users'), snap => {
      setUsers(snap.docs.map(d => ({ id: d.id, ...d.data() })))
    }, err => console.warn('Analytics users error:', err.message))
    return unsub
  }, [])

  const cutoff = useMemo(() => {
    if (period === 'all' || period === 'monthly' || period === 'annual') return null
    const d = new Date()
    d.setDate(d.getDate() - (period === '7d' ? 7 : 30))
    d.setHours(0, 0, 0, 0)
    return d
  }, [period])

  const filtered = useMemo(() => (bookings || []).filter(b => {
    const raw = b.booking_date || b.date || ''
    if (period === 'monthly') {
      if (/^\d{4}-\d{2}/.test(raw)) return raw.startsWith(selectedMonth)
      const d = raw ? new Date(raw) : null
      if (!d || Number.isNaN(d.getTime())) return false
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` === selectedMonth
    }
    if (period === 'annual') {
      if (/^\d{4}/.test(raw)) return raw.startsWith(selectedYear)
      const d = raw ? new Date(raw) : null
      if (!d || Number.isNaN(d.getTime())) return false
      return String(d.getFullYear()) === selectedYear
    }
    if (!cutoff) return true
    const d = raw ? new Date(raw) : null
    return d && d >= cutoff
  }), [bookings, cutoff, period, selectedMonth, selectedYear])

  const total = filtered.length
  const done      = filtered.filter(b => b.status === 'Done').length
  const confirmed = filtered.filter(b => b.status === 'Confirmed').length
  const checkedIn = filtered.filter(b => b.status === 'Checked-In' || b.status === 'Active').length
  const noShows   = filtered.filter(b => b.status === 'No-Show').length
  const cancelled = filtered.filter(b => b.status === 'Cancelled').length
  const pending   = filtered.filter(b => b.status === 'Pending').length

  // Realistic "Total Bookings" = bookings that were actually made and not withdrawn
  const realBookings = Math.max(0, total - cancelled)

  // "Real bookings" = bookings that progressed beyond Pending (excluded never-actioned cancels)
  const resolved = done + checkedIn + noShows + cancelled
  const everConfirmed = done + checkedIn + noShows + confirmed // bookings admin confirmed at some point

  // Completion rate = bookings that were physically completed (Done + Checked-In) / all resolved
  const completionRate = resolved > 0 ? Math.round(((done + checkedIn) / resolved) * 100) : 0
  // Check-in rate = how many confirmed bookings resulted in a check-in or completion
  const checkinRate = everConfirmed > 0 ? Math.round(((done + checkedIn) / everConfirmed) * 100) : 0
  // No-show rate = no-shows / bookings that had a definitive outcome
  const noShowRate = (done + checkedIn + noShows) > 0 ? Math.round((noShows / (done + checkedIn + noShows)) * 100) : 0
  const cancelRate = total > 0 ? Math.round((cancelled / total) * 100) : 0

  // Registered students = real accounts only. Rejected/declined applications are
  // NOT counted (they can't log in and are hidden from the registry).
  const students = users.filter(u => u.role === 'student' && u.status !== 'rejected')
  const activeStudents = students.filter(u => u.status === 'ACTIVE').length
  const pendingStudents = students.filter(u => u.status === 'pending').length
  const suspended = students.filter(u => u.status === 'SUSPENDED').length

  const roomMap = {}
  filtered.forEach(b => {
    const r = b.room_name || b.facility || 'Unknown'
    roomMap[r] = (roomMap[r] || 0) + 1
  })
  const roomData = Object.entries(roomMap).sort((a, b) => b[1] - a[1])

  const slotMap = {}
  filtered.forEach(b => { if (b.time) slotMap[b.time] = (slotMap[b.time] || 0) + 1 })
  const slotData = Object.entries(slotMap).sort((a, b) => b[1] - a[1])

  const deptMap = {}
  students.forEach(u => { if (u.department) deptMap[u.department] = (deptMap[u.department] || 0) + 1 })
  const deptData = Object.entries(deptMap).sort((a, b) => b[1] - a[1]).slice(0, 6)

  const last14 = Array.from({ length: 14 }, (_, i) => {
    const d = new Date()
    d.setDate(d.getDate() - (13 - i))
    d.setHours(0, 0, 0, 0)
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`
  })
  const dailyMap = {}
  ;(bookings || []).forEach(b => {
    // Normalize both possible date fields
    const raw = b.booking_date || b.date || ''
    const isoKey = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : null
    if (isoKey) dailyMap[isoKey] = (dailyMap[isoKey] || 0) + 1
  })
  const trendData = last14.map(date => ({ date, count: dailyMap[date] || 0 }))
  const maxTrend = Math.max(...trendData.map(d => d.count), 1)

  const statusData = [
    { label: 'Done / Completed', value: done, hex: '#10b981' },
    { label: 'Checked-In / Active', value: checkedIn, hex: '#262367' },
    { label: 'Confirmed', value: confirmed, hex: '#3b82f6' },
    { label: 'Pending', value: pending, hex: '#f59e0b' },
    { label: 'Cancelled', value: cancelled, hex: '#9ca3af' },
    { label: 'No-Show', value: noShows, hex: '#ef4444' },
  ]
  const maxStatus = Math.max(...statusData.map(s => s.value), 1)
  const totalForPct = statusData.reduce((s, d) => s + d.value, 0) || 1

  // ── Sub-components ────────────────────────────────────────────

  function SectionHeader({ title, subtitle }) {
    return (
      <div className="mb-5">
        <h3 className="text-sm font-semibold text-gray-900">{title}</h3>
        {subtitle && <p className="text-xs text-gray-400 mt-0.5">{subtitle}</p>}
      </div>
    )
  }

  function StatCard({ icon: Icon, label, value, note }) {
    return (
      <div className="bg-white border border-gray-200 rounded-xl p-5">
        <div className="flex items-center gap-3 mb-3">
          <div className="w-8 h-8 rounded-lg bg-gray-100 flex items-center justify-center flex-shrink-0">
            <Icon size={15} className="text-[#262367]" />
          </div>
          <span className="text-xs font-medium text-gray-500 leading-tight">{label}</span>
        </div>
        <p className="text-2xl font-bold text-gray-900 leading-none tabular-nums">{value}</p>
        {note && <p className="text-[11px] text-gray-400 mt-1.5">{note}</p>}
      </div>
    )
  }

  function BarRow({ label, value, max }) {
    const pct = max > 0 ? Math.round((value / max) * 100) : 0
    return (
      <div>
        <div className="flex items-center justify-between mb-1">
          <span className="text-xs text-gray-600 truncate pr-3" style={{ maxWidth: '65%' }}>{label}</span>
          <span className="text-xs font-semibold text-gray-700 tabular-nums">{value} <span className="font-normal text-gray-400">({pct}%)</span></span>
        </div>
        <div className="w-full bg-gray-100 rounded-full h-1.5 overflow-hidden">
          <div className="h-full rounded-full bg-[#262367] transition-all duration-500" style={{ width: `${pct}%` }} />
        </div>
      </div>
    )
  }

  function RateRow({ label, value, note, accent }) {
    return (
      <div className="flex items-center justify-between py-3.5 border-b border-gray-100 last:border-0">
        <div>
          <p className="text-sm font-medium text-gray-800">{label}</p>
          <p className="text-xs text-gray-400 mt-0.5">{note}</p>
        </div>
        <div className="text-right ml-4 flex-shrink-0">
          <p className={`text-xl font-bold tabular-nums ${accent}`}>{value}%</p>
          <div className="w-20 bg-gray-100 rounded-full h-1 mt-1.5 overflow-hidden">
            <div className="h-full rounded-full transition-all duration-500" style={{ width: `${value}%`, backgroundColor: 'currentColor' }} />
          </div>
        </div>
      </div>
    )
  }

  // ── Bar chart (14-day trend) ──────────────────────────────────
  const BAR_H = 110
  const yTicks = [0, Math.ceil(maxTrend / 2), maxTrend]

  // ── Cyberspace data ───────────────────────────────────────────
  const csAll      = filtered.filter(b => b.cyberspace_token_hash)
  const csDone     = csAll.filter(b => b.status === 'Done')
  const csLive     = csAll.filter(b => ['Active', 'Checked-In'].includes(b.status))
  const csUnique   = new Set(csAll.map(b => b.student_id || b.user_id)).size
  const csRate     = realBookings > 0 ? Math.round((csAll.length / realBookings) * 100) : 0
  const csRoomMap  = {}; csAll.forEach(b => { const r = b.room_name || 'Unknown'; csRoomMap[r] = (csRoomMap[r] || 0) + 1 })
  const csRoomData = Object.entries(csRoomMap).sort((a, b) => b[1] - a[1])
  const csSlotMap  = {}; csAll.forEach(b => { if (b.time) csSlotMap[b.time] = (csSlotMap[b.time] || 0) + 1 })
  const csSlotData = Object.entries(csSlotMap).sort((a, b) => b[1] - a[1])
  const recentCS   = [...csAll].sort((a, b) => new Date(b.booking_date + 'T00:00') - new Date(a.booking_date + 'T00:00')).slice(0, 8)
  const CS_STATUS  = {
    Done:         { bg: 'bg-emerald-100', text: 'text-emerald-700', label: 'Completed' },
    Active:       { bg: 'bg-blue-100',    text: 'text-blue-700',    label: 'Active' },
    'Checked-In': { bg: 'bg-purple-100',  text: 'text-purple-700',  label: 'In Session' },
  }

  // ── Tab definitions ───────────────────────────────────────────
  const TABS = [
    { key: 'overview',    icon: BarChart2,    label: 'Overview' },
    { key: 'bookings',    icon: CalendarCheck,label: 'Bookings' },
    { key: 'students',    icon: Users2,        label: 'Students' },
    { key: 'cyberspace',  icon: Monitor,       label: 'Cyberspace' },
  ]

  const analyticsPeriodLabel = period === 'monthly'
    ? `Monthly (${selectedMonth})`
    : period === 'annual'
      ? `Annual (${selectedYear})`
      : period === '7d' ? 'Last 7 Days' : period === '30d' ? 'Last 30 Days' : 'All Time'

  const analyticsYears = Array.from(new Set([
    String(new Date().getFullYear()),
    ...(bookings || []).map(b => (b.booking_date || '').slice(0, 4)).filter(y => /^\d{4}$/.test(y)),
  ])).sort((a, b) => b.localeCompare(a))

  function handleExportAnalyticsCSV() {
    const scopeTag = period === 'monthly' ? selectedMonth : period === 'annual' ? selectedYear : period
    const rows = [
      ['Report Period', analyticsPeriodLabel],
      ['Total Bookings (excl. Cancelled)', realBookings],
      ['Total Raw Bookings', total],
      ['Completed (Done)', done],
      ['Checked-In / Active', checkedIn],
      ['Confirmed', confirmed],
      ['Pending', pending],
      ['Cancelled', cancelled],
      ['No-Show', noShows],
      ['Walk-In Bookings', filtered.filter(b => b.source === 'walk-in').length],
      ['Renewed Bookings', filtered.filter(b => b.renewed).length],
      ['Completion Rate (%)', `${completionRate}%`],
      ['Check-In Rate (%)', `${checkinRate}%`],
      ['No-Show Rate (%)', `${noShowRate}%`],
      ['Active Students', activeStudents],
      ['', ''],
      ['--- Room Utilization ---', 'Bookings'],
      ...roomData.map(([r, c]) => [r, c]),
      ['', ''],
      ['--- Time Usage ---', 'Bookings'],
      ...slotData.map(([s, c]) => [s, c]),
    ]
    downloadCSVFile(`LCspace_Analytics_${scopeTag}.csv`, ['Metric / Category', 'Value'], rows)
  }

  function handlePrintAnalyticsReport() {
    const roomRows = roomData.map(([r, c]) => `<tr><td>${r}</td><td>${c}</td></tr>`).join('')
    const statusRows = statusData.map(s => `<tr><td>${s.label}</td><td>${s.value}</td><td>${Math.round((s.value / totalForPct) * 100)}%</td></tr>`).join('')
    openPrintableReport(
      'LCspace Analytics Report',
      `Period: ${analyticsPeriodLabel}`,
      `<div class="grid">
        <div class="card"><div class="lbl">Total Bookings</div><div class="val">${realBookings}</div></div>
        <div class="card"><div class="lbl">Completed</div><div class="val">${done}</div></div>
        <div class="card"><div class="lbl">Completion Rate</div><div class="val">${completionRate}%</div></div>
        <div class="card"><div class="lbl">Active Students</div><div class="val">${activeStudents}</div></div>
      </div>
      <h2>Status Breakdown</h2>
      <table>
        <thead><tr><th>Status</th><th>Count</th><th>Share</th></tr></thead>
        <tbody>${statusRows}</tbody>
      </table>
      <h2>Facility Utilization</h2>
      <table>
        <thead><tr><th>Facility</th><th>Total Reservations</th></tr></thead>
        <tbody>${roomRows || '<tr><td colspan="2" style="color:#9ca3af;">No data for this period.</td></tr>'}</tbody>
      </table>`
    )
  }

  return (
    <div className="space-y-5">

      {/* ── Header row ── */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-gray-900">Analytics</h2>
          <p className="text-sm text-gray-500 mt-0.5">Facility usage, booking trends, and monthly/annual reports</p>
        </div>
        {/* Period filter + Export actions */}
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex gap-1 bg-gray-100 rounded-lg p-1 self-start flex-wrap">
            {[['7d','7 Days'],['30d','30 Days'],['monthly','Monthly'],['annual','Annual'],['all','All Time']].map(([key,lbl]) => (
              <button key={key} onClick={() => setPeriod(key)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-all
                  ${period === key ? 'bg-white text-[#262367] shadow-sm font-bold' : 'text-gray-500 hover:text-gray-700'}`}>
                {lbl}
              </button>
            ))}
          </div>
          {period === 'monthly' && (
            <input
              type="month"
              value={selectedMonth}
              onChange={e => setSelectedMonth(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-gray-200 bg-white text-xs font-semibold text-[#262367] focus:outline-none focus:border-[#262367]"
            />
          )}
          {period === 'annual' && (
            <select
              value={selectedYear}
              onChange={e => setSelectedYear(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-gray-200 bg-white text-xs font-semibold text-[#262367] focus:outline-none focus:border-[#262367]"
            >
              {analyticsYears.map(y => <option key={y} value={y}>{y}</option>)}
            </select>
          )}
          <button
            type="button"
            onClick={handleExportAnalyticsCSV}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#262367] hover:bg-[#35318c] text-white text-xs font-bold transition shadow-sm"
            title="Export Analytics CSV"
          >
            <Download size={13} /> Export CSV
          </button>
          <button
            type="button"
            onClick={handlePrintAnalyticsReport}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-gray-200 hover:bg-gray-50 text-gray-700 text-xs font-bold transition"
            title="Print or Save as PDF"
          >
            <Printer size={13} /> Print / PDF
          </button>
        </div>
      </div>

      {/* ── Tab bar ── */}
      <div className="flex gap-1 border-b border-gray-200">
        {TABS.map(({ key, icon: Icon, label }) => (
          <button key={key} onClick={() => setTab(key)}
            className={`flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium border-b-2 transition-all -mb-px
              ${tab === key
                ? 'border-[#262367] text-[#262367]'
                : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'}`}>
            <Icon size={14} />
            {label}
            {key === 'cyberspace' && csLive.length > 0 && (
              <span className="ml-1 bg-blue-500 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full leading-none">{csLive.length}</span>
            )}
          </button>
        ))}
      </div>

      {/* ══════════════════════════════════════════
          TAB: OVERVIEW
      ══════════════════════════════════════════ */}
      {tab === 'overview' && (
        <div className="space-y-4">
          {/* 4 KPI cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <StatCard icon={CalendarCheck} label="Total Bookings"      value={realBookings}        note={`${pending} pending · ${cancelled} cancelled`} />
            <StatCard icon={Users2}         label="Registered Students" value={students.length}      note={`${activeStudents} active · ${pendingStudents} pending`} />
            <StatCard icon={TrendingUp}     label="Check-In Rate"       value={`${checkinRate}%`}   note="Confirmed → Checked-In" />
            <StatCard icon={TrendingDown}   label="No-Show Rate"        value={`${noShowRate}%`}    note={`${noShows} no-show${noShows !== 1 ? 's' : ''} this period`} />
          </div>

          {/* Trend chart + Status */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2 bg-white border border-gray-200 rounded-xl p-5">
              <SectionHeader title="Daily Booking Trend" subtitle="Last 14 days (all-time data)" />
              <div className="flex gap-2">
                <div className="flex flex-col justify-between text-right pr-1" style={{ height: BAR_H }}>
                  {[...yTicks].reverse().map(t => (
                    <span key={t} className="text-[10px] text-gray-400 tabular-nums leading-none">{t}</span>
                  ))}
                </div>
                <div className="flex-1 relative" style={{ height: BAR_H }}>
                  {yTicks.map((t, i) => (
                    <div key={i} className="absolute w-full border-t border-gray-100" style={{ bottom: `${(t / maxTrend) * 100}%` }} />
                  ))}
                  <div className="absolute inset-0 flex items-end gap-px">
                    {trendData.map((d, i) => {
                      const h = maxTrend > 0 ? Math.round((d.count / maxTrend) * 100) : 0
                      return (
                        <div key={i} className="flex-1 flex flex-col items-center justify-end group relative" style={{ height: '100%' }}>
                          {d.count > 0 && (
                            <span className="absolute -top-5 text-[9px] font-semibold text-gray-500 opacity-0 group-hover:opacity-100 transition-opacity tabular-nums">{d.count}</span>
                          )}
                          <div className="w-full rounded-sm transition-all duration-300 bg-[#262367] opacity-80 hover:opacity-100"
                            style={{ height: `${h}%`, minHeight: d.count > 0 ? 2 : 0 }} />
                        </div>
                      )
                    })}
                  </div>
                </div>
              </div>
              <div className="flex justify-between mt-2 pl-8">
                {trendData.filter((_, i) => i === 0 || i === 6 || i === 13).map(d => (
                  <span key={d.date} className="text-[10px] text-gray-400">
                    {new Date(d.date + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                  </span>
                ))}
              </div>
            </div>

            <div className="bg-white border border-gray-200 rounded-xl p-5">
              <SectionHeader title="Booking Status" subtitle="Distribution for selected period" />
              {total === 0
                ? <p className="text-sm text-gray-400 text-center py-8">No bookings in this period</p>
                : <>
                    <div className="space-y-4">
                      {statusData.map(({ label, value, hex }) => (
                        <div key={label}>
                          <div className="flex items-center justify-between mb-1">
                            <div className="flex items-center gap-1.5">
                              <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: hex }} />
                              <span className="text-xs text-gray-600 truncate">{label}</span>
                            </div>
                            <span className="text-xs font-semibold text-gray-700 tabular-nums ml-2">{value} <span className="font-normal text-gray-400">({totalForPct > 0 ? Math.round((value/totalForPct)*100) : 0}%)</span></span>
                          </div>
                          <div className="w-full bg-gray-100 rounded-full h-1.5 overflow-hidden">
                            <div className="h-full rounded-full transition-all duration-500" style={{ width: `${totalForPct > 0 ? (value/totalForPct)*100 : 0}%`, backgroundColor: hex }} />
                          </div>
                        </div>
                      ))}
                    </div>
                    <div className="mt-4 flex h-2 rounded-full overflow-hidden gap-px">
                      {statusData.filter(s => s.value > 0).map(({ label, value, hex }) => (
                        <div key={label} className="transition-all"
                          style={{ width: `${(value / totalForPct) * 100}%`, backgroundColor: hex }}
                          title={`${label}: ${value}`} />
                      ))}
                    </div>
                    <div className="flex flex-wrap gap-3 mt-3">
                      {statusData.filter(s => s.value > 0).map(({ label, hex }) => (
                        <div key={label} className="flex items-center gap-1.5 text-[10px] text-gray-500">
                          <span className="w-2 h-2 rounded-full" style={{ backgroundColor: hex }} />{label}
                        </div>
                      ))}
                    </div>
                  </>
              }
            </div>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════
          TAB: BOOKINGS
      ══════════════════════════════════════════ */}
      {tab === 'bookings' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="bg-white border border-gray-200 rounded-xl p-5">
              <SectionHeader title="Room Popularity" subtitle="Total bookings per facility" />
              {roomData.length === 0
                ? <p className="text-sm text-gray-400 text-center py-8">No data yet</p>
                : <div className="space-y-4">{roomData.map(([r, c]) => <BarRow key={r} label={r} value={c} max={roomData[0][1]} />)}</div>
              }
            </div>
            <div className="bg-white border border-gray-200 rounded-xl p-5">
              <SectionHeader title="Peak Time Slots" subtitle="Most booked time windows" />
              {slotData.length === 0
                ? <p className="text-sm text-gray-400 text-center py-8">No data yet</p>
                : <div className="space-y-4">{slotData.map(([s, c]) => <BarRow key={s} label={s} value={c} max={slotData[0][1]} />)}</div>
              }
            </div>
            <div className="bg-white border border-gray-200 rounded-xl p-5">
              <SectionHeader title="Engagement Rates" subtitle="Key performance indicators" />
              <RateRow label="Completion Rate"   value={completionRate} note={`(Done + Checked-In) / ${resolved} resolved bookings`} accent="text-[#262367]" />
              <RateRow label="Check-In Rate"     value={checkinRate}    note={`${done+checkedIn} of ${everConfirmed} confirmed bookings checked in`} accent="text-emerald-600" />
              <RateRow label="Cancellation Rate" value={cancelRate}     note={`${cancelled} of ${total} total bookings cancelled`} accent="text-amber-600" />
              <RateRow label="No-Show Rate"      value={noShowRate}     note={`${noShows} of ${done+checkedIn+noShows} outcome bookings were no-shows`} accent="text-red-500" />
            </div>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════
          TAB: STUDENTS
      ══════════════════════════════════════════ */}
      {tab === 'students' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white border border-gray-200 rounded-xl p-5">
              <SectionHeader title="Student Account Health" subtitle="Current status across all registered accounts" />
              <div className="grid grid-cols-2 gap-3">
                {[
                  { label: 'Active',    value: activeStudents,  dot: '#10b981' },
                  { label: 'Pending',   value: pendingStudents, dot: '#f59e0b' },
                  { label: 'Suspended', value: suspended,       dot: '#ef4444' },
                  { label: 'Total',     value: students.length, dot: '#6b7280' },
                ].map(({ label, value, dot }) => (
                  <div key={label} className="border border-gray-100 rounded-lg p-4">
                    <div className="flex items-center gap-2 mb-2">
                      <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: dot }} />
                      <span className="text-xs text-gray-500 font-medium">{label}</span>
                    </div>
                    <p className="text-2xl font-bold text-gray-900 tabular-nums leading-none">{value}</p>
                  </div>
                ))}
              </div>
              {students.length > 0 && (
                <div className="mt-4 flex h-1 rounded-full overflow-hidden gap-px">
                  <div className="bg-emerald-400 transition-all" style={{ width: `${(activeStudents / students.length) * 100}%` }} />
                  <div className="bg-amber-400  transition-all" style={{ width: `${(pendingStudents / students.length) * 100}%` }} />
                  <div className="bg-red-400    transition-all" style={{ width: `${(suspended / students.length) * 100}%` }} />
                </div>
              )}
            </div>
            <div className="bg-white border border-gray-200 rounded-xl p-5">
              <SectionHeader title="Students by Department" subtitle="Registered students per college" />
              {deptData.length === 0
                ? <p className="text-sm text-gray-400 text-center py-8">No data yet</p>
                : <div className="space-y-4">{deptData.map(([d, c]) => <BarRow key={d} label={d.replace('College of ', '')} value={c} max={deptData[0][1]} />)}</div>
              }
            </div>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════
          TAB: CYBERSPACE
      ══════════════════════════════════════════ */}
      {tab === 'cyberspace' && (
        <div className="space-y-4">
          {/* KPI row */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              { icon: Monitor,      label: 'Total Sessions',     value: csAll.length,  note: `${csRate}% of all bookings this period` },
              { icon: CheckCircle2, label: 'Completed',          value: csDone.length, note: 'Marked Done by admin' },
              { icon: Zap,          label: 'Live Right Now',     value: csLive.length, note: 'Currently in session' },
              { icon: Users2,       label: 'Unique Students',    value: csUnique,      note: 'Distinct users who accessed' },
            ].map(({ icon: Icon, label, value, note }) => (
              <StatCard key={label} icon={Icon} label={label} value={value} note={note} />
            ))}
          </div>

          {csAll.length === 0 ? (
            <div className="bg-white border border-gray-200 rounded-xl p-12 text-center">
              <Monitor size={32} className="text-gray-300 mx-auto mb-3" />
              <p className="text-sm font-medium text-gray-400">No Cyberspace sessions in this period</p>
              <p className="text-xs text-gray-300 mt-1">Sessions appear once an access code is issued to a student</p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                {/* Sessions by room */}
                <div className="bg-white border border-gray-200 rounded-xl p-5">
                  <SectionHeader title="Sessions by Room" subtitle="Which rooms are used most for Cyberspace" />
                  <div className="space-y-4">
                    {csRoomData.map(([r, c]) => <BarRow key={r} label={r} value={c} max={csRoomData[0][1]} />)}
                  </div>
                </div>

                {/* Sessions by time slot */}
                <div className="bg-white border border-gray-200 rounded-xl p-5">
                  <SectionHeader title="Sessions by Time Slot" subtitle="Peak Cyberspace hours" />
                  <div className="space-y-4">
                    {csSlotData.length === 0
                      ? <p className="text-sm text-gray-400 text-center py-6">No data</p>
                      : csSlotData.map(([s, c]) => <BarRow key={s} label={s} value={c} max={csSlotData[0][1]} />)
                    }
                  </div>
                </div>

                {/* Adoption ring */}
                <div className="bg-white border border-gray-200 rounded-xl p-5">
                  <SectionHeader title="Cyberspace Adoption" subtitle="Of all bookings, how many used Cyberspace" />
                  <div className="flex flex-col items-center gap-3 py-3">
                    <div className="relative w-28 h-28">
                      <svg viewBox="0 0 36 36" className="w-full h-full -rotate-90">
                        <circle cx="18" cy="18" r="15.9" fill="none" stroke="#f3f4f6" strokeWidth="3.2" />
                        <circle cx="18" cy="18" r="15.9" fill="none" stroke="#262367" strokeWidth="3.2"
                          strokeDasharray={`${csRate} ${100 - csRate}`} strokeLinecap="round" />
                      </svg>
                      <div className="absolute inset-0 flex flex-col items-center justify-center">
                        <span className="text-2xl font-bold text-gray-900 tabular-nums">{csRate}%</span>
                        <span className="text-[10px] text-gray-400 font-medium">adoption</span>
                      </div>
                    </div>
                    <div className="w-full space-y-2">
                      <div className="flex justify-between text-xs text-gray-500">
                        <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-[#262367] inline-block" />Used Cyberspace</span>
                        <span className="font-semibold tabular-nums">{csAll.length}</span>
                      </div>
                      <div className="flex justify-between text-xs text-gray-500">
                        <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-gray-200 inline-block" />Room only</span>
                        <span className="font-semibold tabular-nums">{realBookings - csAll.length}</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Recent sessions table */}
              {recentCS.length > 0 && (
                <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
                  <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
                    <div>
                      <p className="text-sm font-semibold text-gray-900">Recent Cyberspace Sessions</p>
                      <p className="text-xs text-gray-400 mt-0.5">Most recent first</p>
                    </div>
                    <span className="text-xs font-medium bg-[#262367]/8 text-[#262367] px-2.5 py-1 rounded-full">{csAll.length} total</span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-gray-100 bg-gray-50">
                          {['Student', 'Room', 'Date', 'Time Slot', 'Status'].map(h => (
                            <th key={h} className="px-4 py-2.5 text-left text-[11px] font-semibold text-gray-400 uppercase tracking-wider whitespace-nowrap">{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-50">
                        {recentCS.map((b, i) => {
                          const meta = CS_STATUS[b.status] || { bg: 'bg-gray-100', text: 'text-gray-600', label: b.status }
                          return (
                            <tr key={b.docId || i} className="hover:bg-gray-50/60 transition-colors">
                              <td className="px-4 py-3 font-medium text-gray-800 whitespace-nowrap">
                                {b.student_name || '—'}
                                {b.student_id && <span className="ml-1.5 text-[11px] text-gray-400 font-normal">{b.student_id}</span>}
                              </td>
                              <td className="px-4 py-3 text-gray-600 whitespace-nowrap">{b.room_name || '—'}</td>
                              <td className="px-4 py-3 text-gray-500 whitespace-nowrap tabular-nums">
                                {b.booking_date ? new Date(b.booking_date + 'T00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—'}
                              </td>
                              <td className="px-4 py-3 text-gray-500 whitespace-nowrap">{b.time || '—'}</td>
                              <td className="px-4 py-3">
                                <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold ${meta.bg} ${meta.text}`}>
                                  {meta.label}
                                </span>
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

    </div>
  )
}

// ─────────────────────────────────────────────────────────────
// ACCOUNT SETTINGS
// ─────────────────────────────────────────────────────────────

function AccountSettings({ profile, setProfile }) {
  const [name, setName]   = useState(profile?.name  || 'Administrator')
  const [email, setEmail] = useState(profile?.email || 'admin@lcspace.edu.ph')
  const [saving, setSaving]   = useState(false)
  const [saved, setSaved]     = useState(false)
  const [saveError, setSaveError] = useState('')

  // Change password states
  const [curPw,  setCurPw]  = useState('')
  const [newPw,  setNewPw]  = useState('')
  const [confPw, setConfPw] = useState('')
  const [showCurPw, setShowCurPw]  = useState(false)
  const [showNewPw, setShowNewPw]  = useState(false)
  const [pwSaving,  setPwSaving]   = useState(false)
  const [pwMsg,     setPwMsg]      = useState(null) // { type: 'ok'|'err', text }

  // System info
  const sysInfo = useMemo(() => ({
    projectId:  'lcspace-app (Firebase)',
    browser:    navigator.userAgent.split(' ').slice(-2).join(' '),
    platform:   navigator.platform || 'Web',
    lastLogin:  profile?.last_login
      ? new Date(profile.last_login).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })
      : (new Date().toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })),
    uid:        profile?.uid || '—',
  }), [profile])

  async function handleSave(e) {
    e.preventDefault()
    setSaving(true)
    setSaveError('')
    try {
      const updated = { ...profile, name, email }
      sessionStorage.setItem('admin_user', JSON.stringify(updated))
      if (setProfile) setProfile(updated)
      // Persist to Firestore if UID is available
      if (profile?.uid) {
        try {
          await setDoc(doc(db, 'admin_users', profile.uid), { name, email, updated_at: serverTimestamp() }, { merge: true })
        } catch (fsErr) { console.warn('Firestore profile save skipped:', fsErr.message) }
      }
      setSaved(true)
      setTimeout(() => setSaved(false), 3000)
    } catch (err) {
      setSaveError(err.message || 'Failed to save changes.')
    } finally {
      setSaving(false)
    }
  }

  async function handleChangePassword(e) {
    e.preventDefault()
    setPwMsg(null)
    if (newPw !== confPw)    { setPwMsg({ type: 'err', text: 'New passwords do not match.' }); return }
    if (newPw.length < 6)    { setPwMsg({ type: 'err', text: 'Password must be at least 6 characters.' }); return }
    if (!curPw.trim())       { setPwMsg({ type: 'err', text: 'Current password is required to confirm your identity.' }); return }
    setPwSaving(true)
    try {
      const { getAuth, reauthenticateWithCredential, EmailAuthProvider, updatePassword } = await import('firebase/auth')
      const authInst = getAuth()
      const user = authInst.currentUser
      if (!user) throw new Error('Not authenticated. Please sign out and sign in again.')
      const credential = EmailAuthProvider.credential(user.email, curPw)
      await reauthenticateWithCredential(user, credential)
      await updatePassword(user, newPw)
      setPwMsg({ type: 'ok', text: 'Password updated successfully.' })
      setCurPw(''); setNewPw(''); setConfPw('')
    } catch (err) {
      const msg = err.code === 'auth/wrong-password' ? 'Incorrect current password.'
        : err.code === 'auth/too-many-requests' ? 'Too many attempts. Try again later.'
        : err.message || 'Password change failed.'
      setPwMsg({ type: 'err', text: msg })
    } finally {
      setPwSaving(false)
    }
  }

  async function handleSignOutAll() {
    try {
      const { getAuth } = await import('firebase/auth')
      await getAuth().signOut()
      sessionStorage.removeItem('admin_user')
      window.location.reload()
    } catch (err) {
      alert('Sign out failed: ' + err.message)
    }
  }

  const pwScore = (() => {
    if (!newPw) return 0
    return (newPw.length >= 8 ? 1 : 0) + (/[A-Z]/.test(newPw) ? 1 : 0) + (/[0-9]/.test(newPw) ? 1 : 0) + (/[^A-Za-z0-9]/.test(newPw) ? 1 : 0)
  })()
  const pwStrength = ['', 'Weak', 'Fair', 'Good', 'Strong'][pwScore]
  const pwStrengthColor = ['', 'text-red-500', 'text-amber-500', 'text-blue-500', 'text-emerald-600'][pwScore]
  const pwBarColors = ['', 'bg-red-400', 'bg-amber-400', 'bg-blue-400', 'bg-emerald-500']

  return (
    <div className="max-w-4xl mx-auto py-10 px-4 sm:px-6 lg:px-8">
      <div className="mb-8">
        <h2 className="text-2xl font-bold text-gray-900 tracking-tight">Account Settings</h2>
        <p className="text-sm text-gray-500 mt-1">Manage your administrative profile, security, and system preferences.</p>
      </div>

      <div className="space-y-6">
        {/* ── Profile Card ── */}
        <div className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm flex flex-col sm:flex-row items-center sm:items-start gap-6">
          <div className="relative">
            <img
              src={`https://ui-avatars.com/api/?name=${encodeURIComponent(name || 'Admin')}&background=262367&color=F5C900&size=80&rounded=true`}
              className="w-20 h-20 rounded-full border-2 border-[#262367]/20 object-cover" alt="Profile"
            />
            <span className="absolute bottom-0 right-0 w-5 h-5 bg-emerald-400 rounded-full border-2 border-white" title="Online" />
          </div>
          <div className="flex-1 text-center sm:text-left">
            <h3 className="text-xl font-bold text-gray-900">{name}</h3>
            <p className="text-sm text-gray-500 font-medium">{email}</p>
            <div className="flex items-center gap-2 mt-2 justify-center sm:justify-start flex-wrap">
              <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold bg-[#262367]/10 text-[#262367]">
                <Shield className="w-3 h-3 mr-1" /> System Administrator
              </span>
              <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full mr-1.5 animate-pulse" /> Active Session
              </span>
            </div>
          </div>
        </div>

        {/* ── Institutional Details ── */}
        <div className="bg-white rounded-2xl border border-gray-200 shadow-sm">
          <div className="p-6 border-b border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-gray-900">Institutional Details</h3>
              <p className="text-xs text-gray-500 mt-0.5">Changes are saved to your profile and persisted across sessions.</p>
            </div>
            {saved && (
              <div className="flex items-center gap-1.5 text-xs font-bold text-green-600 bg-green-50 px-3 py-1.5 rounded-lg border border-green-200">
                <Check size={13} /> Changes Saved
              </div>
            )}
          </div>
          <form onSubmit={handleSave} className="p-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 mb-6">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1.5">Full Name</label>
                <input type="text" value={name} onChange={e => setName(e.target.value)} required
                  className="w-full px-4 py-2.5 rounded-xl border border-gray-200 bg-white focus:border-[#262367] focus:ring-1 focus:ring-[#262367] outline-none transition text-sm font-medium" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1.5">Email Address</label>
                <input type="email" value={email} onChange={e => setEmail(e.target.value)} required
                  className="w-full px-4 py-2.5 rounded-xl border border-gray-200 bg-white focus:border-[#262367] focus:ring-1 focus:ring-[#262367] outline-none transition text-sm font-medium" />
              </div>
            </div>
            {saveError && <p className="text-xs text-red-500 mb-4">{saveError}</p>}
            <div className="flex justify-end pt-4 border-t border-gray-100">
              <button type="submit" disabled={saving}
                className="bg-[#262367] text-white px-6 py-2.5 rounded-xl font-bold text-sm hover:bg-[#35318c] transition shadow-sm disabled:opacity-50 flex items-center gap-2">
                {saving ? <><div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" /> Saving…</> : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>

        {/* ── Change Password ── */}
        <div className="bg-white rounded-2xl border border-gray-200 shadow-sm">
          <div className="p-6 border-b border-gray-100">
            <h3 className="text-base font-bold text-gray-900">Change Admin Password</h3>
            <p className="text-xs text-gray-500 mt-0.5">Requires your current password to confirm your identity before updating.</p>
          </div>
          <form onSubmit={handleChangePassword} className="p-6 space-y-4">
            {pwMsg && (
              <div className={`flex items-center gap-2 px-4 py-3 rounded-xl text-xs font-semibold ${pwMsg.type === 'ok' ? 'bg-green-50 text-green-700 border border-green-200' : 'bg-red-50 text-red-600 border border-red-200'}`}>
                {pwMsg.type === 'ok' ? <CheckCircle2 size={14} /> : <AlertCircle size={14} />}
                {pwMsg.text}
              </div>
            )}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* Current password */}
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1.5">Current Password</label>
                <div className="relative">
                  <input type={showCurPw ? 'text' : 'password'} value={curPw} onChange={e => setCurPw(e.target.value)} required
                    placeholder="Current password" autoComplete="current-password"
                    className="w-full pr-9 px-3 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:border-[#262367] focus:ring-1 focus:ring-[#262367] transition" />
                  <button type="button" onClick={() => setShowCurPw(v => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">{showCurPw ? <EyeOff size={14} /> : <Eye size={14} />}</button>
                </div>
              </div>
              {/* New password */}
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1.5">New Password</label>
                <div className="relative">
                  <input type={showNewPw ? 'text' : 'password'} value={newPw} onChange={e => setNewPw(e.target.value)} required
                    placeholder="At least 6 characters" autoComplete="new-password"
                    className="w-full pr-9 px-3 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:border-[#262367] focus:ring-1 focus:ring-[#262367] transition" />
                  <button type="button" onClick={() => setShowNewPw(v => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">{showNewPw ? <EyeOff size={14} /> : <Eye size={14} />}</button>
                </div>
                {newPw && (
                  <div className="mt-1.5">
                    <div className="flex gap-1">{[1,2,3,4].map(i => <div key={i} className={`h-1 flex-1 rounded-full ${i <= pwScore ? pwBarColors[pwScore] : 'bg-gray-200'}`} />)}</div>
                    <p className={`text-[10px] font-bold mt-0.5 ${pwStrengthColor}`}>{pwStrength}</p>
                  </div>
                )}
              </div>
              {/* Confirm password */}
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1.5">Confirm New Password</label>
                <input type="password" value={confPw} onChange={e => setConfPw(e.target.value)} required
                  placeholder="Repeat new password" autoComplete="new-password"
                  className={`w-full px-3 py-2.5 rounded-xl border text-sm focus:outline-none focus:ring-1 transition ${confPw && confPw !== newPw ? 'border-red-300 focus:border-red-400 focus:ring-red-200' : 'border-gray-200 focus:border-[#262367] focus:ring-[#262367]'}`} />
                {confPw && confPw !== newPw && <p className="text-[10px] text-red-500 mt-1 font-semibold">Passwords don't match</p>}
              </div>
            </div>
            <div className="flex justify-end pt-2">
              <button type="submit" disabled={pwSaving || !curPw || !newPw || !confPw}
                className="flex items-center gap-2 bg-[#262367] text-white px-5 py-2.5 rounded-xl font-bold text-sm hover:bg-[#35318c] transition disabled:opacity-40">
                {pwSaving ? <><div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" /> Updating…</> : <><Lock size={13} /> Update Password</>}
              </button>
            </div>
          </form>
        </div>

        {/* ── System Information ── */}
        <div className="bg-white rounded-2xl border border-gray-200 shadow-sm">
          <div className="p-6 border-b border-gray-100">
            <h3 className="text-base font-bold text-gray-900">System Information</h3>
            <p className="text-xs text-gray-500 mt-0.5">Read-only details about your admin session and environment.</p>
          </div>
          <div className="p-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
            {[
              { label: 'Firebase Project', value: sysInfo.projectId, Icon: Database },
              { label: 'Admin UID', value: sysInfo.uid, Icon: User, mono: true },
              { label: 'Last Login', value: sysInfo.lastLogin, Icon: Clock },
              { label: 'Browser', value: sysInfo.browser, Icon: Monitor },
              { label: 'Platform', value: sysInfo.platform, Icon: Settings2 },
              { label: 'App Version', value: 'LCspace Admin v2.0', Icon: Info },
            ].map(({ label, value, Icon, mono }) => (
              <div key={label} className="flex items-start gap-3 p-3 rounded-xl bg-gray-50 border border-gray-100">
                <div className="w-8 h-8 rounded-lg bg-white border border-gray-200 flex items-center justify-center flex-shrink-0">
                  <Icon className="w-4 h-4 text-[#262367]" />
                </div>
                <div className="min-w-0">
                  <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">{label}</p>
                  <p className={`text-sm font-medium text-gray-800 mt-0.5 break-all ${mono ? 'font-mono text-xs' : ''}`}>{value}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* ── Danger Zone ── */}
        <div className="bg-white rounded-2xl border border-red-200 shadow-sm">
          <div className="p-6 border-b border-red-100">
            <h3 className="text-base font-bold text-red-700 flex items-center gap-2"><AlertCircle className="w-4 h-4" /> Danger Zone</h3>
            <p className="text-xs text-red-500 mt-0.5">These actions are irreversible or will immediately end your session.</p>
          </div>
          <div className="p-6 space-y-3">
            <div className="flex items-center justify-between gap-4 p-4 rounded-xl border border-red-100 bg-red-50/40">
              <div>
                <p className="text-sm font-bold text-gray-800">Sign Out This Device</p>
                <p className="text-xs text-gray-500 mt-0.5">Ends your current admin session. You'll need to sign in again.</p>
              </div>
              <button onClick={handleSignOutAll}
                className="flex-shrink-0 flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-red-500 hover:bg-red-600 text-white text-xs font-bold transition">
                <LogOut size={13} /> Sign Out
              </button>
            </div>
            <div className="flex items-center justify-between gap-4 p-4 rounded-xl border border-gray-200 bg-gray-50/40 opacity-60">
              <div>
                <p className="text-sm font-bold text-gray-800">Deactivate Admin Account</p>
                <p className="text-xs text-gray-500 mt-0.5">Locks this admin account. Contact your system developer to restore.</p>
              </div>
              <button disabled
                className="flex-shrink-0 flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-gray-200 text-gray-500 text-xs font-bold cursor-not-allowed">
                <Lock size={13} /> Deactivate
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}


// ─────────────────────────────────────────────────────────────
// MAIL SYSTEM
// ─────────────────────────────────────────────────────────────

function AdminMail({ setAlertConfig }) {
  const [messages, setMessages] = useState([])
  const [subject, setSubject] = useState('')
  const [content, setContent] = useState('')
  const [recipientType, setRecipientType] = useState('all') // 'all' | 'student'
  const [selectedStudent, setSelectedStudent] = useState(null)
  const [studentSearch, setStudentSearch] = useState('')
  const [students, setStudents] = useState([])
  const [sending, setSending] = useState(false)
  const [selected, setSelected] = useState(null)
  const [deletingId, setDeletingId] = useState(null)
  const [activeTab, setActiveTab] = useState('sent') // 'sent' | 'inbox'

  useEffect(() => {
    const q = query(collection(db, 'admin_messages'), orderBy('created_at', 'desc'))
    const unsub = onSnapshot(q, snap => {
      setMessages(snap.docs.map(d => ({ id: d.id, ...d.data() })))
    })
    // Load students for recipient dropdown (exclude rejected accounts)
    getDocs(query(collection(db, 'users'), where('role', '==', 'student')))
      .then(snap => setStudents(snap.docs.map(d => ({ uid: d.id, ...d.data() })).filter(u => u.status !== 'rejected').sort((a, b) => (a.name || '').localeCompare(b.name || ''))))
      .catch(() => { })
    return unsub
  }, [])

  async function handleDeleteMessage(msgId) {
    setDeletingId(msgId)
    try {
      await deleteDoc(doc(db, 'admin_messages', msgId))
      if (selected?.id === msgId) setSelected(null)
    } catch (err) {
      console.error(err)
      setAlertConfig({ type: 'alert', title: 'Error', message: 'Failed to delete message.' })
    }
    setDeletingId(null)
  }

  async function handleSend(e) {
    e.preventDefault()
    if (!subject.trim() || !content.trim()) return
    if (recipientType === 'student' && !selectedStudent) return
    setSending(true)
    try {
      await addDoc(collection(db, 'admin_messages'), {
        subject: sanitizeText(subject),
        message: sanitizeText(content),
        direction: recipientType === 'all' ? 'to_all' : 'to_student',
        recipient_id: recipientType === 'all' ? 'all' : selectedStudent.student_id,
        recipient_uid: recipientType === 'all' ? null : selectedStudent.uid,
        recipient_name: recipientType === 'all' ? null : (selectedStudent.name || null),
        recipient_student_id: recipientType === 'all' ? null : (selectedStudent.student_id || null),
        created_at: serverTimestamp()
      })
      setSubject('')
      setContent('')
      setRecipientType('all')
      setSelectedStudent(null)
      setStudentSearch('')
      setAlertConfig({ type: 'alert', title: 'Message Sent', message: 'Your message has been delivered.' })
    } catch (err) {
      console.error(err)
      setAlertConfig({ type: 'alert', title: 'Error', message: 'Failed to send message.' })
    } finally {
      setSending(false)
    }
  }

  function fmt(ts) {
    if (!ts) return '—'
    const d = new Date(ts.seconds ? ts.seconds * 1000 : ts)
    const now = new Date()
    if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
  }

  // Cyberspace session invites are student-to-student — they don't belong in the admin mailbox.
  const adminMail = messages.filter(m => m.type !== 'session_invite')
  const sentMessages = adminMail.filter(m => m.direction !== 'from_student')
  const inboxMessages = adminMail.filter(m => m.direction === 'from_student')
  const tabMessages = activeTab === 'sent' ? sentMessages : inboxMessages

  const filteredStudents = studentSearch.trim()
    ? students.filter(s => (s.name || '').toLowerCase().includes(studentSearch.toLowerCase()) || (s.student_id || '').includes(studentSearch))
    : students

  return (
    <div className="max-w-5xl">
      <div className="mb-6">
        <h2 className="text-base font-semibold text-gray-900">Mail System</h2>
        <p className="text-xs text-gray-400 mt-0.5">Send messages to students and view replies.</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        {/* Compose */}
        <div className="lg:col-span-2">
          <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-gray-100">
              <h3 className="text-sm font-semibold text-gray-900">New Message</h3>
            </div>
            <form onSubmit={handleSend} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1.5">Recipient</label>
                <div className="flex rounded-lg border border-gray-300 overflow-hidden text-xs">
                  <button type="button"
                    onClick={() => { setRecipientType('all'); setSelectedStudent(null); setStudentSearch('') }}
                    className={`flex-1 py-2 font-medium transition ${recipientType === 'all' ? 'bg-[#262367] text-white' : 'bg-white text-gray-600 hover:bg-gray-50'}`}>
                    All Students
                  </button>
                  <button type="button"
                    onClick={() => setRecipientType('student')}
                    className={`flex-1 py-2 font-medium transition ${recipientType === 'student' ? 'bg-[#262367] text-white' : 'bg-white text-gray-600 hover:bg-gray-50'}`}>
                    Specific Student
                  </button>
                </div>
                {recipientType === 'student' && (
                  <div className="mt-2 relative">
                    <input
                      value={studentSearch}
                      onChange={e => { setStudentSearch(e.target.value); setSelectedStudent(null) }}
                      placeholder="Search by name or student ID…"
                      className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-1 focus:ring-[#262367] focus:border-[#262367] transition"
                    />
                    {studentSearch && !selectedStudent && filteredStudents.length > 0 && (
                      <div className="absolute z-10 w-full mt-1 bg-white border border-gray-200 rounded-lg shadow-lg max-h-48 overflow-y-auto">
                        {filteredStudents.slice(0, 20).map(s => (
                          <button key={s.uid} type="button"
                            onClick={() => { setSelectedStudent(s); setStudentSearch(`${s.name} (${s.student_id})`) }}
                            className="w-full text-left px-3 py-2.5 hover:bg-gray-50 transition border-b border-gray-100 last:border-0">
                            <p className="text-sm font-medium text-gray-900">{s.name}</p>
                            <p className="text-[11px] text-gray-500">{s.student_id}</p>
                          </button>
                        ))}
                      </div>
                    )}
                    {selectedStudent && (
                      <div className="mt-1.5 flex items-center gap-2 px-2.5 py-1.5 bg-[#262367]/5 border border-[#262367]/20 rounded-lg">
                        <span className="text-xs font-medium text-[#262367] flex-1">{selectedStudent.name} — {selectedStudent.student_id}</span>
                        <button type="button" onClick={() => { setSelectedStudent(null); setStudentSearch('') }} className="text-gray-400 hover:text-gray-600 transition"><X size={12} /></button>
                      </div>
                    )}
                  </div>
                )}
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1.5">Subject</label>
                <input
                  value={subject}
                  onChange={e => setSubject(e.target.value)}
                  required
                  placeholder="Message subject"
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-1 focus:ring-[#262367] focus:border-[#262367] transition"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1.5">Message</label>
                <textarea
                  value={content}
                  onChange={e => setContent(e.target.value)}
                  required
                  rows={5}
                  placeholder="Write your message..."
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-1 focus:ring-[#262367] focus:border-[#262367] transition resize-none"
                />
              </div>
              <button
                type="submit"
                disabled={sending || (recipientType === 'student' && !selectedStudent)}
                className="w-full flex items-center justify-center gap-2 bg-[#262367] text-white py-2.5 rounded-lg text-sm font-semibold hover:bg-[#35318c] transition disabled:opacity-50"
              >
                {sending
                  ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  : <><Send className="w-3.5 h-3.5" /> Send Message</>
                }
              </button>
            </form>
          </div>
        </div>

        {/* Messages panel */}
        <div className="lg:col-span-3">
          <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-gray-100 flex items-center justify-between">
              <div className="flex gap-1">
                {[['sent', 'Sent', sentMessages.length], ['inbox', 'Inbox', inboxMessages.length]].map(([tab, label, count]) => (
                  <button key={tab} onClick={() => { setActiveTab(tab); setSelected(null) }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 ${activeTab === tab ? 'bg-[#262367] text-white' : 'text-gray-500 hover:bg-gray-100'}`}>
                    {label}
                    {count > 0 && <span className={`text-[10px] px-1.5 py-0.5 rounded-full ${activeTab === tab ? 'bg-white/20' : 'bg-gray-200 text-gray-600'}`}>{count}</span>}
                  </button>
                ))}
              </div>
            </div>
            {tabMessages.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-14 text-center px-6">
                <MailOpen className="w-9 h-9 text-gray-300 mb-3" />
                <p className="text-sm font-medium text-gray-600">{activeTab === 'sent' ? 'No messages sent yet' : 'No messages from students'}</p>
              </div>
            ) : selected ? (
              <div className="p-5">
                <div className="flex items-center justify-between mb-4">
                  <button onClick={() => setSelected(null)} className="text-xs text-[#262367] hover:underline flex items-center gap-1">← Back to list</button>
                  <div className="flex items-center gap-2">
                    {selected.direction === 'from_student' && selected.sender_uid && (
                      <button
                        onClick={() => {
                          const student = students.find(s => s.uid === selected.sender_uid) || {
                            uid: selected.sender_uid,
                            name: selected.sender_name,
                            student_id: selected.sender_student_id,
                          }
                          setRecipientType('student')
                          setSelectedStudent(student)
                          setStudentSearch(`${student.name} (${student.student_id})`)
                          setSubject(selected.subject?.startsWith('Re:') ? selected.subject : `Re: ${selected.subject || ''}`)
                          setContent('')
                          setSelected(null)
                          window.scrollTo({ top: 0, behavior: 'smooth' })
                        }}
                        className="flex items-center gap-1.5 text-xs text-[#262367] border border-[#262367]/30 hover:bg-[#262367]/5 rounded-lg px-3 py-1.5 transition font-semibold"
                      >
                        <Send size={12} /> Reply
                      </button>
                    )}
                    <button onClick={() => handleDeleteMessage(selected.id)} disabled={deletingId === selected.id}
                      className="flex items-center gap-1.5 text-xs text-red-500 hover:text-red-700 border border-red-200 hover:bg-red-50 rounded-lg px-3 py-1.5 transition disabled:opacity-50">
                      {deletingId === selected.id ? <div className="w-3 h-3 border-2 border-red-300 border-t-red-500 rounded-full animate-spin" /> : <Trash2 size={12} />}
                      Delete
                    </button>
                  </div>
                </div>
                <h4 className="text-base font-semibold text-gray-900 mb-1">{selected.subject}</h4>
                <div className="flex items-center gap-3 mb-4 text-xs text-gray-500">
                  {selected.direction === 'from_student'
                    ? <span>From: <span className="font-medium text-blue-700">{selected.sender_name} ({selected.sender_student_id})</span></span>
                    : <span>To: <span className={`font-medium ${selected.recipient_id === 'all' ? 'text-amber-700' : 'text-blue-700'}`}>
                      {selected.recipient_id === 'all'
                        ? 'All Students'
                        : (selected.recipient_name && selected.recipient_student_id)
                          ? `${selected.recipient_name} (${selected.recipient_student_id})`
                          : selected.recipient_id}
                    </span></span>
                  }
                  <span className="text-gray-300">·</span>
                  <span>{selected.created_at ? new Date(selected.created_at.seconds * 1000).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '—'}</span>
                  {selected.direction !== 'from_student' && selected.recipient_id !== 'all' && (
                    <>
                      <span className="text-gray-300">·</span>
                      {selected.read
                        ? <span className="inline-flex items-center gap-1 text-emerald-600 font-semibold">
                            <CheckCircle2 size={12} /> Seen{selected.read_at ? ` · ${new Date(selected.read_at.seconds * 1000).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}` : ''}
                          </span>
                        : <span className="inline-flex items-center gap-1 text-gray-400 font-medium"><Check size={12} /> Delivered</span>}
                    </>
                  )}
                </div>
                <div className="bg-gray-50 border border-gray-200 rounded-xl p-4">
                  <p className="text-sm text-gray-700 whitespace-pre-wrap leading-relaxed break-all">{selected.message}</p>
                </div>
              </div>
            ) : (
              <div className="divide-y divide-gray-100 max-h-[500px] overflow-y-auto">
                {tabMessages.map(m => (
                  <div key={m.id} onClick={() => {
                      setSelected(m)
                      // Mark a student's message read so their Sent shows "Seen by admin"
                      if (m.direction === 'from_student' && !m.read) {
                        updateDoc(doc(db, 'admin_messages', m.id), { read: true, read_at: serverTimestamp() }).catch(() => { })
                      }
                    }}
                    className="group w-full text-left px-5 py-4 hover:bg-gray-50 transition cursor-pointer flex items-start gap-3">
                    <div className="w-7 h-7 rounded-full bg-[#262367]/10 flex items-center justify-center flex-shrink-0 mt-0.5">
                      {m.direction === 'from_student' ? <Mail size={13} className="text-green-600" /> : m.recipient_id === 'all' ? <Megaphone size={13} className="text-[#262367]" /> : <Mail size={13} className="text-[#262367]" />}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-medium text-gray-900 truncate">{m.subject}</span>
                        <span className="text-[11px] text-gray-400 flex-shrink-0">{fmt(m.created_at)}</span>
                      </div>
                      <p className="text-xs text-gray-500 truncate mt-0.5">{m.message?.substring(0, 70)}{m.message?.length > 70 ? '…' : ''}</p>
                      <div className="mt-1 flex items-center gap-1.5 flex-wrap">
                        {m.direction === 'from_student'
                          ? <span className="inline-block text-[10px] font-medium px-1.5 py-0.5 rounded border bg-green-50 text-green-700 border-green-200">{m.sender_name} ({m.sender_student_id})</span>
                          : <span className={`inline-block text-[10px] font-medium px-1.5 py-0.5 rounded border ${m.recipient_id === 'all' ? 'bg-amber-50 text-amber-700 border-amber-200' : 'bg-blue-50 text-blue-700 border-blue-200'}`}>
                            {m.recipient_id === 'all'
                              ? 'Broadcast'
                              : (m.recipient_name ? `${m.recipient_name} (${m.recipient_student_id || m.recipient_id})` : m.recipient_id)}
                          </span>
                        }
                        {m.direction !== 'from_student' && m.recipient_id !== 'all' && (
                          m.read
                            ? <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-emerald-600"><CheckCircle2 size={11} /> Seen</span>
                            : <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-gray-400"><Check size={11} /> Delivered</span>
                        )}
                      </div>
                    </div>
                    <button onClick={e => { e.stopPropagation(); handleDeleteMessage(m.id) }} disabled={deletingId === m.id}
                      className="opacity-0 group-hover:opacity-100 transition flex-shrink-0 mt-0.5 p-1.5 rounded-lg hover:bg-red-50 text-gray-400 hover:text-red-500 disabled:opacity-50" title="Delete">
                      {deletingId === m.id ? <div className="w-3.5 h-3.5 border-2 border-red-300 border-t-red-500 rounded-full animate-spin" /> : <Trash2 size={13} />}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

// ─────────────────────────────────────────────────────────────
// HELP TICKETS
// ─────────────────────────────────────────────────────────────

function AdminHelp({ setAlertConfig }) {
  const [tickets, setTickets] = useState([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState('all')

  useEffect(() => {
    const q = query(collection(db, 'help_tickets'), orderBy('created_at', 'desc'))
    const unsub = onSnapshot(q, snap => {
      setTickets(snap.docs.map(d => ({ id: d.id, ...d.data() })))
      setLoading(false)
    }, err => { console.error(err); setLoading(false) })
    return unsub
  }, [])

  async function handleResolve(id) {
    setAlertConfig({
      type: 'confirm',
      title: 'Mark as Resolved',
      message: 'Mark this support ticket as resolved?',
      onConfirm: async () => {
        try { await updateDoc(doc(db, 'help_tickets', id), { status: 'Resolved' }) }
        catch (err) { console.error(err) }
      }
    })
  }

  async function handleDelete(id) {
    setAlertConfig({
      type: 'confirm',
      title: 'Delete Ticket',
      message: 'Permanently delete this support ticket? This cannot be undone.',
      onConfirm: async () => {
        try { await deleteDoc(doc(db, 'help_tickets', id)) }
        catch (err) { console.error(err) }
      }
    })
  }

  const stats = {
    total: tickets.length,
    open: tickets.filter(t => t.status !== 'Resolved').length,
    resolved: tickets.filter(t => t.status === 'Resolved').length,
  }

  const filtered = filter === 'open'
    ? tickets.filter(t => t.status !== 'Resolved')
    : filter === 'resolved'
      ? tickets.filter(t => t.status === 'Resolved')
      : tickets

  function fmt(ts) {
    if (!ts) return '—'
    return new Date(ts.seconds ? ts.seconds * 1000 : ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
  }

  return (
    <div className="max-w-5xl">
      <div className="mb-6">
        <h2 className="text-base font-semibold text-gray-900">Help Tickets</h2>
        <p className="text-xs text-gray-400 mt-0.5">Review and resolve student support requests.</p>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-3 gap-4 mb-6">
        {[
          { label: 'Total', value: stats.total, f: 'all', textColor: 'text-gray-900' },
          { label: 'Open', value: stats.open, f: 'open', textColor: 'text-amber-600' },
          { label: 'Resolved', value: stats.resolved, f: 'resolved', textColor: 'text-green-600' },
        ].map(({ label, value, f, textColor }) => (
          <button
            key={label}
            onClick={() => setFilter(f)}
            className={`bg-white border rounded-xl px-5 py-4 text-left transition ${filter === f ? 'border-[#262367] ring-1 ring-[#262367]' : 'border-gray-200 hover:border-gray-300'}`}
          >
            <p className="text-xs text-gray-500 mb-1">{label}</p>
            <p className={`text-2xl font-bold ${textColor}`}>{value}</p>
          </button>
        ))}
      </div>

      {/* Ticket list */}
      <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-gray-100 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-gray-900">
            {filter === 'all' ? 'All Tickets' : filter === 'open' ? 'Open Tickets' : 'Resolved Tickets'}
          </h3>
          <span className="text-xs text-gray-400">{filtered.length} shown</span>
        </div>
        {loading ? (
          <div className="flex items-center justify-center h-40">
            <div className="w-5 h-5 border-2 border-[#262367]/20 border-t-[#262367] rounded-full animate-spin" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-14 text-center px-6">
            <CheckCircle2 className="w-9 h-9 text-gray-300 mb-3" />
            <p className="text-sm font-medium text-gray-600">No {filter === 'all' ? '' : filter} tickets</p>
          </div>
        ) : (
          <div className="divide-y divide-gray-100">
            {filtered.map(t => (
              <div key={t.id} className={`px-6 py-5 transition ${t.status !== 'Resolved' ? 'hover:bg-gray-50/60' : 'bg-gray-50/40'}`}>
                <div className="flex items-start gap-4">
                  <img
                    src={`https://ui-avatars.com/api/?name=${encodeURIComponent(t.student_name || 'S')}&background=F5C900&color=262367&size=40&rounded=true`}
                    className={`w-9 h-9 rounded-full border border-gray-200 flex-shrink-0 ${t.status === 'Resolved' ? 'opacity-50' : ''}`}
                    alt=""
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-3 mb-0.5">
                      <div>
                        <p className={`text-sm font-semibold leading-snug ${t.status === 'Resolved' ? 'text-gray-500' : 'text-gray-900'}`}>{t.subject}</p>
                        <div className="flex items-center gap-2 mt-0.5 text-xs text-gray-400">
                          <span className="font-medium text-gray-600">{t.student_name}</span>
                          <span>·</span>
                          <span className="font-mono">{t.student_id}</span>
                          <span>·</span>
                          <span>{fmt(t.created_at)}</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 flex-shrink-0">
                        <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${t.status === 'Resolved'
                          ? 'bg-green-50 text-green-700 border-green-200'
                          : 'bg-amber-50 text-amber-700 border-amber-200'
                          }`}>
                          {t.status === 'Resolved' ? 'Resolved' : 'Open'}
                        </span>
                        {t.status !== 'Resolved' && (
                          <button
                            onClick={() => handleResolve(t.id)}
                            className="flex items-center gap-1.5 px-3 py-1.5 bg-green-600 hover:bg-green-700 text-white rounded-lg text-xs font-semibold transition"
                          >
                            <Check className="w-3 h-3" /> Resolve
                          </button>
                        )}
                        <button
                          onClick={() => handleDelete(t.id)}
                          title="Delete ticket"
                          className="flex items-center gap-1.5 px-3 py-1.5 bg-red-50 hover:bg-red-100 text-red-600 rounded-lg text-xs font-semibold transition"
                        >
                          <Trash2 className="w-3 h-3" /> Delete
                        </button>
                      </div>
                    </div>
                    <p className={`mt-2 text-sm leading-relaxed px-3 py-2.5 rounded-lg border ${t.status === 'Resolved' ? 'text-gray-400 bg-gray-50 border-gray-100' : 'text-gray-600 bg-gray-50 border-gray-100'}`}>
                      {t.message}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

// ─────────────────────────────────────────────────────────────
// CYBERSPACE ACCESS
// ─────────────────────────────────────────────────────────────
function PasswordMigration() {
  const [status, setStatus] = useState('idle') // idle | running | done | error
  const [log, setLog] = useState([])
  const [counts, setCounts] = useState({ migrated: 0, skipped: 0, errors: 0 })

  async function runMigration() {
    setStatus('running')
    setLog([])
    const result = { migrated: 0, skipped: 0, errors: 0 }

    try {
      const snap = await getDocs(collection(db, 'users'))
      const users = snap.docs.map(d => ({ uid: d.id, ...d.data() }))
      setLog(prev => [...prev, `Found ${users.length} user documents.`])

      for (const user of users) {
        if (!user.student_password) {
          result.skipped++
          continue
        }
        try {
          // Write to student_credentials/{uid}
          await setDoc(doc(db, 'student_credentials', user.uid), {
            password: user.student_password,
          }, { merge: true })

          // Remove student_password from user doc
          await updateDoc(doc(db, 'users', user.uid), { student_password: deleteField() })

          setLog(prev => [...prev, `✓ Migrated: ${user.student_id || user.email || user.uid}`])
          result.migrated++
        } catch (e) {
          setLog(prev => [...prev, `✗ Error for ${user.uid}: ${e.message}`])
          result.errors++
        }
      }

      setCounts(result)
      setLog(prev => [...prev, `Done — ${result.migrated} migrated, ${result.skipped} skipped (no password), ${result.errors} errors.`])
      setStatus('done')
    } catch (e) {
      setLog(prev => [...prev, `Fatal error: ${e.message}`])
      setStatus('error')
    }
  }

  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-4">
      <div>
        <p className="text-sm font-bold text-gray-800">One-Time Password Migration</p>
        <p className="text-xs text-gray-500 mt-1">Moves student passwords stored in the <code className="bg-gray-100 px-1 rounded text-[11px]">users</code> collection into the secure <code className="bg-gray-100 px-1 rounded text-[11px]">student_credentials</code> collection. Run this once, then this card can be removed.</p>
      </div>

      {status === 'idle' && (
        <button onClick={runMigration}
          className="flex items-center gap-2 px-4 py-2.5 bg-[#262367] hover:bg-[#35318c] text-white rounded-xl text-xs font-bold transition">
          <Key size={13} /> Run Migration
        </button>
      )}

      {status === 'running' && (
        <div className="flex items-center gap-2 text-xs text-gray-500">
          <div className="w-3.5 h-3.5 border-2 border-[#262367]/30 border-t-[#262367] rounded-full animate-spin flex-shrink-0" />
          Migrating…
        </div>
      )}

      {log.length > 0 && (
        <div className="bg-gray-50 border border-gray-200 rounded-xl p-3 max-h-48 overflow-y-auto font-mono text-[11px] text-gray-600 space-y-0.5">
          {log.map((line, i) => <div key={i}>{line}</div>)}
        </div>
      )}

      {status === 'done' && (
        <div className="flex items-center gap-2 px-4 py-3 bg-green-50 border border-green-100 rounded-xl text-xs text-green-700">
          <Check size={13} /> Migration complete — {counts.migrated} passwords moved to <code className="bg-green-100 px-1 rounded">student_credentials</code>.
        </div>
      )}

      {status === 'error' && (
        <div className="flex items-center gap-2 px-4 py-3 bg-red-50 border border-red-100 rounded-xl text-xs text-red-700">
          <AlertCircle size={13} /> Migration failed. Check the log above.
        </div>
      )}
    </div>
  )
}

function CyberspaceAccess() {
  const [tokens, setTokens] = useState([])
  const [regeneratingId, setRegeneratingId] = useState(null)
  const todayStr = new Date().toISOString().slice(0, 10)

  useEffect(() => {
    const q = query(collection(db, 'cyberspace_tokens'), where('date', '==', todayStr))
    const unsub = onSnapshot(q, async snap => {
      const list = snap.docs.map(d => ({ firestoreId: d.id, ...d.data() }))
      // Filter out tokens for cancelled, finished, or no-show bookings
      const checked = await Promise.all(
        list.map(async t => {
          try {
            const bSnap = await getDoc(doc(db, 'bookings', t.firestoreId))
            const data = bSnap.data()
            const status = data?.status
            if (!bSnap.exists() || status === 'Cancelled' || status === 'Done' || status === 'No-Show') {
              deleteDoc(doc(db, 'cyberspace_tokens', t.firestoreId)).catch(() => { })
              return null
            }
            // Attach the student's SELECTED reservation date from the live booking.
            return { ...t, _resDate: data?.booking_date || data?.date || null }
          } catch { return null }
        })
      )
      const valid = checked.filter(Boolean)
      valid.sort((a, b) => (a.student_name || '').localeCompare(b.student_name || ''))
      setTokens(valid)
    }, () => { })
    return unsub
  }, [todayStr])

  async function regenerate(t) {
    setRegeneratingId(t.firestoreId)
    try {
      const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
      let token = ''
      for (let i = 0; i < 6; i++) token += chars[Math.floor(Math.random() * chars.length)]
      const hash = await sha256(token)
      await Promise.all([
        setDoc(doc(db, 'cyberspace_tokens', t.firestoreId), { ...t, token, created_at: serverTimestamp() }),
        updateDoc(doc(db, 'bookings', t.firestoreId), { cyberspace_token_hash: hash }),
      ])
    } catch (err) {
      console.error('Regenerate failed:', err.message)
    }
    setRegeneratingId(null)
  }

  const dateLabel = new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })
  const fmtResDate = (d) => {
    if (!d) return ''
    const parsed = /^\d{4}-\d{2}-\d{2}$/.test(d) ? new Date(d + 'T00:00:00') : new Date(d)
    return isNaN(parsed) ? d : parsed.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
  }

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div>
        <h2 className="text-xl font-bold text-gray-900">Cyberspace Access</h2>
        <p className="text-sm text-gray-500 mt-1">Each confirmed booking gets a unique access code. Students must visit this desk to receive their individual code.</p>
      </div>

      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-5">
        <div className="flex items-start gap-3 bg-blue-50 border border-blue-100 rounded-xl px-4 py-3">
          <Monitor className="w-4 h-4 text-blue-600 mt-0.5 flex-shrink-0" />
          <p className="text-xs text-blue-700 leading-relaxed">
            <strong>How it works:</strong> When you confirm a student's booking, a unique 6-character code is automatically generated for them. It is visible only here — students cannot see it in the app. When a student visits the desk, find their name below and read out their code. Use the refresh button if a student needs a new code.
          </p>
        </div>

        <div>
          <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-3">Today's Access Codes — {dateLabel}</p>
          {tokens.length === 0 ? (
            <div className="px-4 py-8 border border-dashed border-gray-200 rounded-xl text-center">
              <p className="text-sm text-gray-400">No confirmed bookings for today yet.</p>
              <p className="text-xs text-gray-400 mt-1">Codes appear here automatically when you confirm a booking from the Command Center.</p>
            </div>
          ) : (
            <div className="space-y-2">
              {tokens.map(t => (
                <div key={t.firestoreId} className="flex items-center gap-3 px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-bold text-gray-800 truncate">{t.student_name}</p>
                    <p className="text-[11px] text-gray-500 truncate">{t.student_id}{t._resDate ? ` · ${fmtResDate(t._resDate)}` : ''}{t.room_name ? ` · ${t.room_name}` : ''}{t.time ? ` · ${t.time}` : ''}</p>
                  </div>
                  <span className="font-mono text-base font-bold tracking-widest text-[#262367] bg-[#262367]/10 px-3 py-1.5 rounded-lg flex-shrink-0 select-all">
                    {t.token}
                  </span>
                  <button
                    onClick={() => regenerate(t)}
                    disabled={regeneratingId === t.firestoreId}
                    title="Regenerate code"
                    className="p-2 text-gray-400 hover:text-[#262367] hover:bg-[#262367]/10 rounded-lg transition disabled:opacity-50 flex-shrink-0">
                    {regeneratingId === t.firestoreId
                      ? <div className="w-3.5 h-3.5 border-2 border-gray-300 border-t-[#262367] rounded-full animate-spin" />
                      : <RotateCcw size={14} />}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
        <p className="text-sm font-bold text-gray-800 mb-3">Admin Workflow</p>
        <ol className="space-y-2.5">
          {[
            "Confirm a student's pending booking — their unique code is generated automatically.",
            "When the student visits the desk, find their name in Today's Access Codes above.",
            'Verify their booking and check them in.',
            'Read out their unique code. Do not share other students\' codes.',
            'If a student loses or forgets their code, use the refresh button to generate a new one.',
          ].map((step, i) => (
            <li key={i} className="flex items-start gap-3 text-xs text-gray-600">
              <span className="w-5 h-5 rounded-full bg-[#262367]/10 text-[#262367] text-[10px] font-bold flex items-center justify-center flex-shrink-0 mt-0.5">{i + 1}</span>
              {step}
            </li>
          ))}
        </ol>
      </div>

      <PasswordMigration />
    </div>
  )
}
