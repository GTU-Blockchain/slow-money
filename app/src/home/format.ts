const MINUTE = 60
const HOUR = 3_600
const DAY = 86_400

/** Whole lira with Turkish grouping, e.g. `₺78.420`. */
export function formatTry(value: number): string {
  const rounded = Math.round(value)
  const grouped = String(Math.abs(rounded)).replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  return `${rounded < 0 ? '-' : ''}₺${grouped}`
}

/** Goal progress as a whole percentage. Rounds down so 100% only shows once the goal is reached. */
export function getProgressPct(current: number, goal: number): number {
  if (!(goal > 0)) return 0
  return Math.max(0, Math.min(100, Math.floor((current / goal) * 100)))
}

/** The jar's fixed wait, e.g. `24-hour wait`, `7-day wait`, `3-min wait`. */
export function formatWait(seconds: number): string {
  if (seconds < HOUR) return `${Math.round(seconds / MINUTE)}-min wait`
  if (seconds <= DAY) return `${Math.round(seconds / HOUR)}-hour wait`
  return `${Math.round(seconds / DAY)}-day wait`
}

/** Time left in its two largest units, e.g. `2d 14h`, `3h 5m`, `4m`. */
export function formatTimeLeft(seconds: number): string {
  if (seconds < MINUTE) return 'under 1m'
  const days = Math.floor(seconds / DAY)
  const hours = Math.floor((seconds % DAY) / HOUR)
  const minutes = Math.floor((seconds % HOUR) / MINUTE)
  if (days > 0) return hours > 0 ? `${days}d ${hours}h` : `${days}d`
  if (hours > 0) return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`
  return `${minutes}m`
}
