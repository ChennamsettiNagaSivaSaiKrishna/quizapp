import { KeyRound, LogOut, Mail, Phone } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api/client.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { AvatarArt, isAvatar, UserAvatar } from '../avatar/Avatar.jsx';
import { AVATAR_COLORS, AVATAR_STYLES, withStyle } from '../avatar/parts.js';
import { PageHeader } from '../components/Page.jsx';
import { DarkSwitch, ThemeCards } from '../components/ThemeControls.jsx';
import { ErrorNote, Field, useToast } from '../components/ui.jsx';
import { Notice } from './common.jsx';

/** A few ready-made choices for one style: vary the first part and the colour. */
function samples(style) {
  const colors = Object.keys(AVATAR_COLORS);
  const parts = Object.entries(AVATAR_STYLES[style].parts);
  const count = Math.max(6, ...parts.map(([, choices]) => choices.length));
  return Array.from({ length: count }, (_, i) => ({
    style,
    color: colors[i % colors.length],
    ...Object.fromEntries(parts.map(([part, choices], p) => [part, choices[(i + (p ? Math.floor(i / 2) : 0)) % choices.length]])),
  }));
}

const same = (a, b) => JSON.stringify(a, Object.keys(a ?? {}).sort()) === JSON.stringify(b, Object.keys(b ?? {}).sort());
const title = (word) => word[0].toUpperCase() + word.slice(1);

function AvatarBuilder({ value, onChange, saving }) {
  const [style, setStyle] = useState(isAvatar(value) ? value.style : 'buddy');
  const current = value?.style === style ? value : null;
  const base = current ?? withStyle(style, value);

  return (
    <section className="panel neu" aria-labelledby="avatar-h">
      <h2 id="avatar-h">Avatar</h2>
      <p className="sub">Pick a style, then a face. You can change any part. {saving ? 'Saving…' : 'Saved as you choose.'}</p>
      <div className="tabs neu-in wrap" role="tablist" aria-label="Avatar style">
        {Object.entries(AVATAR_STYLES).map(([id, { label }]) => (
          <button key={id} type="button" role="tab" aria-selected={style === id} onClick={() => setStyle(id)}>{label}</button>
        ))}
      </div>
      <div className="presets">
        {samples(style).map((sample, i) => (
          <button key={JSON.stringify(sample)} type="button" aria-label={`${AVATAR_STYLES[style].label} ${i + 1}`} aria-pressed={same(sample, current)} onClick={() => onChange(sample)}>
            <AvatarArt avatar={sample} />
          </button>
        ))}
      </div>
      <div className="parts">
        <div className="part">
          <span>Color</span>
          <span className="opts">
            {Object.entries(AVATAR_COLORS).map(([name, hex]) => (
              <button key={name} type="button" className="swatch" aria-label={name} aria-pressed={current?.color === name} style={{ background: hex }} onClick={() => onChange({ ...base, color: name })} />
            ))}
          </span>
        </div>
        {Object.entries(AVATAR_STYLES[style].parts).map(([part, choices]) => (
          <div className="part" key={part}>
            <span>{title(part === 'kind' ? 'type' : part)}</span>
            <span className="opts">
              {choices.map((choice) => (
                <button key={choice} type="button" aria-pressed={current?.[part] === choice} onClick={() => onChange({ ...base, [part]: choice })}>{title(choice)}</button>
              ))}
            </span>
          </div>
        ))}
      </div>
      <div className="row-actions">
        <button type="button" className="btn btn-soft" onClick={() => onChange(null)} disabled={!value}>Use my initials instead</button>
      </div>
    </section>
  );
}

export function Profile() {
  const { user, signOut, updateUser } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [form, setForm] = useState(null);
  const [details, setDetails] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [savingAvatar, setSavingAvatar] = useState(false);
  const student = user.role === 'student';

  useEffect(() => {
    api('/profile').then((data) => {
      setDetails(data);
      setForm({ email: data.email ?? '', phone: data.phone ?? '', anonymous: data.anonymous });
    }).catch((err) => setError(err.message));
  }, []);

  const save = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const data = await api('/profile', { method: 'PATCH', body: student ? form : { email: form.email, phone: form.phone } });
      setDetails(data);
      setForm({ email: data.email ?? '', phone: data.phone ?? '', anonymous: data.anonymous });
      toast('Saved your details');
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  };

  const chooseAvatar = async (avatar) => {
    const before = user.avatar;
    updateUser({ avatar });
    setSavingAvatar(true);
    try {
      await api('/profile', { method: 'PATCH', body: { avatar } });
    } catch (err) {
      updateUser({ avatar: before });
      setError(err.message);
    }
    setSavingAvatar(false);
  };

  const dirty = form && details && (form.email !== (details.email ?? '') || form.phone !== (details.phone ?? '') || form.anonymous !== details.anonymous);

  return (
    <>
      <PageHeader eyebrow={student ? 'Student' : 'Faculty'} title="My profile" />
      <Notice />
      <ErrorNote>{error}</ErrorNote>
      <div className="grid-2">
        <section className="panel neu" aria-labelledby="details-h">
          <h2 id="details-h" className="sr-only">My details</h2>
          <div className="account">
            <UserAvatar user={user} className="big" />
            <div>
              <strong>{user.name}</strong>
              <span className="mono muted">{user.regId}</span>
              {details?.year && <div className="eyebrow">Year {details.year}{details.section ? ` · Section ${details.section}` : ''}</div>}
            </div>
          </div>
          {form && (
            <form className="form" onSubmit={save} noValidate>
              <Field label="Email" icon={Mail}><input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} maxLength={190} autoComplete="email" /></Field>
              <Field label="Phone" icon={Phone}><input type="tel" className="mono" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} maxLength={24} autoComplete="tel" /></Field>
              {student && (
                <div className="setting neu-in">
                  <span><strong>Hide my name on leaderboards</strong><span className="eyebrow">Others see “Anonymous”. Faculty still see you.</span></span>
                  <button type="button" className="switch neu-in" role="switch" aria-checked={form.anonymous} aria-label="Hide my name on leaderboards" onClick={() => setForm({ ...form, anonymous: !form.anonymous })}>
                    <span className="knob clay" />
                  </button>
                </div>
              )}
              <div className="row-actions">
                <button type="submit" className="btn btn-primary clay" disabled={busy || !dirty}>{busy ? 'Saving…' : 'Save changes'}</button>
              </div>
            </form>
          )}
          <div className="row-actions">
            <Link className="btn btn-soft" to="/change-password"><KeyRound aria-hidden="true" />Change password</Link>
            <button type="button" className="btn btn-soft" onClick={() => signOut().then(() => navigate('/sign-in', { replace: true }))}><LogOut aria-hidden="true" />Sign out</button>
          </div>
        </section>
        <AvatarBuilder value={user.avatar} onChange={chooseAvatar} saving={savingAvatar} />
      </div>
      <section className="panel neu" aria-labelledby="look-h">
        <h2 id="look-h">Appearance</h2>
        <p className="sub">Saved on this device</p>
        <div className="setting neu-in">
          <span><strong>Dark mode</strong><span className="eyebrow">Easier on the eyes at night</span></span>
          <DarkSwitch />
        </div>
        <ThemeCards />
      </section>
    </>
  );
}
