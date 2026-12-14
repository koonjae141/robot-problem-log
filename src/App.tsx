import { useEffect, useState } from 'react'
import { HashRouter, NavLink, Route, Routes } from 'react-router-dom'
import { IconDb, IconGear, IconHome, IconList, IconPlus, IconRobot } from './components/Icons'
import { ToastProvider } from './components/ui'
import { getSetting } from './lib/db'
import Dashboard from './pages/Dashboard'
import LogDetail from './pages/LogDetail'
import LogForm from './pages/LogForm'
import LogList from './pages/LogList'
import MachineForm from './pages/MachineForm'
import Machines from './pages/Machines'
import Master from './pages/Master'
import Settings from './pages/Settings'

const NAV = [
  { to: '/', label: 'ภาพรวม', icon: <IconHome />, end: true },
  { to: '/logs/new', label: 'บันทึกปัญหา', icon: <IconPlus /> },
  { to: '/logs', label: 'รายการปัญหา', icon: <IconList />, end: true },
  { to: '/machines', label: 'เครื่องจักร', icon: <IconRobot /> },
  { to: '/master', label: 'Master Data', icon: <IconDb /> },
  { to: '/settings', label: 'ตั้งค่า / Export', icon: <IconGear /> },
]

export default function App() {
  const [lite, setLite] = useState(false)
  useEffect(() => {
    getSetting('lite', false).then(setLite)
    const h = (e: Event) => setLite((e as CustomEvent<boolean>).detail)
    window.addEventListener('lite-mode', h)
    return () => window.removeEventListener('lite-mode', h)
  }, [])
  return (
    <HashRouter>
      <ToastProvider>
        <div className={lite ? 'lite' : ''}>
          <div className="bg" aria-hidden="true"><i /><i /><i /></div>
          <div className="shell">
            <nav className="side glass" aria-label="เมนูหลัก">
              <div className="brand">
                <img src="./pwa-192.png" alt="" />
                <div>
                  <b>Robot Problem Log</b>
                  <small>Die Casting · AL3 / ZN4</small>
                </div>
              </div>
              <div className="nav" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                {NAV.map((n) => (
                  <NavLink key={n.to} to={n.to} end={n.end}>
                    {n.icon}
                    {n.label}
                  </NavLink>
                ))}
              </div>
            </nav>
            <main className="main">
              <Routes>
                <Route path="/" element={<Dashboard />} />
                <Route path="/logs" element={<LogList />} />
                <Route path="/logs/new" element={<LogForm />} />
                <Route path="/logs/:id" element={<LogDetail />} />
                <Route path="/logs/:id/edit" element={<LogForm />} />
                <Route path="/machines" element={<Machines />} />
                <Route path="/machines/new" element={<MachineForm />} />
                <Route path="/machines/:id" element={<MachineForm />} />
                <Route path="/master" element={<Master />} />
                <Route path="/settings" element={<Settings />} />
                <Route path="*" element={<Dashboard />} />
              </Routes>
            </main>
          </div>
          <nav className="tabbar glass" aria-label="เมนูหลัก">
            <NavLink to="/" end><IconHome />ภาพรวม</NavLink>
            <NavLink to="/logs" end><IconList />รายการ</NavLink>
            <NavLink to="/logs/new" className={({ isActive }) => 'plus' + (isActive ? ' active' : '')}><IconPlus />บันทึก</NavLink>
            <NavLink to="/machines"><IconRobot />เครื่อง</NavLink>
            <NavLink to="/settings"><IconGear />อื่นๆ</NavLink>
          </nav>
        </div>
      </ToastProvider>
    </HashRouter>
  )
}
