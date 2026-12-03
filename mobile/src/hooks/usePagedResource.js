import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { apiGet } from '../api/client';

/** Fetch a server-paginated list again on focus and ignore stale requests.
 * @template T
 * @param {string} path
 * @param {T[]} [initialItems]
 */
export default function usePagedResource(path, initialItems = []) {
  const [items, setItems] = useState(initialItems);
  const [count, setCount] = useState(0);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const generation = useRef(0);
  const busy = useRef(false);

  useFocusEffect(useCallback(() => {
    const current = ++generation.current;
    busy.current = true;
    setItems([]);
    setCount(0);
    setHasMore(false);
    setError('');
    setLoading(true);
    apiGet(path).then((result) => {
      if (generation.current !== current) return;
      setItems(result.results);
      setCount(result.count);
      setHasMore(Boolean(result.next));
      setPage(1);
    }).catch((err) => {
      if (generation.current === current) setError(err.message);
    }).finally(() => {
      if (generation.current === current) { setLoading(false); busy.current = false; }
    });
    return () => { generation.current += 1; };
    // A manual refresh deliberately restarts the same request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, revision]));

  async function loadMore() {
    if (busy.current || !hasMore) return;
    busy.current = true;
    const current = generation.current;
    setLoading(true);
    setError('');
    try {
      const result = await apiGet(`${path}${path.includes('?') ? '&' : '?'}page=${page + 1}`);
      if (generation.current !== current) return;
      setItems((existing) => [...existing, ...result.results]);
      setCount(result.count);
      setHasMore(Boolean(result.next));
      setPage((value) => value + 1);
    } catch (err) {
      if (generation.current === current) setError(err.message);
    } finally {
      if (generation.current === current) { setLoading(false); busy.current = false; }
    }
  }

  return { items, count, hasMore, loading, error, loadMore, refresh: () => setRevision((value) => value + 1) };
}
