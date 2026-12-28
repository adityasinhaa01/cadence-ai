import { ClipboardEvent, KeyboardEvent, useRef } from 'react';

interface OtpInputProps {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  error?: boolean;
  idPrefix?: string;
}

export function OtpInput({
  value,
  onChange,
  disabled = false,
  error = false,
  idPrefix = 'otp-digit',
}: OtpInputProps) {
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const digits = Array.from({ length: 6 }, (_, i) => value[i] ?? '');

  function setDigit(index: number, raw: string) {
    const cleaned = raw.replace(/\D/g, '');
    if (!cleaned) {
      const next = digits.slice();
      next[index] = '';
      onChange(next.join(''));
      return;
    }

    // Handle multi-character autofill/paste inside a single box
    if (cleaned.length > 1) {
      const merged = (digits.slice(0, index).join('') + cleaned).slice(0, 6);
      onChange(merged);
      const focusIdx = Math.min(5, merged.length);
      inputRefs.current[focusIdx]?.focus();
      return;
    }

    const next = digits.slice();
    next[index] = cleaned;
    onChange(next.join(''));
    if (index < 5) {
      inputRefs.current[index + 1]?.focus();
    }
  }

  function handleKeyDown(index: number, e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Backspace') {
      if (!digits[index] && index > 0) {
        e.preventDefault();
        const next = digits.slice();
        next[index - 1] = '';
        onChange(next.join(''));
        inputRefs.current[index - 1]?.focus();
      }
    } else if (e.key === 'ArrowLeft' && index > 0) {
      e.preventDefault();
      inputRefs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowRight' && index < 5) {
      e.preventDefault();
      inputRefs.current[index + 1]?.focus();
    }
  }

  function handlePaste(e: ClipboardEvent<HTMLInputElement>) {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (!pasted) return;
    e.preventDefault();
    onChange(pasted);
    const focusIdx = Math.min(5, pasted.length - 1);
    inputRefs.current[Math.max(0, focusIdx)]?.focus();
  }

  return (
    <div
      className="grid grid-cols-6 gap-2 sm:gap-2.5"
      role="group"
      aria-label="6-digit verification code"
    >
      {digits.map((digit, index) => (
        <input
          key={index}
          id={`${idPrefix}-${index}`}
          ref={(el) => {
            inputRefs.current[index] = el;
          }}
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          maxLength={6}
          autoComplete={index === 0 ? 'one-time-code' : 'off'}
          autoFocus={index === 0}
          disabled={disabled}
          value={digit}
          aria-label={`Digit ${index + 1} of 6`}
          aria-invalid={error}
          onChange={(e) => setDigit(index, e.target.value)}
          onKeyDown={(e) => handleKeyDown(index, e)}
          onPaste={handlePaste}
          className={`w-full h-12 sm:h-13 text-center font-mono-num text-lg sm:text-xl font-semibold rounded-lg border bg-[#FAF9F7] dark:bg-[#1A1A1E] text-zinc-900 dark:text-zinc-100 transition focus-visible:outline-none focus-visible:ring-2 ${
            error
              ? 'border-rose-400 dark:border-rose-600 focus-visible:ring-rose-400/50'
              : 'border-stone-300 dark:border-zinc-700 focus-visible:ring-emerald-500/40 focus-visible:border-emerald-500'
          } disabled:opacity-50`}
        />
      ))}
    </div>
  );
}
