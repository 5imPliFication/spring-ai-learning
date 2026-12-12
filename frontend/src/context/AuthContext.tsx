import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { User, AuthResponse } from '../types';
import { authApi, userApi } from '../services/api';
import { wsService } from '../services/websocket';
import { resetPresence } from '../services/presence';
import { callManager } from '../services/callManager';
import {
  broadcastLogout,
  clearLegacyStorage,
  getAccessToken,
  onLogoutElsewhere,
  onSessionChange,
  refreshSession,
  setSession,
} from '../services/session';

interface AuthContextType {
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (username: string, password: string) => Promise<void>;
  register: (username: string, password: string, displayName: string, email: string) => Promise<void>;
  logout: () => Promise<void>;
  /** Signs out every device (other browsers, phones), then this one. */
  logoutEverywhere: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const userFrom = (res: AuthResponse): User => ({
  id: res.userId,
  username: res.username,
  displayName: res.displayName,
  role: res.role as User['role'],
  email: res.email,
});

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(getAccessToken());
  const [isLoading, setIsLoading] = useState(true);

  /** Local sign-out only: forget the in-memory session and close the socket. */
  const clearLocalSession = useCallback(() => {
    setSession(null);
    setUser(null);
    callManager.reset();
    wsService.disconnect();
    resetPresence();
  }, []);

  const startSession = useCallback((res: AuthResponse) => {
    setSession(res);
    setUser(userFrom(res));
    wsService.connect();
    // The token carries the basics; the profile adds avatar and the rest.
    userApi.getProfile().then(setUser).catch((err) => console.error('Failed to sync user profile:', err));
  }, []);

  // Mirror the session module (refreshes, expiry) into React state.
  useEffect(() => onSessionChange((s) => {
    setToken(s?.token ?? null);
    if (!s) setUser(null);
  }), []);

  // Restore the session from the refresh cookie on page load. Nothing is read from localStorage any more.
  useEffect(() => {
    clearLegacyStorage();
    let cancelled = false;
    refreshSession()
      .then((res) => {
        if (!cancelled && res) startSession(res);
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [startSession]);

  // Logged out in another tab: follow along.
  useEffect(() => onLogoutElsewhere(clearLocalSession), [clearLocalSession]);

  const login = async (username: string, password: string) => {
    startSession(await authApi.login(username, password));
  };

  const register = async (username: string, password: string, displayName: string, email: string) => {
    startSession(await authApi.register(username, password, displayName, email));
  };

  const logout = async () => {
    try {
      await authApi.logout();
    } catch (err) {
      console.error('Logout request failed; clearing the local session anyway:', err);
    }
    clearLocalSession();
    broadcastLogout();
  };

  const logoutEverywhere = async () => {
    await authApi.logoutEverywhere();
    clearLocalSession();
    broadcastLogout();
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isAuthenticated: !!user && !!token,
        isLoading,
        login,
        register,
        logout,
        logoutEverywhere,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
