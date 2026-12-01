import { useEffect, useMemo, useRef, useState } from 'react'
import { brief, answer, SUGGESTED } from '../engine/advisor.js'
import { hm } from '../engine/time.js'
import { Linked } from './bits.jsx'

export default function Assistant({ snap, tab, setTab, onRef, onGo }) {
  const [log, setLog] = useState([]) // kept here so the conversation survives switching tabs
  const b = useMemo(() => brief(snap), [snap])

  return (
    <section className="col assistant" aria-label="AI Crisis Commander Assistant">
      <div className="col-head">
        <h2><span className="pulse" aria-hidden="true" /> AI Crisis Commander Assistant</h2>
        <span className="muted small">Advises. You decide.</span>
      </div>
      <div className="tabs" role="tablist">
        <Tab id="brief" tab={tab} setTab={setTab}>Brief</Tab>
        <Tab id="ask" tab={tab} setTab={setTab}>Ask</Tab>
      </div>

      {tab === 'brief' && (
        <div className="col-body">
          <p className="brief-head"><span className="mono">{hm(snap.at)}</span> {b.headline}</p>
          {b.items.map((item) => (
            <div key={item.key} className={`brief brief-${item.tone}`}>
              <button type="button" className="brief-title" onClick={() => onGo(item.go)}>{item.title}</button>
              <ul>{item.lines.map((l) => <li key={l}><Linked text={l} onRef={onRef} /></li>)}</ul>
            </div>
          ))}
        </div>
      )}
      {tab === 'ask' && <Ask snap={snap} onRef={onRef} onGo={onGo} log={log} setLog={setLog} />}
    </section>
  )
}

function Tab({ id, tab, setTab, children }) {
  return (
    <button type="button" role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>{children}</button>
  )
}

function Ask({ snap, onRef, onGo, log, setLog }) {
  const [text, setText] = useState('')
  const end = useRef(null)
  const ask = (q) => {
    const a = answer(snap, q)
    if (!a) return
    setLog((l) => [...l, { q, a, at: snap.at }])
    setText('')
  }
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' })
  }, [log.length])

  return (
    <>
      <div className="col-body chat">
        {log.length === 0 && <p className="empty">Ask in plain words. Answers come from the cascade forecast, the risk scores and the dispatch state as they stand at {hm(snap.at)}.</p>}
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
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder='Ask, or name one: "R-04", "reservoir"' aria-label="Question for the assistant" />
          <button type="submit" className="btn btn-primary" disabled={!text.trim()}>Ask</button>
        </form>
      </div>
    </>
  )
}
