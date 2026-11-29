// One attempt: its facts, why it has its level, the photos and the timeline.
import { useEffect, useState } from 'react';
import { api } from '../../api/client.js';
import { Sheet } from '../../components/Sheet.jsx';
import { ErrorNote } from '../../components/ui.jsx';
import { ENDED } from '../results/format.js';
import { clock, duration } from '../student/format.js';
import { LEVEL_NAME, photoCaption, photoUrl, timelineRows } from './format.js';

export const Level = ({ level }) => <span className={`pr-level lv-${level}`}><i aria-hidden="true" />{LEVEL_NAME[level]}</span>;

function Photo({ photo }) {
  const [gone, setGone] = useState(false);
  const caption = `${clock(photo.atSec * 1000)} · ${photoCaption(photo.reason)}`;
  return (
    <figure>
      {gone
        ? <p className="ex-note">The photo file is no longer on the server.</p>
        : <a href={photoUrl(photo.id)} target="_blank" rel="noreferrer"><img src={photoUrl(photo.id)} alt={`Photo at ${caption}`} onError={() => setGone(true)} /></a>}
      <figcaption>{caption}</figcaption>
    </figure>
  );
}

export function AttemptPanel({ attemptId, name, onClose }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api(`/proctoring/attempts/${attemptId}`).then(setData).catch((err) => setError(err.message));
  }, [attemptId]);

  const attempt = data?.attempt;
  return (
    <Sheet title={name} onClose={onClose} className="mid">
      <ErrorNote>{error}</ErrorNote>
      {!data && !error && <div className="splash" role="status"><span className="spinner" aria-hidden="true" /><span className="sr-only">Loading</span></div>}
      {data && (
        <>
          <p className="eyebrow">{attempt.regId} · {data.quiz.title} · attempt {attempt.attemptNo}</p>
          <p><Level level={attempt.level} /></p>
          <p className="ex-note">{attempt.reasons.join('. ') || 'Nothing noticed'}</p>
          <div className="pr-facts">
            <div className="neu-in">Score<b>{attempt.submittedAt ? `${attempt.score} / ${attempt.total}` : '–'}</b></div>
            <div className="neu-in">Time<b>{attempt.timeSec === null ? 'In progress' : duration(attempt.timeSec)}</b></div>
            <div className="neu-in">Warnings<b>{attempt.warnings} of 3</b></div>
            <div className="neu-in">Camera<b>{attempt.camera === null ? '–' : attempt.camera ? 'On' : 'Off'}</b></div>
          </div>
          {data.photos.length > 0
            ? <div className="pr-photos">{data.photos.map((photo) => <Photo key={photo.id} photo={photo} />)}</div>
            : <p className="ex-note">No photos for this attempt.</p>}
          <ul className="pr-time" aria-label="Timeline">
            {timelineRows(data.timeline, attempt, ENDED).map((row, i) => (
              <li key={i}><time>{clock(row.atSec * 1000)}</time><i className={row.kind} aria-hidden="true" /><span>{row.text}</span></li>
            ))}
          </ul>
        </>
      )}
    </Sheet>
  );
}
