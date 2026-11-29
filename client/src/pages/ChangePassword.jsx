import { ArrowLeft, Check, Circle, CircleAlert, Eye, EyeOff, Lock } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { homeFor, useAuth } from '../auth/AuthContext.jsx';
import { Brand } from '../components/Brand.jsx';
import { ModeButton, QuickThemes } from '../components/ThemeControls.jsx';

function PasswordField({ id, label, value, onChange, autoComplete, show, onShow }) {
  return (
    <label className="field" htmlFor={id}>
      {label}
      <span className="input-wrap neu-in">
        <Lock aria-hidden="true" />
        <input id={id} type={show ? 'text' : 'password'} autoComplete={autoComplete} maxLength={72} value={value} onChange={(e) => onChange(e.target.value)} />
        {onShow && (
          <button type="button" className="icon-btn" onClick={onShow} aria-label={show ? 'Hide passwords' : 'Show passwords'} aria-pressed={show}>
            {show ? <EyeOff /> : <Eye />}
          </button>
        )}
      </span>
    </label>
  );
}

export function ChangePassword() {
  const { user, changePassword, signOut } = useAuth();
  const navigate = useNavigate();
  const forced = user.mustChangePassword;
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [repeat, setRepeat] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const rules = [
    { ok: next.length >= 8 && next.length <= 72, text: '8 to 72 characters' },
    { ok: /[A-Za-z]/.test(next) && /[0-9]/.test(next), text: 'At least one letter and one number' },
    { ok: next.length > 0 && next === repeat, text: 'Both new passwords match' },
  ];

  const submit = async (event) => {
    event.preventDefault();
    if (!current) return setError('Enter your current password');
    if (!rules.every((rule) => rule.ok)) return setError('The new password does not meet the rules below yet');
    setBusy(true);
    setError('');
    try {
      const updated = await changePassword(current, next);
      navigate(homeFor(updated), { replace: true, state: { notice: 'Password changed. Other devices have been signed out.' } });
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <div className="auth">
      <div className="auth-tools">
        <QuickThemes />
        <ModeButton />
      </div>
      <div className="auth-single">
        <form className="auth-form glass" onSubmit={submit} noValidate>
          <Brand />
          <h2>{forced ? 'Choose your password' : 'Change password'}</h2>
          <p className="lead">{forced ? 'Your account uses a starting password. Set one only you know before you continue.' : 'Other devices will be signed out.'}</p>

          <PasswordField id="current" label={forced ? 'Starting password' : 'Current password'} value={current} onChange={setCurrent} autoComplete="current-password" show={show} />
          <PasswordField id="next" label="New password" value={next} onChange={setNext} autoComplete="new-password" show={show} onShow={() => setShow((v) => !v)} />
          <PasswordField id="repeat" label="Repeat new password" value={repeat} onChange={setRepeat} autoComplete="new-password" show={show} />

          <ul className="rules" aria-label="Password rules">
            {rules.map((rule) => (
              <li key={rule.text} className={rule.ok ? 'ok' : ''}>{rule.ok ? <Check aria-hidden="true" /> : <Circle aria-hidden="true" />}{rule.text}</li>
            ))}
          </ul>

          {error && <p className="alert" role="alert"><CircleAlert aria-hidden="true" />{error}</p>}
          <button type="submit" className="btn btn-primary btn-block clay" disabled={busy}>{busy ? 'Saving…' : 'Save password'}</button>
          {forced ? (
            <button type="button" className="btn btn-soft" onClick={() => signOut().then(() => navigate('/sign-in', { replace: true }))}>Sign out</button>
          ) : (
            <Link className="btn btn-soft" to={`${homeFor(user)}/profile`}><ArrowLeft aria-hidden="true" />Back to my profile</Link>
          )}
        </form>
      </div>
    </div>
  );
}
