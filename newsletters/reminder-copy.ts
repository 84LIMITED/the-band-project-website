export type ReminderStage = 'd30' | 'd7' | 'd0'

export const REMINDER_STAGES: ReminderStage[] = ['d30', 'd7', 'd0']

export const REMINDER_CLOSING = 'Timeless Covers. Original Music. Always a Party.'

export const REMINDER_COPY: Record<
  ReminderStage,
  { subject: string; headline: string; intro: string; preheader: string }
> = {
  d30: {
    subject: 'Save the date: The Band Project at {venue}, {weekday} {month} {day}',
    headline: 'Save the date!',
    intro: "We're playing {venue} on {weekday}, {month} {day}. Mark your calendar and bring your friends.",
    preheader: 'Save the date and bring your friends.',
  },
  d7: {
    subject: 'One week away: The Band Project at {venue}',
    headline: 'One week to go!',
    intro: "We're at {venue} next {weekday}. {doorsLine}",
    preheader: 'One week from now. Here are the details.',
  },
  d0: {
    subject: 'Tonight! The Band Project at {venue}',
    headline: 'See you tonight!',
    intro: "We're at {venue} tonight. {doorsLine}",
    preheader: 'Doors open tonight. Here is everything you need.',
  },
}

/** "Doors open 8:00 PM." when the show has doors, otherwise empty. */
export function doorsLine(doors?: string): string {
  const value = doors?.trim()
  return value ? `Doors open ${value}.` : ''
}
