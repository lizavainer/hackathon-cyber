import { useEffect, useMemo, useRef, useState } from 'react'
import { brief, decisions, unownedTasks, answer, SUGGESTED } from '../engine/advisor.js'
import { teamById } from '../engine/model.js'
import { hm } from '../engine/time.js'
import { Linked, Due } from './bits.jsx'

const teamName = (id) => teamById[id]?.name ?? id

export default function Assistant({ snap, tab, setTab, onRef, onGo, onAssign, onDecide, onUndo }) {
  const [log, setLog] = useState([]) // kept here so the conversation survives switching tabs
  const b = useMemo(() => brief(snap), [snap])
  const waiting = useMemo(() => decisions(snap), [snap])
  const todo = useMemo(() => unownedTasks(snap).filter((u) => u.options.length), [snap])
  const decided = snap.conflicts.filter((c) => c.state === 'decided')

  return (
    <section className="col assistant" aria-label="AI Crisis Commander Assistant">
      <div className="col-head">
        <h2>
          <span className="pulse" aria-hidden="true" /> AI Crisis Commander Assistant
        </h2>
        <span className="muted small">Advises. You decide.</span>
      </div>
      <div className="tabs" role="tablist">
        <Tab id="brief" tab={tab} setTab={setTab}>Brief</Tab>
        <Tab id="decisions" tab={tab} setTab={setTab} n={waiting.length}>Decisions</Tab>
        <Tab id="ask" tab={tab} setTab={setTab}>Ask</Tab>
      </div>

      {tab === 'brief' && (
        <div className="col-body">
          <p className="brief-head"><span className="mono">{hm(snap.now)}</span> {b.headline}</p>
          {b.items.map((item) => (
            <div key={item.key} className={`brief brief-${item.tone}`}>
              <button type="button" className="brief-title" onClick={() => onGo(item.go)}>
                {item.title}
              </button>
              <ul>
                {item.lines.map((l) => <li key={l}><Linked text={l} onRef={onRef} /></li>)}
              </ul>
            </div>
          ))}

          {todo.length > 0 && (
            <div className="assign">
              <div className="assign-head">
                <h3>Suggested owners</h3>
                <button type="button" className="btn btn-small btn-primary" onClick={() => spread(todo).forEach(([task, team]) => onAssign(task, team))}>
                  Assign all {todo.length}
                </button>
              </div>
              {todo.map(({ task, options }) => (
                <div key={task.id} className="assign-row">
                  <div>
                    <div><button type="button" className="ref" onClick={() => onRef(task.id)}>{task.id}</button> {task.title}</div>
                    <div className="small muted">
                      <span className={`pri pri-${task.priority}`}>{task.priority}</span> <Due task={task} /> · {teamName(options[0].team)}: {options[0].matched.join(', ')}, {options[0].state === 'available' ? 'available' : options[0].state === 'committed' ? 'on scene, no open task' : 'busy'}
                    </div>
                  </div>
                  <button type="button" className="btn btn-small" onClick={() => onAssign(task.id, options[0].team)}>Assign</button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'decisions' && (
        <div className="col-body">
          {waiting.length === 0 && decided.length === 0 && <p className="empty">Nothing needs a decision right now. Conflicts that rules can settle are settled automatically.</p>}
          {waiting.map((d) => <Decision key={d.id} d={d} onRef={onRef} onDecide={onDecide} />)}
          {decided.map((c) => (
            <div key={c.id} className="decision decided">
              <div className="decision-head">
                <span className="mono">{c.id}</span>
                <span className="tag tag-ok">decided {hm(c.decision.at)}</span>
              </div>
              <p className="decision-q">{c.decision.label}</p>
              <p className="small muted">{c.decision.question}</p>
              <button type="button" className="link" onClick={() => onUndo(c.decision.id)}>Undo this decision</button>
            </div>
          ))}
        </div>
      )}

      {tab === 'ask' && <Ask snap={snap} onRef={onRef} onGo={onGo} log={log} setLog={setLog} />}
    </section>
  )
}

// one click for all suggestions, without piling every task on the same team
function spread(todo) {
  const given = {}
  return todo.map(({ task, options }) => {
    const pick = [...options].sort((a, b) => b.score - 4 * (given[b.team] ?? 0) - (a.score - 4 * (given[a.team] ?? 0)))[0]
    given[pick.team] = (given[pick.team] ?? 0) + 1
    return [task.id, pick.team]
  })
}

function Tab({ id, tab, setTab, n, children }) {
  return (
    <button type="button" role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>
      {children}
      {n > 0 && <span className="badge">{n}</span>}
    </button>
  )
}

function Decision({ d, onRef, onDecide }) {
  const [showEvidence, setShowEvidence] = useState(true)
  return (
    <div className="decision">
      <div className="decision-head">
        <button type="button" className="ref" onClick={() => onRef(d.incident)}>{d.incident}</button>
        <span className="mono muted">{d.id}</span>
        {d.deadlineAt && <span className={`tag ${d.overdue ? 'tag-bad' : 'tag-warn'}`}>{d.overdue ? `deadline ${hm(d.deadlineAt)} passed` : `decide by ${hm(d.deadlineAt)}`}</span>}
      </div>
      <p className="decision-q">{d.question}</p>
      <button type="button" className="link" onClick={() => setShowEvidence(!showEvidence)}>
        {showEvidence ? 'Hide' : 'Show'} the evidence ({d.evidence.length})
      </button>
      {showEvidence && (
        <ul className="evidence">
          {d.evidence.map((e) => <li key={e}><Linked text={e} onRef={onRef} /></li>)}
        </ul>
      )}
      <div className="options">
        {d.options.map((o) => (
          <div key={o.key} className={`option ${o.suggested ? 'suggested' : ''}`}>
            <div className="option-head">
              <b>{o.label}</b>
              {o.suggested && <span className="tag tag-cyan">assistant leans here</span>}
            </div>
            <div className="option-line"><span className="plus">Gain</span> {o.gain}</div>
            <div className="option-line"><span className="minus">Cost</span> <Linked text={o.cost} onRef={onRef} /></div>
            {o.effects.filter((e) => e.createTask).map((e) => (
              <div key={e.createTask.title} className="option-line"><span className="then">Opens</span> {e.createTask.title}</div>
            ))}
            <button type="button" className={`btn btn-small ${o.suggested ? 'btn-primary' : ''}`} onClick={() => onDecide(d, o)}>
              Approve this
            </button>
          </div>
        ))}
      </div>
    </div>
  )
}

function Ask({ snap, onRef, onGo, log, setLog }) {
  const [text, setText] = useState('')
  const end = useRef(null)
  const ask = (q) => {
    const a = answer(snap, q)
    if (!a) return
    setLog((l) => [...l, { q, a, at: snap.now }])
    setText('')
  }
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' })
  }, [log.length])

  return (
    <>
      <div className="col-body chat">
        {log.length === 0 && (
          <p className="empty">Ask in plain words. Answers come from the reports, scores and dependencies as they stand at {hm(snap.now)}.</p>
        )}
        {log.map((m, i) => (
          <div key={i} className="msg">
            <div className="msg-q"><span className="mono muted">{hm(m.at)}</span> {m.q}</div>
            <div className="msg-a">
              <div className="msg-title"><Linked text={m.a.title} onRef={onRef} /></div>
              {m.a.lead && <p><Linked text={m.a.lead} onRef={onRef} /></p>}
              {m.a.isHelp ? (
                <div className="chips">{m.a.lines.map((l) => <button key={l} type="button" className="chip" onClick={() => ask(l)}>{l}</button>)}</div>
              ) : (
                m.a.lines?.length > 0 && <ul>{m.a.lines.map((l) => <li key={l}><Linked text={l} onRef={onRef} /></li>)}</ul>
              )}
              {m.a.go && <button type="button" className="link" onClick={() => onGo(m.a.go)}>Show me</button>}
            </div>
          </div>
        ))}
        <div ref={end} />
      </div>
      <div className="ask">
        <div className="chips">
          {SUGGESTED.map((q) => <button key={q} type="button" className="chip" onClick={() => ask(q)}>{q}</button>)}
        </div>
        <form onSubmit={(e) => { e.preventDefault(); ask(text) }}>
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder='Ask, or name one: "INC-04", "Soroka"' aria-label="Question for the assistant" />
          <button type="submit" className="btn btn-primary" disabled={!text.trim()}>Ask</button>
        </form>
      </div>
    </>
  )
}
