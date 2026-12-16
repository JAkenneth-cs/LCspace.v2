// Shared time-rule, overlap-checking, renewal, and room-ordering helpers
// Used by both Student Dashboard and Admin Portal.

export const OPERATING_START_MIN = 8 * 60   // 8:00 AM
export const OPERATING_END_MIN = 16 * 60    // 4:00 PM
export const MIN_BOOKING_MINS = 30          // 30 minutes minimum
export const MAX_BOOKING_MINS = 120         // 2 hours maximum
export const MAX_RENEWAL_MINS = 120         // +2 hours maximum for 1-time renewal

export const ACTIVE_BOOKING_STATUSES = ['Pending', 'Confirmed', 'Checked-In', 'Active']

export const ORDERED_ROOMS = [
  {
    id: 'collab-001',
    name: 'Collaborative Room 1',
    shortName: 'Collab 1',
    type: 'Collaborative',
    capacityLabel: '4 – 6 people',
    maxCap: 6,
    location: 'LC Building · 2nd Floor',
  },
  {
    id: 'collab-002',
    name: 'Collaborative Room 2',
    shortName: 'Collab 2',
    type: 'Collaborative',
    capacityLabel: '4 – 6 people',
    maxCap: 6,
    location: 'LC Building · 2nd Floor',
  },
  {
    id: 'makers-001',
    name: "Innovative Makers' Space 1",
    shortName: 'Makerspace 1',
    type: 'Makerspace',
    capacityLabel: '6 – 8 people',
    maxCap: 8,
    location: 'LC Building · 2nd Floor',
  },
  {
    id: 'makers-002',
    name: "Innovative Makers' Space 2",
    shortName: 'Makerspace 2',
    type: 'Makerspace',
    capacityLabel: '6 – 8 people',
    maxCap: 8,
    location: 'LC Building · 2nd Floor',
  },
]

export function getRoomOrderIndex(bookingOrName) {
  const raw = typeof bookingOrName === 'string'
    ? bookingOrName
    : [bookingOrName?.room_id, bookingOrName?.room_name, bookingOrName?.facility].filter(Boolean).join(' ')
  const s = raw.toLowerCase().trim()
  if (s.includes('collab-001') || s.includes('collab1') || (s.includes('collab') && /(^|[^0-9])0*1([^0-9]|$)/.test(s))) return 0
  if (s.includes('collab-002') || s.includes('collab2') || (s.includes('collab') && /(^|[^0-9])0*2([^0-9]|$)/.test(s))) return 1
  if (s.includes('makers-001') || s.includes('makers1') || (s.includes('maker') && /(^|[^0-9])0*1([^0-9]|$)/.test(s))) return 2
  if (s.includes('makers-002') || s.includes('makers2') || (s.includes('maker') && /(^|[^0-9])0*2([^0-9]|$)/.test(s))) return 3
  return 99
}

export function matchesRoom(booking, room) {
  if (!booking || !room) return false
  if (booking.room_id && room.id && booking.room_id === room.id) return true
  const bIdx = getRoomOrderIndex(booking)
  const rIdx = getRoomOrderIndex(room.id || room.name)
  return bIdx !== 99 && bIdx === rIdx
}

export function time24ToMinutes(hhmm) {
  if (!hhmm || typeof hhmm !== 'string') return null
  const m = hhmm.trim().match(/^(\d{1,2}):(\d{2})$/)
  if (!m) return null
  const h = parseInt(m[1], 10)
  const mm = parseInt(m[2], 10)
  if (h < 0 || h > 23 || mm < 0 || mm > 59) return null
  return h * 60 + mm
}

export function minutesToTime24(mins) {
  if (typeof mins !== 'number' || Number.isNaN(mins)) return ''
  const h = Math.floor(mins / 60)
  const mm = mins % 60
  return `${String(h).padStart(2, '0')}:${String(mm).padStart(2, '0')}`
}

export function minutesTo12Hour(mins) {
  if (typeof mins !== 'number' || Number.isNaN(mins)) return ''
  const h24 = Math.floor(mins / 60)
  const mm = mins % 60
  const period = h24 >= 12 ? 'PM' : 'AM'
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12
  return `${h12}:${String(mm).padStart(2, '0')} ${period}`
}

export function formatTimeRange(startMin, endMin) {
  return `${minutesTo12Hour(startMin)} \u2013 ${minutesTo12Hour(endMin)}`
}

export function parseSingleTimeToMinutes(str) {
  if (!str || typeof str !== 'string') return null
  const cleaned = str.trim()
  const m12 = cleaned.match(/^(\d{1,2})(?::(\d{2}))?\s*(AM|PM)$/i)
  if (m12) {
    let h = parseInt(m12[1], 10)
    const mm = m12[2] ? parseInt(m12[2], 10) : 0
    const period = m12[3].toUpperCase()
    if (period === 'PM' && h !== 12) h += 12
    if (period === 'AM' && h === 12) h = 0
    return h * 60 + mm
  }
  return time24ToMinutes(cleaned)
}

export function normalizeDateToISO(rawDate) {
  if (!rawDate) return ''
  if (typeof rawDate === 'string') {
    const trimmed = rawDate.trim()
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed
    const parsed = new Date(trimmed)
    if (!Number.isNaN(parsed.getTime())) return getLocalIsoDate(parsed)
    return trimmed
  }
  if (rawDate?.seconds) return getLocalIsoDate(new Date(rawDate.seconds * 1000))
  return ''
}

export function parseTimeRangeToMinutes(timeStr) {
  if (!timeStr || typeof timeStr !== 'string') return null
  const parts = timeStr.replace(/\u2013|\u2014|\u2012/g, '-').split('-').map(s => s.trim())
  if (parts.length < 2) return null
  const startMin = parseSingleTimeToMinutes(parts[0])
  const endMin = parseSingleTimeToMinutes(parts[1])
  if (startMin === null || endMin === null || endMin <= startMin) return null
  return { startMin, endMin }
}

export function rangesOverlap(aStart, aEnd, bStart, bEnd) {
  return aStart < bEnd && bStart < aEnd
}

export function formatDurationLabel(mins) {
  if (!mins || mins <= 0) return '0 min'
  const h = Math.floor(mins / 60)
  const m = mins % 60
  if (h === 0) return `${m} min${m !== 1 ? 's' : ''}`
  if (m === 0) return `${h} hr${h !== 1 ? 's' : ''}`
  return `${h} hr ${m} min`
}

export function getLocalIsoDate(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const ACTIVE_LOWER = new Set(ACTIVE_BOOKING_STATUSES.map(s => s.toLowerCase()))

export function getActiveBookingsForRoomDate(allBookings = [], roomOrId, dateStr, excludeBookingId = null) {
  const targetIdx = getRoomOrderIndex(roomOrId)
  const targetIso = normalizeDateToISO(dateStr)
  return allBookings
    .filter(b => {
      if (!b || !ACTIVE_LOWER.has(String(b.status || '').toLowerCase())) return false
      const bIso = normalizeDateToISO(b.booking_date || b.date)
      if (bIso !== targetIso) return false
      if (excludeBookingId && (b.firestoreId === excludeBookingId || b.docId === excludeBookingId || b.id === excludeBookingId)) {
        return false
      }
      if (typeof roomOrId === 'string' && b.room_id && b.room_id === roomOrId) return true
      const bIdx = getRoomOrderIndex(b)
      return targetIdx !== 99 && bIdx === targetIdx
    })
    .map(b => {
      const range = parseTimeRangeToMinutes(b.time)
      return { ...b, _range: range }
    })
    .filter(b => b._range)
    .sort((a, b) => a._range.startMin - b._range.startMin)
}

export function validateOpenTimeBooking({
  startMin,
  endMin,
  dateStr,
  roomId,
  allBookings = [],
  excludeBookingId = null,
  isAdmin = false,
}) {
  if (startMin === null || endMin === null || Number.isNaN(startMin) || Number.isNaN(endMin)) {
    return { valid: false, error: 'Please enter both a valid start time and end time.' }
  }
  if (endMin <= startMin) {
    return { valid: false, error: 'End time must be later than start time.' }
  }
  if (startMin < OPERATING_START_MIN || endMin > OPERATING_END_MIN) {
    return { valid: false, error: 'Reservations must be within operating hours (8:00 AM – 4:00 PM).' }
  }
  const durationMins = endMin - startMin
  if (durationMins < MIN_BOOKING_MINS) {
    return { valid: false, error: `Minimum reservation duration is ${MIN_BOOKING_MINS} minutes.` }
  }
  if (durationMins > MAX_BOOKING_MINS) {
    return { valid: false, error: 'Maximum reservation duration is 2 hours. You may apply for a 1-time renewal (+2 hrs max) after booking.' }
  }

  const today = getLocalIsoDate()
  if (dateStr < today) {
    return { valid: false, error: 'Cannot reserve a room for a past date.' }
  }
  if (!isAdmin && dateStr === today) {
    const now = new Date()
    const nowMins = now.getHours() * 60 + now.getMinutes()
    if (endMin <= nowMins) {
      return { valid: false, error: 'The selected time has already ended. Please pick a later time.' }
    }
  }

  const existing = getActiveBookingsForRoomDate(allBookings, roomId, dateStr, excludeBookingId)
  const conflict = existing.find(b => rangesOverlap(startMin, endMin, b._range.startMin, b._range.endMin))
  if (conflict) {
    return {
      valid: false,
      error: `Time conflicts with an existing reservation (${conflict.time}). Please pick an available time window.`,
      conflict,
    }
  }

  return {
    valid: true,
    durationMins,
    formattedTime: formatTimeRange(startMin, endMin),
  }
}

export function validateRenewalRequest({ booking, addMins, allBookings = [] }) {
  if (!booking) return { valid: false, error: 'Booking not found.' }
  if (booking.renewed) return { valid: false, error: 'This reservation has already used its 1-time renewal.' }
  if (booking.renewal_status === 'Pending') return { valid: false, error: 'A renewal request is already pending admin approval.' }

  const range = parseTimeRangeToMinutes(booking.time)
  if (!range) return { valid: false, error: 'Cannot parse current booking time.' }

  if (!addMins || addMins < MIN_BOOKING_MINS) {
    return { valid: false, error: `Minimum renewal extension is ${MIN_BOOKING_MINS} minutes.` }
  }
  if (addMins > MAX_RENEWAL_MINS) {
    return { valid: false, error: 'Maximum renewal extension is 2 hours.' }
  }

  const newEndMin = range.endMin + addMins
  if (newEndMin > OPERATING_END_MIN) {
    return { valid: false, error: 'Renewal cannot extend past closing time (4:00 PM).' }
  }

  const dateStr = booking.booking_date || booking.date
  const excludeId = booking.firestoreId || booking.docId || booking.id
  const existing = getActiveBookingsForRoomDate(allBookings, booking.room_id || booking.room_name || booking.facility, dateStr, excludeId)
  const conflict = existing.find(b => rangesOverlap(range.endMin, newEndMin, b._range.startMin, b._range.endMin))
  if (conflict) {
    return {
      valid: false,
      error: `Cannot renew: overlaps with another reservation (${conflict.time}).`,
      conflict,
    }
  }

  return {
    valid: true,
    startMin: range.startMin,
    oldEndMin: range.endMin,
    newEndMin,
    addMins,
    newTimeStr: formatTimeRange(range.startMin, newEndMin),
  }
}

export function getRoomFreeIntervals(roomBookings = []) {
  const intervals = roomBookings
    .map(b => b._range || parseTimeRangeToMinutes(b.time))
    .filter(Boolean)
    .sort((a, b) => a.startMin - b.startMin)

  const free = []
  let cursor = OPERATING_START_MIN
  for (const iv of intervals) {
    if (iv.startMin > cursor) {
      free.push({ startMin: cursor, endMin: iv.startMin, label: formatTimeRange(cursor, iv.startMin) })
    }
    if (iv.endMin > cursor) cursor = iv.endMin
  }
  if (cursor < OPERATING_END_MIN) {
    free.push({ startMin: cursor, endMin: OPERATING_END_MIN, label: formatTimeRange(cursor, OPERATING_END_MIN) })
  }
  return free
}
