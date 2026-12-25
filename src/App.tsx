import { useEffect, useState, type CSSProperties } from 'react'
import { HashRouter, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { IconCalendar, IconDb, IconGear, IconHome, IconLadder, IconList, IconPlus, IconRobot, IconBox, IconFlask } from './components/Icons'
import { SyncBadge } from './components/SyncBadge'
import { ToastProvider } from './components/ui'
import { getSetting } from './lib/db'
import { startSync } from './lib/sync'
import { Guard } from './components/Guard'
import { PullRefresh } from './components/PullRefresh'
import { DbWatch } from './components/DbWatch'
import { Badge } from './components/Micro'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from './lib/db'
import './lib/install'
import Dashboard from './pages/Dashboard'
import LogDetail from './pages/LogDetail'
import LogForm from './pages/LogForm'
import LogList from './pages/LogList'
import MachineForm from './pages/MachineForm'
import Machines from './pages/Machines'
import Master from './pages/Master'
import PlanPage from './pages/Plan'
import Plc from './pages/Plc'
import Settings from './pages/Settings'
import Setup from './pages/Setup'
import Spares from './pages/Spares'
import Board from './pages/Board'
import Report from './pages/Report'
import Trials from './pages/Trials'
import TrialForm from './pages/TrialForm'
import TrialReport from './pages/TrialReport'
import SpareForm from './pages/SpareForm'

const NAV = [
  { to: '/', label: 'ภาพรวม', icon: <IconHome />, match: (p: string) => p === '/' },
  { to: '/logs/new', label: 'บันทึก', icon: <IconPlus />, match: (p: string) => p === '/logs/new' || p === '/trials/new', menu: true },
  { to: '/logs', label: 'รายการปัญหา', icon: <IconList />, match: (p: string) => (p.startsWith('/logs') && p !== '/logs/new') || p.startsWith('/board') },
  { to: '/plan', label: 'แผนผลิต / Gantt', icon: <IconCalendar />, match: (p: string) => p.startsWith('/plan') },
  { to: '/machines', label: 'เครื่องจักร', icon: <IconRobot />, match: (p: string) => p.startsWith('/machines') },
  { to: '/trials', label: 'การทดลอง / Trial', icon: <IconFlask />, match: (p: string) => p.startsWith('/trials') },
  { to: '/spares', label: 'อะไหล่ Robot', icon: <IconBox />, match: (p: string) => p.startsWith('/spares') },
  { to: '/plc', label: 'PLC Ladder', icon: <IconLadder />, match: (p: string) => p.startsWith('/plc') },
  { to: '/master', label: 'Master Data', icon: <IconDb />, match: (p: string) => p.startsWith('/master') },
  { to: '/settings', label: 'ตั้งค่า / Export', icon: <IconGear />, match: (p: string) => p.startsWith('/settings') || p.startsWith('/setup') },
]

const TABS = [
  { to: '/', label: 'ภาพรวม', icon: <IconHome />, match: (p: string) => p === '/' },
  { to: '/logs', label: 'รายการ', icon: <IconList />, match: (p: string) => (p.startsWith('/logs') && p !== '/logs/new') || p.startsWith('/board') },
  { to: '/logs/new', label: 'บันทึก', icon: <IconPlus />, match: (p: string) => p === '/logs/new' || p === '/trials/new', plus: true },
  { to: '/plan', label: 'แผนผลิต', icon: <IconCalendar />, match: (p: string) => p.startsWith('/plan') },
  { to: '/settings', label: 'อื่นๆ', icon: <IconGear />, match: (p: string) => p.startsWith('/settings') || p.startsWith('/master') || p.startsWith('/setup') || p.startsWith('/machines') || p.startsWith('/plc') || p.startsWith('/spares') || p.startsWith('/trials') },
]

// Rough order of screens, so a page slides in from the side it "comes from".
const depth = (p: string) => (p === '/' ? 0 : p.split('/').filter(Boolean).length)

function Shell() {
  const loc = useLocation()
  const path = loc.pathname
  const [dir, setDir] = useState<'fwd' | 'back'>('fwd')
  const [prev, setPrev] = useState(path)
  if (prev !== path) {
    setDir(depth(path) >= depth(prev) ? 'fwd' : 'back')
    setPrev(path)
  }
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior })
  }, [path])

  const counts = useLiveQuery(async () => {
    const open = await db.logs.where('status').notEqual('Closed').count()
    const low = (await db.spares.toArray()).filter((s) => s.qty <= s.minQty).length
    const trials = await db.trials.where('status').anyOf('Plan', 'Testing').count()
    return { open, low, trials }
  }, [])
  const badge = (to: string) =>
    to === '/logs' ? <Badge n={counts?.open ?? 0} /> : to === '/trials' ? <Badge n={counts?.trials ?? 0} /> : to === '/spares' ? <Badge n={counts?.low ?? 0} tone="warn" /> : to === '/settings' ? <Badge n={counts?.low ?? 0} tone="warn dot" /> : null
  const [newOpen, setNewOpen] = useState(false)
  useEffect(() => setNewOpen(false), [path])
  const sideIdx = NAV.findIndex((n) => n.match(path))
  const tabIdx = TABS.findIndex((n) => n.match(path))

  return (
    <>
      <div className="shell">
        <nav className="side glass" aria-label="เมนูหลัก">
          <div className="brand">
            <img src="./pwa-192.png" alt="" />
            <div>
              <b>Robot Problem Log</b>
              <small>Die Casting · AL3 / ZN4</small>
            </div>
          </div>
          <div className="nav" style={{ '--i': sideIdx } as CSSProperties}>
            {sideIdx >= 0 && <span className="nav-pill" aria-hidden="true" />}
            {NAV.map((n, i) => 'menu' in n ? (
              <button key={n.to} type="button" className={'navbtn' + (i === sideIdx ? ' active' : '')} aria-haspopup="menu" aria-expanded={newOpen} onClick={() => setNewOpen(true)}>
                {n.icon}
                {n.label}
              </button>
            ) : (
              <NavLink key={n.to} to={n.to} className={i === sideIdx ? 'active' : ''} aria-current={i === sideIdx ? 'page' : undefined}>
                {n.icon}
                {n.label}
                {n.to !== '/settings' && badge(n.to)}
              </NavLink>
            ))}
          </div>
          <div style={{ flex: 1 }} />
          <SyncBadge />
        </nav>
        <main className="main">
          {!path.startsWith('/plc') && !path.startsWith('/plan') && !path.startsWith('/board') && <PullRefresh />}
          <div className="mobile-sync"><SyncBadge compact /></div>
          <div key={path} className={'route route-' + dir}>
            <Guard resetKey={path}>
            <Routes location={loc}>
              <Route path="/" element={<Dashboard />} />
              <Route path="/logs" element={<LogList />} />
              <Route path="/logs/new" element={<LogForm />} />
              <Route path="/logs/:id" element={<LogDetail />} />
              <Route path="/logs/:id/edit" element={<LogForm />} />
              <Route path="/logs/:id/report" element={<Report />} />
              <Route path="/machines" element={<Machines />} />
              <Route path="/machines/new" element={<MachineForm />} />
              <Route path="/machines/:id" element={<MachineForm />} />
              <Route path="/master" element={<Master />} />
              <Route path="/plan" element={<PlanPage />} />
              <Route path="/plc" element={<Plc />} />
              <Route path="/board" element={<Board />} />
              <Route path="/trials" element={<Trials />} />
              <Route path="/trials/new" element={<TrialForm />} />
              <Route path="/trials/:id" element={<TrialForm />} />
              <Route path="/trials/:id/report" element={<TrialReport />} />
              <Route path="/spares" element={<Spares />} />
              <Route path="/spares/new" element={<SpareForm />} />
              <Route path="/spares/:id" element={<SpareForm />} />
              <Route path="/settings" element={<Settings />} />
              <Route path="/setup" element={<Setup />} />
              <Route path="*" element={<Dashboard />} />
            </Routes>
            </Guard>
          </div>
        </main>
      </div>
      <nav className="tabbar glass" aria-label="เมนูหลัก" style={{ '--i': tabIdx } as CSSProperties}>
        {tabIdx >= 0 && !TABS[tabIdx].plus && <span className="tab-pill" aria-hidden="true" />}
        {TABS.map((t, i) => t.plus ? (
          <button key={t.to} type="button" className={'plus' + (newOpen ? ' open' : '')} aria-haspopup="menu" aria-expanded={newOpen} onClick={() => setNewOpen((o) => !o)}>
            {t.icon}
            {t.label}
          </button>
        ) : (
          <NavLink key={t.to} to={t.to} className={(t.plus ? 'plus ' : '') + (i === tabIdx ? 'active' : '')} aria-current={i === tabIdx ? 'page' : undefined}>
            {t.icon}
            {t.label}
            {badge(t.to)}
          </NavLink>
        ))}
      </nav>
      {newOpen && <NewMenu onClose={() => setNewOpen(false)} />}
    </>
  )
}

/** The + button: choose what to record. */
function NewMenu({ onClose }: { onClose: () => void }) {
  const nav = useNavigate()
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onClose])
  const go = (to: string) => {
    onClose()
    nav(to)
  }
  return (
    <div className="newmenu-back" onClick={onClose}>
      <div className="newmenu" role="menu" aria-label="บันทึกอะไร" onClick={(e) => e.stopPropagation()}>
        <button type="button" role="menuitem" className="nm-item glass" style={{ ['--d' as string]: '0ms' }} onClick={() => go('/logs/new')}>
          <span className="nm-ic prob"><IconPlus /></span>
          <span><b>บันทึกปัญหา</b><small>เครื่องเสีย, Alarm, งานเสีย</small></span>
        </button>
        <button type="button" role="menuitem" className="nm-item glass" style={{ ['--d' as string]: '60ms' }} onClick={() => go('/trials/new')}>
          <span className="nm-ic trial"><IconFlask /></span>
          <span><b>เปิดการทดลอง</b><small>ทดสอบ / Trial แยกจากปัญหา</small></span>
        </button>
      </div>
    </div>
  )
}

export default function App() {
  const [lite, setLite] = useState(false)
  useEffect(() => {
    getSetting('lite', false).then(setLite)
    startSync()
    const h = (e: Event) => setLite((e as CustomEvent<boolean>).detail)
    window.addEventListener('lite-mode', h)
    return () => window.removeEventListener('lite-mode', h)
  }, [])
  return (
    <HashRouter>
      <ToastProvider>
        <div className={lite ? 'lite' : ''}>
          <div className="bg" aria-hidden="true"><i /><i /><i /></div>
          <Guard resetKey="shell"><Shell /></Guard>
          <DbWatch />
        </div>
      </ToastProvider>
    </HashRouter>
  )
}
