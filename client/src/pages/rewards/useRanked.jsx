// A ranking that loads a page at a time as you scroll towards its end.
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../api/client.js';

/** `path` may already carry its own query. Changing it starts again from the top. */
export function useRanked(path) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const state = useRef({ path, busy: false, page: 0 });

  const load = useCallback(async (page) => {
    const wanted = state.current.path;
    state.current.busy = true;
    try {
      const next = await api(`${wanted}${wanted.includes('?') ? '&' : '?'}page=${page}`);
      // An answer for a search or tab since left is dropped.
      if (state.current.path !== wanted) return;
      state.current.page = page;
      state.current.busy = false;
      setError('');
      setData((before) => (page === 1 ? next : { ...next, items: [...before.items, ...next.items] }));
    } catch (err) {
      if (state.current.path !== wanted) return;
      state.current.busy = false;
      setError(err.message);
    }
  }, []);

  useEffect(() => {
    state.current = { path, busy: false, page: 0 };
    setData(null);
    load(1);
  }, [path, load]);

  const more = useCallback(() => {
    if (!state.current.busy && state.current.page) load(state.current.page + 1);
  }, [load]);

  return { data, error, more, hasMore: Boolean(data && data.items.length < data.total) };
}

/** Loads the next page when it comes into view; it is also a button. */
export function LoadMore({ hasMore, more, shown }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!hasMore || !ref.current) return undefined;
    const watcher = new IntersectionObserver((entries) => entries[0].isIntersecting && more(), { rootMargin: '200px' });
    watcher.observe(ref.current);
    return () => watcher.disconnect();
    // `shown` makes it look again after each page, in case the end is still in view.
  }, [hasMore, more, shown]);
  if (!hasMore) return null;
  return <button ref={ref} type="button" className="btn btn-soft btn-sm rw-more" onClick={more}>Show more</button>;
}
