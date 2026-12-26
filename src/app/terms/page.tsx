import React from 'react';
import Link from 'next/link';

export const metadata = {
  title: 'Terms of Service — Exocortex',
};

export default function TermsOfServicePage() {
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
          <h1 className="text-3xl md:text-4xl font-serif font-bold">Terms of Service</h1>
          <p className="text-sm text-white/60">
            Clear terms governing use of Exocortex.
          </p>
        </header>

        <section className="space-y-6 text-sm text-white/75 leading-relaxed">
          <div className="space-y-2">
            <h2 className="text-lg font-serif font-semibold text-white">1. Your Content Remains Yours</h2>
            <p>
              You retain full ownership of all notes, client briefs, files, and metadata you enter into Exocortex. You grant Exocortex only the limited technical permission necessary to store, index, and display your content back to you.
            </p>
          </div>

          <div className="space-y-2">
            <h2 className="text-lg font-serif font-semibold text-white">2. Verify High-Stakes Information Against Receipts</h2>
            <p>
              Exocortex is designed to surface verbatim source receipts alongside summaries, numeric shifts, and open promises. However, automated extraction and optional third-party AI phrasing can still make mistakes or miss context. Always verify critical legal, financial, medical, or contractual figures against the linked verbatim receipt before acting on them.
            </p>
          </div>

          <div className="space-y-2">
            <h2 className="text-lg font-serif font-semibold text-white">3. Acceptable Use &amp; Security</h2>
            <p>
              You are responsible for keeping your account credentials and encrypted vault recovery keys safe. Do not attempt to probe, bypass access controls, disrupt service availability, or store unlawful content.
            </p>
          </div>

          <div className="space-y-2">
            <h2 className="text-lg font-serif font-semibold text-white">4. Paid Subscriptions &amp; Cancellation</h2>
            <p>
              Exocortex Local Vault is free. Optional Pro Cloud Sync subscriptions renew monthly via Stripe and may be canceled at any time before the next billing cycle. Exporting your data and deleting your account remain available regardless of plan tier.
            </p>
          </div>

          <div className="space-y-2">
            <h2 className="text-lg font-serif font-semibold text-white">5. Service Availability &amp; Liability</h2>
            <p>
              Exocortex is provided &ldquo;as is&rdquo; without warranties of uninterrupted availability. Because browser storage can be cleared by your OS or browser settings, we recommend downloading periodic encrypted <code className="font-mono text-xs text-white/90">.exocortex</code> or JSON backups from Settings. To the fullest extent permitted by law, total liability is limited to the subscription fees paid by you in the preceding 12 months.
            </p>
          </div>
        </section>

        <footer className="pt-6 border-t border-white/10 flex gap-4 text-xs font-mono text-white/45">
          <Link href="/privacy" className="hover:text-white">Privacy Policy</Link>
          <Link href="/welcome" className="hover:text-white">Overview</Link>
          <Link href="/settings" className="hover:text-white">Settings</Link>
        </footer>
      </div>
    </main>
  );
}
