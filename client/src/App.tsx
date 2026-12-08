import { ReactNode } from 'react';
import { Link, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { getUser, setUser } from './api';
import { Role } from './types';
import Customer from './pages/Customer';
import Login from './pages/Login';
import Kitchen from './pages/Kitchen';
import Admin from './pages/Admin';
import Orders from './pages/Orders';

const homeFor = (r: Role) => (r === 'admin' ? '/admin' : '/kitchen');

function Protected({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const user = getUser();
  const nav = useNavigate();
  if (!user) return <Navigate to="/login" replace />;
  if (!roles.includes(user.role)) return <Navigate to={homeFor(user.role)} replace />;
  const links: { to: string; label: string; roles: Role[] }[] = [
    { to: '/kitchen', label: 'Live orders', roles: ['admin', 'kitchen', 'waiter'] },
    { to: '/orders', label: 'Bills & history', roles: ['admin', 'waiter'] },
    { to: '/admin', label: 'Menu & tables', roles: ['admin'] },
  ];
  return (
    <>
      <header className="topbar no-print">
        <strong>Table Order</strong>
        <nav>
          {links.filter((l) => l.roles.includes(user.role)).map((l) => (
            <Link key={l.to} to={l.to}>{l.label}</Link>
          ))}
        </nav>
        <span className="who">{user.username} ({user.role})</span>
        <button className="btn small" onClick={() => { setUser(null); nav('/login'); }}>Log out</button>
      </header>
      {children}
    </>
  );
}

export default function App() {
  const user = getUser();
  return (
    <Routes>
      <Route path="/t/:token" element={<Customer />} />
      <Route path="/login" element={<Login />} />
      <Route path="/kitchen" element={<Protected roles={['admin', 'kitchen', 'waiter']}><Kitchen /></Protected>} />
      <Route path="/orders" element={<Protected roles={['admin', 'waiter']}><Orders /></Protected>} />
      <Route path="/admin" element={<Protected roles={['admin']}><Admin /></Protected>} />
      <Route path="*" element={<Navigate to={user ? homeFor(user.role) : '/login'} replace />} />
    </Routes>
  );
}
