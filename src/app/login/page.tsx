import React from 'react';
import LoginForm from '../../components/LoginForm';

export const metadata = {
  title: 'Sign In - DeskFlow',
  description: 'Sign in with demo credentials to access DeskFlow interactive office floor plan.'
};

export default function LoginPage() {
  return (
    <main className="min-h-screen bg-slate-950 flex flex-col justify-center items-center px-4 py-8">
      <LoginForm />
    </main>
  );
}
