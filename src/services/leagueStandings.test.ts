import { expect, it } from 'vitest'
import { standings, type LeagueMatch } from './leagueService'

it('counts only approved results and uses victories then PV to rank players', () => {
  const players = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }]
  const fixtures = [
    { id: 'ab', leg: 1, week: 1, homeId: 'a', awayId: 'b', status: 'approved', review: { by: 'a', winnerId: 'a', homeVp: 50, awayVp: 0, squad: [], deck: [], walkover: true } },
    { id: 'bc', leg: 1, week: 2, homeId: 'b', awayId: 'c', status: 'pending', review: { by: 'b', winnerId: 'b', homeVp: 100, awayVp: 0, squad: [], deck: [] } },
  ] as LeagueMatch[]
  expect(standings(players, fixtures).map(item => [item.id, item.wins, item.vp])).toEqual([['a', 1, 50], ['b', 0, 0], ['c', 0, 0]])
})
