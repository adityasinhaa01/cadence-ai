import { useEffect, useState } from 'react';
import { X, Heart, Copy, Check, ExternalLink } from 'lucide-react';
import QRCode from 'qrcode';

interface DonateModalProps {
  open: boolean;
  onClose: () => void;
}

const UPI_ID = 'adityasinhaaxis@naviaxis';
const PRESET_AMOUNTS = [50, 100, 250, 500];

export function DonateModal({ open, onClose }: DonateModalProps) {
  const [amount, setAmount] = useState<string>('100');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);

  const numericAmount = Number(amount);
  const isValidAmount = Number.isFinite(numericAmount) && numericAmount >= 1;
  const formattedAmount = isValidAmount ? numericAmount.toFixed(2).replace(/\.00$/, '') : '';
  const upiUri = isValidAmount
    ? `upi://pay?pa=${encodeURIComponent(UPI_ID)}&pn=${encodeURIComponent(
        'Aditya Sinha'
      )}&am=${encodeURIComponent(formattedAmount)}&cu=INR&tn=${encodeURIComponent(
        'Cadence Support'
      )}`
    : '';

  useEffect(() => {
    if (!open || !upiUri) {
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

  async function handleCopyUpi() {
    try {
      await navigator.clipboard.writeText(UPI_ID);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-[#141417] shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-stone-200 dark:border-zinc-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Heart className="w-4 h-4 text-rose-500" />
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Support Cadence
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close donation dialog"
            className="p-1 rounded-md text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="space-y-2">
            <label
              htmlFor="donate-amount-input"
              className="block text-xs font-medium text-zinc-600 dark:text-zinc-400"
            >
              Enter amount (INR)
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
                min={1}
                step="1"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="Enter custom amount"
                className="w-full pl-7 pr-3 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-[#FAF9F7] dark:bg-zinc-950 text-sm font-mono-num text-zinc-900 dark:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400/50"
              />
            </div>
          </div>

          <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-[#FAF9F7] dark:bg-zinc-900/70 p-4 flex flex-col items-center gap-3">
            {isValidAmount && qrDataUrl ? (
              <>
                <div className="p-2 rounded-xl bg-white border border-stone-200">
                  <img
                    src={qrDataUrl}
                    alt={`UPI QR code for ₹${formattedAmount}`}
                    className="w-44 h-44 block"
                  />
                </div>
                <div className="text-center space-y-0.5">
                  <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                    Scan with any UPI app to pay ₹{formattedAmount}
                  </div>
                  <div className="text-[11px] font-mono-num text-zinc-500 dark:text-zinc-400">
                    {UPI_ID}
                  </div>
                </div>
              </>
            ) : (
              <div className="py-10 text-xs text-zinc-500 dark:text-zinc-400 text-center">
                Enter an amount of ₹1 or more to generate your dynamic UPI QR code.
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopyUpi}
              className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg border border-stone-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-stone-50 dark:hover:bg-zinc-800 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied UPI ID' : 'Copy UPI ID'}
            </button>
            {isValidAmount && (
              <a
                href={upiUri}
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-medium text-white hover:opacity-90"
                style={{ backgroundColor: 'var(--accent-color)' }}
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Pay ₹{formattedAmount}
              </a>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
