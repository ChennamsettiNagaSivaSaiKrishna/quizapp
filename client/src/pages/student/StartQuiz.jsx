import { ArrowRight, CalendarClock, ChevronLeft, CircleAlert, CircleCheck, ClipboardX, Clock, Image, Lock, Maximize, Repeat, RotateCcw, Save, TriangleAlert, Video } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import { PageHeader } from '../../components/Page.jsx';
import { ErrorNote, plural } from '../../components/ui.jsx';
import { PROBLEM_TEXT, useCamera } from '../../proctor/camera.js';
import { CameraBox } from '../../proctor/CameraBox.jsx';
import { createEngine } from '../../proctor/engine.js';
import { canFullscreen, enterFullscreen, leaveFullscreen } from '../../proctor/screen.js';
import { engineNeeds, needsCamera } from '../../proctor/useProctor.js';
import { when } from '../quizzes/format.js';

const canStore = () => {
  try {
    localStorage.setItem('quiz-check', '1');
    localStorage.removeItem('quiz-check');
    return true;
  } catch {
    return false;
  }
};

/** `ok` null means still being checked. */
function Check({ ok, children, otherwise, waiting }) {
  return (
    <div className="ex-check neu-in">
      {ok ? <CircleCheck className="ok" aria-hidden="true" /> : <CircleAlert className="no" aria-hidden="true" />}
      {ok === null ? waiting : ok ? children : otherwise}
    </div>
  );
}

const list = (names) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]);

/** What the device does with the camera and the screen, in plain sentences. */
function ProctorRules({ proctor, mode, photoDays }) {
  const { checks } = proctor;
  const looks = [
    checks.noFace.on && 'you are in view',
    checks.manyFaces.on && 'you are alone',
    checks.lookAway.on && checks.lookAway.tell && 'you are facing the screen',
    checks.phone.on && 'no phone is in view',
  ].filter(Boolean);
  return (
    <>
      {needsCamera(proctor) && (
        <li><Video aria-hidden="true" /><span>
          {proctor.cameraRequired ? 'Your camera stays on.' : 'Your camera is used if you allow it.'}
          {looks.length > 0 && ` Your device checks that ${list(looks)}.`}
          {mode === 'full' ? ' What it notices is noted for your faculty.' : ' Nothing about your face is saved.'}
          {' '}No video is recorded or sent.
        </span></li>
      )}
      {proctor.photos > 0 && (
        <li><Image aria-hidden="true" /><span>Up to {plural(proctor.photos, 'photo')} may be saved for your faculty. {proctor.photos === 1 ? 'It is' : 'They are'} deleted after {plural(photoDays, 'day')}.</span></li>
      )}
      {proctor.fullscreen !== 'off' && (
        <li><Maximize aria-hidden="true" /><span>
          {!canFullscreen() ? 'This device cannot show the quiz in fullscreen. That is noted, and does not count against you.'
            : proctor.fullscreen === 'strict' ? 'The quiz runs in fullscreen. Leaving it is a warning, and the questions are hidden until you return.'
              : 'The quiz opens in fullscreen. Leaving it is recorded.'}
        </span></li>
      )}
      {proctor.clipboard !== 'off' && (
        <li><ClipboardX aria-hidden="true" /><span>Copy, paste and right-click are off{proctor.clipboard === 'record' ? ', and trying is recorded.' : '.'}</span></li>
      )}
    </>
  );
}

/** The camera preview and whether each check can run here. Loading the models now saves time later. */
function CameraCheck({ proctor, camera, children }) {
  const videoRef = useRef(null);
  const [models, setModels] = useState(null);
  const needs = engineNeeds(proctor);

  useEffect(() => {
    const engine = createEngine(engineNeeds(proctor), setModels);
    setModels(engine.state());
    return () => engine.close();
  }, [proctor]);

  const problem = camera.problem && PROBLEM_TEXT[camera.problem];
  return (
    <>
      <div className="pr-start-cam">
        <CameraBox stream={camera.stream} videoRef={videoRef} />
      </div>
      <div className="ex-checks">
        <Check ok={camera.stream ? true : camera.problem ? false : null} waiting="Asking for the camera…" otherwise={problem?.[0]}>Camera is on</Check>
        {needs.face && (
          <Check ok={models?.face === 'loading' || !models ? null : models.face === 'model'} waiting="Loading the face check…"
            otherwise={models?.face === 'built-in' ? 'Only a basic face check works on this device' : 'The face check cannot run on this device'}>
            Face check is ready
          </Check>
        )}
        {needs.phone && (
          <Check ok={models?.phone === 'loading' || !models ? null : models.phone === 'model'} waiting="Loading the phone check…" otherwise="The phone check cannot run on this device">
            Phone check is ready
          </Check>
        )}
        {children}
      </div>
      {problem && (
        <>
          <p className="ex-note">{problem[1]}{!proctor.cameraRequired && ' You can still begin without it.'}</p>
          <button type="button" className="btn btn-soft btn-sm self-start" onClick={camera.retry}><RotateCcw aria-hidden="true" />Try again</button>
        </>
      )}
    </>
  );
}

export function StartQuiz() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [quiz, setQuiz] = useState(null);
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0);
  const [error, setError] = useState('');

  useEffect(() => {
    api(`/my-quizzes/${id}`).then(setQuiz).catch((err) => setError(err.message));
  }, [id]);

  const proctor = quiz?.proctor ?? null;
  const usesCamera = Boolean(quiz?.canStart && !quiz.activeAttemptId && needsCamera(proctor));
  const camera = useCamera(usesCamera);

  if (quiz?.activeAttemptId) return <Navigate to={`/student/exam/${quiz.activeAttemptId}`} replace />;

  const needsOn = Boolean(proctor?.cameraRequired) && !camera.stream;

  const begin = async () => {
    setBusy(true);
    setError('');
    // Browsers only allow fullscreen straight from the click.
    if (proctor && proctor.fullscreen !== 'off') await enterFullscreen();
    try {
      // A whole class pressing Begin at once may be asked to wait a moment.
      const made = await api(`/my-quizzes/${id}/start`, { method: 'POST', body: { consent: true, camera: Boolean(camera.stream) }, retries: 6, onWait: setWait });
      navigate(`/student/exam/${made.attemptId}`);
    } catch (err) {
      leaveFullscreen();
      setError(err.message);
      setBusy(false);
      setWait(0);
    }
  };

  const watched = quiz && quiz.proctored !== 'off';
  const deviceChecks = (
    <>
      <Check ok>Connected to the server</Check>
      <Check ok={canStore()} otherwise="This browser cannot keep a copy of your answers. Stay online.">This browser can save your answers</Check>
      {watched && <Check ok={'visibilityState' in document} otherwise="This browser cannot tell when you leave. Stay on this page.">Leaving the page can be detected</Check>}
    </>
  );
  const closesDuring = quiz?.closesAt && new Date(quiz.closesAt).getTime() < Date.now() + quiz.durationMin * 60_000;

  return (
    <>
      <Link className="back" to="/student/quizzes"><ChevronLeft aria-hidden="true" />Quizzes</Link>
      <PageHeader eyebrow={quiz?.subject || 'Quiz'} title={quiz?.title ?? 'Quiz'} />
      <ErrorNote>{error}</ErrorNote>
      {quiz && (
        <div className="ex-start">
          <section className="panel clay">
            <h2>Rules for this quiz</h2>
            <ul className="ex-rules">
              <li><Clock aria-hidden="true" /><span>You have {quiz.durationMin} minutes once you begin. The clock keeps running if you close the page.</span></li>
              {quiz.closesAt && (
                <li><CalendarClock aria-hidden="true" /><span>The quiz closes {when(quiz.closesAt)}{closesDuring ? `, even if your ${quiz.durationMin} minutes are not over` : ''}.</span></li>
              )}
              <li><Save aria-hidden="true" /><span>Your answers are saved as you go. You can reload and carry on.</span></li>
              {watched && (
                <li><TriangleAlert aria-hidden="true" /><span>Switching to another tab or app, or being away for more than {quiz.rules.awayLimitSec} seconds, is a warning. {quiz.rules.maxViolations} warnings submit your paper.</span></li>
              )}
              {proctor && <ProctorRules proctor={proctor} mode={quiz.proctored} photoDays={quiz.photoDays} />}
              {quiz.minSubmitMin > 0 && <li><Lock aria-hidden="true" /><span>The Submit button unlocks after {plural(quiz.minSubmitMin, 'minute')}.</span></li>}
              <li><Repeat aria-hidden="true" /><span>
                You have {plural(quiz.attemptsAllowed - quiz.attemptsUsed, 'attempt')}{quiz.attemptsUsed ? ' left. Your best score counts.' : quiz.attemptsAllowed > 1 ? '. Your best score counts.' : '.'}
              </span></li>
            </ul>
          </section>
          <section className="panel neu">
            {quiz.canStart ? (
              <>
                <h2>Before you begin</h2>
                {usesCamera
                  ? <CameraCheck proctor={proctor} camera={camera}>{deviceChecks}</CameraCheck>
                  : <div className="ex-checks">{deviceChecks}</div>}
                <label className="check ex-consent">
                  <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
                  I have read the rules and will take this quiz on my own.
                </label>
                {wait > 0 && <p className="alert info" role="status">Many students are starting. Trying again in {wait} seconds…</p>}
                {needsOn && agreed && <p className="ex-note">This quiz needs the camera before you can begin.</p>}
                <button type="button" className="btn btn-primary clay" onClick={begin} disabled={!agreed || busy || needsOn}>
                  <ArrowRight aria-hidden="true" />{busy ? 'Starting…' : 'Begin'}
                </button>
              </>
            ) : (
              <>
                <h2>You cannot start this quiz</h2>
                <p className="ex-note">
                  {quiz.group === 'upcoming' ? `It opens ${when(quiz.opensAt)}.` : quiz.attemptsUsed >= quiz.attemptsAllowed ? 'You have no attempts left.' : 'It is closed.'}
                </p>
                <Link className="btn btn-soft" to="/student/quizzes">Back to quizzes</Link>
              </>
            )}
          </section>
        </div>
      )}
    </>
  );
}
