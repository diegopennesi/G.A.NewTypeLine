import { initializeApp, applicationDefault } from 'firebase-admin/app'
import { getFirestore, FieldValue } from 'firebase-admin/firestore'

initializeApp({ credential: applicationDefault(), projectId: 'ganewtypeline' })
const db = getFirestore()
const oldRef = db.doc('tournaments/demo-league-2026-12-19')
const nextRef = db.doc('tournaments/league-2027-01-01')
const existing = await nextRef.get()
if (!existing.exists) {
  const batch = db.batch()
  batch.create(nextRef, {
    name: 'test 2', status: 'open',
    startDate: '2027-01-01', startAt: new Date('2027-01-01T00:00:00Z'), scheduled: false,
    createdBy: '6u9hz5k5CCe3zg2IB05MW97JqId2', createdAt: FieldValue.serverTimestamp(),
  })
  for (let index = 1; index <= 5; index++) {
    batch.create(nextRef.collection('members').doc(`demo-jan-player-${index}`), { name: `Demo ${index}` })
  }
  await batch.commit()
}
const next = await nextRef.get()
const members = await nextRef.collection('members').get()
if (next.data()?.status !== 'open' || next.data()?.startDate !== '2027-01-01' || members.size !== 5) {
  throw new Error('The new league does not match the requested setup; old demo was preserved.')
}
if (next.data()?.name !== 'test 2') await nextRef.update({ name: 'test 2' })
if ((await oldRef.get()).exists) await db.recursiveDelete(oldRef)
const old = await oldRef.get()
const matches = await nextRef.collection('matches').get()
console.log(`New league ${nextRef.id}: name=${(await nextRef.get()).data().name}, status=${next.data().status}, start=${next.data().startDate}, members=${members.size}, matches=${matches.size}; old demo exists=${old.exists}.`)
