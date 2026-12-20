import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { watchPresets, type Preset } from '../services/accountService'
import { addLateMember, addMember, correctApprovedResult, decideResult, rejectJoinRequest, requestJoin, saveLineup, startLeague, standings, submitResult, watchLeague, watchLeagueAudit, watchJoinRequests, watchLineup, watchMatches, watchMembers, watchOwnJoinRequest, weekDate, type JoinRequest, type LeagueConfig, type LeagueAudit, type LeagueLineup, type LeagueMatch, type LeagueMember, type MatchReview } from '../services/leagueService'
import { setTournamentStartDate, type Tournament, type TournamentRole } from '../services/tournamentService'
import './LeaguePanel.css'

export function LeaguePanel({ tournament, uid, role, defaultName }: { tournament: Tournament; uid: string; role: TournamentRole; defaultName: string }) {
  const [config, setConfig] = useState<LeagueConfig>({})
  const [members, setMembers] = useState<LeagueMember[]>([])
  const [matches, setMatches] = useState<LeagueMatch[]>([])
  const [audit, setAudit] = useState<LeagueAudit[]>([])
  const [ownRequest, setOwnRequest] = useState<JoinRequest | null>(null)
  const [joinRequests, setJoinRequests] = useState<JoinRequest[]>([])
  const [joinName, setJoinName] = useState(defaultName)
  const [presets, setPresets] = useState<Preset[]>([])
  const [lineup, setLineup] = useState<LeagueLineup | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [closedWeek, setClosedWeek] = useState('all')
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [now, setNow] = useState(() => Date.now())
  const [view, setView] = useState<'calendar' | 'table'>('calendar')
  const [shownWeek, setShownWeek] = useState<number | 'all' | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [winnerId, setWinnerId] = useState('')
  const [homeVp, setHomeVp] = useState('')
  const [awayVp, setAwayVp] = useState('')
  const [squadId, setSquadId] = useState('')
  const [deckId, setDeckId] = useState('')
  const [correctionId, setCorrectionId] = useState<string | null>(null)
  const [correctWinner, setCorrectWinner] = useState('')
  const [correctHome, setCorrectHome] = useState('')
  const [correctAway, setCorrectAway] = useState('')
  const [correctionReason, setCorrectionReason] = useState('')
  const staff = role !== 'player' && tournament.status !== 'closed'
  const member = members.some(item => item.id === uid)
  const joinClosed = !!(config.startAt && now >= config.startAt.toMillis())
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 60000); return () => window.clearInterval(timer) }, [])
  useEffect(() => {
    const fail = () => setError('Impossibile caricare la lega. Riprova.')
    const stops = [watchLeague(tournament.id, value => { setConfig(value); if (value.startDate) setStartDate(value.startDate) }, fail), watchMembers(tournament.id, setMembers, fail), watchMatches(tournament.id, setMatches, fail), watchLeagueAudit(tournament.id, setAudit, fail), watchPresets(uid, setPresets, fail)]
    return () => stops.forEach(stop => stop())
  }, [tournament.id, uid])
  useEffect(() => watchOwnJoinRequest(tournament.id, uid, setOwnRequest, () => setError('Impossibile caricare la richiesta.')), [tournament.id, uid])
  useEffect(() => { if (staff) return watchJoinRequests(tournament.id, setJoinRequests, () => setError('Impossibile caricare le richieste.')) }, [staff, tournament.id])
  useEffect(() => { if (!selected) return; return watchLineup(tournament.id, selected, uid, setLineup, () => setError('Impossibile caricare le formazioni.')) }, [tournament.id, selected, uid])
  useEffect(() => { if (selected) document.getElementById('league-match-editor')?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'start' }) }, [selected])
  const names = useMemo(() => Object.fromEntries(members.map(item => [item.id, item.name])), [members])
  const weeks = [...new Set(matches.map(item => item.week))].sort((a,b) => a-b)
  const currentWeek = config.startDate ? Math.max(1, Math.floor((now - weekDate(config.startDate, 1).getTime()) / 604800000) + 1) : 1
  const activeWeek = weeks.find(week => week >= currentWeek) ?? weeks.at(-1)
  const visibleWeeks = shownWeek === 'all' ? weeks : weeks.filter(week => week === (shownWeek ?? activeWeek))
  const pendingReviews = matches.filter(item => item.status === 'pending')
  const closedMatches = matches.filter(item => item.status === 'approved').sort((a, b) => (b.approvedAt?.toMillis() ?? 0) - (a.approvedAt?.toMillis() ?? 0) || b.week - a.week)
  const visibleClosedMatches = closedWeek === 'all' ? closedMatches.slice(0, 5) : closedMatches.filter(item => item.week === Number(closedWeek))
  const selectedMatch = matches.find(item => item.id === selected)
  const correctionMatch = matches.find(item => item.id === correctionId)
  const myMatch = selectedMatch && (selectedMatch.homeId === uid || selectedMatch.awayId === uid)
  const eligibleWalkover = selectedMatch?.walkoverAt && now >= selectedMatch.walkoverAt.toMillis()
  const squads = presets.filter(item => item.kind === 'squad' && item.cards.length === 3)
  const decks = presets.filter(item => item.kind === 'deck')
  async function run(action: () => Promise<unknown>) {
    setBusy(true); setError('')
    try { await action() } catch (reason) { setError(reason instanceof Error ? reason.message : 'Operazione non riuscita. Riprova.') }
    finally { setBusy(false) }
  }
  function join(event: FormEvent) {
    event.preventDefault()
    void run(() => requestJoin(tournament.id, uid, joinName))
  }
  function approve(request: JoinRequest) {
    void run(() => config.scheduled && config.startDate
      ? addLateMember(tournament.id, request.id, request.name, members, matches, config.startDate, uid, config.startAt)
      : addMember(tournament.id, request.id, request.name, uid))
  }
  function createCalendar() {
    void run(async () => {
      if (startDate !== config.startDate) await setTournamentStartDate(tournament.id, startDate)
      await startLeague(tournament.id, members, startDate)
    })
  }
  function save(event: FormEvent, walkover = false) {
    event.preventDefault()
    if (!selectedMatch) return
    const squad = walkover ? [] : presets.find(item => item.id === squadId)?.cards ?? []
    const deck = walkover ? [] : presets.find(item => item.id === deckId)?.cards ?? []
    const review: MatchReview = { by: uid, winnerId: walkover ? uid : winnerId, homeVp: walkover ? (selectedMatch.homeId === uid ? 50 : 0) : Number(homeVp), awayVp: walkover ? (selectedMatch.awayId === uid ? 50 : 0) : Number(awayVp), squad, deck, squadName: presets.find(item => item.id === squadId)?.name, deckName: presets.find(item => item.id === deckId)?.name, walkover }
    void run(async () => { await submitResult(tournament.id, selectedMatch, review); setSelected(null) })
  }
  function correct(event: FormEvent) {
    event.preventDefault()
    if (!correctionMatch) return
    void run(async () => { await correctApprovedResult(tournament.id, correctionMatch.id, uid, correctWinner, Number(correctHome), Number(correctAway), correctionReason); setCorrectionId(null) })
  }
  return <section className="league-surface" aria-label={`Lega ${tournament.name}`}>
    <header className="league-head"><div><h2>{tournament.name}</h2><p>{config.startDate ? `Inizio ${new Date(`${config.startDate}T00:00:00Z`).toLocaleDateString('it-IT')} · ` : ''}{members.length} giocatori · {matches.length} partite · {tournament.status === 'closed' ? 'Lega chiusa' : config.scheduled ? 'Calendario attivo' : 'Calendario da creare'}</p></div>
      <div className="league-tabs" role="group" aria-label="Vista lega"><button type="button" aria-pressed={view === 'calendar'} onClick={() => setView('calendar')}>Calendario</button><button type="button" aria-pressed={view === 'table'} onClick={() => setView('table')}>Classifica</button></div></header>
    {error && <p className="message error" role="alert">{error}</p>}
    {tournament.status === 'open' && !member && <form className="league-join" onSubmit={join}><div><h4>Partecipa al torneo</h4><p>{ownRequest?.status === 'pending' ? 'Richiesta inviata: aspetta la decisione dello staff.' : ownRequest?.status === 'approved' ? 'Richiesta approvata. Aggiornamento dell’iscrizione…' : joinClosed ? 'Le iscrizioni sono chiuse: la lega è iniziata.' : ownRequest?.status === 'rejected' ? 'La richiesta è stata respinta. Puoi inviarne una nuova.' : 'Invia la richiesta a gestore e Admin.'}</p></div><label>Nome nel torneo<input required maxLength={64} value={joinName} onChange={event => setJoinName(event.target.value)} /></label><button className="button" disabled={busy || joinClosed || !joinName.trim() || ownRequest?.status === 'pending' || ownRequest?.status === 'approved'}>{ownRequest?.status === 'rejected' ? 'Invia di nuovo' : 'Richiedi ingresso'}</button></form>}
    {member && <p className="league-member-status">Sei iscritto · {matches.filter(item => item.homeId === uid || item.awayId === uid).filter(item => item.status === 'scheduled').length} partite da giocare</p>}
    {staff && <details className="league-management"><summary><span>Gestione lega</span>{joinRequests.length + pendingReviews.length > 0 && <span className="league-alert" aria-label={`${joinRequests.length + pendingReviews.length} attività da gestire`}>!</span>}</summary><div className="league-management-content"><section className="league-approvals"><h3>Richieste in sospeso · {joinRequests.length}</h3>{joinRequests.length ? joinRequests.map(request => <div key={request.id} className="league-approval"><div><strong>{request.name}</strong><span>UID {request.id}</span></div><button className="button" disabled={busy || joinClosed} onClick={() => approve(request)}>Approva</button><button className="button secondary" disabled={busy} onClick={() => void run(() => rejectJoinRequest(tournament.id, request.id, uid))}>Respinge</button></div>) : <p>Nessuna richiesta in attesa.</p>}</section>
    {!config.scheduled && <div className="league-setup"><div><h3>Avvio del girone</h3><p>Una partita per giocatore ogni settimana. Andata e ritorno; con un numero dispari un giocatore riposa.</p>{tournament.status === 'draft' && <p>Apri la lega ai giocatori prima di creare il calendario.</p>}<label>Data inizio della lega<input type="date" value={startDate} onChange={event => setStartDate(event.target.value)} /></label><button className="button" disabled={busy || tournament.status !== 'open' || members.length < 2 || !startDate} onClick={createCalendar}>Crea calendario</button>{startDate !== config.startDate && <button className="button secondary" disabled={busy || !startDate} onClick={() => void run(() => setTournamentStartDate(tournament.id, startDate))}>Salva solo la data</button>}</div></div>}
    <section className="league-approvals"><h3>Revisioni da approvare · {pendingReviews.length}</h3>{pendingReviews.length ? pendingReviews.map(match => <div key={match.id} className="league-approval"><div><strong>{names[match.homeId]} vs {names[match.awayId]}</strong><span>Settimana {match.week} · {match.review?.homeVp}:{match.review?.awayVp} PV · vince {names[match.review?.winnerId ?? '']}{match.review?.walkover ? ' · a tavolino' : ''}</span></div><button className="button" disabled={busy} onClick={() => void run(() => decideResult(tournament.id, match.id, true, uid))}>Approva</button><button className="button secondary" disabled={busy} onClick={() => void run(() => decideResult(tournament.id, match.id, false, uid))}>Respinge</button></div>) : <p>Nessuna revisione in attesa.</p>}</section></div></details>}
    {tournament.status === 'open' && selectedMatch && myMatch && <div id="league-match-editor" className="league-match-editor"><div className="league-match-editor-heading"><strong>La tua partita · Settimana {selectedMatch.week}</strong><button type="button" className="button secondary" onClick={() => setSelected(null)}>Chiudi</button></div>
    {selectedMatch.status === 'pending' && selectedMatch.review?.by !== uid && <div className="league-review"><p>Risultato inviato dall’avversario. In attesa della revisione dello staff.</p></div>}
    {selectedMatch.status !== 'approved' && (selectedMatch.status !== 'pending' || selectedMatch.review?.by === uid) && <form className="league-review" onSubmit={save}><div className="league-review-head"><h4>{names[selectedMatch.homeId]} vs {names[selectedMatch.awayId]}</h4></div>{selectedMatch.status === 'pending' && <p>Revisione inviata. Puoi correggerla finché lo staff non l’approva.</p>}<label>Vincitore<select required value={winnerId} onChange={event => setWinnerId(event.target.value)}><option value="">Seleziona</option><option value={selectedMatch.homeId}>{names[selectedMatch.homeId]}</option><option value={selectedMatch.awayId}>{names[selectedMatch.awayId]}</option></select></label><div className="league-score"><label>PV {names[selectedMatch.homeId]}<input required type="number" min="0" max="999" value={homeVp} onChange={event => setHomeVp(event.target.value)} /></label><label>PV {names[selectedMatch.awayId]}<input required type="number" min="0" max="999" value={awayVp} onChange={event => setAwayVp(event.target.value)} /></label></div><label>La tua squadra (3 MS)<select required value={squadId} onChange={event => setSquadId(event.target.value)}><option value="">Seleziona</option>{squads.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label>Il tuo mazzo<select required value={deckId} onChange={event => setDeckId(event.target.value)}><option value="">Seleziona</option>{decks.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><button className="button" disabled={busy}>Invia in revisione</button>{eligibleWalkover && selectedMatch.status === 'scheduled' && <button className="button secondary" type="button" disabled={busy} onClick={() => void save({ preventDefault() {} } as FormEvent, true)}>Richiedi vittoria a tavolino · 50 PV</button>}</form>}
    <details className="league-lineup"><summary>Formazione della partita{lineup ? ` · ${lineup.squadName} / ${lineup.deckName}` : ''}</summary><div className="league-review"><p>Registra squadra e mazzo per le statistiche.</p><label>Squadra<select value={squadId} onChange={event => setSquadId(event.target.value)}><option value="">Seleziona</option>{squads.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label>Mazzo<select value={deckId} onChange={event => setDeckId(event.target.value)}><option value="">Seleziona</option>{decks.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><button className="button secondary" disabled={busy || !squadId || !deckId} onClick={() => void run(() => saveLineup(tournament.id, selectedMatch.id, uid, presets.find(item => item.id === squadId)?.cards ?? [], presets.find(item => item.id === deckId)?.cards ?? [], presets.find(item => item.id === squadId)?.name ?? '', presets.find(item => item.id === deckId)?.name ?? ''))}>Salva formazione</button></div></details></div>}
    {view === 'table' ? <div className="league-table-wrap"><table className="league-table"><thead><tr><th>Pos.</th><th>Giocatore</th><th>Partite</th><th>Vittorie</th><th>PV</th></tr></thead><tbody>{standings(members, matches).map((item, index) => <tr key={item.id}><td>{index + 1}</td><th scope="row">{item.name}</th><td>{item.played}</td><td>{item.wins}</td><td>{item.vp}</td></tr>)}</tbody></table>{!members.length && <p>Nessun giocatore iscritto.</p>}</div> : <div className="league-calendar">{weeks.length > 0 && <div className="league-week-picker"><label>Turno<select value={shownWeek ?? activeWeek} onChange={event => setShownWeek(event.target.value === 'all' ? 'all' : Number(event.target.value))}>{weeks.map(week => <option key={week} value={week}>Settimana {week}{week === currentWeek ? ' · attuale' : ''}</option>)}<option value="all">Tutte le settimane</option></select></label><span>{matches.filter(item => item.status === 'approved').length}/{matches.length} partite concluse</span></div>}{visibleWeeks.map(week => <section key={week} className="league-week"><header><h4>Settimana {week}</h4><span>{config.startDate && weekDate(config.startDate, week).toLocaleDateString('it-IT', { day: 'numeric', month: 'long' })} · {matches.find(item => item.week === week)?.leg === 1 ? 'Andata' : 'Ritorno'}</span></header><div className="league-fixtures">{matches.filter(item => item.week === week).map(match => {
      const mine = match.homeId === uid || match.awayId === uid
      return <button type="button" key={match.id} className="league-fixture" disabled={!mine || tournament.status !== 'open'} onClick={() => { setSelected(match.id); setWinnerId(''); setHomeVp(''); setAwayVp('') }} aria-label={`${names[match.homeId]} contro ${names[match.awayId]}. ${match.status === 'approved' ? 'Risultato approvato' : match.status === 'pending' ? 'In revisione' : 'Da giocare'}`}><span className="league-names"><strong>{names[match.homeId] ?? match.homeId}</strong><span>vs</span><strong>{names[match.awayId] ?? match.awayId}</strong></span><span className={`league-state ${match.status}`}>{match.status === 'approved' ? `${match.review?.homeVp} : ${match.review?.awayVp}` : match.status === 'pending' ? 'In revisione' : 'Da giocare'}</span></button>
    })}</div></section>)}{config.scheduled && !weeks.length && <p>Calendario in preparazione…</p>}{!config.scheduled && <p>Il calendario apparirà dopo l’avvio della lega.</p>}</div>}
    {role !== 'player' && <details className="league-closed-matches"><summary>Partite chiuse <span>{closedMatches.length}</span></summary><div className="league-closed-body">{closedMatches.length > 0 && <label>Settimana<select value={closedWeek} onChange={event => setClosedWeek(event.target.value)}><option value="all">Ultime 5 partite</option>{[...new Set(closedMatches.map(item => item.week))].sort((a,b) => a-b).map(week => <option key={week} value={week}>Settimana {week}</option>)}</select></label>}{visibleClosedMatches.length ? <ul className="league-closed-list">{visibleClosedMatches.map(match => <li key={match.id}><div><strong>{names[match.homeId]} vs {names[match.awayId]}</strong><span>Settimana {match.week} · {match.review?.homeVp}:{match.review?.awayVp} PV</span></div>{staff && <button className="button secondary" type="button" onClick={() => { setCorrectionId(match.id); setCorrectWinner(match.review?.winnerId ?? ''); setCorrectHome(String(match.review?.homeVp ?? '')); setCorrectAway(String(match.review?.awayVp ?? '')); setCorrectionReason('') }}>Correggi</button>}</li>)}</ul> : <p>Nessuna partita chiusa.</p>}</div></details>}
    {staff && correctionMatch && <form className="league-review" onSubmit={correct}><div className="league-review-head"><h4>Correggi · {names[correctionMatch.homeId]} vs {names[correctionMatch.awayId]}</h4><button type="button" className="button secondary" onClick={() => setCorrectionId(null)}>Chiudi</button></div><label>Vincitore<select required value={correctWinner} onChange={event => setCorrectWinner(event.target.value)}><option value="">Seleziona</option><option value={correctionMatch.homeId}>{names[correctionMatch.homeId]}</option><option value={correctionMatch.awayId}>{names[correctionMatch.awayId]}</option></select></label><div className="league-score"><label>PV {names[correctionMatch.homeId]}<input required type="number" min="0" max="999" value={correctHome} onChange={event => setCorrectHome(event.target.value)} /></label><label>PV {names[correctionMatch.awayId]}<input required type="number" min="0" max="999" value={correctAway} onChange={event => setCorrectAway(event.target.value)} /></label></div><label>Motivo della correzione<input required maxLength={240} value={correctionReason} onChange={event => setCorrectionReason(event.target.value)} /></label><button className="button" disabled={busy}>Salva correzione</button></form>}
    <details className="league-history"><summary>Storico operazioni · {audit.length}</summary>{audit.length ? <ol>{audit.map(entry => { const match = matches.find(item => item.id === entry.matchId); return <li key={entry.id}><strong>{({ registered: 'Risultato registrato', updated: 'Risultato aggiornato', approved: 'Partita approvata', rejected: 'Risultato respinto', corrected: 'Partita chiusa corretta' } as const)[entry.action]}</strong><span>{match ? `${names[match.homeId]} vs ${names[match.awayId]}` : entry.matchId} · {entry.at?.toDate().toLocaleString('it-IT')}</span><span>{entry.before.homeVp ?? '—'}:{entry.before.awayVp ?? '—'} → {entry.after.homeVp ?? '—'}:{entry.after.awayVp ?? '—'} PV{entry.after.winnerId ? ` · vince ${names[entry.after.winnerId] ?? entry.after.winnerId}` : ''}</span><small>Operatore: {names[entry.by] ?? entry.by}{entry.reason ? ` · ${entry.reason}` : ''}</small></li> })}</ol> : <p>Ancora nessuna operazione sui risultati.</p>}</details>
  </section>
}
