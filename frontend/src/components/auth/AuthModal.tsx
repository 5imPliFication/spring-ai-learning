import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { AlertCircle, Eye, EyeOff, Loader2 } from 'lucide-react';
import { useNavigate } from 'react-router';
import { ChatReplay, SCENARIOS } from '../marketing/ChatReplay';

const INPUT = 'w-full bg-slate-950 border border-slate-700 rounded-md px-3 py-2 text-[14px] text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/15 transition-[border-color,box-shadow]';

const Field: React.FC<{ id: string; label: string; hint?: string; children: React.ReactNode }> = ({ id, label, hint, children }) => (
  <div>
    <label htmlFor={id} className="block text-[13px] font-medium text-slate-300 mb-1.5">{label}</label>
    {children}
    {hint && <p className="mt-1 text-[12px] text-slate-500">{hint}</p>}
  </div>
);


/** Smoothly opens or closes extra fields (height via grid rows, so no measuring). */
const Reveal: React.FC<{ open: boolean; children: React.ReactNode }> = ({ open, children }) => (
  <div className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out ${open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'}`}
    aria-hidden={!open}>
    <div className="overflow-hidden">{children}</div>
  </div>
);

export const AuthModal: React.FC<{ initialMode?: 'login' | 'signup' }> = ({ initialMode = 'login' }) => {
  const navigate = useNavigate();
  const [isLogin, setIsLogin] = useState(initialMode === 'login');
  const [scenario, setScenario] = useState(SCENARIOS[0]);
  const [showPassword, setShowPassword] = useState(false);
  const [errorKey, setErrorKey] = useState(0);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const { login, register } = useAuth();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);

    try {
      if (isLogin) {
        await login(username, password);
      } else {
        if (!displayName.trim()) {
          throw new Error('Please enter a display name');
        }
        if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
          throw new Error('Please enter a valid email');
        }
        await register(username, password, displayName, email.trim());
      }
    } catch (err: any) {
      console.error('Auth error:', err);
      const msg = err.response?.data?.message || err.message || 'Authentication failed. Please try again.';
      setError(msg.includes('Invalid') ? 'Invalid username or password' : msg);
      setErrorKey((k) => k + 1); // replays the shake
    } finally {
      setIsSubmitting(false);
    }
  };

  const switchMode = (login: boolean) => {
    setIsLogin(login);
    setError(null);
    // Keep the URL in step, except on invite links, which must survive sign-in.
    if (!window.location.pathname.startsWith('/invite/')) navigate(login ? '/login' : '/signup', { replace: true });
  };

  return (
    <div className="min-h-screen w-full bg-slate-950 grid lg:grid-cols-[1fr_minmax(420px,480px)]">
      <section className="hidden lg:flex flex-col p-12 border-r border-slate-800 bg-slate-900 relative overflow-hidden">
        <div className="auth-orbit" aria-hidden />
        <a href="/" className="relative text-[15px] font-semibold tracking-tight text-slate-100 hover:text-white w-fit">Azura</a>
        <div className="relative my-auto max-w-md w-full">
          <p className="text-[30px] leading-[1.15] font-semibold tracking-tight text-slate-50 mb-6">
            Group chat with an assistant that keeps up with the plan.
          </p>
          <div role="tablist" aria-label="Examples" className="flex flex-wrap gap-2 mb-7">
            {SCENARIOS.map((sc) => (
              <button
                key={sc.id}
                role="tab"
                aria-selected={scenario.id === sc.id}
                onClick={() => setScenario(sc)}
                className={`h-8 px-3 rounded-full text-[13px] border transition-colors ${
                  scenario.id === sc.id
                    ? 'bg-slate-100 text-slate-900 border-slate-100'
                    : 'border-slate-700 text-slate-300 hover:border-slate-500 hover:text-slate-100'
                }`}
              >
                {sc.label}
              </button>
            ))}
          </div>
          <ChatReplay key={scenario.id} lines={scenario.lines} />
        </div>
      </section>

      <main className="flex items-center justify-center p-6">
        <div className="w-full max-w-sm auth-enter">
          <a href="/" className="lg:hidden block mb-8 text-[15px] font-semibold tracking-tight text-slate-100">Azura</a>
          <h1 key={isLogin ? 'in' : 'up'} className="auth-swap text-[24px] font-semibold tracking-tight text-slate-50">
            {isLogin ? 'Welcome back' : 'Create your account'}
          </h1>
          <p className="mt-1 mb-7 text-[14px] text-slate-400">
            {isLogin ? 'New here? ' : 'Already have an account? '}
            <button type="button" onClick={() => switchMode(!isLogin)} className="text-blue-400 hover:text-blue-300 underline-offset-4 hover:underline">
              {isLogin ? 'Create an account' : 'Sign in'}
            </button>
          </p>

          {error && (
            <div key={errorKey} role="alert" className="auth-shake mb-5 p-3 rounded-md bg-red-500/10 border border-red-500/25 text-red-300 text-[13px] flex items-start gap-2">
              <AlertCircle className="w-4 h-4 mt-px shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit}>
            <div className="space-y-4">
              <Field id="auth-username" label="Username">
                <input id="auth-username" type="text" required autoComplete="username" value={username}
                  onChange={(e) => setUsername(e.target.value)} className={INPUT} />
              </Field>
            </div>

            <Reveal open={!isLogin}>
              <div className="space-y-4 pt-4">
                <Field id="auth-display" label="Display name" hint="Shown to people in your rooms.">
                  <input id="auth-display" type="text" required={!isLogin} disabled={isLogin} autoComplete="name" value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)} className={INPUT} />
                </Field>
                <Field id="auth-email" label="Email">
                  <input id="auth-email" type="email" required={!isLogin} disabled={isLogin} autoComplete="email" value={email}
                    onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" className={INPUT} />
                </Field>
              </div>
            </Reveal>

            <div className="pt-4">
              <Field id="auth-password" label="Password" hint={isLogin ? undefined : 'At least 6 characters.'}>
                <div className="relative">
                  <input id="auth-password" type={showPassword ? 'text' : 'password'} required value={password}
                    autoComplete={isLogin ? 'current-password' : 'new-password'}
                    onChange={(e) => setPassword(e.target.value)} className={`${INPUT} pr-10`} />
                  <button type="button" onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1.5 rounded text-slate-500 hover:text-slate-200">
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </Field>
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full h-10 mt-6 bg-blue-600 hover:bg-blue-500 active:scale-[0.98] text-white text-[14px] font-medium rounded-md flex items-center justify-center gap-2 transition-[background-color,transform] disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" aria-label="Working" /> : isLogin ? 'Sign in' : 'Create account'}
            </button>
          </form>
        </div>
      </main>
    </div>
  );
};
