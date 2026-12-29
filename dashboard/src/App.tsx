import { useEffect, useState } from 'react'
import { parseTrack } from './data/csv'
import { connect, devices, disconnect, persist, runEvaluation, set, useStore } from './data/store'
import { DEFAULT_EVAL } from './engine/evaluate'
import Bench from './pages/Bench'
import Depot from './pages/Depot'
import Evaluation from './pages/Evaluation'
import Monitor from './pages/Monitor'
import Present from './pages/Present'
import Story from './pages/Story'
import { PROJECT } from './project'
import { Dialog, FileButton, Status } from './ui/bits'

const PAGES = { '': ['Story', Story], monitor: ['Monitor', Monitor], depot: ['Depot', Depot], bench: ['Bench', Bench], evaluation: ['Evaluation', Evaluation] } as const
type Page = keyof typeof PAGES
const route = () => location.hash.replace(/^#\/?/, '')

export function App() {
  const [path, setPath] = useState(route)
  const [panel, setPanel] = useState<'source' | 'help' | null>(null)
  const { theme, source, connection, device } = useStore((s) => s)

  useEffect(() => {
    const onHash = () => { setPath(route()); scrollTo(0, 0) }
    const onSource = () => setPanel('source')
    addEventListener('hashchange', onHash)
    addEventListener('runout:source', onSource)
    if (route() !== 'present/notes') runEvaluation(DEFAULT_EVAL)
    return () => { removeEventListener('hashchange', onHash); removeEventListener('runout:source', onSource) }
  }, [])
  useEffect(() => { document.documentElement.dataset.theme = theme }, [theme])
  const page: Page = path in PAGES ? (path as Page) : ''
  const presenting = path.startsWith('present')
  useEffect(() => { document.title = presenting ? 'Runout, presentation' : page ? `${PAGES[page][0]}, Runout` : 'Runout' }, [page, presenting])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (presenting || e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).matches('input, select, textarea')) return
      const n = Number(e.key)
      if (e.key === '?') setPanel('help')
      else if (n >= 1 && n <= 5) location.hash = `#/${Object.keys(PAGES)[n - 1]}`
      else if (e.key === 'p') location.hash = '#/present'
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [presenting])

  if (presenting) return <Present notesOnly={path === 'present/notes'} />
  const View = PAGES[page][1]
  const label = source === 'sim' ? 'Simulated data' : source === 'replay' ? 'Recording' : connection === 'connected' ? (devices.get(device)?.last?.sim ? 'Live, simulated rig' : 'Live rig') : 'Live, not connected'
  return (
    <>
      <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus() }}>Skip to content</a>
      <header className="top">
        <a className="brand" href="#/"><svg viewBox="0 0 40 40" aria-hidden="true"><circle className="b1" cx="20" cy="20" r="19" /><circle className="b2" cx="20" cy="20" r="13" /><circle className="b3" cx="20" cy="20" r="7" /><circle className="b4" cx="20" cy="20" r="2" /></svg>{PROJECT.name}</a>
        <nav aria-label="Main">{(Object.keys(PAGES) as Page[]).map((k) => <a key={k} href={`#/${k}`} aria-current={k === page ? 'page' : undefined}>{PAGES[k][0]}</a>)}<a href="#/present">Present</a></nav>
        <div className="tools">
          <button className="source" onClick={() => setPanel('source')}><Status tone={source === 'live' ? (connection === 'connected' ? 'good' : 'bad') : 'none'}>{label}</Status></button>
          <button className="quiet" onClick={() => persist('theme', theme === 'dark' ? 'light' : 'dark')}>{theme === 'dark' ? 'Light' : 'Dark'}</button>
          <button className="quiet" aria-label="Help" onClick={() => setPanel('help')}>?</button>
        </div>
      </header>
      <main id="main" tabIndex={-1}><View /></main>
      <footer className="band foot"><p><b>{PROJECT.name}</b>. {PROJECT.author}, final year project.</p><p>Nothing impressive... yet.</p><p><a href={PROJECT.repo}>Source</a></p></footer>
      <SourceDialog open={panel === 'source'} onClose={() => setPanel(null)} />
      <Dialog title="Finding your way" open={panel === 'help'} onClose={() => setPanel(null)}>
        <dl className="keys"><div><dt>1 to 5</dt><dd>Story, Monitor, Depot, Bench, Evaluation</dd></div><div><dt>P</dt><dd>Start the presentation</dd></div><div><dt>Left and right</dt><dd>Change slide, or read along a chart you’ve tabbed to</dd></div><div><dt>N, F, Esc</dt><dd>While presenting: notes, full screen, leave</dd></div><div><dt>?</dt><dd>This list</dd></div></dl>
        <h3>Words used here</h3>
        <dl className="keys"><div><dt>P10, P50, P90</dt><dd>One in ten futures end before P10, half before P50, nine in ten before P90.</dd></div><div><dt>TW</dt><dd>Tare weight: the empty cylinder, stamped on its collar.</dd></div><div><dt>Lead time</dt><dd>How long a delivery takes once ordered.</dd></div></dl>
      </Dialog>
    </>
  )
}

function SourceDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { source, brokerUrl, connection, connectionError, replay } = useStore((s) => s)
  const [url, setUrl] = useState(brokerUrl)
  const [error, setError] = useState('')
  const hosted = location.protocol === 'https:'
  return (
    <Dialog title="Where the data comes from" open={open} onClose={onClose}>
      <div className="sourceopt"><h3>Simulation</h3><p>Twelve invented kitchens with a clock you can speed up. Works anywhere, no hardware.</p><button className={source === 'sim' ? '' : 'primary'} disabled={source === 'sim'} onClick={() => { disconnect(); set({ source: 'sim' }); onClose() }}>{source === 'sim' ? 'In use' : 'Use the simulation'}</button></div>
      <div className="sourceopt"><h3>Live rig</h3><p>Reads the real scale through your MQTT broker.{hosted && ' Run the dashboard on your own laptop for this. Browsers usually block a public page from reaching a local broker.'}</p>
        <div className="form"><label htmlFor="broker">Broker address<input id="broker" value={url} spellCheck={false} onChange={(e) => setUrl(e.target.value)} /></label></div>
        <div className="row"><button className="primary" disabled={!/^wss?:\/\/.+/.test(url) || connection === 'connecting'} onClick={() => { set({ source: 'live' }); void connect(url) }}>{connection === 'connected' ? 'Reconnect' : connection === 'connecting' ? 'Connecting' : 'Connect'}</button>{connection !== 'off' && <button onClick={disconnect}>Disconnect</button>}</div>
        <p role="status">{connection === 'connected' ? 'Connected. Readings appear on Monitor and Bench.' : connectionError || (connection === 'lost' || connection === 'connecting' ? 'Trying to reach the broker. Is it running, with WebSockets on port 9001?' : '')}</p></div>
      <div className="sourceopt"><h3>A recording</h3><p>Replay a CSV with a <code>ts</code> column and a <code>filteredKg</code> column.{replay && ` Loaded: ${replay.name}.`}</p>
        <FileButton id="replay" onText={(name, text) => { try { const track = parseTrack(text); disconnect(); set({ source: 'replay', replay: { name, track }, replayAt: track.t[track.t.length - 1] }); setError(''); onClose(); location.hash = '#/monitor' } catch (e) { setError((e as Error).message) } }}>Choose a CSV file</FileButton><p role="alert">{error}</p></div>
    </Dialog>
  )
}
