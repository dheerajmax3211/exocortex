import type { ClientMeetingBrief } from '@/lib/neuro-symbolic/meeting-brief';

function escapeHtml(s: string): string {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export interface PreCallEmailDraft {
  subject: string;
  html: string;
  text: string;
  clientCount: number;
}

export function isEmailDeliveryConfigured(): boolean {
  return Boolean((process.env.RESEND_API_KEY || '').trim());
}

/**
 * Renders a crisp, receipt-backed Pre-Call Brief Email (both HTML & plain text)
 * with a direct 1-click post-call voice/text dump link for each client.
 */
export function buildPreCallDigestEmail(params: {
  userName: string;
  briefs: ClientMeetingBrief[];
  appOrigin: string;
  mode?: 'morning' | 'pre_call';
}): PreCallEmailDraft {
  const items = params.briefs.slice(0, 5);
  const mode = params.mode || 'morning';
  const origin = params.appOrigin.replace(/\/+$/, '');

  const lead = items[0];
  const subject =
    mode === 'pre_call' && lead
      ? `Pre-Call Brief: ${lead.clientName} — ${lead.openPromises.length} open promise${lead.openPromises.length === 1 ? '' : 's'}`
      : items.length === 1
        ? `Exocortex Pre-Call Brief: ${lead.clientName}`
        : `Exocortex Daily Pre-Call Brief (${items.length} clients)`;

  const textLines: string[] = [
    `Good day ${params.userName},`,
    '',
    items.length === 0
      ? 'No upcoming client calls matched your notes today.'
      : `Here are your receipt-backed pre-call briefs (${items.length}):`,
    '',
  ];

  const htmlCards: string[] = [];

  for (const b of items) {
    const logUrl = `${origin}/brief?client=${encodeURIComponent(b.clientName)}`;
    const callWhen = b.nextCalendarMeeting
      ? `${b.nextCalendarMeeting.title} (${new Date(b.nextCalendarMeeting.startAt).toLocaleString()})`
      : b.nextMeeting
        ? `${b.nextMeeting.countdownLabel} (${b.nextMeeting.dueDate})`
        : `Last met ${b.lastSeenDate}`;

    textLines.push(`=== ${b.clientName}${b.roleOrOrg ? ` (${b.roleOrOrg})` : ''} · ${callWhen} ===`);
    if (b.lastDiscussed) {
      textLines.push(`Last Discussed [${b.lastDiscussed.date}]: "${b.lastDiscussed.quote}"`);
    }
    if (b.openPromises.length > 0) {
      textLines.push('Open Promises:');
      for (const p of b.openPromises.slice(0, 4)) {
        textLines.push(`  - [${p.owner === 'you' ? 'You' : b.clientName} · ${p.date}] ${p.text}`);
      }
    }
    if (b.whatChanged.length > 0) {
      textLines.push('What Changed:');
      for (const c of b.whatChanged.slice(0, 4)) {
        textLines.push(
          `  - ${c.metric}: ${c.previousValue} (${c.previousDate}) -> ${c.latestValue} (${c.latestDate})${c.deltaLabel ? ` [${c.deltaLabel}]` : ''}`
        );
      }
    }
    textLines.push(`Log post-call note: ${logUrl}`);
    textLines.push('');

    const promisesHtml =
      b.openPromises.length === 0
        ? '<p style="color:#94a3b8;font-size:13px;margin:4px 0;">No open promises detected.</p>'
        : `<ul style="margin:6px 0;padding-left:18px;color:#fef3c7;font-size:13px;">${b.openPromises
            .slice(0, 4)
            .map(
              (p) =>
                `<li style="margin-bottom:4px;"><strong>${escapeHtml(
                  p.owner === 'you' ? 'You' : b.clientName
                )} (${escapeHtml(p.date)}):</strong> ${escapeHtml(p.text)}</li>`
            )
            .join('')}</ul>`;

    const changesHtml =
      b.whatChanged.length === 0
        ? ''
        : `<div style="margin-top:12px;">
            <div style="font-size:11px;text-transform:uppercase;letter-spacing:0.08em;color:#34d399;font-family:monospace;">What Changed</div>
            <ul style="margin:6px 0;padding-left:18px;color:#e2e8f0;font-size:13px;">
              ${b.whatChanged
                .slice(0, 4)
                .map(
                  (c) =>
                    `<li><strong>${escapeHtml(c.metric)}:</strong> ${escapeHtml(c.previousValue)} &rarr; <strong>${escapeHtml(
                      c.latestValue
                    )}</strong>${c.deltaLabel ? ` (${escapeHtml(c.deltaLabel)})` : ''}</li>`
                )
                .join('')}
            </ul>
          </div>`;

    htmlCards.push(`
      <div style="background:#10101a;border:1px solid #1e293b;border-radius:14px;padding:18px;margin-bottom:16px;">
        <div style="display:flex;justify-content:space-between;align-items:baseline;">
          <h2 style="margin:0;color:#ffffff;font-size:18px;font-family:Georgia,serif;">${escapeHtml(b.clientName)}</h2>
          <span style="font-size:11px;color:#22d3ee;font-family:monospace;">${escapeHtml(callWhen)}</span>
        </div>
        ${b.roleOrOrg ? `<div style="color:#94a3b8;font-size:12px;margin-top:2px;">${escapeHtml(b.roleOrOrg)}</div>` : ''}
        ${
          b.lastDiscussed
            ? `<div style="margin-top:12px;">
                <div style="font-size:11px;text-transform:uppercase;letter-spacing:0.08em;color:#38bdf8;font-family:monospace;">Last Discussed · Receipt ${escapeHtml(
                  b.lastDiscussed.date
                )}</div>
                <p style="margin:6px 0 0;color:#e2e8f0;font-size:13px;line-height:1.5;border-left:2px solid #22d3ee;padding-left:10px;">&ldquo;${escapeHtml(
                  b.lastDiscussed.quote
                )}&rdquo;</p>
              </div>`
            : ''
        }
        <div style="margin-top:12px;">
          <div style="font-size:11px;text-transform:uppercase;letter-spacing:0.08em;color:#fbbf24;font-family:monospace;">Open Promises</div>
          ${promisesHtml}
        </div>
        ${changesHtml}
        <div style="margin-top:14px;">
          <a href="${escapeHtml(
            logUrl
          )}" style="display:inline-block;padding:8px 14px;background:#22d3ee;color:#020617;text-decoration:none;border-radius:8px;font-size:12px;font-weight:700;">Log 60s Post-Call Note &rarr;</a>
        </div>
      </div>
    `);
  }

  const html = `<!doctype html>
<html>
  <body style="margin:0;padding:24px;background:#07070c;color:#ffffff;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;">
    <div style="max-width:600px;margin:0 auto;">
      <div style="font-size:11px;font-family:monospace;letter-spacing:0.15em;text-transform:uppercase;color:#22d3ee;">Exocortex · Confidential Pre-Call Brief</div>
      <h1 style="margin:6px 0 18px;font-size:24px;font-family:Georgia,serif;">Walk into your next call prepared.</h1>
      ${htmlCards.join('\n') || '<p style="color:#94a3b8;font-size:14px;">No client briefs queued yet.</p>'}
      <p style="font-size:11px;color:#64748b;margin-top:20px;">Zero meeting bots. Every line links directly to your own recorded notes. Manage alerts in <a href="${escapeHtml(
        origin
      )}/settings" style="color:#38bdf8;">Settings</a>.</p>
    </div>
  </body>
</html>`;

  return {
    subject,
    html,
    text: textLines.join('\n'),
    clientCount: items.length,
  };
}

export async function sendPreCallEmailViaResend(params: {
  to: string;
  draft: PreCallEmailDraft;
  fetchImpl?: typeof fetch;
}): Promise<{ sent: boolean; id?: string; error?: string }> {
  const apiKey = (process.env.RESEND_API_KEY || '').trim();
  const from = (process.env.EMAIL_FROM || 'Exocortex Briefs <briefs@exocortex.app>').trim();
  if (!apiKey) {
    return { sent: false, error: 'RESEND_API_KEY is not configured.' };
  }

  const fetchFn = params.fetchImpl || fetch;
  const res = await fetchFn('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from,
      to: [params.to],
      subject: params.draft.subject,
      html: params.draft.html,
      text: params.draft.text,
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    return { sent: false, error: data?.message || `Resend failed (${res.status})` };
  }
  return { sent: true, id: String(data?.id || '') };
}
