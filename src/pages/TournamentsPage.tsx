import { useEffect, useState, type FormEvent } from 'react'
import { useAuth } from '../features/auth/useAuth'
import {
  createTournament, setTournamentAdmin, setTournamentStatus, watchTournamentAdmins, watchTournamentRole,
  watchTournaments, type Tournament, type TournamentRole,
} from '../services/tournamentService'
import './OperationsPages.css'
import { LeaguePanel } from './LeaguePanel'
import { requestJoin, watchMembership, watchOwnJoinRequest, type JoinRequest } from '../services/leagueService'
import './TournamentsPage.css'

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
  const [earliestStart] = useState(() => new Date().toLocaleDateString('sv-SE'))
  const [newStartDate, setNewStartDate] = useState(earliestStart)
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
  useEffect(() => { if (activeTournament) document.getElementById('active-league')?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'start' }) }, [activeTournament])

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
    void run(async () => { await createTournament(uid, name, newStartDate); setName('') })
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
    <p className="tournament-role">Accesso come <strong>{roleNames[role]}</strong></p>
    {error && <p className="message error" role="alert">{error}</p>}
    <details className="operation-panel tournament-code-panel"><summary>Hai un codice torneo?</summary><form className="tournament-code-form" onSubmit={openByCode}><label className="field">Codice torneo<input required value={joinCode} onChange={event => setJoinCode(event.target.value)} placeholder="Inserisci il codice" /></label><button className="button secondary" disabled={!joinCode.trim()}>Apri torneo</button></form></details>
    <section className="operation-panel">
      <h2>{manage ? 'Gestione tornei' : 'Tornei aperti'}</h2>
      {manage && <details className="tournament-create"><summary>Crea un torneo</summary><form onSubmit={addTournament}>
        <label className="field">Nome del torneo
          <input required maxLength={80} value={name} onChange={event => setName(event.target.value)} />
        </label>
        <label className="field">Data di inizio della lega<input required type="date" min={earliestStart} value={newStartDate} onChange={event => setNewStartDate(event.target.value)} /></label>
        <button className="button" disabled={busy || !name.trim() || !newStartDate}>Crea bozza</button>
      </form></details>}
      {!tournaments ? <p role="status">Caricamento…</p> : tournaments.length === 0 ? <p>Nessun torneo disponibile.</p> :
        <ul className="account-preset-list tournament-list">{tournaments.map(tournament => <li key={tournament.id} className={activeTournament === tournament.id ? 'is-active' : ''}>
          <div><strong>{tournament.name}</strong><small>{tournament.status === 'draft' ? 'Bozza' : tournament.scheduled ? 'Calendario creato' : 'Iscrizioni aperte'} · Inizio {tournament.startDate ?? 'da definire'}</small></div>
          {tournament.status === 'open' && <JoinLeagueAction tournament={tournament} uid={uid} defaultName={defaultName} />}
          <button type="button" className="button secondary" aria-expanded={activeTournament === tournament.id} onClick={() => setActiveTournament(activeTournament === tournament.id ? null : tournament.id)}>{activeTournament === tournament.id ? 'Nascondi' : 'Vai alla lega'}</button>
          {manage && <button className="button secondary" type="button" disabled={busy}
            onClick={() => void run(() => setTournamentStatus(tournament.id, tournament.status === 'draft' ? 'open' : 'draft'))}>
            {tournament.status === 'draft' ? 'Apri ai giocatori' : 'Riporta in bozza'}
          </button>}
        </li>)}</ul>}
    </section>
    {tournaments?.filter(tournament => tournament.id === activeTournament).map(tournament => <div id="active-league" key={tournament.id}><LeaguePanel tournament={tournament} uid={uid} role={role} defaultName={defaultName} /></div>)}
    <details className="operation-panel">
      <summary>Il tuo UID Firebase</summary>
      <code>{uid}</code>
    </details>
    {manager && <details className="operation-panel tournament-admins">
      <summary>Gestione admin</summary>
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
    </details>}
  </>
}

function JoinLeagueAction({ tournament, uid, defaultName }: { tournament: Tournament; uid: string; defaultName: string }) {
  const [member, setMember] = useState<boolean>()
  const [request, setRequest] = useState<JoinRequest | null>()
  const [now, setNow] = useState(() => Date.now())
  const [expanded, setExpanded] = useState(false)
  const [name, setName] = useState(defaultName)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 60000); return () => window.clearInterval(timer) }, [])
  useEffect(() => {
    const failed = () => setError('Impossibile verificare l’iscrizione. Ricarica la pagina.')
    const stopMember = watchMembership(tournament.id, uid, setMember, failed)
    const stopRequest = watchOwnJoinRequest(tournament.id, uid, setRequest, failed)
    return () => { stopMember(); stopRequest() }
  }, [tournament.id, uid])
  const closed = !!(tournament.startAt && now >= tournament.startAt.toMillis())
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true); setError('')
    try { await requestJoin(tournament.id, uid, name); setExpanded(false) }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Impossibile inviare la richiesta.') }
    finally { setBusy(false) }
  }
  if (member === undefined || request === undefined) return <span className="tournament-join-status">Verifica iscrizione…</span>
  if (member) return <span className="tournament-join-status">Iscritto</span>
  if (request?.status === 'pending') return <span className="tournament-join-status">Richiesta in attesa</span>
  if (request?.status === 'approved') return <span className="tournament-join-status">Richiesta approvata</span>
  if (closed) return <span className="tournament-join-status">Iscrizioni chiuse</span>
  return <div className="tournament-join-action"><button type="button" className="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>{request?.status === 'rejected' ? 'Riprova iscrizione' : 'Richiedi ingresso'}</button>
    {expanded && <form onSubmit={submit}><label>Nome nel torneo<input required maxLength={64} value={name} onChange={event => setName(event.target.value)} placeholder="Come vuoi comparire?" /></label><button className="button" disabled={busy || !name.trim()}>{busy ? 'Invio…' : 'Invia richiesta'}</button></form>}
    {error && <small role="alert">{error}</small>}
  </div>
}
