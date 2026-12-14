export interface CloudflareSendEmailBinding {
  send(message: {
    from: string | { email: string; name?: string };
    to: string | string[];
    subject: string;
    text?: string;
    html?: string;
  }): Promise<{ messageId?: string } | void>;
}

export interface EmailEnv {
  EMAIL?: CloudflareSendEmailBinding;
  RESEND_API_KEY?: string;
  EMAIL_FROM?: string;
  APP_NAME?: string;
  DEV_MODE?: string;
}

export interface EmailDeliveryResult {
  delivery: 'cloudflare-email' | 'resend' | 'dev-preview';
  messageId?: string;
}

function parseFromHeader(raw: string): { email: string; name?: string } {
  const match = /^(.+?)\s*<([^<>]+)>$/.exec(raw.trim());
  if (match) {
    return {
      name: match[1].trim().replace(/^["']|["']$/g, ''),
      email: match[2].trim(),
    };
  }
  return { email: raw.trim() };
}

async function deliverEmail(
  env: EmailEnv,
  payload: { to: string; subject: string; html: string; text: string }
): Promise<EmailDeliveryResult> {
  const fromRaw =
    env.EMAIL_FROM?.trim() || 'Kalemlique <noreply@mail.uluckaymak.com>';

  // 1. Native Cloudflare Email Sending binding (zero external service / API key)
  if (env.EMAIL && typeof env.EMAIL.send === 'function') {
    const parsedFrom = parseFromHeader(fromRaw);
    try {
      const res = await env.EMAIL.send({
        from: parsedFrom.name
          ? { email: parsedFrom.email, name: parsedFrom.name }
          : parsedFrom.email,
        to: payload.to,
        subject: payload.subject,
        html: payload.html,
        text: payload.text,
      });
      return {
        delivery: 'cloudflare-email',
        messageId:
          res && typeof res === 'object' && 'messageId' in res
            ? res.messageId
            : undefined,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      // If Resend fallback is configured, try it before failing
      if (!env.RESEND_API_KEY?.trim()) {
        throw new Error(`Cloudflare Email Sending error: ${msg}`);
      }
    }
  }

  // 2. Optional Resend API fallback
  const apiKey = env.RESEND_API_KEY?.trim();
  if (apiKey) {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromRaw,
        to: [payload.to],
        subject: payload.subject,
        html: payload.html,
        text: payload.text,
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Resend API error (${res.status}): ${errText.slice(0, 200)}`);
    }

    const data = (await res.json().catch(() => ({}))) as { id?: string };
    return { delivery: 'resend', messageId: data.id };
  }

  // 3. Local dev-preview mode
  if (env.DEV_MODE === 'true') {
    console.log(
      JSON.stringify({
        level: 'info',
        event: 'email.dev_preview',
        to: payload.to,
        subject: payload.subject,
        text: payload.text,
      })
    );
    return { delivery: 'dev-preview' };
  }

  throw new Error(
    'Email provider is not configured (missing Cloudflare EMAIL binding or RESEND_API_KEY).'
  );
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export async function sendOtpEmail(
  env: EmailEnv,
  params: { email: string; code: string; locale: 'tr' | 'en' }
): Promise<EmailDeliveryResult> {
  const appName = env.APP_NAME || 'Kalemlique';
  const isEn = params.locale === 'en';
  const subject = isEn
    ? `${params.code} is your ${appName} verification code`
    : `${params.code} — ${appName} giriş doğrulama kodunuz`;

  const text = isEn
    ? `Your ${appName} verification code is: ${params.code}\n\nThis code expires in 10 minutes. If you did not request this, you may safely ignore this email.`
    : `${appName} giriş doğrulama kodunuz: ${params.code}\n\nBu kod 10 dakika boyunca geçerlidir. Bu talebi siz oluşturmadıysanız bu e-postayı göz ardı edebilirsiniz.`;

  const html = `
    <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;max-width:460px;margin:0 auto;padding:24px;color:#1f1c14;">
      <h2 style="margin:0 0 4px;font-size:18px;">${escapeHtml(appName)}</h2>
      <p style="margin:0 0 16px;font-size:12px;color:#7c7468;">Local-First Collaborative Workspace</p>
      <p style="margin:0 0 16px;font-size:14px;line-height:1.5;color:#4a453c;">
        ${
          isEn
            ? 'Enter the 6-digit verification code below to complete sign-in:'
            : 'Oturum açma işlemini tamamlamak için aşağıdaki 6 haneli doğrulama kodunu girin:'
        }
      </p>
      <div style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:28px;font-weight:700;letter-spacing:0.25em;padding:16px 20px;background:#f5efe8;border:1px solid #e2d5c7;border-radius:10px;text-align:center;color:#b85332;">
        ${escapeHtml(params.code)}
      </div>
      <p style="margin:16px 0 0;font-size:12px;color:#7c7468;">
        ${
          isEn
            ? 'Valid for 10 minutes. Do not share this code with anyone.'
            : '10 dakika boyunca geçerlidir. Bu kodu kimseyle paylaşmayın.'
        }
      </p>
    </div>
  `.trim();

  return deliverEmail(env, { to: params.email, subject, html, text });
}

export async function sendVaultInviteEmail(
  env: EmailEnv,
  params: {
    email: string;
    vaultName: string;
    permission: string;
    inviterName: string;
    inviteToken: string;
    message?: string;
    locale: 'tr' | 'en';
  }
): Promise<EmailDeliveryResult> {
  const appName = env.APP_NAME || 'Kalemlique';
  const isEn = params.locale === 'en';
  const subject = isEn
    ? `${params.inviterName} invited you to "${params.vaultName}" Teamspace on ${appName}`
    : `${params.inviterName} sizi ${appName} üzerindeki "${params.vaultName}" Teamspace alanına davet etti`;

  const text = isEn
    ? `${params.inviterName} invited you to join the "${params.vaultName}" local-first Teamspace as ${params.permission}.${
        params.message ? `\n\n"${params.message}"` : ''
      }\n\nInvite Code: ${params.inviteToken}\n\nOpen ${appName} with ${params.email} to accept this invitation.`
    : `${params.inviterName} sizi "${params.vaultName}" yerel öncelikli Teamspace çalışma alanına ${params.permission} yetkisiyle davet etti.${
        params.message ? `\n\n"${params.message}"` : ''
      }\n\nDavet Kodu: ${params.inviteToken}\n\n${appName} uygulamasında ${params.email} ile oturum açarak daveti tek tıkla kabul edebilirsiniz.`;

  const html = `
    <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;max-width:480px;margin:0 auto;padding:24px;color:#1f1c14;">
      <h2 style="margin:0 0 4px;font-size:18px;">${escapeHtml(appName)}</h2>
      <p style="margin:0 0 14px;font-size:12px;color:#7c7468;">Local-First Collaborative Workspace</p>
      <p style="margin:0 0 12px;font-size:14px;line-height:1.5;color:#4a453c;">
        ${
          isEn
            ? `<strong>${escapeHtml(params.inviterName)}</strong> invited you to join <strong>${escapeHtml(params.vaultName)}</strong> Teamspace as <strong>${escapeHtml(params.permission)}</strong>.`
            : `<strong>${escapeHtml(params.inviterName)}</strong> sizi <strong>${escapeHtml(params.vaultName)}</strong> Teamspace çalışma alanına <strong>${escapeHtml(params.permission)}</strong> yetkisiyle davet etti.`
        }
      </p>
      ${
        params.message
          ? `<blockquote style="margin:0 0 16px;padding:10px 14px;border-left:3px solid #c4623f;background:#faf6f2;color:#3d3830;font-size:13px;">${escapeHtml(params.message)}</blockquote>`
          : ''
      }
      <div style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:15px;font-weight:600;padding:12px 16px;background:#f5efe8;border:1px solid #e2d5c7;border-radius:8px;text-align:center;color:#b85332;">
        ${escapeHtml(params.inviteToken)}
      </div>
      <p style="margin:14px 0 0;font-size:12px;color:#7c7468;">
        ${
          isEn
            ? `Open ${escapeHtml(appName)} and sign in with ${escapeHtml(params.email)} to accept this invitation.`
            : `${escapeHtml(appName)} uygulamasında ${escapeHtml(params.email)} ile oturum açarak daveti kabul edebilirsiniz.`
        }
      </p>
    </div>
  `.trim();

  return deliverEmail(env, { to: params.email, subject, html, text });
}
