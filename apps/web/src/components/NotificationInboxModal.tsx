import { useEffect, useState } from 'react';
import { Bell, CheckCheck, ExternalLink, RefreshCw } from 'lucide-react';
import type { NotificationCategory, NotificationInboxItemDTO } from '@cadence/shared';
import { api } from '../lib/api';
import { Dialog } from './ui';

interface NotificationInboxModalProps {
  open: boolean;
  onClose: () => void;
  onNavigateModule: (module: string) => void;
}

const CATEGORY_FILTERS: Array<{ id: 'all' | NotificationCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'leetcode', label: 'LeetCode' },
  { id: 'github', label: 'GitHub' },
  { id: 'tasks', label: 'Tasks' },
  { id: 'calendar', label: 'Calendar' },
  { id: 'exams', label: 'Exams' },
  { id: 'jobs', label: 'Jobs' },
  { id: 'crm', label: 'CRM' },
];

export function NotificationInboxModal({
  open,
  onClose,
  onNavigateModule,
}: NotificationInboxModalProps) {
  const [items, setItems] = useState<NotificationInboxItemDTO[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [filter, setFilter] = useState<'all' | NotificationCategory>('all');
  const [loading, setLoading] = useState(false);

  const loadInbox = async () => {
    setLoading(true);
    try {
      const res = await api.getNotificationInbox(50);
      setItems(res.items);
      setUnreadCount(res.unreadCount);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) void loadInbox();
  }, [open]);

  if (!open) return null;

  const visibleItems =
    filter === 'all' ? items : items.filter((i) => i.category === filter);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={`Notifications (${unreadCount} unread)`}
      maxWidthClass="max-w-lg"
    >
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1 overflow-x-auto pb-1">
            {CATEGORY_FILTERS.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setFilter(cat.id)}
                className={`px-2 py-1 rounded-md text-[11px] font-medium whitespace-nowrap cursor-pointer transition ${
                  filter === cat.id
                    ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)] border border-[var(--border-subtle)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => void loadInbox()}
              className="p-1.5 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              title="Refresh"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={async () => {
                  await api.markAllNotificationsRead();
                  setItems((prev) => prev.map((i) => ({ ...i, isRead: true })));
                  setUnreadCount(0);
                }}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                Mark all read
              </button>
            )}
          </div>
        </div>

        <div className="max-h-[55vh] overflow-y-auto space-y-2 pr-0.5">
          {visibleItems.length === 0 ? (
            <div className="py-8 text-center text-xs text-[var(--text-muted)] space-y-1">
              <Bell className="w-5 h-5 mx-auto opacity-50" />
              <p>No notifications in this category yet.</p>
            </div>
          ) : (
            visibleItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={async () => {
                  if (!item.isRead) {
                    await api.markNotificationRead(item.id).catch(() => {});
                    setItems((prev) =>
                      prev.map((x) => (x.id === item.id ? { ...x, isRead: true } : x))
                    );
                    setUnreadCount((c) => Math.max(0, c - 1));
                  }
                  onClose();
                  onNavigateModule(item.deepLinkModule || 'calendar');
                }}
                className={`w-full text-left p-3 rounded-lg border transition cursor-pointer space-y-1 ${
                  item.isRead
                    ? 'border-[var(--border-subtle)] bg-[var(--bg-app)] opacity-75'
                    : 'border-[var(--accent-color)]/40 bg-[var(--bg-surface)]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12.5px] font-semibold text-[var(--text-primary)]">
                    {item.title}
                  </span>
                  <span className="text-[10px] font-mono-num uppercase px-1.5 py-0.5 rounded bg-[var(--bg-elevated)] text-[var(--text-muted)]">
                    {item.category}
                  </span>
                </div>
                <p className="text-[11.5px] text-[var(--text-secondary)]">{item.body}</p>
                <div className="flex items-center justify-between text-[10.5px] text-[var(--text-muted)]">
                  <span>{new Date(item.createdAt).toLocaleString()}</span>
                  <span className="inline-flex items-center gap-1">
                    Open {item.deepLinkModule} <ExternalLink className="w-3 h-3" />
                  </span>
                </div>
              </button>
            ))
          )}
        </div>
      </div>
    </Dialog>
  );
}
