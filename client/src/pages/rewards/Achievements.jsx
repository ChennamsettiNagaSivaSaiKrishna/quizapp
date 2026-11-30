// Level, streak, a year of activity and the badges, with the five shown beside the student's name.
import { useEffect, useRef, useState } from 'react';
import { api } from '../../api/client.js';
import { PageHeader } from '../../components/Page.jsx';
import { ErrorNote, plural } from '../../components/ui.jsx';
import { Medal, TIERS } from './badges.jsx';
import { Stats } from './Stats.jsx';
import { Unlock } from './Unlock.jsx';

const DAY = 86_400_000;
const month = new Intl.DateTimeFormat('en-IN', { month: 'short', timeZone: 'UTC' });
const dayText = new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
// A day's count is one for signing in, plus one for each quiz finished.
const dayNote = (count) => (count > 1 ? `${plural(count - 1, 'quiz', 'quizzes')} finished` : count ? 'Signed in, no quiz' : 'No activity');
const NARROW = '(max-width: 767px)';

/** A phone has room for fewer weeks. */
function useWeeks() {
  const [narrow, setNarrow] = useState(() => matchMedia(NARROW).matches);
  useEffect(() => {
    const list = matchMedia(NARROW);
    const changed = () => setNarrow(list.matches);
    list.addEventListener('change', changed);
    return () => list.removeEventListener('change', changed);
  }, []);
  return narrow ? 20 : 52;
}

/** One column a week, Monday at the top, ending with this week. */
export function Activity({ activity }) {
  const weeks = useWeeks();
  const today = Date.parse(`${activity.today}T00:00:00Z`);
  const monday = today - ((new Date(today).getUTCDay() + 6) % 7) * DAY;
  const start = monday - (weeks - 1) * 7 * DAY;
  const hits = new Map(activity.days);
  // The day under the pointer (or last tapped), and where its square is.
  const [tip, setTip] = useState(null);
  const cells = Array.from({ length: weeks * 7 }, (_, i) => {
    const time = start + i * DAY;
    const day = new Date(time).toISOString().slice(0, 10);
    const count = hits.get(day) ?? 0;
    const later = time > today;
    const level = later ? 'later' : count ? `l${Math.min(4, count)}` : '';
    return (
      <i key={day} className={tip?.day === day ? `${level} on` : level}
        data-day={later ? undefined : day} data-count={later ? undefined : count} />
    );
  });

  const point = (event) => {
    const { day, count } = event.target.dataset;
    if (!day) return;
    const { offsetLeft, offsetTop, offsetWidth, offsetParent } = event.target;
    setTip({
      day, left: offsetLeft + offsetWidth / 2, top: offsetTop,
      // Slides the label along as the square nears an edge, so it never leaves the panel.
      shift: (offsetLeft + offsetWidth / 2) / offsetParent.offsetWidth,
      date: dayText.format(Date.parse(`${day}T00:00:00Z`)), note: dayNote(Number(count)),
    });
  };
  // A finger leaves as soon as it lifts, so a tapped label stays until a tap somewhere else.
  const leave = (event) => {
    if (event.pointerType === 'mouse') setTip(null);
  };
  const grid = useRef(null);
  useEffect(() => {
    const outside = (event) => {
      if (!grid.current?.contains(event.target)) setTip(null);
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, []);

  // A month is named over the week it starts in, unless that would run into the name before it.
  const labels = [];
  for (let week = 0; week < weeks; week += 1) {
    const first = start + week * 7 * DAY;
    const name = month.format(first);
    const last = labels.at(-1);
    if (name === last?.name) continue;
    if (last && week - last.week < 3) labels.pop();
    if (week <= weeks - 2) labels.push({ week, name });
  }
  const active = activity.days.filter(([day]) => Date.parse(`${day}T00:00:00Z`) >= start).length;
  const columns = { gridTemplateColumns: `repeat(${weeks}, minmax(0, 1fr))` };

  return (
    <section className="panel neu" aria-labelledby="activity-heading">
      <h2 id="activity-heading">Activity</h2>
      <div className="rw-months" style={columns} aria-hidden="true">
        {labels.map((label) => <span key={label.week} style={{ gridColumn: label.week + 1 }}>{label.name}</span>)}
      </div>
      <div className="rw-heat-box">
        <div ref={grid} className="rw-heat" role="img" aria-label={`Active on ${plural(active, 'day')} in the last ${weeks} weeks`}
          onPointerOver={point} onPointerDown={point} onPointerLeave={leave}>{cells}</div>
        {tip && (
          <div className="rw-tip" role="status" style={{ left: tip.left, top: tip.top, transform: `translate(${-tip.shift * 100}%, calc(-100% - 8px))` }}>
            <strong>{tip.note}</strong>
            <span>{tip.date}</span>
          </div>
        )}
      </div>
      <div className="rw-key" aria-hidden="true">Less<i /><i className="l1" /><i className="l2" /><i className="l3" /><i className="l4" />More</div>
    </section>
  );
}

function Badge({ badge, full, onShow }) {
  return (
    <li className={`rw-badge clay t${badge.tier}`}>
      <Medal id={badge.id} tier={badge.tier} />
      <div>
        <strong>{badge.name}</strong>
        <small>{badge.how}</small>
        <span className="tier">{badge.tier ? badge.tierName : 'Not earned yet'}</span>
        {badge.next !== null && (
          <>
            <div className="rw-bar" aria-hidden="true"><i style={{ width: `${Math.min(100, (badge.count / badge.next) * 100)}%` }} /></div>
            <small>{Math.min(badge.count, badge.next)} of {badge.next} for {TIERS[badge.tier]}</small>
          </>
        )}
        {badge.tier > 0 && (
          <label className="rw-show">
            <input type="checkbox" checked={badge.shown} disabled={!badge.shown && full} onChange={(e) => onShow(badge.id, e.target.checked)} />
            Show beside my name
          </label>
        )}
      </div>
    </li>
  );
}

/** XP faculty gave or took by hand, with their reason. Shown to the student and on their profile for faculty. */
export function Grants({ grants, title = 'XP from your faculty' }) {
  if (!grants?.length) return null;
  return (
    <section className="panel neu" aria-labelledby="grants-heading">
      <h2 id="grants-heading">{title}</h2>
      <ul className="rw-grants">
        {grants.map((grant, i) => (
          <li key={i}>
            <strong className={grant.xp > 0 ? 'up' : 'down'}>{grant.xp > 0 ? '+' : '−'}{Math.abs(grant.xp)} XP</strong>
            <span>{grant.reason}<small>{[grant.givenBy, dayText.format(new Date(grant.at))].filter(Boolean).join(' · ')}</small></span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function Achievements() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api('/achievements').then(setData).catch((err) => setError(err.message));
  }, []);

  const earned = data?.badges.filter((badge) => badge.tier > 0).length ?? 0;
  const shown = data?.badges.filter((badge) => badge.shown).map((badge) => badge.id) ?? [];

  const mark = (ids) => setData((now) => ({ ...now, badges: now.badges.map((badge) => ({ ...badge, shown: ids.includes(badge.id) })) }));
  const show = async (id, on) => {
    if (saving) return;
    const before = shown;
    const wanted = on ? [...before, id] : before.filter((item) => item !== id);
    setSaving(true);
    setError('');
    mark(wanted);
    try {
      await api('/achievements/shown', { method: 'PUT', body: { badges: wanted } });
    } catch (err) {
      mark(before);
      setError(err.message);
    }
    setSaving(false);
  };

  return (
    <>
      <PageHeader eyebrow={data ? `${earned} of ${data.badges.length} badges` : 'Your progress'} title="Achievements" />
      <ErrorNote>{error}</ErrorNote>
      {!data && !error && <div className="splash" role="status"><span className="spinner" aria-hidden="true" /><span className="sr-only">Loading</span></div>}
      {data && (
        <>
          <Stats data={data} />
          <Activity activity={data.activity} />
          <Grants grants={data.grants} />
          <h2 className="rw-heading">Badges <span className="ex-note">{shown.length} of {data.maxShown} shown beside your name</span></h2>
          <ul className="rw-badges">
            {data.badges.map((badge) => <Badge key={badge.id} badge={badge} full={shown.length >= data.maxShown} onShow={show} />)}
          </ul>
          <Unlock badges={data.badges} />
        </>
      )}
    </>
  );
}
