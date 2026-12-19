import { expect, it } from 'vitest'
import { roundRobin } from './leagueSchedule'

it.each([9, 10])('schedules every pair once in each leg with at most one match each week for %i players', count => {
  const fixtures = roundRobin(Array.from({ length: count }, (_, index) => String(index)))
  expect(fixtures).toHaveLength(count * (count - 1))
  for (const leg of [1, 2]) {
    const matches = fixtures.filter(item => item.leg === leg)
    expect(new Set(matches.map(item => [item.homeId, item.awayId].sort().join(':'))).size).toBe(count * (count - 1) / 2)
    for (const week of new Set(matches.map(item => item.week))) {
      const players = matches.filter(item => item.week === week).flatMap(item => [item.homeId, item.awayId])
      expect(new Set(players).size).toBe(players.length)
    }
  }
})
