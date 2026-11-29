// Everything the exam page does with the server: loading, autosave, pings, warnings and submitting.
// The server owns the clock, the marks and the warning count; this only shows them.
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../../api/client.js';

const SAVE_AFTER_MS = 500;
const RETRY_MS = 3000;
const storeKey = (id) => `quiz-exam-${id}`;

// A copy on this device, so answers typed while offline survive a reload.
const readCopy = (id) => {
  try {
    return JSON.parse(localStorage.getItem(storeKey(id)));
  } catch {
    return null;
  }
};
const keepCopy = (id, value) => {
  try {
    if (value) localStorage.setItem(storeKey(id), JSON.stringify(value));
    else localStorage.removeItem(storeKey(id));
  } catch {
    // The server copy still works.
  }
};

const isWaiting = (error) => error.status === 0 || error.status === 429 || error.status === 503;

export function useExam(attemptId, onFinished) {
  const [exam, setExam] = useState(null);
  const [work, setWork] = useState(null); // { answers, flags, visited, at }
  const [limits, setLimits] = useState({ deadline: 0, unlockAt: 0, violations: 0 });
  const [saved, setSaved] = useState({ state: 'saved', at: null });
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const workRef = useRef(null);
  const rev = useRef(0);
  const dirty = useRef(false);
  const saving = useRef(false);
  const sending = useRef(false);
  const over = useRef(false);
  const timer = useRef(null);
  const leaving = useRef(false);
  const finished = useRef(onFinished);
  finished.current = onFinished;

  const finish = useCallback(() => {
    if (over.current) return;
    over.current = true;
    clearTimeout(timer.current);
    keepCopy(attemptId, null);
    finished.current();
  }, [attemptId]);

  /** Takes the server's word on time, warnings and whether it is over. */
  const apply = useCallback((tick) => {
    if (over.current) return;
    if (tick.status === 'submitted') return finish();
    const now = Date.now();
    // No lock means no lock: "now + 0" would flash as locked until the screen's clock caught up.
    setLimits({ deadline: now + tick.remainingMs, unlockAt: tick.unlocksInMs > 0 ? now + tick.unlocksInMs : 0, violations: tick.violations });
  }, [finish]);

  const load = useCallback(async () => {
    try {
      const data = await api(`/attempts/${attemptId}`);
      if (data.status === 'submitted') return finish();
      const copy = readCopy(attemptId);
      const ahead = copy && copy.rev > data.state.rev;
      const start = ahead ? copy : data.state;
      const ids = new Set(data.questions.map((q) => q.id));
      const at = Math.min(Math.max(0, start.at || 0), data.questions.length - 1);
      const next = {
        answers: Object.fromEntries(Object.entries(start.answers || {}).filter(([key]) => ids.has(Number(key)))),
        flags: (start.flags || []).filter((key) => ids.has(key)),
        visited: [...new Set([...(start.visited || []).filter((key) => ids.has(key)), data.questions[at].id])],
        at,
      };
      rev.current = Math.max(data.state.rev, copy?.rev ?? 0);
      dirty.current = Boolean(ahead);
      workRef.current = next;
      setWork(next);
      setExam(data);
      setSaved({ state: ahead ? 'saving' : 'saved', at: ahead ? null : new Date() });
      setError('');
      apply(data);
    } catch (err) {
      setError(err.message);
    }
    return undefined;
  }, [attemptId, apply, finish]);

  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    if (over.current || saving.current || sending.current || !dirty.current) return;
    saving.current = true;
    dirty.current = false;
    rev.current += 1;
    let wait = SAVE_AFTER_MS;
    try {
      const tick = await api(`/attempts/${attemptId}/state`, { method: 'PUT', body: { ...workRef.current, rev: rev.current } });
      if (tick.stale) {
        // Saved from another tab or device since: show that, not this.
        keepCopy(attemptId, null);
        rev.current = tick.rev;
        await load();
      } else {
        setSaved({ state: 'saved', at: new Date() });
        apply(tick);
      }
    } catch (err) {
      dirty.current = true;
      wait = RETRY_MS;
      setSaved((now) => ({ ...now, state: isWaiting(err) ? 'offline' : 'failed' }));
    }
    saving.current = false;
    if (dirty.current && !over.current) timer.current = setTimeout(() => flush(), wait);
  }, [attemptId, apply, load]);

  /** `update` gets the current work and returns the new work. */
  const change = useCallback((update) => {
    if (over.current || sending.current) return;
    const next = update(workRef.current);
    workRef.current = next;
    setWork(next);
    dirty.current = true;
    keepCopy(attemptId, { ...next, rev: rev.current + 1 });
    setSaved((now) => (now.state === 'offline' ? now : { ...now, state: 'saving' }));
    clearTimeout(timer.current);
    timer.current = setTimeout(() => flush(), SAVE_AFTER_MS);
  }, [attemptId, flush]);

  const submit = useCallback(async () => {
    if (over.current || sending.current) return;
    sending.current = true;
    clearTimeout(timer.current);
    setSubmitting(true);
    setError('');
    try {
      rev.current += 1;
      await api(`/attempts/${attemptId}/submit`, { method: 'POST', body: { ...workRef.current, rev: rev.current }, retries: 8 });
      finish();
    } catch (err) {
      sending.current = false;
      dirty.current = true;
      setSubmitting(false);
      setError(err.message);
    }
  }, [attemptId, finish]);

  useEffect(() => {
    over.current = false;
    load();
    return () => clearTimeout(timer.current);
  }, [load]);

  // Anything left over from an offline copy goes up once the page has loaded.
  const ready = Boolean(exam);
  useEffect(() => {
    if (ready && dirty.current) flush();
  }, [ready, flush]);

  const pingMs = (exam?.rules.pingSec ?? 5) * 1000;
  const watched = exam ? exam.quiz.proctored !== 'off' : false;

  const report = useCallback((type) => {
    if (over.current || leaving.current) return;
    api(`/attempts/${attemptId}/violation`, { method: 'POST', body: { type }, keepalive: true, retries: 0 })
      .then(apply)
      // If this cannot be sent, the silence is counted by the server instead.
      .catch(() => {});
  }, [attemptId, apply]);

  const ping = useCallback(async () => {
    if (over.current || document.visibilityState !== 'visible') return;
    try {
      apply(await api(`/attempts/${attemptId}/ping`, { method: 'POST', retries: 0 }));
      if (dirty.current && !saving.current) flush();
      else setSaved((now) => (now.state === 'offline' ? { state: 'saved', at: new Date() } : now));
    } catch (err) {
      if (isWaiting(err)) setSaved((now) => ({ ...now, state: 'offline' }));
      else if (err.status === 404) setError(err.message);
    }
  }, [attemptId, apply, flush]);

  useEffect(() => {
    if (!ready) return undefined;
    const every = setInterval(ping, pingMs);
    const back = () => ping();
    window.addEventListener('online', back);
    return () => {
      clearInterval(every);
      window.removeEventListener('online', back);
    };
  }, [ready, ping, pingMs]);

  // Leaving: switching tab or window. A reload is not a switch.
  useEffect(() => {
    if (!ready) return undefined;
    let blurred = null;
    const visibility = () => {
      if (over.current || leaving.current) return;
      if (document.visibilityState === 'hidden') {
        flush();
        if (watched) report('tab');
      } else {
        ping();
      }
    };
    const blur = () => {
      if (!watched) return;
      clearTimeout(blurred);
      blurred = setTimeout(() => {
        if (!over.current && !leaving.current && document.visibilityState === 'visible' && !document.hasFocus()) report('window');
      }, 400);
    };
    const gone = () => {
      leaving.current = true;
      clearTimeout(blurred);
    };
    const returned = () => {
      leaving.current = false;
    };
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('blur', blur);
    window.addEventListener('pagehide', gone);
    window.addEventListener('beforeunload', gone);
    window.addEventListener('pageshow', returned);
    return () => {
      clearTimeout(blurred);
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('blur', blur);
      window.removeEventListener('pagehide', gone);
      window.removeEventListener('beforeunload', gone);
      window.removeEventListener('pageshow', returned);
    };
  }, [ready, watched, flush, ping, report]);

  return { exam, work, limits, saved, error, submitting, change, flush, submit, report };
}
