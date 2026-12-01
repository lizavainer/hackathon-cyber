import { hm } from '../engine/time.js'
import { SKILL_LABEL } from '../engine/config.js'
import { Linked, TaskLine, TASK_TYPE } from './bits.jsx'

const COLUMNS = [
  { key: 'escalate', title: 'To escalate', test: (t) => t.state === 'waiting' && t.escalate },
  { key: 'wait', title: 'Next round', test: (t) => t.state === 'waiting' && !t.escalate },
  { key: 'route', title: 'Under way', test: (t) => t.state === 'en_route' || t.state === 'on_site' },
  { key: 'done', title: 'Done', test: (t) => t.state === 'done' },
]
const TEAM_STATE = { free: 'Free', en_route: 'On the way', on_site: 'On site' }

// Dispatch: every task by state, and every team by what it is doing.
export default function TasksView({ snap, highlight, onRef, onDispatch }) {
  const rank = (t) => snap.incidentById[t.incident]?.risk?.score ?? 0
  const sorted = [...snap.tasks].filter((t) => t.state !== 'cancelled').sort((a, b) => rank(b) - rank(a) || a.createdAt - b.createdAt)
  const cancelled = snap.tasks.filter((t) => t.state === 'cancelled')
  return (
    <div className="view tasks">
      <div className="view-head">
        <h2>Dispatch</h2>
        <span className="muted">
          Every {snap.cycle.every} minutes the highest-risk tasks take the closest free team that has the skill. Next round {hm(snap.cycle.next)}.
        </span>
      </div>

      <div className="board">
        {COLUMNS.map((col) => {
          const cards = sorted.filter(col.test)
          return (
            <div key={col.key} className={`board-col board-${col.key}`}>
              <div className="board-head">{col.title} <span className="badge">{cards.length}</span></div>
              {cards.length === 0 && <p className="muted small">{col.key === 'escalate' ? 'Every task has a team that can do it.' : 'Nothing here.'}</p>}
              {cards.map((t) => {
                const free = t.state === 'waiting' ? snap.teams.filter((team) => team.state === 'free' && team.skills.includes(t.skill)) : []
                return (
                  <div key={t.id} id={`task-${t.id}`} className={`tcard ttype-edge-${t.type} ${t.late ? 'late' : ''} ${highlight === t.id ? 'flash' : ''}`}>
                    <div className="tcard-top">
                      <span className="mono">{t.id}</span>
                      <span className={`ttype ttype-${t.type}`}>{TASK_TYPE[t.type]}</span>
                      {t.incident && <button type="button" className="ref" onClick={() => onRef(t.incident)}>{t.incident}</button>}
                    </div>
                    <div className="tcard-title">{t.title}</div>
                    <div className="small muted">Needs {SKILL_LABEL[t.skill] ?? t.skill}{t.deadline ? `, by ${hm(t.deadline)}` : ''}</div>
                    <div className="small"><TaskLine task={t} snap={snap} /></div>
                    {t.late && <div className="small flag-bad">Will be ready after the deadline</div>}
                    {free.length > 0 && (
                      <div className="tcard-assign">
                        {t.proposal && <button type="button" className="btn btn-small btn-primary" onClick={() => onDispatch(t.id, t.proposal.team)}>Send now</button>}
                        {free.filter((team) => team.id !== t.proposal?.team).length > 0 && (
                          <select aria-label={`Another team for ${t.id}`} value="" onChange={(e) => e.target.value && onDispatch(t.id, e.target.value)}>
                            <option value="">{t.proposal ? 'Send another team…' : 'Send a team now…'}</option>
                            {free.filter((team) => team.id !== t.proposal?.team).map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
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
      {cancelled.length > 0 && (
        <p className="small muted cancelled">
          Dropped because the supply was covered another way: {cancelled.map((t) => `${t.id} ${t.title}`).join('; ')}.
        </p>
      )}

      <div className="view-head">
        <h2>Teams</h2>
        <span className="muted">{snap.kpi.teamsFree} of {snap.kpi.teams} free</span>
      </div>
      <div className="teams">
        {snap.teams.map((t) => (
          <div key={t.id} className={`team team-${t.state}`}>
            <div className="team-top">
              <b>{t.name}</b>
              <span className={`tag ${t.state === 'free' ? 'tag-ok' : 'tag-warn'}`}>{TEAM_STATE[t.state]}</span>
            </div>
            <div className="small muted">{t.skills.map((s) => SKILL_LABEL[s] ?? s).join(', ')}{t.desk ? ' · works from the desk' : ''}</div>
            {t.task && (
              <div className="small team-task">
                <Linked text={t.task.id} onRef={onRef} /> {t.task.title}
                <span className="muted"> · {t.state === 'en_route' ? `arrives ${hm(t.task.arriveAt)}, ` : ''}free at {hm(t.freeAt)}</span>
              </div>
            )}
            {!t.task && t.done > 0 && <div className="small muted">{t.done} {t.done === 1 ? 'task' : 'tasks'} done</div>}
          </div>
        ))}
      </div>
    </div>
  )
}
