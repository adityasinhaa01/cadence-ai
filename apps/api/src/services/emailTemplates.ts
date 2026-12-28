export interface EmailTemplate {
  subject: string;
  text: string;
  html: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function wrapLayout(title: string, bodyHtml: string, footerNote: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)}</title>
</head>
<body style="margin:0;padding:0;background-color:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#18181b;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f4f4f5;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;background-color:#ffffff;border:1px solid #e4e4e7;border-radius:12px;overflow:hidden;">
          <tr>
            <td style="padding:24px 28px 16px 28px;border-bottom:1px solid #f4f4f5;">
              <div style="font-size:18px;font-weight:700;letter-spacing:-0.02em;color:#09090b;">
                Cadence
              </div>
              <div style="font-size:12px;color:#71717a;margin-top:2px;">
                Productivity &amp; Career Workspace
              </div>
            </td>
          </tr>
          <tr>
            <td style="padding:28px;">
              ${bodyHtml}
            </td>
          </tr>
          <tr>
            <td style="padding:16px 28px 24px 28px;background-color:#fafafa;border-top:1px solid #f4f4f5;font-size:12px;line-height:1.5;color:#71717a;">
              ${footerNote}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function otpBlockHtml(code: string): string {
  return `<div style="margin:24px 0;padding:18px 20px;background-color:#f4f4f5;border:1px solid #d4d4d8;border-radius:10px;text-align:center;">
    <div style="font-family:'SFMono-Regular',Consolas,'Liberation Mono',Menlo,monospace;font-size:32px;font-weight:700;letter-spacing:8px;color:#09090b;padding-left:8px;">
      ${escapeHtml(code)}
    </div>
  </div>`;
}

export function buildVerificationEmailTemplate(params: {
  code: string;
  expiryMinutes?: number;
  isExistingUser?: boolean;
}): EmailTemplate {
  const expiryMinutes = params.expiryMinutes ?? 10;
  const heading = params.isExistingUser
    ? 'Verify your Cadence email'
    : 'Confirm your email address';
  const intro = params.isExistingUser
    ? 'Enter this 6-digit verification code to confirm ownership of your Cadence account email address.'
    : 'Use this 6-digit verification code to finish creating your Cadence account.';

  const bodyHtml = `
    <h1 style="margin:0 0 12px 0;font-size:20px;font-weight:600;color:#09090b;">${escapeHtml(heading)}</h1>
    <p style="margin:0;font-size:14px;line-height:1.6;color:#3f3f46;">${escapeHtml(intro)}</p>
    ${otpBlockHtml(params.code)}
    <p style="margin:0 0 12px 0;font-size:13px;line-height:1.5;color:#52525b;">
      This code expires in <strong>${expiryMinutes} minutes</strong> and can only be used once.
    </p>
    <p style="margin:0;font-size:13px;line-height:1.5;color:#52525b;">
      <strong>Security notice:</strong> Never share this code with anyone. Cadence staff will never ask for your verification code.
    </p>`;

  const footerNote =
    'If you did not request this email, you can safely ignore it. No account changes will be made without this code.';

  const text = [
    heading,
    '',
    intro,
    '',
    `Your verification code: ${params.code}`,
    '',
    `This code expires in ${expiryMinutes} minutes and can only be used once.`,
    '',
    'Never share this code with anyone. Cadence staff will never ask for it.',
    'If you did not request this email, you can safely ignore it.',
  ].join('\n');

  return {
    subject: `${params.code} is your Cadence verification code`,
    text,
    html: wrapLayout(heading, bodyHtml, footerNote),
  };
}

export function buildPasswordResetEmailTemplate(params: {
  code: string;
  expiryMinutes?: number;
}): EmailTemplate {
  const expiryMinutes = params.expiryMinutes ?? 10;
  const heading = 'Reset your Cadence password';
  const bodyHtml = `
    <h1 style="margin:0 0 12px 0;font-size:20px;font-weight:600;color:#09090b;">${escapeHtml(heading)}</h1>
    <p style="margin:0;font-size:14px;line-height:1.6;color:#3f3f46;">
      We received a request to reset your Cadence account password. Enter the 6-digit code below to choose a new password.
    </p>
    ${otpBlockHtml(params.code)}
    <p style="margin:0 0 12px 0;font-size:13px;line-height:1.5;color:#52525b;">
      This code expires in <strong>${expiryMinutes} minutes</strong> and can only be used once. Resetting your password will sign out all other active sessions.
    </p>
    <p style="margin:0;font-size:13px;line-height:1.5;color:#52525b;">
      <strong>Security notice:</strong> Never share this code with anyone.
    </p>`;

  const footerNote =
    'If you did not request a password reset, you can safely ignore this email. Your existing password remains unchanged.';

  const text = [
    heading,
    '',
    'We received a request to reset your Cadence password.',
    '',
    `Your password reset code: ${params.code}`,
    '',
    `This code expires in ${expiryMinutes} minutes and can only be used once.`,
    'Resetting your password will sign out all active sessions.',
    '',
    'Never share this code with anyone.',
    'If you did not request a password reset, you can safely ignore this email.',
  ].join('\n');

  return {
    subject: `${params.code} is your Cadence password reset code`,
    text,
    html: wrapLayout(heading, bodyHtml, footerNote),
  };
}

export function buildPasswordChangedEmailTemplate(): EmailTemplate {
  const heading = 'Your Cadence password was changed';
  const timestamp = new Date().toUTCString();
  const bodyHtml = `
    <h1 style="margin:0 0 12px 0;font-size:20px;font-weight:600;color:#09090b;">${escapeHtml(heading)}</h1>
    <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;color:#3f3f46;">
      This is a confirmation that the password for your Cadence account was changed on <strong>${escapeHtml(timestamp)}</strong>.
    </p>
    <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;color:#3f3f46;">
      All previously active sessions have been signed out as a security precaution.
    </p>
    <p style="margin:0;font-size:13px;line-height:1.5;color:#b91c1c;">
      <strong>Did not make this change?</strong> Immediately reset your password again using the Forgot Password flow and review your account email security.
    </p>`;

  const footerNote =
    'This is an automated security notification from Cadence. Please do not reply to this email.';

  const text = [
    heading,
    '',
    `Your Cadence password was changed on ${timestamp}.`,
    'All previously active sessions have been signed out.',
    '',
    'If you did not make this change, immediately reset your password using Forgot Password and secure your email account.',
  ].join('\n');

  return {
    subject: 'Security alert: Your Cadence password was changed',
    text,
    html: wrapLayout(heading, bodyHtml, footerNote),
  };
}
