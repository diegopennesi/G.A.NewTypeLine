import { useEffect, useState, type FormEvent } from 'react'
import { useAuth } from '../features/auth/useAuth'
import {
  createTournament, setTournamentAdmin, setTournamentStatus, watchTournamentAdmins, watchTournamentRole,
  watchTournaments, type Tournament, type TournamentRole,
} from '../services/tournamentService'
import './OperationsPages.css'
import { LeaguePanel } from './LeaguePanel'

const roleNames = { manager: 'Gestore', admin: 'Admin', player: 'Giocatore' }

export function TournamentsPage() {
  const { user } = useAuth()
  if (!user) return null
  return <TournamentAccess key={user.uid} uid={user.uid} defaultName={user.displayName ?? ''} />
}

function TournamentAccess({ uid, defaultName }: { uid: string; defaultName: string }) {
  const [role, setRole] = useState<TournamentRole>()
  const [failed, setFailed] = useState(false)
  useEffect(() => watchTournamentRole(uid, role => {
    setFailed(false)
    setRole(role)
  }, () => setFailed(true)), [uid])

  return <div className="operations-page">
    <h1>Tornei a gironi</h1>
    {failed ? <p role="alert">Impossibile verificare il tuo accesso ai tornei.</p> : role ?
      <TournamentPanel key={role} uid={uid} role={role} defaultName={defaultName} /> : <p role="status">Verifica dell’accesso…</p>}
  </div>
}

function TournamentPanel({ uid, role, defaultName }: { uid: string; role: TournamentRole; defaultName: string }) {
  const [tournaments, setTournaments] = useState<Tournament[]>()
  const [admins, setAdmins] = useState<string[]>()
  const [activeTournament, setActiveTournament] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [adminUid, setAdminUid] = useState('')
  const [joinCode, setJoinCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const manage = role !== 'player'
  const manager = role === 'manager'

  useEffect(() => watchTournaments(role, setTournaments, () => setError('Impossibile caricare i tornei.')), [role])
  useEffect(() => {
    if (manager) return watchTournamentAdmins(setAdmins, () => setError('Impossibile caricare gli admin.'))
  }, [manager])

  async function run(action: () => Promise<void>) {
    setBusy(true)
    setError('')
    try {
      await action()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Impossibile salvare la modifica.')
    } finally {
      setBusy(false)
    }
  }

  function addTournament(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!name.trim() || busy) return
    void run(async () => { await createTournament(uid, name); setName('') })
  }

  function openByCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const code = joinCode.trim().toUpperCase()
    const found = tournaments?.filter(item => item.status === 'open' &&
      (item.id.toUpperCase() === code || item.id.slice(-8).toUpperCase() === code)) ?? []
    if (found.length !== 1) { setError(found.length ? 'Codice ambiguo. Usa il codice completo del torneo.' : 'Nessun torneo aperto con questo codice.'); return }
    setError('')
    setActiveTournament(found[0].id)
    setJoinCode('')
  }

  function promote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const target = adminUid.trim()
    if (!target || target === uid || busy) return
    void run(async () => { await setTournamentAdmin(target, true); setAdminUid('') })
  }

  return <>
    <p>Accesso come <strong>{roleNames[role]}</strong></p>
    {error && <p className="message error" role="alert">{error}</p>}
    <form className="operation-panel tournament-code-form" onSubmit={openByCode}><label className="field">Codice torneo<input required value={joinCode} onChange={event => setJoinCode(event.target.value)} placeholder="Inserisci il codice" /></label><button className="button secondary" disabled={!joinCode.trim()}>Apri torneo</button></form>
    <section className="operation-panel">
      <h2>{manage ? 'Gestione tornei' : 'Tornei aperti'}</h2>
      {manage && <form onSubmit={addTournament}>
        <label className="field">Nome del torneo
          <input required maxLength={80} value={name} onChange={event => setName(event.target.value)} />
        </label>
        <button className="button" disabled={busy || !name.trim()}>Crea bozza</button>
      </form>}
      {!tournaments ? <p role="status">Caricamento…</p> : tournaments.length === 0 ? <p>Nessun torneo disponibile.</p> :
        <ul className="account-preset-list">{tournaments.map(tournament => <li key={tournament.id}>
          <div><strong>{tournament.name}</strong><small>{tournament.status === 'draft' ? 'Bozza' : `Aperto · Codice ${tournament.id.slice(-8).toUpperCase()}`}</small></div>
          <button type="button" className="button secondary" aria-expanded={activeTournament === tournament.id} onClick={() => setActiveTournament(activeTournament === tournament.id ? null : tournament.id)}>{activeTournament === tournament.id ? 'Chiudi lega' : 'Apri lega'}</button>
          {manage && <button className="button secondary" type="button" disabled={busy}
            onClick={() => void run(() => setTournamentStatus(tournament.id, tournament.status === 'draft' ? 'open' : 'draft'))}>
            {tournament.status === 'draft' ? 'Apri ai giocatori' : 'Riporta in bozza'}
          </button>}
        </li>)}</ul>}
    </section>
    {tournaments?.filter(tournament => tournament.id === activeTournament).map(tournament => <LeaguePanel key={tournament.id} tournament={tournament} uid={uid} role={role} defaultName={defaultName} />)}
    <details className="operation-panel">
      <summary>Il tuo UID Firebase</summary>
      <code>{uid}</code>
    </details>
    {manager && <section className="operation-panel">
      <h2>Admin dei tornei</h2>
      <form onSubmit={promote}>
        <label className="field">UID dell’account
          <input required maxLength={128} pattern="[^/]+" value={adminUid} onChange={event => setAdminUid(event.target.value)} />
        </label>
        <button className="button" disabled={busy || !adminUid.trim() || adminUid.trim() === uid}>Promuovi ad admin</button>
      </form>
      {admins?.length ? <ul className="account-preset-list">{admins.map(admin => <li key={admin}>
        <div><code>{admin}</code></div>
        <button className="button secondary" type="button" disabled={busy}
          onClick={() => void run(() => setTournamentAdmin(admin, false))}>Revoca ruolo</button>
      </li>)}</ul> : <p>{admins ? 'Nessun admin assegnato.' : 'Caricamento degli admin…'}</p>}
    </section>}
  </>
}
