export const commencement = Date.parse('2027-05-14T16:30:00-07:00')
export const finish = Date.parse('2027-05-14T18:30:00-07:00')

export function countdown(now: number) {
  if (now >= finish) return 'Class of 2027 · Fight On!'
  if (now >= commencement) return 'It’s graduation time! Fight On!'
  const remaining = Math.ceil((commencement - now) / 1000)
  return [Math.floor(remaining / 86400), Math.floor(remaining / 3600) % 24,
    Math.floor(remaining / 60) % 60, remaining % 60].map(n => String(n).padStart(2, '0'))
}
