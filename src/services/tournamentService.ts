import { addDoc, collection, deleteDoc, doc, onSnapshot, query, serverTimestamp, setDoc, updateDoc, where, type Timestamp } from 'firebase/firestore'
import { getFirestoreService } from './firestoreService'

export type TournamentRole = 'manager' | 'admin' | 'player'
export type Tournament = { id: string; name: string; status: 'draft' | 'open'; scheduled?: boolean; startAt?: Timestamp; firstLegEnd?: number }

export function watchTournamentRole(uid: string, onRole: (role: TournamentRole) => void, onError: (error: Error) => void) {
  return onSnapshot(doc(getFirestoreService(), 'tournamentRoles', uid), snapshot => {
    const role = snapshot.data()?.role
    onRole(role === 'manager' || role === 'admin' ? role : 'player')
  }, onError)
}

export function watchTournaments(role: TournamentRole, onTournaments: (tournaments: Tournament[]) => void, onError: (error: Error) => void) {
  const tournaments = collection(getFirestoreService(), 'tournaments')
  const visible = role === 'player' ? query(tournaments, where('status', '==', 'open')) : tournaments
  return onSnapshot(visible, snapshot => onTournaments(snapshot.docs.map(entry => {
    const { name, status, scheduled, startAt, firstLegEnd } = entry.data()
    return { id: entry.id, name, status, scheduled, startAt, firstLegEnd } as Tournament
  }).sort((a, b) => a.name.localeCompare(b.name, 'it'))), onError)
}

export async function createTournament(uid: string, name: string) {
  await addDoc(collection(getFirestoreService(), 'tournaments'), {
    name: name.trim(), status: 'draft', createdBy: uid, createdAt: serverTimestamp(),
  })
}

export async function setTournamentStatus(id: string, status: Tournament['status']) {
  await updateDoc(doc(getFirestoreService(), 'tournaments', id), { status })
}

export function watchTournamentAdmins(onAdmins: (uids: string[]) => void, onError: (error: Error) => void) {
  const roles = query(collection(getFirestoreService(), 'tournamentRoles'), where('role', '==', 'admin'))
  return onSnapshot(roles, snapshot => onAdmins(snapshot.docs.map(entry => entry.id).sort()), onError)
}

export async function setTournamentAdmin(uid: string, enabled: boolean) {
  const ref = doc(getFirestoreService(), 'tournamentRoles', uid)
  if (enabled) await setDoc(ref, { role: 'admin' })
  else await deleteDoc(ref)
}
