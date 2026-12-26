'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import { setStorageMode } from '@/lib/local-runtime/local-brain-client';

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ text: string; type: 'success' | 'error' | 'info' } | null>(null);

  const handleContinueLocally = () => {
    setStorageMode('local');
    window.location.assign('/brief');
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
    <div className="min-h-screen bg-[#040507] text-[#f5f4f0] flex flex-col items-center justify-center p-4 relative overflow-hidden">
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 60% 45% at 50% 0%, rgba(125,211,252,0.08) 0%, rgba(4,5,7,0) 70%)',
        }}
      />
      <div className="w-full max-w-sm relative z-10">
        <div className="text-center mb-9">
          <Link href="/" className="inline-flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.26em] text-white/50 hover:text-white mb-3 transition-colors">
            <span className="h-1.5 w-1.5 rounded-full bg-sky-300" />
            <span>EXOCORTEX</span>
          </Link>
          <h1 className="font-serif text-5xl font-normal tracking-[-0.02em] text-[#f5f4f0] mb-2">
            Sign in
          </h1>
          <p className="text-white/55 text-sm font-light">
            Private memory &amp; receipt-backed briefs
          </p>
        </div>

        <div className="obsidian-glass specular-top rounded-[26px] p-6">
          {message && (
            <div className={`p-3 rounded-xl mb-4 text-xs font-mono ${
              message.type === 'success'
                ? 'bg-emerald-400/12 border border-emerald-300/30 text-emerald-200'
                : message.type === 'error'
                ? 'bg-rose-500/15 border border-rose-400/30 text-rose-200'
                : 'bg-amber-400/12 border border-amber-300/30 text-amber-200'
            }`}>
              {message.text}
            </div>
          )}

          {process.env.NODE_ENV === 'development' && (
            <div className="mb-6 pb-6 border-b border-white/[0.08] text-center">
              <a
                href="/api/auth/dev-login"
                className="inline-flex items-center justify-center gap-2 w-full bg-sky-400/15 hover:bg-sky-400/25 border border-sky-300/35 text-sky-200 font-mono text-xs py-2.5 px-4 rounded-full transition-all"
              >
                <span className="font-medium tracking-wider">1-Click Local Sign-In</span>
              </a>
              <span className="block text-[10px] text-white/40 mt-1.5 font-mono">Instant local development bypass</span>
            </div>
          )}

          <form onSubmit={handleMagicLink} className="space-y-4 mb-5">
            <div>
              <label className="block text-[11px] font-mono uppercase tracking-wider text-white/50 mb-2">
                Email address
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                required
                className="w-full bg-black/50 border border-white/12 rounded-xl px-4 py-2.5 text-[#f5f4f0] placeholder-white/30 focus:outline-none focus:border-sky-300/50 transition-colors text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full bg-[#f5f4f0] text-[#040507] font-medium py-2.5 rounded-full hover:bg-white disabled:opacity-50 transition-all text-sm shadow-[0_0_24px_rgba(245,244,240,0.16)]"
            >
              {loading ? 'Sending Magic Link...' : 'Send Magic Link'}
            </button>
          </form>

          <p className="text-center text-xs text-white/40 font-light">
            A passwordless link will be sent directly to your inbox.
          </p>

          <div className="mt-5 pt-5 border-t border-white/[0.08]">
            <button
              type="button"
              onClick={handleContinueLocally}
              className="w-full py-2.5 rounded-full bg-white/[0.05] hover:bg-white/[0.11] border border-white/12 text-white/80 hover:text-white text-xs font-mono transition-colors"
            >
              Continue Locally on This Device (No Account)
            </button>
          </div>
        </div>

        <div className="mt-6 flex items-center justify-center gap-5 text-[11px] font-mono text-white/40">
          <Link href="/welcome" className="hover:text-white transition-colors">Overview</Link>
          <Link href="/privacy" className="hover:text-white transition-colors">Privacy</Link>
          <Link href="/terms" className="hover:text-white transition-colors">Terms</Link>
        </div>
      </div>
    </div>
  );
}
