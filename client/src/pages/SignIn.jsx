import { CircleAlert, Eye, EyeOff, IdCard, Info, Lock } from 'lucide-react';
import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { homeFor, useAuth } from '../auth/AuthContext.jsx';
import { Brand } from '../components/Brand.jsx';
import { ModeButton, QuickThemes } from '../components/ThemeControls.jsx';

export function SignIn() {
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [regId, setRegId] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [waiting, setWaiting] = useState(0);

  const submit = async (event) => {
    event.preventDefault();
    if (!regId.trim() || !password) {
      setError('Enter your ID and password');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const user = await signIn(regId.trim(), password, (seconds) => setWaiting(seconds));
      const back = location.state?.from;
      navigate(user.mustChangePassword ? '/change-password' : back && back.startsWith(homeFor(user)) ? back : homeFor(user), { replace: true });
    } catch (err) {
      setError(err.message);
      setBusy(false);
    } finally {
      setWaiting(0);
    }
  };

  return (
    <div className="auth">
      <div className="auth-tools">
        <QuickThemes />
        <ModeButton />
      </div>
      <div className="auth-grid">
        <section className="auth-panel clay" aria-hidden="true">
          <div>
            <h1>Quizzes for your classes</h1>
            <p>Take tests, see your results and track your rank in your class</p>
          </div>
          <div className="qcard clay">
            <div className="meta">Data Structures · Question 7 of 20</div>
            <div className="q">Which structure gives constant average lookup time?</div>
            <div className="o"><b>A</b>Array</div>
            <div className="o sel"><b>B</b>Hash table</div>
            <div className="o"><b>C</b>Linked list</div>
            <div className="o"><b>D</b>Stack</div>
          </div>
        </section>

        <form className="auth-form glass" onSubmit={submit} noValidate>
          <Brand />
          <h2>Sign in</h2>
          <p className="lead">Use the ID your college gave you</p>

          <label className="field" htmlFor="regId">
            Registration or employee ID
            <span className="input-wrap neu-in">
              <IdCard aria-hidden="true" />
              <input id="regId" name="username" autoComplete="username" autoCapitalize="characters" spellCheck="false" maxLength={24}
                value={regId} onChange={(e) => setRegId(e.target.value.toUpperCase())} className="mono" placeholder="22CS045" />
            </span>
          </label>

          <label className="field" htmlFor="password">
            Password
            <span className="input-wrap neu-in">
              <Lock aria-hidden="true" />
              <input id="password" name="password" type={show ? 'text' : 'password'} autoComplete="current-password" maxLength={72}
                value={password} onChange={(e) => setPassword(e.target.value)} />
              <button type="button" className="icon-btn" onClick={() => setShow((v) => !v)} aria-label={show ? 'Hide password' : 'Show password'} aria-pressed={show}>
                {show ? <EyeOff /> : <Eye />}
              </button>
            </span>
          </label>

          {error && <p className="alert" role="alert"><CircleAlert aria-hidden="true" />{error}</p>}
          {waiting > 0 && <p className="alert info" role="status"><Info aria-hidden="true" />Many people are signing in. Trying again in {waiting} s.</p>}

          <button type="submit" className="btn btn-primary btn-block clay" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
          <p className="note">First time here? Use the password from your faculty, then choose your own.</p>
        </form>
      </div>
    </div>
  );
}
