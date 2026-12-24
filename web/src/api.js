import { useCallback, useEffect, useState } from 'react';

const KEY = 'tsp-session';
export const getSession = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };
export function setSession(session) {
  if (session) localStorage.setItem(KEY, JSON.stringify(session));
  else localStorage.removeItem(KEY);
  window.dispatchEvent(new Event('session'));
}

export async function api(path, { method = 'GET', body } = {}) {
  const token = getSession()?.token;
  let res;
  try {
    res = await fetch(`/api${path}`, {
      method, body: body && JSON.stringify(body),
      headers: { ...(body && { 'Content-Type': 'application/json' }), ...(token && { Authorization: `Bearer ${token}` }) },
    });
  } catch {
    throw new Error('The server is not answering. Check that it is running and try again.');
  }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && token) setSession(null);
  if (!res.ok) throw new Error(data.message || 'Something went wrong. Try again.');
  return data;
}

// const { data, error, reload } = useApi('/tutors')
export function useApi(path) {
  const [state, setState] = useState({ data: null, error: '' });
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (!path) return;
    let current = true;
    api(path).then((data) => current && setState({ data, error: '' }), (e) => current && setState({ data: null, error: e.message }));
    return () => { current = false; };
  }, [path, version]);
  return { ...state, reload: useCallback(() => setVersion((v) => v + 1), []) };
}
