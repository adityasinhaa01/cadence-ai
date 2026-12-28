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
- Configurable 7-day verification grace period (`AUTH_VERIFICATION_GRACE_START`, inactive by default) integrated into `requireUser`, `GET /api/auth/me`, and the dismissible in-app `VerificationReminderBanner`.
- Secure email correction flow (`POST /api/auth/change-email/request` & `/confirm`) requiring current password + active session + OTP bound to `userId` and proposed email, revoking all other sessions while preserving workspace data.
- Application update management via cached `GET /api/version` (GitHub Releases `/releases/latest`, excludes draft/prerelease, approved-host allowlist, `SHA256SUMS.txt` fallback parsing, isolated `?channel=test` channel), semantic version comparison (`semver.ts`), **hardened Android native in-app APK updater** (`CadenceUpdaterPlugin.java`: fail-closed SHA-256 checksum + signing certificate match against installed app + anti-downgrade + approved-host redirect checks + cached APK revalidation + auto-resume after permission grant), **real desktop `electron-updater` integration** for Windows NSIS & Linux AppImage (progress, cancel, **Install & Restart**, CI `latest*.yml` + `*.blockmap` + `SHA256SUMS.txt`), explicit Linux DEB & macOS signing/notarization disclosures, Web **Refresh to Update**, and Firebase `app_update` deep linking directly into the in-app updater.

### UI & AI Launcher Enhancements
- **Android bottom navigation center AI button:** Enlarged from 48px to 60px, slightly elevated above the dock with a crisp ring border on `z-30` so the sliding active-tab indicator passes cleanly underneath without tinting or overlapping it.
- **Web & Desktop animated AI launcher:** Replaced the static badge with a floating circular emerald AI icon + `"Ask Cadence"` pill featuring gentle idle float, breathing ring, subtle sparkle animation (paused when open, respects `prefers-reduced-motion`), and real streaming/error states.

### Bug Fixes & Notification Improvements
- **Duplicate Android notifications fixed:** Made Firebase FCM authoritative on Android, cancelled legacy local reminder IDs (`9100..9199`) on app start/registration/token refresh, and prevented duplicate local firing in `fireNotification` when FCM is registered.
- **Android Account Hub drawer gesture fixed:** Switched to `useMotionValue` + `useTransform` synced backdrop opacity with `dragDirectionLock`, `onPointerCancel`, and explicit spring/ease snapping so the drawer always snaps fully open or fully closed.
- **Today task completion counter fixed:** Extracted shared authoritative `computeTaskSummary` helper that counts only persisted `status === 'completed'`, keeps expired-but-unfinished tasks visible as overdue/incomplete, and deduplicates by ID.
- **API connection statuses separated & persisted:** Replaced misleading green "API Connected" label in Settings with separate **Cadence Backend**, **Gemini AI**, and **Firecrawl** statuses plus live **Test** buttons (`GET /api/settings/connection-status`, `POST /api/settings/test-connection`). Statuses persist per account with SHA-256 credential fingerprinting (never exposed to clients), 24-hour freshness (`Stale`), automatic invalidation on key/model change, and concurrent check deduplication.
- **Firecrawl migrated to API v2:** Upgraded all Firecrawl calls across Settings (`/v2/team/credit-usage`), Job Scraper, Market Intel, and job adapters (`/v2/search`, `/v2/scrape`) with explicit `HTTP 410` (`deprecated_endpoint`) and `HTTP 402` (`quota_exhausted`) classification.
- **Job Scraper pagination UX & configurable page size:** Replaced append-only Load More with page-based **First / Prev / numbered pages (mobile jump selector) / Next / Last** navigation rendered both **above and below** results, added configurable page size (**25 / 50 / 100 / 250 / 500 / All — count**) persisted locally, added stale-response sequence guards for rapid page switching, added `limit=all` backend support without truncation, fixed floating **Ask Cadence** launcher / Android dock clearance (`md:pr-44`, `pb-28`), and surfaced prominent accurate `Showing X–Y of Z` counts.
- **Individual job vacancy validation:** Added centralized `validateIndividualVacancy()` across `pipeline.ts`, Firecrawl Search adapters, and `scraper.ts` to filter out search-result, aggregation, category, career homepage, blog, and explicitly closed pages while preserving legitimate job titles containing numbers and direct ATS listings with missing optional metadata.
- **Playful Hinglish notifications added:** Added Roman-script Hinglish notification tone (`hinglish`) with multiple variants per category while keeping security/OTP/auth emails strictly professional.
- **Targeted FCM campaigns (admin-only):** Tracked `app_version` on registered FCM tokens, added `POST /api/admin/campaigns/preview`, `POST /api/admin/campaigns/send` (requires explicit `confirm: true`), `GET /api/admin/campaigns/history`, and the **Targeted FCM Campaigns** Admin Console UI card with recipient preview, explicit confirmation checkbox, delivery stats, campaign history, GitHub Releases API `.apk` asset verification, automatic grace-period milestone hook (no-op while inactive), persistent deduplication, stale token deactivation, and update-first fallback for older clients.

### Release Engineering
- Version bumped to `0.1.6` (Android `versionCode` `106`, `com.cadence.app`, permanent release signing preserved).
- Backward-compatible idempotent DB migrations for SQLite, PostgreSQL, and Turso.
