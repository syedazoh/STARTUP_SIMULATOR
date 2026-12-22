import './public-layout.css'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { useAppearance } from '../appearance/Appearance'
import Atmosphere from '../landing/Atmosphere'

const loadThree = () => import('three')

export default function PublicLayout() {
  const { preferences, theme } = useAppearance()
  const { pathname } = useLocation()
  const showAmbient = pathname !== '/'
  return <div className="public-app">
    {showAmbient && <div className="workspace-effects"><Atmosphere loadThree={loadThree} enabled={preferences.motion} theme={theme} /></div>}
    <header className="public-header">
      <NavLink to="/" className="public-brand"><span className="public-brand-mark">✦</span><span>Startup Simulator<small>Autonomous executive workspace</small></span></NavLink>
      <nav aria-label="Public navigation">
        <a href="/#executives">The team</a><a href="/#process">How it works</a><NavLink to="/getting-started">Guide</NavLink>
        <NavLink to="/login" className="public-signin">Sign in</NavLink>
        <NavLink to="/register" className="public-register">Start simulation ↗</NavLink>
      </nav>
    </header>
    <Outlet />
  </div>
}
