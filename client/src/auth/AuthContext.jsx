import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from '../api/client.js';

const AuthContext = createContext(null);

export const homeFor = (user) => (user?.role === 'faculty' ? '/faculty' : '/student');

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let live = true;
    api('/auth/me')
      .then((data) => live && setUser(data.user))
      .catch(() => live && setUser(null))
      .finally(() => live && setReady(true));
    const signedOut = () => setUser(null);
    window.addEventListener('quiz:signed-out', signedOut);
    return () => {
      live = false;
      window.removeEventListener('quiz:signed-out', signedOut);
    };
  }, []);

  // A whole class signing in at once is answered a few at a time: the rest are told to wait, and keep trying.
  const signIn = useCallback(async (regId, password, onWait) => {
    const data = await api('/auth/login', { method: 'POST', body: { regId, password }, onWait, retries: 20 });
    setUser(data.user);
    return data.user;
  }, []);

  const signOut = useCallback(async () => {
    await api('/auth/logout', { method: 'POST' }).catch(() => {});
    setUser(null);
  }, []);

  const changePassword = useCallback(async (currentPassword, newPassword) => {
    const data = await api('/auth/change-password', { method: 'POST', body: { currentPassword, newPassword }, retries: 20 });
    setUser(data.user);
    return data.user;
  }, []);

  // For details the person just saved themselves, such as the avatar.
  const updateUser = useCallback((patch) => setUser((now) => (now ? { ...now, ...patch } : now)), []);

  const value = useMemo(() => ({ user, ready, signIn, signOut, changePassword, updateUser }), [user, ready, signIn, signOut, changePassword, updateUser]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
