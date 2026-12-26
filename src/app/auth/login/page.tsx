'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { setStorageMode } from '@/lib/local-runtime/local-brain-client';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ text: string; type: 'success' | 'error' | 'info' } | null>(null);

  const handleContinueLocally = () => {
    setStorageMode('local');
    router.push('/brief');
  };

  const handleMagicLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email) return;

    if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
      setMessage({
        text: 'Supabase credentials are not configured yet in .env.local or Vercel.',
        type: 'info'
      });
      return;
    }

    setLoading(true);
    setMessage(null);

    try {
      const supabase = createClient();
      const { error } = await supabase.auth.signInWithOtp({
        email,
        options: {
          emailRedirectTo: `${window.location.origin}/auth/callback`,
        },
      });

      if (error) {
        setMessage({ text: error.message, type: 'error' });
      } else {
        setMessage({
          text: 'Check your email for the magic link to log in!',
          type: 'success',
        });
      }
    } catch (err: any) {
      setMessage({ text: err.message || 'Failed to send magic link', type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0a0a0f] text-white flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <div className="text-center mb-10">
          <h1 className="font-serif text-4xl mb-2">Exocortex</h1>
          <p className="text-white/50 text-sm">Confidential pre-call briefs &amp; receipt-backed notes</p>
        </div>
        
        <div className="bg-white/5 border border-white/10 rounded-2xl p-6 shadow-2xl backdrop-blur-xl">
          {message && (
            <div className={`p-3 rounded-xl mb-4 text-xs font-mono ${
              message.type === 'success' 
                ? 'bg-emerald-500/20 border border-emerald-500/30 text-emerald-300' 
                : message.type === 'error'
                ? 'bg-red-500/20 border border-red-500/30 text-red-300'
                : 'bg-amber-500/20 border border-amber-500/30 text-amber-300'
            }`}>
              {message.text}
            </div>
          )}

          {process.env.NODE_ENV === 'development' && (
            <div className="mb-6 pb-6 border-b border-white/10 text-center">
              <a
                href="/api/auth/dev-login"
                className="inline-flex items-center justify-center gap-2 w-full bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/40 text-cyan-300 font-mono text-xs py-2.5 px-4 rounded-lg transition-all shadow-[0_0_15px_rgba(6,182,212,0.15)]"
              >
                <span>⚡</span>
                <span className="font-semibold tracking-wider">1-Click Local Sign-In</span>
              </a>
              <span className="block text-[10px] text-white/40 mt-1.5 font-mono">Instant local development bypass</span>
            </div>
          )}

          <form onSubmit={handleMagicLink} className="space-y-4 mb-6">
            <div>
              <label className="block text-sm text-white/70 mb-2">Email address</label>
              <input 
                type="email" 
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com" 
                required
                className="w-full bg-black/50 border border-white/10 rounded-lg px-4 py-2.5 text-white placeholder-white/30 focus:outline-none focus:border-indigo-500 transition-colors text-sm"
              />
            </div>
            <button 
              type="submit"
              disabled={loading}
              className="w-full bg-white text-black font-medium py-2.5 rounded-lg hover:bg-white/90 disabled:opacity-50 transition-colors text-sm"
            >
              {loading ? 'Sending Magic Link...' : 'Send Magic Link'}
            </button>
          </form>
          
          <p className="text-center text-xs text-white/40">
            A passwordless login link will be sent directly to your inbox.
          </p>

          <div className="mt-5 pt-5 border-t border-white/10">
            <button
              type="button"
              onClick={handleContinueLocally}
              className="w-full py-2.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/30 text-emerald-200 text-xs font-mono transition-colors"
            >
              Continue Locally on This Device (No Account)
            </button>
          </div>
        </div>

        <div className="mt-6 flex items-center justify-center gap-4 text-[11px] font-mono text-white/40">
          <Link href="/welcome" className="hover:text-white transition-colors">Overview</Link>
          <Link href="/privacy" className="hover:text-white transition-colors">Privacy</Link>
          <Link href="/terms" className="hover:text-white transition-colors">Terms</Link>
        </div>
      </div>
    </div>
  );
}
