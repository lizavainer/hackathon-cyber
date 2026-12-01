import { teamById } from '../engine/model.js'
import { Due, TASK_STATE } from './bits.jsx'

const teamName = (id) => (id === 'COMMANDER' ? 'Commander' : teamById[id]?.name ?? id)
const PRI = { critical: 0, high: 1, normal: 2 }
const COLUMNS = [
  { key: 'none', title: 'No owner', states: ['unassigned'] },
  { key: 'wait', title: 'Assigned', states: ['assigned', 'acknowledged'] },
  { key: 'work', title: 'In progress', states: ['in_progress'] },
  { key: 'done', title: 'Done', states: ['done'] },
]
const TEAM_STATE = { available: 'Available', engaged: 'Working a task', committed: 'On scene, no open task' }

// Who is doing what: every task by state, and every team by load.
export default function TasksView({ snap, highlight, onRef, onAssign }) {
  const sorted = [...snap.tasks].sort((a, b) => PRI[a.priority] - PRI[b.priority] || (a.dueAt ?? 0) - (b.dueAt ?? 0))
  return (
    <div className="view tasks">
      <div className="view-head">
        <h2>Tasks and teams</h2>
        <span className="muted">{snap.openTasks.length} open, {snap.kpi.overdue} past the deadline, {snap.unowned.length} with no owner</span>
      </div>

      <div className="board">
        {COLUMNS.map((col) => {
          const cards = sorted.filter((t) => col.states.includes(t.state))
          return (
            <div key={col.key} className={`board-col board-${col.key}`}>
              <div className="board-head">{col.title} <span className="badge">{cards.length}</span></div>
              {cards.length === 0 && <p className="muted small">{col.key === 'none' ? 'Every task has an owner.' : 'Nothing here.'}</p>}
              {cards.map((t) => {
                const options = t.state === 'unassigned' && !t.decision ? snap.suggest(t) : []
                return (
                  <div key={t.id} id={`task-${t.id}`} className={`tcard pri-edge-${t.priority} ${t.overdue ? 'late' : ''} ${highlight === t.id ? 'flash' : ''}`}>
                    <div className="tcard-top">
                      <span className="mono">{t.id}</span>
                      <span className={`pri pri-${t.priority}`}>{t.priority}</span>
                      <button type="button" className="ref" onClick={() => onRef(t.incident_id)}>{t.incident_id}</button>
                    </div>
                    <div className="tcard-title">{t.title}</div>
                    <div className="small">
                      {t.owner ? (
                        <span>{teamName(t.owner)}{t.state === 'assigned' ? ' · not acknowledged' : t.state === 'acknowledged' ? ' · acknowledged' : ''}</span>
                      ) : t.decision ? (
                        <span className="flag-warn">Waiting for the commander</span>
                      ) : (
                        <span className="flag-bad">No owner</span>
                      )}
                    </div>
                    <Due task={t} />
                    {options.length > 0 && (
                      <div className="tcard-assign">
                        <button type="button" className="btn btn-small btn-primary" onClick={() => onAssign(t.id, options[0].team)} title={`Matches: ${options[0].matched.join(', ')}`}>
                          Assign {teamName(options[0].team)}
                        </button>
                        {options.length > 1 && (
                          <select aria-label={`Other teams for ${t.id}`} value="" onChange={(e) => e.target.value && onAssign(t.id, e.target.value)}>
                            <option value="">Another team…</option>
                            {options.slice(1).map((o) => <option key={o.team} value={o.team}>{teamName(o.team)} ({o.state})</option>)}
                          </select>
                        )}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )
        })}
      </div>

      <div className="view-head">
        <h2>Teams</h2>
        <span className="muted">{snap.kpi.teamsFree} of {snap.kpi.teams} available</span>
      </div>
      <div className="teams">
        {snap.teams.map((t) => (
          <div key={t.id} className={`team team-${t.state}`}>
            <div className="team-top">
              <b>{t.name}</b>
              <span className={`tag ${t.state === 'available' ? 'tag-ok' : t.state === 'engaged' ? 'tag-warn' : ''}`}>{TEAM_STATE[t.state]}</span>
            </div>
            <div className="small muted">{t.zone} zone · {t.skills.join(', ')}</div>
            {[...t.working, ...t.queued].map((x) => (
              <div key={x.id} className="small team-task">
                <button type="button" className="ref" onClick={() => onRef(x.id)}>{x.id}</button> {x.title}
                {x.overdue ? <span className="flag-bad"> · {-x.minutesLeft} min late</span> : x.state !== 'in_progress' ? <span className="muted"> · {TASK_STATE[x.state].toLowerCase()}</span> : null}
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}
