import { FormEvent, useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, Mail, RefreshCw } from 'lucide-react';
import type { UserDTO } from '@cadence/shared';
import { api, ApiError, setAuthToken } from '../lib/api';
import { OtpInput } from './OtpInput';
import { PasswordStrengthBar } from './PasswordStrengthBar';

export function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  if (!local || !domain) return email;
  if (local.length <= 2) return `${local[0] ?? '*'}***@${domain}`;
  return `${local.slice(0, 2)}${'*'.repeat(Math.min(5, Math.max(2, local.length - 2)))}@${domain}`;
}

interface VerifyEmailPanelProps {
  email: string;
  initialPassword?: string;
  initialCooldownSeconds?: number;
  existingUserNotice?: boolean;
  onVerified: (user: UserDTO, token: string) => void;
  onVerifiedNeedsSignIn?: (message: string) => void;
  onChangeEmail: () => void;
}

export function VerifyEmailPanel({
  email,
  initialPassword = '',
  initialCooldownSeconds = 60,
  existingUserNotice = false,
  onVerified,
  onVerifiedNeedsSignIn,
  onChangeEmail,
}: VerifyEmailPanelProps) {
  const [code, setCode] = useState('');
  const [accountPassword, setAccountPassword] = useState(initialPassword);
  const [cooldown, setCooldown] = useState(initialCooldownSeconds);
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  async function handleVerify(e: FormEvent) {
    e.preventDefault();
    if (submitting || code.length !== 6) return;
    setError(null);
    setInfo(null);
    setSubmitting(true);

    try {
      const res = await api.verifyEmail({
        email,
        code,
        password: existingUserNotice && accountPassword ? accountPassword : undefined,
      });
      setSuccess(true);
      if ('requiresSignIn' in res) {
        window.setTimeout(() => {
          if (onVerifiedNeedsSignIn) {
            onVerifiedNeedsSignIn(res.message);
          } else {
            onChangeEmail();
          }
        }, 350);
        return;
      }
      setAuthToken(res.token);
      window.setTimeout(() => {
        onVerified(res.user, res.token);
      }, 350);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        if (err.code === 'EXPIRED_OTP' || err.code === 'TOO_MANY_ATTEMPTS') {
          setCode('');
        }
      } else {
        setError(err instanceof Error ? err.message : 'Verification failed.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResend() {
    if (resending || cooldown > 0) return;
    setError(null);
    setInfo(null);
    setResending(true);

    try {
      const res = await api.resendVerification(email);
      setCooldown(res.resendCooldownSeconds || 60);
      setCode('');
      setInfo(res.message || 'A new verification code has been sent.');
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        if (err.retryAfterSeconds) {
          setCooldown(err.retryAfterSeconds);
        }
      } else {
        setError(err instanceof Error ? err.message : 'Unable to resend code.');
      }
    } finally {
      setResending(false);
    }
  }

  if (success) {
    return (
      <div className="space-y-4 py-4 text-center" role="status">
        <div className="w-12 h-12 rounded-full bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center mx-auto">
          <CheckCircle2 className="w-6 h-6 text-emerald-600 dark:text-emerald-400" />
        </div>
        <div>
          <h3 className="text-base font-semibold">Email verified</h3>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
            Opening your Cadence workspace...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-3">
        <div className="w-9 h-9 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center shrink-0">
          <Mail className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
        </div>
        <div>
          <h2 className="text-base font-semibold">
            {existingUserNotice ? 'Verify your existing account' : 'Verify your email'}
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 leading-relaxed">
            Enter the 6-digit code sent to{' '}
            <span className="font-mono-num font-medium text-zinc-800 dark:text-zinc-200">
              {maskEmail(email)}
            </span>
            . Code expires in 10 minutes.
          </p>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs text-rose-700 dark:text-rose-300"
        >
          {error}
        </div>
      )}

      {info && (
        <div
          role="status"
          className="rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300"
        >
          {info}
        </div>
      )}

      <form onSubmit={handleVerify} className="space-y-4">
        <OtpInput
          value={code}
          onChange={(v) => {
            setCode(v);
            if (error) setError(null);
          }}
          disabled={submitting}
          error={Boolean(error)}
          idPrefix="verify-otp"
        />

        {existingUserNotice && (
          <div>
            <label
              htmlFor="verify-account-password"
              className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1"
            >
              Existing Account Password
            </label>
            <input
              id="verify-account-password"
              type="password"
              required
              autoComplete="current-password"
              value={accountPassword}
              onChange={(e) => {
                setAccountPassword(e.target.value);
                if (error) setError(null);
              }}
              placeholder="Confirm your current password"
              className="w-full px-3 py-2 rounded-lg border border-stone-300 dark:border-zinc-700 bg-[#FAF9F7] dark:bg-[#1A1A1E] text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40"
            />
          </div>
        )}

        <button
          type="submit"
          disabled={
            submitting ||
            code.length !== 6 ||
            (existingUserNotice && !accountPassword)
          }
          className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
        >
          <span>{submitting ? 'Verifying...' : 'Verify & Continue'}</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </form>

      <div className="flex items-center justify-between gap-2 pt-1 text-xs">
        <button
          type="button"
          onClick={onChangeEmail}
          className="inline-flex items-center gap-1 text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Change email</span>
        </button>

        <button
          type="button"
          onClick={handleResend}
          disabled={resending || cooldown > 0}
          className="inline-flex items-center gap-1.5 font-medium text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer disabled:opacity-50 disabled:no-underline"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${resending ? 'animate-spin' : ''}`} />
          <span>{cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend code'}</span>
        </button>
      </div>
    </div>
  );
}

interface ForgotPasswordPanelProps {
  initialEmail?: string;
  onBackToSignIn: (message?: string) => void;
}

export function ForgotPasswordPanel({
  initialEmail = '',
  onBackToSignIn,
}: ForgotPasswordPanelProps) {
  const [step, setStep] = useState<'request' | 'reset'>('request');
  const [email, setEmail] = useState(initialEmail);
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  async function handleRequestCode(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setInfo(null);
    setSubmitting(true);

    try {
      const res = await api.forgotPassword(email.trim());
      setCooldown(res.resendCooldownSeconds || 60);
      setInfo(res.message);
      setStep('reset');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send reset code.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReset(e: FormEvent) {
    e.preventDefault();
    if (submitting || code.length !== 6) return;
    setError(null);
    setInfo(null);
    setSubmitting(true);

    try {
      const res = await api.resetPassword({
        email: email.trim(),
        code,
        newPassword,
      });
      onBackToSignIn(res.message || 'Password reset. Please sign in with your new password.');
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        if (err.code === 'EXPIRED_OTP' || err.code === 'TOO_MANY_ATTEMPTS') {
          setCode('');
        }
      } else {
        setError(err instanceof Error ? err.message : 'Unable to reset password.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-base font-semibold">
          {step === 'request' ? 'Reset your password' : 'Enter reset code'}
        </h2>
        <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 leading-relaxed">
          {step === 'request'
            ? 'Enter your account email and we will send a 6-digit password reset code.'
            : `We sent a code to ${maskEmail(email.trim())} if an account exists for it.`}
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs text-rose-700 dark:text-rose-300"
        >
          {error}
        </div>
      )}

      {info && (
        <div
          role="status"
          className="rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300"
        >
          {info}
        </div>
      )}

      {step === 'request' ? (
        <form onSubmit={handleRequestCode} className="space-y-3.5">
          <div>
            <label
              htmlFor="forgot-email-input"
              className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1"
            >
              Email
            </label>
            <input
              id="forgot-email-input"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@university.edu"
              className="w-full px-3 py-2 rounded-lg border border-stone-300 dark:border-zinc-700 bg-[#FAF9F7] dark:bg-[#1A1A1E] text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <span>{submitting ? 'Sending...' : 'Send Reset Code'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>
      ) : (
        <form onSubmit={handleReset} className="space-y-3.5">
          <OtpInput
            value={code}
            onChange={(v) => {
              setCode(v);
              if (error) setError(null);
            }}
            disabled={submitting}
            error={Boolean(error)}
            idPrefix="reset-otp"
          />

          <div>
            <label
              htmlFor="reset-new-password"
              className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1"
            >
              New Password
            </label>
            <input
              id="reset-new-password"
              type="password"
              required
              minLength={8}
              maxLength={128}
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="At least 8 characters"
              className="w-full px-3 py-2 rounded-lg border border-stone-300 dark:border-zinc-700 bg-[#FAF9F7] dark:bg-[#1A1A1E] text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40"
            />
            <PasswordStrengthBar password={newPassword} />
          </div>

          <button
            type="submit"
            disabled={submitting || code.length !== 6 || newPassword.length < 8}
            className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <span>{submitting ? 'Updating...' : 'Reset Password'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>

          <div className="text-right">
            <button
              type="button"
              disabled={cooldown > 0 || submitting}
              onClick={handleRequestCode}
              className="text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer disabled:opacity-50 disabled:no-underline"
            >
              {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend code'}
            </button>
          </div>
        </form>
      )}

      <div className="pt-1">
        <button
          type="button"
          onClick={() => onBackToSignIn()}
          className="inline-flex items-center gap-1 text-xs text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to sign in</span>
        </button>
      </div>
    </div>
  );
}
