import { useState, FormEvent } from 'react';
import type { CalendarType } from '@cadence/shared';
import { Dialog } from './ui';

interface CalendarModalProps {
  onClose: () => void;
  onSave: (data: { name: string; color: string; type: CalendarType }) => Promise<void>;
}

const COLOR_OPTIONS = [
  '#3b82f6',
  '#10b981',
  '#6366f1',
  '#f59e0b',
  '#ec4899',
  '#8b5cf6',
  '#64748b',
];

export function CalendarModal({ onClose, onSave }: CalendarModalProps) {
  const [name, setName] = useState('');
  const [color, setColor] = useState(COLOR_OPTIONS[0]);
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim() || saving) return;
    setSaving(true);
    try {
      await onSave({ name: name.trim(), color, type: 'personal' });
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={true} onClose={onClose} title="New Calendar" maxWidthClass="max-w-sm">
      <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="calendar-name-input"
              className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1"
            >
              Calendar Name
            </label>
            <input
              id="calendar-name-input"
              type="text"
              required
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Semester 7 Labs"
              className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-[#FAF9F7] dark:bg-[#111113] text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-2">
              Color
            </label>
            <div className="flex items-center gap-2">
              {COLOR_OPTIONS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  className={`w-6 h-6 rounded-full cursor-pointer transition ${
                    color === c ? 'ring-2 ring-offset-2 ring-slate-400 dark:ring-offset-slate-900 scale-110' : ''
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] md:min-h-[34px] px-3 py-1.5 rounded-lg text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] md:min-h-[34px] px-4 py-1.5 rounded-lg text-xs font-medium text-white shadow-xs hover:opacity-90 cursor-pointer"
              style={{ backgroundColor: 'var(--accent-color)' }}
            >
              {saving ? 'Creating...' : 'Create'}
            </button>
          </div>
        </form>
    </Dialog>
  );
}
