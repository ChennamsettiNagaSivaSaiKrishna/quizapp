// Whether the student has a live quiz to take, for the red "Live" label in the sidebar.
import { useEffect, useState } from 'react';
import { api } from '../api/client.js';

export function useLiveQuiz(enabled, path) {
  const [live, setLive] = useState(false);
  useEffect(() => {
    if (!enabled) return undefined;
    let current = true;
    const check = () =>
      document.visibilityState === 'visible' &&
      api('/my-quizzes', { retries: 0 })
        .then((data) => current && setLive(data.items.some((quiz) => quiz.group === 'todo' && quiz.status === 'live')))
        .catch(() => {});
    check();
    const timer = setInterval(check, 60_000);
    return () => {
      current = false;
      clearInterval(timer);
    };
  }, [enabled, path]);
  return live;
}
