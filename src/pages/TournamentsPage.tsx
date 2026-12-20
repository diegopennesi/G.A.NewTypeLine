import { useEffect, useRef, useState, type FormEvent } from 'react'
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
  return <TournamentAccess key={user.uid} uid={user.uid} defaultName={user.displayName || user.email || 'Account'} />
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
  const [closingTournament, setClosingTournament] = useState<Tournament | null>(null)
  const [closePhrase, setClosePhrase] = useState('')
  const closeDialog = useRef<HTMLDialogElement>(null)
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
  function askToClose(tournament: Tournament) {
    setClosingTournament(tournament)
    setClosePhrase('')
    closeDialog.current?.showModal()
  }
  async function confirmClose(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!closingTournament || closePhrase !== 'CHIUDI LEGA') return
    setBusy(true); setError('')
    try { await setTournamentStatus(closingTournament.id, 'closed'); closeDialog.current?.close() }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Impossibile chiudere la lega.') }
    finally { setBusy(false) }
  }

  return <>
    <p className="tournament-role">Accesso come <strong>{roleNames[role]}</strong></p>
    {error && <p className="message error" role="alert">{error}</p>}
    <details className="operation-panel tournament-code-panel"><summary>Hai un codice torneo?</summary><form className="tournament-code-form" onSubmit={openByCode}><label className="field">Codice torneo<input required value={joinCode} onChange={event => setJoinCode(event.target.value)} placeholder="Inserisci il codice" /></label><button className="button secondary" disabled={!joinCode.trim()}>Apri torneo</button></form></details>
    {activeTournament ? <div className="tournament-return"><span>Stai visualizzando {tournaments?.find(item => item.id === activeTournament)?.name}</span><button type="button" className="button secondary" onClick={() => setActiveTournament(null)}>Tutte le leghe</button>{manage && tournaments?.filter(item => item.id === activeTournament && item.status === 'draft').map(item => <button key={item.id} type="button" className="button" disabled={busy} onClick={() => void run(() => setTournamentStatus(item.id, 'open'))}>Apri ai giocatori</button>)}{manage && tournaments?.filter(item => item.id === activeTournament && item.status === 'open').map(item => <button key={item.id} type="button" className="button secondary tournament-close" onClick={() => askToClose(item)}>Chiudi lega</button>)}</div> : <section className="operation-panel">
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
          <div><strong>{tournament.name}</strong><small>{tournament.status === 'closed' ? 'Lega chiusa' : tournament.status === 'draft' ? 'Bozza' : tournament.scheduled ? 'Calendario creato' : 'Iscrizioni aperte'} · Inizio {tournament.startDate ?? 'da definire'}</small></div>
          {tournament.status === 'open' && <JoinLeagueAction tournament={tournament} uid={uid} defaultName={defaultName} />}
          <button type="button" className="button secondary" aria-expanded={activeTournament === tournament.id} onClick={() => setActiveTournament(activeTournament === tournament.id ? null : tournament.id)}>{activeTournament === tournament.id ? 'Nascondi' : 'Vai alla lega'}</button>
          {manage && tournament.status === 'draft' && <button className="button secondary" type="button" disabled={busy} onClick={() => void run(() => setTournamentStatus(tournament.id, 'open'))}>Apri ai giocatori</button>}
          {manage && tournament.status === 'open' && <button className="button secondary tournament-close" type="button" disabled={busy} onClick={() => askToClose(tournament)}>Chiudi lega</button>}
        </li>)}</ul>}
    </section>}
    {tournaments?.filter(tournament => tournament.id === activeTournament).map(tournament => <div id="active-league" key={tournament.id}><LeaguePanel tournament={tournament} uid={uid} role={role} defaultName={defaultName} /></div>)}
    {manager && <details className="operation-panel tournament-admins">
      <summary>Promuovi ad admin</summary>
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
    <dialog ref={closeDialog} className="tournament-close-dialog" aria-labelledby="close-league-title" onClose={() => setClosingTournament(null)}><form onSubmit={confirmClose}><h2 id="close-league-title">Sei sicuro?</h2><p>Chiudendo <strong>{closingTournament?.name}</strong>, nessuno potrà più iscriversi o modificare risultati e partite. La lega resterà consultabile allo staff.</p><label>Scrivi CHIUDI LEGA per confermare<input autoComplete="off" value={closePhrase} onChange={event => setClosePhrase(event.target.value)} /></label>{error && <p role="alert" className="message error">{error}</p>}<div className="tournament-dialog-actions"><button type="button" className="button secondary" onClick={() => closeDialog.current?.close()}>Annulla</button><button type="submit" className="button" disabled={busy || closePhrase !== 'CHIUDI LEGA'}>Chiudi lega</button></div></form></dialog>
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
