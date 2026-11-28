import React from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router';
import { AuthProvider, useAuth } from './context/AuthContext';
import { NotificationProvider } from './context/NotificationContext';
import { AuthModal } from './components/auth/AuthModal';
import { ChatLayout } from './components/chat/ChatLayout';
import { InviteJoin } from './components/chat/InviteJoin';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { LandingPage } from './components/marketing/LandingPage';
import { Loader2 } from 'lucide-react';

export type Screen = 'landing' | 'login' | 'signup' | 'invite' | 'chat' | { redirect: string };

/**
 * What a URL shows. Signed out, only /, /login, /signup and invite links are pages; anything else (like the
 * /rooms/{id} you were on when signing out or when the session expired) goes to /login, so the next account
 * doesn't start inside the previous one's room. Signed in, the auth pages go back to the app.
 */
export function screenFor(pathname: string, isAuthenticated: boolean): Screen {
  if (!isAuthenticated) {
    if (pathname === '/') return 'landing';
    if (pathname === '/login') return 'login';
    if (pathname === '/signup') return 'signup';
    if (pathname.startsWith('/invite/')) return 'invite';
    return { redirect: '/login' };
  }
  if (pathname === '/login' || pathname === '/signup') return { redirect: '/' };
  return pathname.startsWith('/invite/') ? 'invite' : 'chat';
}

const AppContent: React.FC = () => {
  const { isAuthenticated, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="min-h-screen w-full bg-slate-950 flex items-center justify-center text-slate-400">
        <Loader2 className="w-8 h-8 animate-spin text-blue-500" />
      </div>
    );
  }

  const screen = screenFor(location.pathname, isAuthenticated);
  if (typeof screen === 'object') return <Navigate to={screen.redirect} replace />;
  switch (screen) {
    case 'landing':
      return <LandingPage />;
    case 'signup':
      return <AuthModal initialMode="signup" />;
    case 'login':
      return <AuthModal />;
    case 'invite':
      return isAuthenticated ? <InviteJoin /> : <AuthModal />;
    default:
      return <ChatLayout />;
  }
};

export const App: React.FC = () => {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <AuthProvider>
          <NotificationProvider>
            <Routes>
              <Route path="/" element={<AppContent />} />
              <Route path="/rooms/:roomId" element={<AppContent />} />
              <Route path="/invite/:roomId" element={<AppContent />} />
              <Route path="*" element={<AppContent />} />
            </Routes>
          </NotificationProvider>
        </AuthProvider>
      </BrowserRouter>
    </ErrorBoundary>
  );
};

export default App;