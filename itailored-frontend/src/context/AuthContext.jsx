import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { auth as authApi } from '../api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser]     = useState(null);
  const [token, setToken]   = useState(() => localStorage.getItem('token'));
  const [loading, setLoading] = useState(true);

  // On mount, hydrate user from the stored token
  useEffect(() => {
    if (!token) {
      setLoading(false);
      return;
    }
    authApi.me()
      .then(setUser)
      .catch(() => {
        localStorage.removeItem('token');
        setToken(null);
      })
      .finally(() => setLoading(false));
  }, [token]);

  const storeAuth = useCallback(({ token: t, user: u }) => {
    localStorage.setItem('token', t);
    setToken(t);
    setUser(u);
  }, []);

  const login = useCallback(async (email, password) => {
    const data = await authApi.login({ email, password });
    storeAuth(data);
    return data.user;
  }, [storeAuth]);

  const tailorSignup = useCallback(async (payload) => {
    const data = await authApi.tailorSignup(payload);
    storeAuth(data);
    return data.user;
  }, [storeAuth]);

  const customerSignup = useCallback(async (payload) => {
    const data = await authApi.customerSignup(payload);
    storeAuth(data);
    return data.user;
  }, [storeAuth]);

  const logout = useCallback(() => {
    localStorage.removeItem('token');
    setToken(null);
    setUser(null);
  }, []);

  const refreshUser = useCallback(async () => {
    const u = await authApi.me();
    setUser(u);
    return u;
  }, []);

  return (
    <AuthContext.Provider value={{
      user, token, loading,
      login, logout, tailorSignup, customerSignup, refreshUser,
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
