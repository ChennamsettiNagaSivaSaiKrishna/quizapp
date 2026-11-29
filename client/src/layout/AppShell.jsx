import { LogOut, PanelLeft } from 'lucide-react';
import { useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import { UserAvatar } from '../avatar/Avatar.jsx';
import { Brand } from '../components/Brand.jsx';
import { ModeButton, ThemeMenu } from '../components/ThemeControls.jsx';
import { NAV } from './nav.js';
import { useLiveQuiz } from './useLiveQuiz.js';

const COLLAPSE_KEY = 'quiz-sidebar-collapsed';

export function AppShell() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const nav = NAV[user.role];
  const live = useLiveQuiz(user.role === 'student', location.pathname);
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(COLLAPSE_KEY) === '1';
    } catch {
      return false;
    }
  });

  const toggle = () => {
    setCollapsed((now) => {
      try {
        localStorage.setItem(COLLAPSE_KEY, now ? '0' : '1');
      } catch {
        // ignore
      }
      return !now;
    });
  };

  const leave = async () => {
    await signOut();
    navigate('/sign-in', { replace: true });
  };

  return (
    <div className={`shell${collapsed ? ' collapsed' : ''}`}>
      <aside className="sidebar" aria-label="Main">
        <div className="sidebar-head">
          <Brand />
          <button type="button" className="icon-btn collapse-btn" onClick={toggle} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} aria-expanded={!collapsed}>
            <PanelLeft />
          </button>
        </div>
        <nav className="nav">
          {nav.sidebar.map(({ to, label, icon: Icon, end, live: showsLive }) => (
            <NavLink key={to} to={to} end={end} className={({ isActive }) => `nav-item${isActive ? ' active clay' : ''}`} title={label}>
              <Icon aria-hidden="true" />
              <span className="label">{label}</span>
              {showsLive && live && <span className="count">Live</span>}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-foot neu">
          <UserAvatar user={user} />
          <div className="who"><strong>{user.name}</strong><span>{user.regId}</span></div>
          <button type="button" className="icon-btn" onClick={leave} aria-label="Sign out" title="Sign out"><LogOut /></button>
        </div>
      </aside>

      <div className="main">
        <header className="topbar glass">
          <span className="role">{user.role === 'faculty' ? 'Faculty' : 'Student'}</span>
          <span className="phone-brand"><Brand /></span>
          <div className="topbar-tools">
            <ThemeMenu />
            <ModeButton />
          </div>
        </header>
        <main className="content" id="main">
          <Outlet />
        </main>
      </div>

      <nav className="phone-nav glass" aria-label="Main">
        {nav.phone.map(({ to, label, icon: Icon, end, also = [] }) => {
          const extra = also.some((path) => location.pathname.startsWith(path));
          return (
            <NavLink key={to} to={to} end={end} className={({ isActive }) => `phone-tab${isActive || extra ? ' active' : ''}`}>
              {({ isActive }) => (
                <>
                  <span className={`ic${isActive || extra ? ' clay' : ''}`}><Icon aria-hidden="true" /></span>
                  {label}
                </>
              )}
            </NavLink>
          );
        })}
      </nav>
    </div>
  );
}
