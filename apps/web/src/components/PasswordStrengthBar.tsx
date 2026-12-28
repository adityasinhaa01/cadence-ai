interface PasswordStrengthBarProps {
  password: string;
}

function getPasswordStrength(password: string): {
  score: 0 | 1 | 2 | 3 | 4;
  label: string;
  color: string;
} {
  if (!password) {
    return { score: 0, label: '', color: 'bg-stone-200 dark:bg-zinc-800' };
  }
  let score = 0;
  if (password.length >= 8) score += 1;
  if (password.length >= 12) score += 1;
  if (password.length >= 16 || (/[a-zA-Z]/.test(password) && /\d/.test(password))) score += 1;
  if (/[^a-zA-Z0-9\s]/.test(password) || /\s/.test(password.trim())) score += 1;

  const clamped = Math.min(4, Math.max(1, score)) as 1 | 2 | 3 | 4;
  if (password.length < 8) {
    return { score: 1, label: 'Too short (min 8 characters)', color: 'bg-rose-500' };
  }
  if (clamped === 1) return { score: 1, label: 'Weak', color: 'bg-amber-500' };
  if (clamped === 2) return { score: 2, label: 'Fair', color: 'bg-amber-500' };
  if (clamped === 3) return { score: 3, label: 'Good', color: 'bg-emerald-500' };
  return { score: 4, label: 'Strong', color: 'bg-emerald-600' };
}

export function PasswordStrengthBar({ password }: PasswordStrengthBarProps) {
  if (!password) return null;
  const { score, label, color } = getPasswordStrength(password);

  return (
    <div className="mt-1.5 space-y-1" aria-live="polite">
      <div className="grid grid-cols-4 gap-1">
        {[1, 2, 3, 4].map((step) => (
          <div
            key={step}
            className={`h-1 rounded-full transition-colors ${
              step <= score ? color : 'bg-stone-200 dark:bg-zinc-800'
            }`}
          />
        ))}
      </div>
      <div className="flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400">
        <span>{label}</span>
        <span>Passphrases welcome</span>
      </div>
    </div>
  );
}
