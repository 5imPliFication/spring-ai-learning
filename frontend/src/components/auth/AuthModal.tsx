import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { AlertCircle, Loader2 } from 'lucide-react';

const INPUT = 'w-full bg-slate-950 border border-slate-700 rounded-md px-3 py-2 text-[14px] text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500';

const Field: React.FC<{ id: string; label: string; hint?: string; children: React.ReactNode }> = ({ id, label, hint, children }) => (
  <div>
    <label htmlFor={id} className="block text-[13px] font-medium text-slate-300 mb-1.5">{label}</label>
    {children}
    {hint && <p className="mt-1 text-[12px] text-slate-500">{hint}</p>}
  </div>
);

/** What the product is for, shown instead of marketing copy: a short exchange where Azura helps a group plan. */
const SAMPLE = [
  { who: 'Priya', text: 'Cabin is booked for Friday to Sunday.' },
  { who: 'Leo', text: '@ai when should we leave to miss the traffic?' },
  { who: 'Azura', text: 'Leaving before 3pm on Friday avoids most of it. Want me to add the trip to everyone\'s calendar?', ai: true },
];

export const AuthModal: React.FC = () => {
  const [isLogin, setIsLogin] = useState(true);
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
    } finally {
      setIsSubmitting(false);
    }
  };

  const switchMode = (login: boolean) => { setIsLogin(login); setError(null); };

  return (
    <div className="min-h-screen w-full bg-slate-950 grid lg:grid-cols-[1fr_minmax(420px,480px)]">
      <section className="hidden lg:flex flex-col justify-between p-12 border-r border-slate-800 bg-slate-900" aria-hidden>
        <span className="text-[15px] font-semibold tracking-tight text-slate-100">Azura</span>
        <div className="max-w-md">
          <p className="text-[28px] leading-[1.2] font-semibold tracking-tight text-slate-100 mb-8">
            Group chat with an assistant that keeps up with the plan.
          </p>
          <ol className="space-y-4">
            {SAMPLE.map((m) => (
              <li key={m.text} className={m.ai ? 'border-l-2 border-emerald-400/70 pl-4' : 'pl-4'}>
                <span className={`block text-[12px] font-medium mb-0.5 ${m.ai ? 'text-emerald-300' : 'text-slate-400'}`}>{m.who}</span>
                <span className="text-[15px] leading-relaxed text-slate-200">{m.text}</span>
              </li>
            ))}
          </ol>
        </div>
        <p className="text-[12px] text-slate-500">Mention @ai in any room to ask Azura.</p>
      </section>

      <main className="flex items-center justify-center p-6">
        <div className="w-full max-w-sm">
          <h1 className="text-[22px] font-semibold tracking-tight text-slate-50">
            {isLogin ? 'Sign in to Azura' : 'Create your account'}
          </h1>
          <p className="mt-1 mb-7 text-[14px] text-slate-400">
            {isLogin ? 'New here? ' : 'Already have an account? '}
            <button type="button" onClick={() => switchMode(!isLogin)} className="text-blue-400 hover:underline">
              {isLogin ? 'Create an account' : 'Sign in'}
            </button>
          </p>

          {error && (
            <div role="alert" className="mb-5 p-3 rounded-md bg-red-500/10 border border-red-500/25 text-red-300 text-[13px] flex items-start gap-2">
              <AlertCircle className="w-4 h-4 mt-px shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <Field id="auth-username" label="Username">
              <input id="auth-username" type="text" required autoComplete="username" value={username}
                onChange={(e) => setUsername(e.target.value)} className={INPUT} />
            </Field>

            {!isLogin && (
              <Field id="auth-display" label="Display name" hint="Shown to people in your rooms.">
                <input id="auth-display" type="text" required autoComplete="name" value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)} className={INPUT} />
              </Field>
            )}

            {!isLogin && (
              <Field id="auth-email" label="Email">
                <input id="auth-email" type="email" required autoComplete="email" value={email}
                  onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" className={INPUT} />
              </Field>
            )}

            <Field id="auth-password" label="Password" hint={isLogin ? undefined : 'At least 6 characters.'}>
              <input id="auth-password" type="password" required value={password}
                autoComplete={isLogin ? 'current-password' : 'new-password'}
                onChange={(e) => setPassword(e.target.value)} className={INPUT} />
            </Field>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full h-10 mt-2 bg-blue-600 hover:bg-blue-500 text-white text-[14px] font-medium rounded-md flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" aria-label="Working" /> : isLogin ? 'Sign in' : 'Create account'}
            </button>
          </form>
        </div>
      </main>
    </div>
  );
};
