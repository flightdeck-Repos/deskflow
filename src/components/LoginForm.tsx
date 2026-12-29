'use client';

import React, { useState } from 'react';

export interface LoginFormProps {
  onSuccess?: (user: any) => void;
  onSubmitCredentials?: (credentials: { email: string; password: string }) => Promise<{ success: boolean; error?: string }>;
}

export function LoginForm({ onSuccess, onSubmitCredentials }: LoginFormProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError('Please enter your email address.');
      return;
    }
    if (!password) {
      setError('Please enter your password.');
      return;
    }

    setLoading(true);

    try {
      if (onSubmitCredentials) {
        const result = await onSubmitCredentials({ email: trimmedEmail, password });
        if (!result.success) {
          setError(result.error || 'Invalid email or password');
          setLoading(false);
          return;
        }
        if (onSuccess) onSuccess({ email: trimmedEmail });
        return;
      }

      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: trimmedEmail, password })
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        setError(data.error || 'Invalid email or password');
        setLoading(false);
        return;
      }

      if (typeof window !== 'undefined') {
        window.location.href = '/floor-plan';
      }
      if (onSuccess) onSuccess(data.user);
    } catch {
      setError('An unexpected error occurred. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleFillDemo = (demoEmail: string) => {
    setEmail(demoEmail);
    setError(null);
  };

  return (
    <div className="w-full max-w-md mx-auto p-6 sm:p-8 bg-slate-900 border border-slate-800 rounded-2xl shadow-xl text-slate-100">
      <div className="text-center mb-6">
        <div className="w-12 h-12 mx-auto rounded-xl bg-blue-600 flex items-center justify-center font-extrabold text-white text-xl mb-3 shadow">
          DF
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-white">Sign in to DeskFlow</h1>
        <p className="text-xs text-slate-400 mt-1">
          Reserve workspaces, desks, and meeting rooms seamlessly
        </p>
      </div>

      {error && (
        <div
          role="alert"
          data-testid="login-error-alert"
          className="p-3 mb-4 text-xs font-semibold bg-red-950/80 border border-red-700 text-red-200 rounded-lg flex items-center gap-2"
        >
          <span className="text-sm">⚠️</span>
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div>
          <label htmlFor="login-email" className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1">
            Email Address
          </label>
          <input
            id="login-email"
            data-testid="login-email-input"
            type="email"
            autoComplete="email"
            autoFocus
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="employee@deskflow.local"
            className="w-full h-11 px-3.5 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <div>
          <label htmlFor="login-password" className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1">
            Password
          </label>
          <input
            id="login-password"
            data-testid="login-password-input"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            className="w-full h-11 px-3.5 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <button
          type="submit"
          data-testid="login-submit-btn"
          disabled={loading}
          className="w-full h-11 bg-blue-600 hover:bg-blue-500 disabled:bg-blue-800 disabled:opacity-60 text-white font-semibold text-sm rounded-lg transition-colors flex items-center justify-center gap-2"
        >
          {loading ? (
            <>
              <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
              <span>Signing in...</span>
            </>
          ) : (
            'Sign In'
          )}
        </button>
      </form>

      <div className="mt-6 pt-5 border-t border-slate-800">
        <span className="block text-xs uppercase font-semibold text-slate-500 mb-2">
          Demo Accounts:
        </span>
        <div className="flex flex-col gap-2">
          <button
            type="button"
            data-testid="demo-employee-badge"
            onClick={() => handleFillDemo('employee@deskflow.local')}
            className="w-full text-left p-2 rounded-lg bg-slate-800 hover:bg-slate-750 border border-slate-700 text-xs transition flex justify-between items-center"
          >
            <span className="text-slate-300">employee@deskflow.local</span>
            <span className="text-[10px] bg-blue-950 text-blue-300 px-1.5 py-0.5 rounded font-mono">
              Employee
            </span>
          </button>
          <button
            type="button"
            data-testid="demo-manager-badge"
            onClick={() => handleFillDemo('manager@deskflow.local')}
            className="w-full text-left p-2 rounded-lg bg-slate-800 hover:bg-slate-750 border border-slate-700 text-xs transition flex justify-between items-center"
          >
            <span className="text-slate-300">manager@deskflow.local</span>
            <span className="text-[10px] bg-purple-950 text-purple-300 px-1.5 py-0.5 rounded font-mono">
              Workplace Manager
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}

export default LoginForm;
