import { useState } from 'react';
import { Check, Copy, ExternalLink, Github, Linkedin, Mail, Twitter } from 'lucide-react';
import { Dialog } from './ui';

interface ContactDeveloperModalProps {
  open: boolean;
  onClose: () => void;
}

const DEVELOPER_NAME = 'Aditya Sinha';
const DEVELOPER_EMAIL = 'adityasinhaa01@gmail.com';
const DEVELOPER_LINKS = [
  {
    label: 'GitHub',
    handle: '@adityasinhaa01',
    url: 'https://github.com/adityasinhaa01',
    icon: Github,
  },
  {
    label: 'LinkedIn',
    handle: 'in/adityasinhaa01',
    url: 'https://www.linkedin.com/in/adityasinhaa01',
    icon: Linkedin,
  },
  {
    label: 'Twitter / X',
    handle: '@adityasinhaa01',
    url: 'https://x.com/adityasinhaa01',
    icon: Twitter,
  },
] as const;

export function ContactDeveloperModal({ open, onClose }: ContactDeveloperModalProps) {
  const [copiedEmail, setCopiedEmail] = useState(false);

  if (!open) return null;

  const handleCopyEmail = async () => {
    try {
      await navigator.clipboard.writeText(DEVELOPER_EMAIL);
      setCopiedEmail(true);
      setTimeout(() => setCopiedEmail(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Contact Developer"
      maxWidthClass="max-w-sm"
    >
      <div className="space-y-4">
        <div className="p-3.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] flex items-center gap-3">
          <div className="w-11 h-11 rounded-full bg-zinc-900 dark:bg-zinc-200 text-white dark:text-zinc-900 text-sm font-semibold flex items-center justify-center shrink-0">
            AS
          </div>
          <div className="min-w-0">
            <div className="text-[14px] font-semibold text-[var(--text-primary)]">
              {DEVELOPER_NAME}
            </div>
            <div className="text-[11.5px] text-[var(--text-muted)]">
              Creator &amp; Maintainer of Cadence
            </div>
          </div>
        </div>

        <div className="space-y-2">
          <div className="p-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] flex items-center justify-between gap-2">
            <a
              href={`mailto:${DEVELOPER_EMAIL}`}
              className="min-w-0 flex items-center gap-2.5 text-[12.5px] text-[var(--text-primary)] hover:underline"
            >
              <Mail className="w-4 h-4 shrink-0 text-[var(--text-muted)]" />
              <span className="truncate">{DEVELOPER_EMAIL}</span>
            </a>
            <button
              type="button"
              onClick={handleCopyEmail}
              aria-label="Copy developer email"
              className="p-1.5 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer shrink-0"
              title="Copy email"
            >
              {copiedEmail ? (
                <Check className="w-3.5 h-3.5 text-emerald-500" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
            </button>
          </div>

          {DEVELOPER_LINKS.map((item) => {
            const Icon = item.icon;
            return (
              <a
                key={item.label}
                href={item.url}
                target="_blank"
                rel="noreferrer"
                className="p-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] hover:bg-[var(--bg-elevated)] flex items-center justify-between gap-2 transition"
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className="w-4 h-4 shrink-0 text-[var(--text-muted)]" />
                  <span className="text-[12.5px] font-medium text-[var(--text-primary)]">
                    {item.label}
                  </span>
                  <span className="text-[11.5px] text-[var(--text-muted)] truncate">
                    {item.handle}
                  </span>
                </span>
                <ExternalLink className="w-3.5 h-3.5 shrink-0 text-[var(--text-muted)]" />
              </a>
            );
          })}
        </div>
      </div>
    </Dialog>
  );
}
