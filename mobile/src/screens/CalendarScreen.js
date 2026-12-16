import { useState, useEffect, useMemo } from 'react'
import { View, Text, StyleSheet, TouchableOpacity, ScrollView } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { ChevronLeft, ChevronRight, Calendar as CalendarIcon, Clock, MapPin } from 'lucide-react-native'
import { collection, query, where, onSnapshot } from 'firebase/firestore'
import { auth, db } from '../lib/firebase'
import { COLORS, FONTS } from '../lib/theme'
import { useTheme } from '../lib/ThemeContext'

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

function toISO(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export default function CalendarScreen({ navigation }) {
  const { theme } = useTheme()
  const isDark = theme.type === 'dark'
  const [cursor, setCursor] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1))
  const [selectedISO, setSelectedISO] = useState(() => toISO(new Date()))
  const [bookings, setBookings] = useState([])

  useEffect(() => {
    const uid = auth.currentUser?.uid
    if (!uid) return
    return onSnapshot(
      query(collection(db, 'bookings'), where('user_id', '==', uid)),
      snap => setBookings(snap.docs.map(d => ({ id: d.id, ...d.data() }))),
      () => {}
    )
  }, [])

  const bookingDates = useMemo(() => {
    const set = new Set()
    bookings.forEach(b => {
      if (b.status !== 'Cancelled' && b.booking_date) set.add(b.booking_date)
    })
    return set
  }, [bookings])

  const dayBookings = useMemo(
    () => bookings.filter(b => b.booking_date === selectedISO && b.status !== 'Cancelled'),
    [bookings, selectedISO]
  )

  const year = cursor.getFullYear()
  const month = cursor.getMonth()
  const firstDay = new Date(year, month, 1).getDay()
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const cells = []
  for (let i = 0; i < firstDay; i++) cells.push(null)
  for (let d = 1; d <= daysInMonth; d++) cells.push(new Date(year, month, d))

  const monthLabel = cursor.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
  const todayISO = toISO(new Date())

  return (
    <SafeAreaView style={[s.root, { backgroundColor: theme.bg }]} edges={['top']}>
      <View style={s.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={s.backBtn} activeOpacity={0.7}>
          <ChevronLeft size={22} color={theme.text} />
        </TouchableOpacity>
        <Text style={[s.headerTitle, { color: theme.text }]}>Calendar</Text>
        <View style={{ width: 36 }} />
      </View>

      <ScrollView contentContainerStyle={s.body} showsVerticalScrollIndicator={false}>
        <View style={[s.card, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}>
          <View style={s.monthRow}>
            <TouchableOpacity
              onPress={() => setCursor(new Date(year, month - 1, 1))}
              style={s.navBtn}
              activeOpacity={0.7}
            >
              <ChevronLeft size={18} color={theme.text} />
            </TouchableOpacity>
            <Text style={[s.monthLabel, { color: theme.text }]}>{monthLabel}</Text>
            <TouchableOpacity
              onPress={() => setCursor(new Date(year, month + 1, 1))}
              style={s.navBtn}
              activeOpacity={0.7}
            >
              <ChevronRight size={18} color={theme.text} />
            </TouchableOpacity>
          </View>

          <View style={s.weekRow}>
            {WEEKDAYS.map(w => (
              <Text key={w} style={[s.weekLabel, { color: theme.textSub }]}>{w}</Text>
            ))}
          </View>

          <View style={s.grid}>
            {cells.map((d, idx) => {
              if (!d) return <View key={`e-${idx}`} style={s.cell} />
              const iso = toISO(d)
              const isSelected = iso === selectedISO
              const isToday = iso === todayISO
              const hasBooking = bookingDates.has(iso)
              return (
                <TouchableOpacity
                  key={iso}
                  onPress={() => setSelectedISO(iso)}
                  style={[
                    s.cell,
                    isSelected && { backgroundColor: COLORS.primary, borderRadius: 12 },
                    !isSelected && isToday && { borderWidth: 1.5, borderColor: COLORS.accent, borderRadius: 12 },
                  ]}
                  activeOpacity={0.75}
                >
                  <Text style={[
                    s.cellText,
                    { color: isSelected ? COLORS.white : theme.text },
                    isSelected && FONTS.bold,
                  ]}>
                    {d.getDate()}
                  </Text>
                  {hasBooking && (
                    <View style={[s.dot, { backgroundColor: isSelected ? COLORS.accent : COLORS.primary }]} />
                  )}
                </TouchableOpacity>
              )
            })}
          </View>
        </View>

        <Text style={[s.sectionLabel, { color: theme.textSub }]}>
          {new Date(selectedISO + 'T00:00').toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })}
        </Text>

        {dayBookings.length === 0 ? (
          <View style={[s.emptyCard, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}>
            <CalendarIcon size={24} color={theme.textMuted} />
            <Text style={[s.emptyText, { color: theme.textSub }]}>No reservations on this date</Text>
          </View>
        ) : (
          dayBookings.map(b => (
            <View key={b.id} style={[s.bookingCard, { backgroundColor: theme.card, borderColor: theme.cardBorder }]}>
              <View style={s.bookingTop}>
                <Text style={[s.roomName, { color: theme.text }]}>{b.room_name || b.facility || 'Room'}</Text>
                <View style={[s.statusBadge, { backgroundColor: isDark ? 'rgba(245,201,0,0.15)' : '#EEF0FA' }]}>
                  <Text style={[s.statusText, { color: isDark ? COLORS.accent : COLORS.primary }]}>{b.status}</Text>
                </View>
              </View>
              <View style={s.metaRow}>
                <Clock size={13} color={theme.textSub} />
                <Text style={[s.metaText, { color: theme.textSub }]}>{b.time}</Text>
              </View>
              {b.purpose ? (
                <View style={s.metaRow}>
                  <MapPin size={13} color={theme.textSub} />
                  <Text style={[s.metaText, { color: theme.textSub }]}>{b.purpose}</Text>
                </View>
              ) : null}
            </View>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  )
}

const s = StyleSheet.create({
  root: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 10 },
  backBtn: { width: 36, height: 36, borderRadius: 18, justifyContent: 'center', alignItems: 'center' },
  headerTitle: { fontSize: 17, ...FONTS.bold },
  body: { padding: 16, paddingBottom: 40 },
  card: { borderRadius: 18, borderWidth: 1, padding: 14, marginBottom: 18 },
  monthRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  navBtn: { width: 32, height: 32, borderRadius: 16, justifyContent: 'center', alignItems: 'center' },
  monthLabel: { fontSize: 15, ...FONTS.bold },
  weekRow: { flexDirection: 'row', marginBottom: 6 },
  weekLabel: { width: '14.28%', textAlign: 'center', fontSize: 11, ...FONTS.semibold },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: '14.28%', height: 42, justifyContent: 'center', alignItems: 'center' },
  cellText: { fontSize: 13 },
  dot: { width: 5, height: 5, borderRadius: 2.5, marginTop: 2 },
  sectionLabel: { fontSize: 12, ...FONTS.bold, textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 10 },
  emptyCard: { borderRadius: 16, borderWidth: 1, padding: 24, alignItems: 'center', gap: 8 },
  emptyText: { fontSize: 13, ...FONTS.medium },
  bookingCard: { borderRadius: 16, borderWidth: 1, padding: 14, marginBottom: 10, gap: 6 },
  bookingTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  roomName: { fontSize: 14, ...FONTS.bold },
  statusBadge: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 12 },
  statusText: { fontSize: 11, ...FONTS.bold },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  metaText: { fontSize: 12 },
})
