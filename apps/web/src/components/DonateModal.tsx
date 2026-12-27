import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Checkbox, Dialog } from './ui';

interface DonateModalProps {
  open: boolean;
  onClose: () => void;
  userName?: string;
  userEmail?: string;
}

const UPI_ID = 'adityasinhaaxis@naviaxis';
const MIN_AMOUNT = 10;
const MAX_AMOUNT = 10000;
const PRESET_AMOUNTS = [50, 100, 250, 500];

export function DonateModal({ open, onClose, userName, userEmail }: DonateModalProps) {
  const [amount, setAmount] = useState<string>('100');
  const [hideUserDetails, setHideUserDetails] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  const parsed = Number(amount);
  const hasInput = amount.trim() !== '' && Number.isFinite(parsed);
  const isBelowMin = !hasInput || parsed < MIN_AMOUNT;
  const isAboveMax = hasInput && parsed > MAX_AMOUNT;

  const clampedAmount = isBelowMin
    ? MIN_AMOUNT
    : isAboveMax
    ? MAX_AMOUNT
    : parsed;

  const formattedAmount = clampedAmount.toFixed(2).replace(/\.00$/, '');
  const hasUserDetails = Boolean((userName && userName.trim()) || (userEmail && userEmail.trim()));
  const userDetailNote = [userName?.trim(), userEmail?.trim()].filter(Boolean).join(' · ');
  const transactionNote =
    !hideUserDetails && hasUserDetails
      ? `Cadence (${userDetailNote})`
      : 'Support Cadence';
  const upiUri = `upi://pay?pa=${encodeURIComponent(UPI_ID)}&pn=${encodeURIComponent(
    'Aditya Sinha'
  )}&am=${encodeURIComponent(formattedAmount)}&cu=INR&tn=${encodeURIComponent(
    transactionNote
  )}`;

  const warningMessage = isBelowMin
    ? 'Any donation below ₹10 is not possible.'
    : isAboveMax
    ? 'Any donation above ₹10,000 is not possible.'
    : null;

  useEffect(() => {
    if (!open) {
      setQrDataUrl('');
      return;
    }
    let cancelled = false;
    QRCode.toDataURL(upiUri, {
      width: 220,
      margin: 2,
      color: {
        dark: '#141413',
        light: '#ffffff',
      },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [open, upiUri]);

  if (!open) return null;

  return (
    <Dialog open={open} onClose={onClose} title="Support Cadence" maxWidthClass="max-w-sm">
        <div className="space-y-4">
          <div className="space-y-2">
            <label
              htmlFor="donate-amount-input"
              className="block text-xs font-medium text-zinc-600 dark:text-zinc-400"
            >
              Enter amount (₹10 – ₹10,000)
            </label>
            <div className="flex gap-1.5">
              {PRESET_AMOUNTS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setAmount(String(preset))}
                  className={`flex-1 py-1.5 rounded-lg text-xs font-mono-num font-medium border transition cursor-pointer ${
                    Number(amount) === preset
                      ? 'bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-900 dark:border-zinc-100'
                      : 'bg-[#FAF9F7] dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300 border-stone-200 dark:border-zinc-700 hover:bg-stone-100 dark:hover:bg-zinc-800'
                  }`}
                >
                  ₹{preset}
                </button>
              ))}
            </div>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-mono-num text-zinc-400">
                ₹
              </span>
              <input
                id="donate-amount-input"
                type="number"
                min={MIN_AMOUNT}
                max={MAX_AMOUNT}
                step="1"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="10 to 10000"
                className="w-full pl-7 pr-3 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-[#FAF9F7] dark:bg-zinc-950 text-sm font-mono-num text-zinc-900 dark:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400/50"
              />
            </div>
          </div>

          {hasUserDetails && (
            <div className="rounded-lg border border-stone-200 dark:border-zinc-800 bg-[#FAF9F7] dark:bg-zinc-900/50 px-3 py-2 space-y-1">
              <Checkbox
                checked={hideUserDetails}
                onChange={setHideUserDetails}
                label="Hide user details"
              />
              <div className="text-[11px] text-zinc-500 dark:text-zinc-400 pl-7 break-all">
                Note: <span className="font-mono-num">{transactionNote}</span>
              </div>
            </div>
          )}

          <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-[#FAF9F7] dark:bg-zinc-900/70 p-4 flex flex-col items-center gap-3">
            {qrDataUrl && (
              <div className="p-2 rounded-xl bg-white border border-stone-200">
                <img
                  src={qrDataUrl}
                  alt={`UPI QR code for ₹${formattedAmount}`}
                  className="w-44 h-44 block"
                />
              </div>
            )}
            <div className="text-center space-y-0.5">
              <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                Scan with any UPI app to pay ₹{formattedAmount}
              </div>
              <div className="text-[11px] font-mono-num text-zinc-500 dark:text-zinc-400">
                {UPI_ID}
              </div>
            </div>

            {warningMessage && (
              <p className="w-full rounded-lg border border-amber-200 dark:border-amber-500/30 bg-amber-50/80 dark:bg-amber-500/10 px-3 py-2 text-[11px] text-amber-700 dark:text-amber-300 text-center">
                {warningMessage}
              </p>
            )}
          </div>
        </div>
    </Dialog>
  );
}
