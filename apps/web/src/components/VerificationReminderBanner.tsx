import { FormEvent, useState } from 'react';
import { AlertCircle, ArrowRight, Mail, RefreshCw, X } from 'lucide-react';
import type { UserDTO, VerificationGraceDTO } from '@cadence/shared';
import { api, ApiError } from '../lib/api';
import { Dialog } from './ui';
import { OtpInput } from './OtpInput';

interface VerificationReminderBannerProps {
  user: UserDTO;
  gracePeriod?: VerificationGraceDTO | null;
  onUserUpdated: (user: UserDTO) => void;
}

export function VerificationReminderBanner({
  user,
  gracePeriod,
  onUserUpdated,
}: VerificationReminderBannerProps) {
  const [dismissed, setDismissed] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [tab, setTab] = useState<'verify' | 'change'>('verify');

  // Verify existing email state
  const [verifyCode, setVerifyCode] = useState('');
  const [verifyPassword, setVerifyPassword] = useState('');
  const [verifyCooldown, setVerifyCooldown] = useState(0);
  const [sendingOtp, setSendingOtp] = useState(false);

  // Change email state
  const [newEmail, setNewEmail] = useState('');
  const [changePassword, setChangePassword] = useState('');
  const [changeStep, setChangeStep] = useState<'request' | 'confirm'>('request');
  const [changeCode, setChangeCode] = useState('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  if (user.emailVerified || dismissed) {
    return null;
  }

  const deadlineText =
    gracePeriod?.active && gracePeriod.endsAt
      ? `Verify by ${new Date(gracePeriod.endsAt).toLocaleDateString()} (${gracePeriod.daysRemaining}d left)`
      : 'Verify your email to enable password recovery and protect your account.';

  async function handleSendOtp() {
    if (sendingOtp || verifyCooldown > 0) return;
    setError(null);
    setInfo(null);
    setSendingOtp(true);
    try {
      const res = await api.resendVerification(user.email);
      setInfo(res.message || 'Verification code sent to your email.');
      setVerifyCooldown(res.resendCooldownSeconds || 60);
      const timer = window.setInterval(() => {
        setVerifyCooldown((c) => {
          if (c <= 1) {
            window.clearInterval(timer);
            return 0;
          }
          return c - 1;
        });
      }, 1000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send verification code.');
    } finally {
      setSendingOtp(false);
    }
  }

  async function handleVerifyExisting(e: FormEvent) {
    e.preventDefault();
    if (busy || verifyCode.length !== 6) return;
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      await api.verifyEmail({
        email: user.email,
        code: verifyCode,
        password: verifyPassword || undefined,
      });
      onUserUpdated({
        ...user,
        emailVerified: true,
        emailVerifiedAt: new Date().toISOString(),
      });
      setModalOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setBusy(false);
    }
  }

  async function handleRequestChange(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      const res = await api.requestEmailChange({
        newEmail: newEmail.trim(),
        password: changePassword,
      });
      setInfo(res.message);
      setChangeStep('confirm');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not request email change.');
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmChange(e: FormEvent) {
    e.preventDefault();
    if (busy || changeCode.length !== 6) return;
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      const res = await api.confirmEmailChange({
        newEmail: newEmail.trim(),
        code: changeCode,
      });
      onUserUpdated(res.user);
      setModalOpen(false);
    } catch (err) {
      if (err instanceof ApiError && (err.code === 'EXPIRED_OTP' || err.code === 'TOO_MANY_ATTEMPTS')) {
        setChangeCode('');
      }
      setError(err instanceof Error ? err.message : 'Could not confirm email change.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div
        role="status"
        className="w-full px-3 sm:px-4 py-2 border-b border-amber-500/30 bg-amber-500/10 flex flex-wrap items-center justify-between gap-2 text-xs"
      >
        <div className="flex items-center gap-2 min-w-0 text-amber-800 dark:text-amber-200">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">
            <strong>Email not verified.</strong> {deadlineText}
          </span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              setError(null);
              setInfo(null);
              setTab('verify');
              setModalOpen(true);
            }}
            className="px-2.5 py-1 rounded-md bg-amber-600 hover:bg-amber-500 text-white text-[11px] font-semibold transition cursor-pointer"
          >
            Verify Email
          </button>
          <button
            type="button"
            onClick={() => setDismissed(true)}
            aria-label="Dismiss verification reminder"
            className="p-1 rounded hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <Dialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Verify Account Email"
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 p-1 rounded-lg bg-stone-100 dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800">
            <button
              type="button"
              onClick={() => {
                setTab('verify');
                setError(null);
                setInfo(null);
              }}
              className={`py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                tab === 'verify'
                  ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-2xs'
                  : 'text-zinc-500'
              }`}
            >
              Verify Current
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('change');
                setError(null);
                setInfo(null);
              }}
              className={`py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                tab === 'change'
                  ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-2xs'
                  : 'text-zinc-500'
              }`}
            >
              Change Email
            </button>
          </div>

          {error && (
            <div role="alert" className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-600 dark:text-rose-300">
              {error}
            </div>
          )}
          {info && (
            <div role="status" className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">
              {info}
            </div>
          )}

          {tab === 'verify' ? (
            <form onSubmit={handleVerifyExisting} className="space-y-3.5">
              <div className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-stone-50 dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 text-xs">
                <span className="inline-flex items-center gap-1.5 truncate text-zinc-700 dark:text-zinc-200">
                  <Mail className="w-3.5 h-3.5 shrink-0 text-emerald-500" />
                  {user.email}
                </span>
                <button
                  type="button"
                  disabled={sendingOtp || verifyCooldown > 0}
                  onClick={handleSendOtp}
                  className="inline-flex items-center gap-1 font-medium text-emerald-600 dark:text-emerald-400 shrink-0 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3 h-3 ${sendingOtp ? 'animate-spin' : ''}`} />
                  {verifyCooldown > 0 ? `${verifyCooldown}s` : 'Send Code'}
                </button>
              </div>

              <OtpInput
                value={verifyCode}
                onChange={setVerifyCode}
                disabled={busy}
                error={Boolean(error)}
                idPrefix="banner-verify-otp"
              />

              <div>
                <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                  Current Password (optional while signed in)
                </label>
                <input
                  type="password"
                  value={verifyPassword}
                  onChange={(e) => setVerifyPassword(e.target.value)}
                  placeholder="Optional with active session"
                  className="w-full px-3 py-2 rounded-lg border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs"
                />
              </div>

              <button
                type="submit"
                disabled={busy || verifyCode.length !== 6}
                className="w-full py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <span>{busy ? 'Verifying...' : 'Confirm Verification'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </form>
          ) : changeStep === 'request' ? (
            <form onSubmit={handleRequestChange} className="space-y-3">
              <div>
                <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                  New Email Address
                </label>
                <input
                  type="email"
                  required
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="correct-email@example.com"
                  className="w-full px-3 py-2 rounded-lg border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                  Current Account Password
                </label>
                <input
                  type="password"
                  required
                  value={changePassword}
                  onChange={(e) => setChangePassword(e.target.value)}
                  placeholder="Verify your current password"
                  className="w-full px-3 py-2 rounded-lg border border-stone-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {busy ? 'Sending...' : 'Send Code to New Email'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleConfirmChange} className="space-y-3.5">
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Enter the 6-digit code sent to <strong>{newEmail.trim()}</strong>.
              </p>
              <OtpInput
                value={changeCode}
                onChange={setChangeCode}
                disabled={busy}
                error={Boolean(error)}
                idPrefix="change-email-otp"
              />
              <button
                type="submit"
                disabled={busy || changeCode.length !== 6}
                className="w-full py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {busy ? 'Updating...' : 'Update & Verify Email'}
              </button>
            </form>
          )}
        </div>
      </Dialog>
    </>
  );
}
