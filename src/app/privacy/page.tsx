import React from 'react';
import Link from 'next/link';

export const metadata = {
  title: 'Privacy Policy — Exocortex',
};

export default function PrivacyPolicyPage() {
  return (
    <main className="min-h-screen bg-[#07070c] text-white px-5 py-12">
      <div className="max-w-3xl mx-auto space-y-8">
        <div className="flex items-center justify-between border-b border-white/10 pb-5">
          <Link href="/welcome" className="text-xs font-mono text-cyan-300 hover:text-cyan-200">
            &larr; Back to Exocortex
          </Link>
          <span className="text-xs font-mono text-white/40">Last updated: December 26, 2026</span>
        </div>

        <header className="space-y-2">
          <h1 className="text-3xl md:text-4xl font-serif font-bold">Privacy Policy</h1>
          <p className="text-sm text-white/60">
            Plain-English explanation of what Exocortex stores, where your notes live, and how you can export or permanently delete them.
          </p>
        </header>

        <section className="space-y-6 text-sm text-white/75 leading-relaxed">
          <div className="space-y-2">
            <h2 className="text-lg font-serif font-semibold text-white">1. Two Storage Modes — You Choose</h2>
            <p>
              <strong>Local-First Offline Mode:</strong> When Local-First Mode is enabled, your notes, entities, links, and pre-call briefs are stored strictly inside your browser&apos;s local IndexedDB storage. Exocortex does not transmit those notes to our servers unless you explicitly click Cloud Sync.
            </p>
            <p>
              <strong>Cloud Sync Mode:</strong> When you create an account and use Cloud Sync, your email address and the notes, entities, facts, and connections you choose to log are stored in a Row-Level-Security (RLS) isolated PostgreSQL database (Supabase) scoped to your account ID.
            </p>
          </div>

          <div className="space-y-2">
            <h2 className="text-lg font-serif font-semibold text-white">2. No Selling Data &amp; No Training Shared Models</h2>
            <p>
              We never sell your notes or client records to advertisers or data brokers, and we never pool customer notes to train shared AI models.
            </p>
            <p>
              Deterministic pre-call briefs, numeric/date recall, and duplicate auditing run without calling external AI providers. If you choose to configure an optional third-party LLM provider (such as OpenAI, Anthropic, DeepSeek, or Groq) in Settings, relevant query context is sent to that provider under your configured key and that provider&apos;s API privacy terms.
            </p>
          </div>

          <div className="space-y-2">
            <h2 className="text-lg font-serif font-semibold text-white">3. Payments &amp; Billing</h2>
            <p>
              When paid plans are enabled, subscription payments are processed by Stripe. Exocortex never sees or stores your credit card number; we store only your plan tier, subscription status, and Stripe customer/subscription identifiers.
            </p>
          </div>

          <div className="space-y-2">
            <h2 className="text-lg font-serif font-semibold text-white">4. Export &amp; Permanent Account Deletion</h2>
            <p>
              You own 100% of your data. At any time in <Link href="/settings" className="text-cyan-300 underline">Settings</Link>, you can:
            </p>
            <ul className="list-disc pl-5 space-y-1">
              <li>Download your full archive as JSON, an Obsidian Markdown `.zip`, or a client-side AES-256-GCM encrypted `.exocortex` file.</li>
              <li>Wipe your local browser IndexedDB vault in one click.</li>
              <li>Permanently delete your cloud account and all associated rows across every database table via the Danger Zone in Settings (calling <code className="font-mono text-xs text-white/90">DELETE /api/account</code>).</li>
            </ul>
          </div>

          <div className="space-y-2">
            <h2 className="text-lg font-serif font-semibold text-white">5. Contact</h2>
            <p>
              Questions, data requests, or security reports can be submitted via the project repository issues or the contact email configured on your deployment.
            </p>
          </div>
        </section>

        <footer className="pt-6 border-t border-white/10 flex gap-4 text-xs font-mono text-white/45">
          <Link href="/terms" className="hover:text-white">Terms of Service</Link>
          <Link href="/welcome" className="hover:text-white">Overview</Link>
          <Link href="/settings" className="hover:text-white">Settings</Link>
        </footer>
      </div>
    </main>
  );
}
