const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

export interface CalendarDateParts {
  year: number
  month: string
  day: number
  weekday: string
}

/** Read YYYY-MM-DD as calendar parts so a timezone cannot move the day. */
export function calendarDateParts(date: string): CalendarDateParts | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date)
  if (!match) return null
  const year = Number(match[1])
  const monthIndex = Number(match[2]) - 1
  const day = Number(match[3])
  if (monthIndex < 0 || monthIndex > 11 || day < 1 || day > 31) return null
  const utc = new Date(Date.UTC(year, monthIndex, day))
  if (utc.getUTCFullYear() !== year || utc.getUTCMonth() !== monthIndex || utc.getUTCDate() !== day) return null
  return { year, month: MONTHS[monthIndex], day, weekday: WEEKDAYS[utc.getUTCDay()] }
}

export function ordinal(day: number): string {
  const teen = day % 100
  if (teen >= 11 && teen <= 13) return `${day}th`
  switch (day % 10) {
    case 1:
      return `${day}st`
    case 2:
      return `${day}nd`
    case 3:
      return `${day}rd`
    default:
      return `${day}th`
  }
}

/** "8:00 PM" → "8pm", "8:30 PM" → "8:30pm". */
export function shortDoors(value: string): string {
  const match = /^(\d{1,2})(?::(\d{2}))?\s*([ap]m)$/i.exec(value.trim())
  if (!match) return value.trim()
  const hour = String(Number(match[1]))
  const minutes = match[2]
  const suffix = match[3].toLowerCase()
  if (!minutes || minutes === '00') return `${hour}${suffix}`
  return `${hour}:${minutes}${suffix}`
}

export function formatShowDate(date: string): string {
  const parts = calendarDateParts(date)
  if (!parts) return date
  return `${parts.weekday}, ${parts.month} ${parts.day}, ${parts.year}`
}

/** "Saturday, January 9th at Shortways Barn (doors open at 8pm)." */
export function formatPsShow(show: { date: string; venue: string; doors?: string }): string | null {
  const parts = calendarDateParts(show.date)
  if (!parts || !show.venue.trim()) return null
  const doors = show.doors?.trim()
  const doorText = doors ? ` (doors open at ${shortDoors(doors)})` : ''
  return `${parts.weekday}, ${parts.month} ${ordinal(parts.day)} at ${show.venue}${doorText}.`
}
