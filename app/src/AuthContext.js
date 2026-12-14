import React, { createContext, useContext, useEffect, useState } from 'react';
import { api, setAuthToken, setUnauthorizedHandler } from './api';
import { storage } from './storage';

const TOKEN_KEY = 'vsla_token';
const LOGIN_MODE_KEY = 'vsla_login_mode';
const isLoginMode = mode => mode === 'admin' || mode === 'member';
const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loginMode, setLoginModeState] = useState(null);
  const [booting, setBooting] = useState(true);

  const logout = async () => {
    await Promise.all([storage.remove(TOKEN_KEY), storage.remove(LOGIN_MODE_KEY)]);
    setAuthToken(null);
    setUser(null);
    setLoginModeState(null);
  };

  const setLoginMode = async mode => {
    if (!isLoginMode(mode)) throw new Error('Choose admin login or member login');
    await storage.set(LOGIN_MODE_KEY, mode);
    setLoginModeState(mode);
  };

  const startSession = async ({ token, user: u }) => {
    await storage.set(TOKEN_KEY, token);
    setAuthToken(token);
    setUser(u);
  };

  useEffect(() => {
    setUnauthorizedHandler(logout);
    (async () => {
      try {
        const [token, savedMode] = await Promise.all([
          storage.get(TOKEN_KEY),
          storage.get(LOGIN_MODE_KEY),
        ]);
        if (isLoginMode(savedMode)) setLoginModeState(savedMode);
        if (token) {
          setAuthToken(token);
          const { data } = await api.get('/auth/me');
          setUser(data.user);
        }
      } catch {
        await logout();
      } finally {
        setBooting(false);
      }
    })();
  }, []);

  const login = async (email, password, mode) => {
    const { data } = await api.post('/auth/login', { email, password });
    await setLoginMode(mode);
    await startSession(data);
  };
  const register = async (form, mode) => {
    const { data } = await api.post('/auth/register', form);
    await setLoginMode(mode);
    await startSession(data);
  };

  return (
    <AuthContext.Provider
      value={{ user, booting, loginMode, setLoginMode, login, register, logout }}
    >
      {children}
    </AuthContext.Provider>
  );
};
