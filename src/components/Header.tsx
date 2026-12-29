'use client';

import React from 'react';

export interface HeaderProps {
  user?: {
    name?: string;
    email?: string;
    role?: string;
  } | null;
  onSignOut?: () => void | Promise<void>;
}

export function Header({ user, onSignOut }: HeaderProps) {
  const handleSignOutClick = async () => {
    if (onSignOut) {
      await onSignOut();
      return;
    }

    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // Continue navigation even if network error occurs
    } finally {
      if (typeof window !== 'undefined') {
        localStorage.removeItem('token');
        window.location.href = '/login';
      }
    }
  };

  return (
    <header className="bg-slate-900 border-b border-slate-800 px-4 md:px-8 py-3.5 flex items-center justify-between">
      <div className="flex items-center gap-3">
        <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center font-bold text-white shadow-sm">
          DF
        </div>
        <div>
          <span className="font-extrabold text-white text-lg tracking-tight">DeskFlow</span>
          <span className="hidden sm:inline-block ml-2 text-xs bg-slate-800 text-slate-400 px-2 py-0.5 rounded border border-slate-700">
            Workspace Hub
          </span>
        </div>
      </div>

      <div className="flex items-center gap-4">
        {user && (
          <div className="hidden sm:flex flex-col text-right">
            <span className="text-sm font-semibold text-slate-200">{user.name || user.email}</span>
            <span className="text-xs text-slate-400 capitalize">{user.role || 'Member'}</span>
          </div>
        )}

        <button
          type="button"
          data-testid="sign-out-btn"
          onClick={handleSignOutClick}
          className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white border border-slate-700 transition"
        >
          Sign Out
        </button>
      </div>
    </header>
  );
}

export default Header;
