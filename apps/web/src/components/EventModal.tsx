import { useState, FormEvent } from 'react';
import { X, Trash2 } from 'lucide-react';
import type { CalendarDTO, CalendarEventDTO, EventStatus } from '@cadence/shared';
import { toLocalDateTimeInput } from '../lib/dateUtils';

interface EventModalProps {
  calendars: CalendarDTO[];
  initialEvent?: CalendarEventDTO | null;
  initialStartIso?: string | null;
  onClose: () => void;
  onSave: (data: {
    id?: string;
    calendarId: string;
    title: string;
    description: string;
    startTime: string;
    endTime: string;
    status: EventStatus;
  }) => Promise<void>;
  onDelete?: (id: string) => Promise<void>;
}

export function EventModal({
  calendars,
  initialEvent,
  initialStartIso,
  onClose,
  onSave,
  onDelete,
}: EventModalProps) {
  const defaultStart = initialEvent
    ? initialEvent.startTime
    : initialStartIso || new Date().toISOString();
  const defaultEnd = initialEvent
    ? initialEvent.endTime
    : new Date(new Date(defaultStart).getTime() + 60 * 60_000).toISOString();

  const [title, setTitle] = useState(initialEvent?.title || '');
  const [description, setDescription] = useState(initialEvent?.description || '');
  const [calendarId, setCalendarId] = useState(
    initialEvent?.calendarId || calendars[0]?.id || 'cal-personal'
  );
  const [startLocal, setStartLocal] = useState(toLocalDateTimeInput(defaultStart));
  const [endLocal, setEndLocal] = useState(toLocalDateTimeInput(defaultEnd));
  const [status, setStatus] = useState<EventStatus>(
    initialEvent?.status || 'scheduled'
  );
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim() || saving) return;
    setSaving(true);
    try {
      await onSave({
        id: initialEvent?.id,
        calendarId,
        title: title.trim(),
        description: description.trim(),
        startTime: new Date(startLocal).toISOString(),
        endTime: new Date(endLocal).toISOString(),
        status,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-2xs flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-stone-200 dark:border-zinc-800 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            {initialEvent ? 'Edit Event' : 'New Calendar Event'}
          </h3>
          <button
            onClick={onClose}
            className="p-1 rounded-md text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div>
            <label
              htmlFor="event-modal-title"
              className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1"
            >
              Title
            </label>
            <input
              id="event-modal-title"
              type="text"
              required
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., OS Process Scheduling Study"
              className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-[#FAF9F7] dark:bg-[#111113] text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                Start
              </label>
              <input
                type="datetime-local"
                required
                value={startLocal}
                onChange={(e) => setStartLocal(e.target.value)}
                className="w-full px-2.5 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-[#FAF9F7] dark:bg-[#111113] text-xs text-zinc-900 dark:text-zinc-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                End
              </label>
              <input
                type="datetime-local"
                required
                value={endLocal}
                onChange={(e) => setEndLocal(e.target.value)}
                className="w-full px-2.5 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-[#FAF9F7] dark:bg-[#111113] text-xs text-zinc-900 dark:text-zinc-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                Calendar
              </label>
              <select
                value={calendarId}
                onChange={(e) => setCalendarId(e.target.value)}
                className="w-full px-2.5 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-[#FAF9F7] dark:bg-[#111113] text-xs text-zinc-900 dark:text-zinc-100"
              >
                {calendars.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                Status
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as EventStatus)}
                className="w-full px-2.5 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-[#FAF9F7] dark:bg-[#111113] text-xs text-zinc-900 dark:text-zinc-100"
              >
                <option value="scheduled">Scheduled</option>
                <option value="completed">Completed</option>
                <option value="missed">Missed</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="event-modal-notes"
              className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1"
            >
              Notes
            </label>
            <textarea
              id="event-modal-notes"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional details..."
              className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-[#FAF9F7] dark:bg-[#111113] text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
            />
          </div>

          <div className="pt-2 flex items-center justify-between">
            {initialEvent && onDelete ? (
              <button
                type="button"
                onClick={async () => {
                  await onDelete(initialEvent.id);
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete
              </button>
            ) : (
              <div />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-1.5 rounded-lg text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-1.5 rounded-lg text-xs font-medium text-white shadow-xs hover:opacity-90 cursor-pointer disabled:opacity-50"
                style={{ backgroundColor: 'var(--accent-color)' }}
              >
                {saving ? 'Saving...' : 'Save Event'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
