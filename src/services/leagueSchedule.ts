export type ScheduledFixture = { id: string; leg: 1 | 2; week: number; homeId: string; awayId: string }

export function roundRobin(ids: string[]): ScheduledFixture[] {
  const seats: (string | null)[] = [...ids]
  if (seats.length < 2) return []
  if (seats.length % 2) seats.push(null)
  const rounds: ScheduledFixture[] = []
  const count = seats.length
  for (let week = 1; week < count; week++) {
    for (let pair = 0; pair < count / 2; pair++) {
      const a = seats[pair], b = seats[count - 1 - pair]
      if (!a || !b) continue
      const [homeId, awayId] = (week + pair) % 2 ? [a, b] : [b, a]
      rounds.push({ id: `a-${week}-${pair}`, leg: 1, week, homeId, awayId })
      rounds.push({ id: `r-${week}-${pair}`, leg: 2, week: week + count - 1, homeId: awayId, awayId: homeId })
    }
    seats.splice(1, 0, seats.pop()!)
  }
  return rounds
}

