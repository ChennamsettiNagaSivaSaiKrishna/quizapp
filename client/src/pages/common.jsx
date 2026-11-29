import { ChevronRight, CircleCheck, LogOut } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import { PageHeader } from '../components/Page.jsx';
import { NAV } from '../layout/nav.js';

export function Notice() {
  const { state } = useLocation();
  if (!state?.notice) return null;
  return <p className="alert info" role="status"><CircleCheck aria-hidden="true" />{state.notice}</p>;
}

/** On a phone: the menu items that do not fit the bottom bar. */
export function More() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const nav = NAV[user.role];
  const rest = nav.sidebar.filter((item) => !nav.phone.some((tab) => tab.to === item.to));
  return (
    <>
      <PageHeader eyebrow={user.role === 'faculty' ? 'Faculty' : 'Student'} title="More" />
      <nav className="more-list neu" aria-label="More">
        {rest.map(({ to, label, icon: Icon }) => (
          <Link key={to} to={to} className="more-link"><Icon aria-hidden="true" />{label}<ChevronRight className="chev" aria-hidden="true" /></Link>
        ))}
        <button type="button" className="more-link" onClick={() => signOut().then(() => navigate('/sign-in', { replace: true }))}><LogOut aria-hidden="true" />Sign out</button>
      </nav>
    </>
  );
}
