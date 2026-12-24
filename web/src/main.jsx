import { lazy, Suspense, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import '@fontsource-variable/gabarito';
import '@fontsource-variable/atkinson-hyperlegible-next';
import './styles.css';
import { getSession, setSession } from './api.js';
import Home from './pages/Home.jsx';
import Tutors from './pages/Tutors.jsx';
import Tutor from './pages/Tutor.jsx';
import Account from './pages/Account.jsx';
import Sessions from './pages/Sessions.jsx';
import Users from './pages/Users.jsx';
import Teach from './pages/Teach.jsx';
const Analytics = lazy(() => import('./pages/Analytics.jsx'));

const HOME_FOR = { student: '/sessions', tutor: '/teach', analyst: '/analytics', admin: '/users' };

function App() {
  const [session, update] = useState(getSession);
  const { pathname } = useLocation();
  useEffect(() => {
    const read = () => update(getSession());
    window.addEventListener('session', read);
    window.addEventListener('storage', read);
    return () => { window.removeEventListener('session', read); window.removeEventListener('storage', read); };
  }, []);
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);

  const role = session?.user.role;
  const only = (needed, page) => (needed.split(' ').includes(role) ? page : <Navigate to="/login" replace state={{ from: pathname }} />);

  return (
    <>
      <a className="skip" href="#main">Skip to content</a>
      <header className="top">
        <Link to="/" className="brand"><img src="/logo.svg" alt="" width="34" height="34" />Tutor Scheduler Pro</Link>
        <nav aria-label="Main">
          <NavLink to="/tutors">Find a tutor</NavLink>
          {role === 'student' && <NavLink to="/sessions">My sessions</NavLink>}
          {role === 'tutor' && <NavLink to="/teach">Teaching</NavLink>}
          {role === 'admin' && <NavLink to="/users">Users</NavLink>}
          {(role === 'admin' || role === 'analyst') && <NavLink to="/analytics">Analytics</NavLink>}
          {session
            ? <button className="link" onClick={() => setSession(null)}>Sign out</button>
            : <><NavLink to="/login">Sign in</NavLink><Link className="button small" to="/signup">Create account</Link></>}
        </nav>
      </header>
      <main id="main">
        <Suspense fallback={<p className="wrap page">Loading...</p>}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/tutors" element={<Tutors />} />
            <Route path="/tutors/:id" element={<Tutor role={role} />} />
            <Route path="/login" element={<Account mode="login" homeFor={HOME_FOR} />} />
            <Route path="/signup" element={<Account mode="signup" homeFor={HOME_FOR} />} />
            <Route path="/sessions" element={only('student', <Sessions />)} />
            <Route path="/teach" element={only('tutor', <Teach />)} />
            <Route path="/analytics" element={only('analyst admin', <Analytics />)} />
            <Route path="/users" element={only('admin', <Users />)} />
            <Route path="*" element={<div className="wrap page"><h1>Page not found</h1><p><Link to="/">Go to the home page</Link></p></div>} />
          </Routes>
        </Suspense>
      </main>
      <footer>
        <div className="wrap">
          <p>Tutor Scheduler Pro is a portfolio project. The tutors, students and reviews are invented, and no payment is ever taken.</p>
          <p>All times are New York time.</p>
        </div>
      </footer>
    </>
  );
}

createRoot(document.getElementById('root')).render(<BrowserRouter><App /></BrowserRouter>);
