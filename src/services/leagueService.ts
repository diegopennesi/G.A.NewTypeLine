import { collection, doc, onSnapshot, runTransaction, serverTimestamp, setDoc, updateDoc, writeBatch, type Timestamp, type Transaction, type DocumentData } from 'firebase/firestore'
import { getFirestoreService } from './firestoreService'
import { roundRobin, type ScheduledFixture } from './leagueSchedule'

export type LeagueMember = { id: string; name: string }
export type JoinRequest = { id: string; name: string; status: 'pending' | 'approved' | 'rejected'; requestedAt: Timestamp; decidedAt?: Timestamp; decidedBy?: string }
export type MatchReview = { by: string; winnerId: string; homeVp: number; awayVp: number; squad: string[]; deck: string[]; squadName?: string; deckName?: string; walkover?: boolean; submittedAt?: Timestamp }
export type LeagueMatch = ScheduledFixture & { walkoverAt?: Timestamp } & { status: 'scheduled' | 'pending' | 'approved'; review?: MatchReview; approvedAt?: Timestamp }
export type LeagueLineup = { uid: string; squad: string[]; deck: string[]; squadName: string; deckName: string }
export type LeagueAudit = { id: string; matchId: string; action: 'registered' | 'updated' | 'approved' | 'rejected' | 'corrected'; by: string; at: Timestamp; reason: string; before: ResultSnapshot; after: ResultSnapshot }
export type ResultSnapshot = { status: string; winnerId: string | null; homeVp: number | null; awayVp: number | null; walkover: boolean }
export type LeagueConfig = { startDate?: string; scheduled?: boolean; firstLegEnd?: number }
const db = getFirestoreService
export function watchLeague(id: string, onValue: (value: LeagueConfig) => void, onError: (error: Error) => void) {
  return onSnapshot(doc(db(), 'tournaments', id), snap => onValue(snap.data() ?? {}), onError)
}
export function watchMembers(id: string, onValue: (value: LeagueMember[]) => void, onError: (error: Error) => void) {
  return onSnapshot(collection(db(), 'tournaments', id, 'members'), snap => onValue(snap.docs.map(item => ({ id: item.id, name: item.data().name })).sort((a,b) => a.name.localeCompare(b.name, 'it'))), onError)
}
export function watchMatches(id: string, onValue: (value: LeagueMatch[]) => void, onError: (error: Error) => void) {
  return onSnapshot(collection(db(), 'tournaments', id, 'matches'), snap => onValue(snap.docs.map(item => ({ ...item.data(), id: item.id } as LeagueMatch)).sort((a,b) => a.week - b.week || a.id.localeCompare(b.id))), onError)
}
export function watchMembership(id: string, uid: string, onValue: (member: boolean) => void, onError: (error: Error) => void) {
  return onSnapshot(doc(db(), 'tournaments', id, 'members', uid), snapshot => onValue(snapshot.exists()), onError)
}
export function watchOwnJoinRequest(id: string, uid: string, onValue: (value: JoinRequest | null) => void, onError: (error: Error) => void) {
  return onSnapshot(doc(db(), 'tournaments', id, 'joinRequests', uid), snapshot =>
    onValue(snapshot.exists() ? { id: uid, ...snapshot.data() } as JoinRequest : null), onError)
}
export function watchJoinRequests(id: string, onValue: (value: JoinRequest[]) => void, onError: (error: Error) => void) {
  return onSnapshot(collection(db(), 'tournaments', id, 'joinRequests'), snapshot => onValue(snapshot.docs
    .map(item => ({ id: item.id, ...item.data() } as JoinRequest))
    .filter(item => item.status === 'pending').sort((a, b) => a.requestedAt?.toMillis() - b.requestedAt?.toMillis())), onError)
}
export async function requestJoin(id: string, uid: string, name: string) {
  const displayName = name.trim()
  if (!displayName || displayName.length > 64) throw new Error('Indica un nome valido per il torneo.')
  await setDoc(doc(db(), 'tournaments', id, 'joinRequests', uid), { name: displayName, status: 'pending', requestedAt: serverTimestamp() })
}
export async function rejectJoinRequest(id: string, uid: string, staffUid: string) {
  await updateDoc(doc(db(), 'tournaments', id, 'joinRequests', uid), {
    status: 'rejected', decidedBy: staffUid, decidedAt: serverTimestamp(),
  })
}
export async function addMember(id: string, uid: string, name: string, approvedBy?: string) {
  if (!uid.trim() || !name.trim()) throw new Error('Inserisci UID e nome del giocatore.')
  await runTransaction(db(), async transaction => {
    const tournament = await transaction.get(doc(db(), 'tournaments', id))
    if (tournament.data()?.scheduled) throw new Error('Usa la funzione di iscrizione tardiva.')
    transaction.set(doc(db(), 'tournaments', id, 'members', uid.trim()), { name: name.trim() })
    if (approvedBy) transaction.update(doc(db(), 'tournaments', id, 'joinRequests', uid.trim()), { status: 'approved', decidedBy: approvedBy, decidedAt: serverTimestamp() })
  })
}
export async function startLeague(id: string, members: LeagueMember[], startDate: string) {
  if (members.length < 2) throw new Error('Servono almeno due giocatori.')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) throw new Error('Scegli una data di inizio.')
  const fixtures = roundRobin(members.map(item => item.id))
  const batch = writeBatch(db())
  fixtures.forEach(item => batch.set(doc(db(), 'tournaments', id, 'matches', item.id), { ...item, status: 'scheduled', walkoverAt: weekDate(startDate, item.week + 2) }))
  batch.update(doc(db(), 'tournaments', id), { scheduled: true, startDate, firstLegEnd: Math.max(...fixtures.filter(item => item.leg === 1).map(item => item.week)), startAt: new Date(`${startDate}T12:00:00Z`) })
  await batch.commit()
}
export async function addLateMember(id: string, uid: string, name: string, members: LeagueMember[], matches: LeagueMatch[], startDate: string, approvedBy?: string) {
  const target = uid.trim()
  if (!target || !name.trim() || members.some(item => item.id === target)) throw new Error('Controlla UID e nome.')
  const currentWeek = Math.max(1, Math.floor((Date.now() - weekDate(startDate, 1).getTime()) / 604800000) + 1)
  const firstEnd = Math.max(0, ...matches.filter(item => item.leg === 1).map(item => item.week))
  if (currentWeek > firstEnd) throw new Error('Le iscrizioni sono chiuse dopo l’ultima settimana di andata.')
  if (matches.length + members.length * 2 > 400) throw new Error('Calendario troppo grande per un solo aggiornamento.')
  const batch = writeBatch(db())
  batch.set(doc(db(), 'tournaments', id, 'members', target), { name: name.trim() })
  if (approvedBy) batch.update(doc(db(), 'tournaments', id, 'joinRequests', target), { status: 'approved', decidedBy: approvedBy, decidedAt: serverTimestamp() })
  batch.update(doc(db(), 'tournaments', id), { firstLegEnd: firstEnd + members.length })
  const shift = members.length
  matches.filter(item => item.leg === 2).forEach(item => batch.update(doc(db(), 'tournaments', id, 'matches', item.id), { week: item.week + shift, walkoverAt: weekDate(startDate, item.week + shift + 2) }))
  members.forEach((opponent, index) => {
    const week = firstEnd + index + 1
    const first = { id: `late-a-${target}-${index}`, leg: 1, week, homeId: target, awayId: opponent.id }
    const secondWeek = Math.max(...matches.map(item => item.week)) + shift + index + 1
    const second = { id: `late-r-${target}-${index}`, leg: 2, week: secondWeek, homeId: opponent.id, awayId: target }
    for (const fixture of [first, second]) batch.set(doc(db(), 'tournaments', id, 'matches', fixture.id), { ...fixture, status: 'scheduled', walkoverAt: weekDate(startDate, fixture.week + 2) })
  })
  await batch.commit()
}
export function watchLineup(id: string, matchId: string, uid: string, onValue: (value: LeagueLineup | null) => void, onError: (error: Error) => void) {
  return onSnapshot(doc(db(), 'tournaments', id, 'matches', matchId, 'lineups', uid), snap => onValue(snap.exists() ? { uid, ...snap.data() } as LeagueLineup : null), onError)
}
export async function saveLineup(id: string, matchId: string, uid: string, squad: string[], deck: string[], squadName: string, deckName: string) {
  const batch = writeBatch(db())
  batch.set(doc(db(), 'tournaments', id, 'matches', matchId, 'lineups', uid), { squad, deck, squadName, deckName })
  await batch.commit()
}
export function watchLeagueAudit(id: string, onValue: (value: LeagueAudit[]) => void, onError: (error: Error) => void) {
  return onSnapshot(collection(db(), 'tournaments', id, 'audit'), snapshot => onValue(snapshot.docs.map(item => ({ ...item.data(), id: item.id } as LeagueAudit))
    .sort((a, b) => b.at?.toMillis() - a.at?.toMillis())), onError)
}
function resultSnapshot(data: DocumentData): ResultSnapshot {
  return { status: data.status, winnerId: data.review?.winnerId ?? null,
    homeVp: data.review?.homeVp ?? null, awayVp: data.review?.awayVp ?? null,
    walkover: data.review?.walkover ?? false }
}
function recordAudit(transaction: Transaction, id: string, matchId: string, before: DocumentData,
  after: DocumentData, action: LeagueAudit['action'], by: string, reason = '') {
  const eventId = crypto.randomUUID()
  transaction.update(doc(db(), 'tournaments', id, 'matches', matchId), { ...after, lastEventId: eventId })
  transaction.set(doc(db(), 'tournaments', id, 'audit', eventId), {
    matchId, action, by, at: serverTimestamp(), reason: reason.trim(),
    before: resultSnapshot(before), after: resultSnapshot({ ...before, ...after }),
  })
}
export async function submitResult(id: string, match: LeagueMatch, review: MatchReview) {
  await runTransaction(db(), async transaction => {
    const ref = doc(db(), 'tournaments', id, 'matches', match.id)
    const current = await transaction.get(ref)
    const before = current.data()
    if (!before || before.status === 'approved') throw new Error('Risultato già approvato o partita assente.')
    const after = { status: 'pending', review: { by: review.by, winnerId: review.winnerId,
      homeVp: review.homeVp, awayVp: review.awayVp, walkover: !!review.walkover, submittedAt: serverTimestamp() } }
    recordAudit(transaction, id, match.id, before, after, before.status === 'pending' ? 'updated' : 'registered', review.by)
    if (!review.walkover) transaction.set(doc(db(), 'tournaments', id, 'matches', match.id, 'lineups', review.by),
      { squad: review.squad, deck: review.deck, squadName: review.squadName, deckName: review.deckName })
  })
}
export async function decideResult(id: string, matchId: string, approve: boolean, by: string, reason = '') {
  await runTransaction(db(), async transaction => {
    const ref = doc(db(), 'tournaments', id, 'matches', matchId)
    const current = await transaction.get(ref)
    const before = current.data()
    if (!before || before.status !== 'pending') throw new Error('Nessuna revisione in attesa.')
    const after = approve ? { status: 'approved', approvedAt: serverTimestamp() } : { status: 'scheduled', review: null }
    recordAudit(transaction, id, matchId, before, after, approve ? 'approved' : 'rejected', by, reason)
  })
}
export async function correctApprovedResult(id: string, matchId: string, by: string,
  winnerId: string, homeVp: number, awayVp: number, reason: string) {
  if (!reason.trim() || reason.trim().length > 240) throw new Error('Indica il motivo della correzione (massimo 240 caratteri).')
  await runTransaction(db(), async transaction => {
    const ref = doc(db(), 'tournaments', id, 'matches', matchId)
    const current = await transaction.get(ref)
    const before = current.data()
    if (!before || before.status !== 'approved') throw new Error('La partita non è chiusa.')
    if (before.review.winnerId === winnerId && before.review.homeVp === homeVp && before.review.awayVp === awayVp && !before.review.walkover) throw new Error('Il risultato non è cambiato.')
    const after = { review: { ...before.review, winnerId, homeVp, awayVp, walkover: false }, approvedAt: serverTimestamp() }
    recordAudit(transaction, id, matchId, before, after, 'corrected', by, reason)
  })
}
export function weekDate(startDate: string, week: number) {
  const date = new Date(`${startDate}T12:00:00Z`)
  date.setUTCDate(date.getUTCDate() + 7 * (week - 1))
  return date
}
export function standings(members: LeagueMember[], matches: LeagueMatch[]) {
  return members.map(member => {
    const played = matches.filter(match => match.status === 'approved' && (match.homeId === member.id || match.awayId === member.id))
    return { ...member, played: played.length, wins: played.filter(match => match.review?.winnerId === member.id).length,
      vp: played.reduce((sum, match) => sum + (match.homeId === member.id ? match.review?.homeVp ?? 0 : match.review?.awayVp ?? 0), 0) }
  }).sort((a,b) => b.wins - a.wins || b.vp - a.vp || a.name.localeCompare(b.name, 'it'))
}
