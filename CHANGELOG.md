# Changelog

## v0.1.6 (Unreleased — Prepared for Approval)

### Security & Authentication
- Mandatory 6-digit email OTP verification via Gmail SMTP + Nodemailer behind a provider-independent `MailerService`.
- Account pre-hijacking prevention using `pending_registrations` bound to OTP challenges (`pendingId`).
- Chained legacy account takeover blocked: existing unverified accounts require **both** valid credentials (password or matching session) and email OTP before verifying, and never receive a session token from `verify-email` alone.
- Self-service forgot-password / reset-password restricted to verified accounts with uniform anti-enumeration responses, full session revocation, and security alert emails.
- Password policy upgraded to 8–128 characters with passphrase support, local common-password denylist, async `scrypt`, and dummy timing-equalized verification.
- Session tokens hashed at rest (`sha256:<hex>`) with backward compatibility for staged rollout.
- Persistent DB-backed atomic rate limiting (`auth_rate_limits`) and configurable global daily email budget (`EMAIL_DAILY_LIMIT`).
- Strict fail-closed production CORS allowlist (`https://cadence-ai-plum.vercel.app,https://localhost`) rejecting `*`, `null`, and untrusted origins.
- Hop-limited Fastify `trustProxy` predicate (default: `1` for Heroku router) to prevent spoofed `X-Forwarded-For` rate-limit bypasses.
- Configurable 7-day verification grace period (`AUTH_VERIFICATION_GRACE_START`, inactive by default) and `GET /api/version` minimum-supported-version metadata endpoint.

### Bug Fixes & Notification Improvements
- **Duplicate Android notifications fixed:** Made Firebase FCM authoritative on Android, cancelled legacy local reminder IDs (`9100..9199`) on app start/registration/token refresh, and prevented duplicate local firing in `fireNotification` when FCM is registered.
- **Android Account Hub drawer gesture fixed:** Switched to `useMotionValue` + `useTransform` synced backdrop opacity with `dragDirectionLock`, `onPointerCancel`, and explicit spring/ease snapping so the drawer always snaps fully open or fully closed.
- **Today task completion counter fixed:** Extracted shared authoritative `computeTaskSummary` helper that counts only persisted `status === 'completed'`, keeps expired-but-unfinished tasks visible as overdue/incomplete, and deduplicates by ID.
- **API connection statuses separated:** Replaced misleading green "API Connected" label in Settings with separate **Cadence Backend**, **Gemini AI**, and **Firecrawl** statuses plus live **Test** buttons (`POST /api/settings/test-connection`).
- **Playful Hinglish notifications added:** Added Roman-script Hinglish notification tone (`hinglish`) with multiple variants per category while keeping security/OTP/auth emails strictly professional.

### Release Engineering
- Version bumped to `0.1.6` (Android `versionCode` `106`, `com.cadence.app`, permanent release signing preserved).
- Backward-compatible idempotent DB migrations for SQLite, PostgreSQL, and Turso.
