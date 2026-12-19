import { initializeApp, applicationDefault } from 'firebase-admin/app'
import { getFirestore, FieldValue } from 'firebase-admin/firestore'

const date = process.env.LEAGUE_DATE
if (!/^\d{4}-\d{2}-\d{2}$/.test(date ?? '') || Number.isNaN(Date.parse(`${date}T12:00:00Z`))) {
  throw new Error('LEAGUE_DATE must be a valid YYYY-MM-DD date')
}
initializeApp({ credential: applicationDefault(), projectId: 'ganewtypeline' })
const db = getFirestore()
const id = `demo-league-${date}`
const tournament = db.doc(`tournaments/${id}`)
const existing = await tournament.get()
if (existing.exists) {
  console.log(`Tournament ${id} already exists; status=${existing.data().status}; members=${(await tournament.collection('members').get()).size}; matches=${(await tournament.collection('matches').get()).size}.`)
  process.exit(0)
}
const players = Array.from({ length: 6 }, (_, index) => ({ id: `demo-player-${index + 1}`, name: `Demo ${index + 1}` }))
const seats = players.map(player => player.id)
const batch = db.batch()
const start = new Date(`${date}T12:00:00Z`)
const weekDate = week => new Date(start.getTime() + (week - 1) * 7 * 86400000)
let fixtures = 0
for (let week = 1; week < seats.length; week++) {
  for (let pair = 0; pair < seats.length / 2; pair++) {
    const a = seats[pair], b = seats[seats.length - 1 - pair]
    const [homeId, awayId] = (week + pair) % 2 ? [a, b] : [b, a]
    for (const leg of [1, 2]) {
      const fixtureWeek = week + (leg === 2 ? 5 : 0)
      const matchId = `${leg === 1 ? 'a' : 'r'}-${week}-${pair}`
      batch.create(tournament.collection('matches').doc(matchId), {
        id: matchId, leg, week: fixtureWeek,
        homeId: leg === 1 ? homeId : awayId,
        awayId: leg === 1 ? awayId : homeId,
        status: 'scheduled', walkoverAt: weekDate(fixtureWeek + 2),
      })
      fixtures++
    }
  }
  seats.splice(1, 0, seats.pop())
}
for (const player of players) batch.create(tournament.collection('members').doc(player.id), { name: player.name })
batch.create(tournament, {
  name: `Torneo di prova · ${new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(start)}`,
  status: 'open', createdBy: '6u9hz5k5CCe3zg2IB05MW97JqId2', createdAt: FieldValue.serverTimestamp(),
  scheduled: true, startDate: date, startAt: start, firstLegEnd: 5,
})
await batch.commit()
console.log(`Created ${id} with ${players.length} placeholders and ${fixtures} fixtures.`)
