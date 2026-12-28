/**
 * Safe operator utility to verify SMTP connectivity and check/verify the
 * legitimate administrator email address before setting
 * AUTH_REQUIRE_EMAIL_VERIFICATION=true in production.
 *
 * Usage:
 *   pnpm --filter @cadence/api exec tsx src/scripts/verifyAdminEmail.ts --check-smtp
 *   pnpm --filter @cadence/api exec tsx src/scripts/verifyAdminEmail.ts --send-otp <admin-email>
 *   pnpm --filter @cadence/api exec tsx src/scripts/verifyAdminEmail.ts --confirm-otp <admin-email> <6-digit-code>
 */
import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { eq } from 'drizzle-orm';
import { db, initDatabase } from '../db/index.js';
import { users } from '../db/schema.js';
import { sendEmail, verifyMailerConnection } from '../services/mailer.js';
import { buildVerificationEmailTemplate } from '../services/emailTemplates.js';
import { invalidateOtpChallenge, issueOtpChallenge, verifyAndConsumeOtp } from '../services/otp.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../../../.env') });

async function main() {
  const [command, emailArg, codeArg] = process.argv.slice(2);

  if (command === '--check-smtp') {
    const res = await verifyMailerConnection();
    console.log(res.ok ? 'SMTP connection verified.' : `SMTP verification failed: ${res.error}`);
    process.exit(res.ok ? 0 : 1);
  }

  await initDatabase();

  if (command === '--send-otp' && emailArg) {
    const email = emailArg.toLowerCase().trim();
    const [admin] = await db.select().from(users).where(eq(users.email, email));
    if (!admin || admin.role !== 'admin') {
      console.error('No admin user found for that email.');
      process.exit(1);
    }
    const otp = await issueOtpChallenge({ email, purpose: 'verify_email', userId: admin.id });
    if (!otp.ok) {
      console.error(otp.errorMessage);
      process.exit(1);
    }
    const sendRes = await sendEmail({
      to: email,
      purpose: 'verify_email',
      template: buildVerificationEmailTemplate({ code: otp.code, isExistingUser: true }),
    });
    if (!sendRes.ok) {
      await invalidateOtpChallenge(otp.id);
      console.error(sendRes.errorMessage);
      process.exit(1);
    }
    console.log(`Verification OTP sent to admin account (${email}).`);
    process.exit(0);
  }

  if (command === '--confirm-otp' && emailArg && codeArg) {
    const email = emailArg.toLowerCase().trim();
    const [admin] = await db.select().from(users).where(eq(users.email, email));
    if (!admin || admin.role !== 'admin') {
      console.error('No admin user found for that email.');
      process.exit(1);
    }
    const verifyRes = await verifyAndConsumeOtp({ email, purpose: 'verify_email', code: codeArg });
    if (!verifyRes.ok) {
      console.error(verifyRes.errorMessage);
      process.exit(1);
    }
    const nowIso = new Date().toISOString();
    await db
      .update(users)
      .set({ emailVerified: true, emailVerifiedAt: nowIso })
      .where(eq(users.id, admin.id));
    console.log(`Admin account (${email}) verified at ${nowIso}.`);
    process.exit(0);
  }

  console.log('Usage:');
  console.log('  --check-smtp');
  console.log('  --send-otp <admin-email>');
  console.log('  --confirm-otp <admin-email> <6-digit-code>');
  process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
