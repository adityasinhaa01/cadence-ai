import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { MOTION_TAP, MOTION_VARIANTS } from '../lib/motion';
import {
  Bot,
  History,
  Loader2,
  Maximize2,
  Minimize2,
  Minus,
  Paperclip,
  Plus,
  RotateCw,
  Send,
  Sparkles,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AiActionCardDTO,
  AiBulkProgressDTO,
  AiContextPayloadDTO,
  AiConversationDTO,
  AiMessageDTO,
  AiPendingConfirmationDTO,
  BulkSchedulePlanDTO,
} from '@cadence/shared';
import { api, streamAssistantChat } from '../lib/api';
import { MarkdownRenderer } from './MarkdownRenderer';
import { AiActionCards } from './AiActionCards';

interface AiAssistantProps {
  mode: 'desktop' | 'mobile';
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  context: AiContextPayloadDTO;
  onNavigateModule: (module: string) => void;
  onRefreshModules: (modules: string[]) => void;
}

const SUGGESTED_PROMPTS = [
  'What should I focus on today?',
  'Summarize my upcoming examinations.',
  'Show my coding progress.',
  'Find internships matching my skills.',
  'Review my resume against market demand.',
  'Plan my next seven days.',
];

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const idx = result.indexOf(',');
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

export function AiAssistant({
  mode,
  isOpen,
  onOpenChange,
  context,
  onNavigateModule,
  onRefreshModules,
}: AiAssistantProps) {
  const [sizeMode, setSizeMode] = useState<'compact' | 'expanded' | 'fullscreen'>('compact');
  const [showHistory, setShowHistory] = useState(false);
  const [conversations, setConversations] = useState<AiConversationDTO[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | undefined>(undefined);
  const [messages, setMessages] = useState<AiMessageDTO[]>([]);
  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [statusLabel, setStatusLabel] = useState<string | null>(null);
  const [bulkProgress, setBulkProgress] = useState<AiBulkProgressDTO | null>(null);
  const [streamingText, setStreamingText] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastFailedMessage, setLastFailedMessage] = useState<string | null>(null);
  const [resumeName, setResumeName] = useState<string | null>(null);
  const [uploadingResume, setUploadingResume] = useState(false);
  const [bulkPlans, setBulkPlans] = useState<BulkSchedulePlanDTO[]>([]);

  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pushedHistoryRef = useRef(false);

  const loadConversations = useCallback(async () => {
    try {
      const res = await api.getAssistantConversations();
      setConversations(res.conversations);
    } catch {
      // ignore
    }
  }, []);

  const loadResumeMeta = useCallback(async () => {
    try {
      const res = await api.getResume();
      setResumeName(res.resume?.fileName || null);
    } catch {
      // ignore
    }
  }, []);

  const loadBulkPlans = useCallback(async () => {
    try {
      const res = await api.listBulkSchedulePlans();
      setBulkPlans(res.plans);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      void loadConversations();
      void loadResumeMeta();
      void loadBulkPlans();
    }
  }, [isOpen, loadConversations, loadResumeMeta, loadBulkPlans]);

  useEffect(() => {
    if (mode !== 'mobile' || !isOpen) return;
    if (!pushedHistoryRef.current) {
      window.history.pushState({ cadenceAiOpen: true }, '');
      pushedHistoryRef.current = true;
    }

    const onPopState = () => {
      pushedHistoryRef.current = false;
      onOpenChange(false);
    };
    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('popstate', onPopState);
      if (pushedHistoryRef.current && window.history.state?.cadenceAiOpen) {
        pushedHistoryRef.current = false;
        window.history.back();
      }
    };
  }, [mode, isOpen, onOpenChange]);

  // Desktop Escape key to minimize/close assistant panel
  useEffect(() => {
    if (mode !== 'desktop' || !isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onOpenChange(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mode, isOpen, onOpenChange]);

  useEffect(() => {
    if (!scrollRef.current) return;
    scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages, streamingText, statusLabel]);

  useEffect(() => {
    if (!textareaRef.current) return;
    textareaRef.current.style.height = 'auto';
    textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 120)}px`;
  }, [input]);

  const handleSelectConversation = async (id: string) => {
    abortRef.current?.abort();
    setIsStreaming(false);
    setStatusLabel(null);
    setStreamingText('');
    setShowHistory(false);
    setErrorMsg(null);
    try {
      const res = await api.getAssistantConversation(id);
      setActiveConvId(res.conversation.id);
      setMessages(res.messages);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load conversation');
    }
  };

  const handleDeleteConversation = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await api.deleteAssistantConversation(id);
      setConversations((prev) => prev.filter((c) => c.id !== id));
      if (activeConvId === id) {
        setActiveConvId(undefined);
        setMessages([]);
      }
    } catch {
      // ignore
    }
  };

  const handleNewConversation = () => {
    abortRef.current?.abort();
    setIsStreaming(false);
    setStatusLabel(null);
    setStreamingText('');
    setErrorMsg(null);
    setLastFailedMessage(null);
    setActiveConvId(undefined);
    setMessages([]);
    setShowHistory(false);
  };

  const handleSend = async (overrideText?: string) => {
    const trimmed = (overrideText ?? input).trim();
    if (!trimmed || isStreaming) return;

    if (!overrideText) setInput('');
    setErrorMsg(null);
    setLastFailedMessage(null);
    setStreamingText('');
    setStatusLabel('Thinking...');
    setIsStreaming(true);

    const optimisticId = `local-${Date.now()}`;
    const optimisticUser: AiMessageDTO = {
      id: optimisticId,
      conversationId: activeConvId || 'pending',
      role: 'user',
      content: trimmed,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticUser]);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      await streamAssistantChat({
        conversationId: activeConvId,
        message: trimmed,
        context,
        signal: controller.signal,
        onEvent: (ev) => {
          if (ev.type === 'meta') {
            setActiveConvId(ev.conversationId);
          } else if (ev.type === 'status') {
            setStatusLabel(ev.label);
          } else if (ev.type === 'bulk_progress') {
            setBulkProgress(ev.progress);
            if (ev.progress.completedCount > 0) {
              onRefreshModules(['calendar', 'todo']);
            }
          } else if (ev.type === 'delta') {
            setStatusLabel(null);
            setStreamingText((prev) => prev + ev.text);
          } else if (ev.type === 'done') {
            setIsStreaming(false);
            setStatusLabel(null);
            setBulkProgress(null);
            setStreamingText('');
            setActiveConvId(ev.conversation.id);
            setMessages((prev) => [
              ...prev.filter((m) => m.id !== optimisticId),
              { ...optimisticUser, conversationId: ev.conversation.id },
              ev.message,
            ]);
            void loadConversations();
            void loadBulkPlans();
            if (ev.mutatedModules.length > 0) {
              onRefreshModules(ev.mutatedModules);
            }
          } else if (ev.type === 'error') {
            setErrorMsg(ev.error);
            setLastFailedMessage(trimmed);
            setIsStreaming(false);
            setStatusLabel(null);
            setBulkProgress(null);
          }
        },
      });
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        setErrorMsg(err instanceof Error ? err.message : 'Assistant request failed');
        setLastFailedMessage(trimmed);
      }
      setIsStreaming(false);
      setStatusLabel(null);
      setStreamingText('');
    }
  };

  const handleStop = () => {
    abortRef.current?.abort();
    setIsStreaming(false);
    setStatusLabel(null);
    setStreamingText('');
    setMessages((prev) => [
      ...prev,
      {
        id: `stopped-${Date.now()}`,
        conversationId: activeConvId || 'pending',
        role: 'assistant',
        content:
          '_Generation stopped. Any tool actions already committed to your workspace remain saved._',
        createdAt: new Date().toISOString(),
      },
    ]);
  };

  const handleResumeUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingResume(true);
    setErrorMsg(null);
    try {
      const base64Content = await fileToBase64(file);
      const res = await api.uploadResume({ fileName: file.name, base64Content });
      setResumeName(res.resume.fileName);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Resume upload failed');
    } finally {
      setUploadingResume(false);
    }
  };

  const handleUpdateConfirmation = (
    messageId: string,
    updated: AiPendingConfirmationDTO,
  ) => {
    setMessages((prev) =>
      prev.map((m) => (m.id === messageId ? { ...m, pendingConfirmation: updated } : m)),
    );
  };

  const containerClass =
    mode === 'mobile'
      ? 'fixed inset-0 z-50 flex flex-col bg-[var(--bg-app)] text-[var(--text-primary)]'
      : sizeMode === 'fullscreen'
        ? 'hidden md:flex fixed inset-3 z-50 flex-col rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-[var(--text-primary)] shadow-2xl overflow-hidden'
        : sizeMode === 'expanded'
          ? 'hidden md:flex fixed bottom-5 right-5 z-50 w-[min(780px,calc(100vw-40px))] h-[min(760px,calc(100vh-88px))] flex-col rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-[var(--text-primary)] shadow-xl overflow-hidden'
          : 'hidden md:flex fixed bottom-5 right-5 z-50 w-[410px] h-[580px] max-h-[calc(100vh-88px)] flex-col rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-app)] text-[var(--text-primary)] shadow-xl overflow-hidden';

  const panelMotion =
    mode === 'mobile' ? MOTION_VARIANTS.bottomSheet : MOTION_VARIANTS.dialogDesktop;

  return (
    <AnimatePresence mode="wait">
      {mode === 'desktop' && !isOpen ? (
        <motion.button
          key="cadence-ai-fab"
          type="button"
          initial={{ opacity: 0, y: 8, scale: 0.94 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 6, scale: 0.94 }}
          whileHover={{ y: -2, scale: 1.02 }}
          whileTap={MOTION_TAP}
          transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
          onClick={() => onOpenChange(true)}
          aria-label={
            isStreaming
              ? 'Cadence AI is generating a response — click to view'
              : errorMsg
              ? 'Cadence AI unavailable — click to retry'
              : 'Ask Cadence AI Assistant'
          }
          className={`group hidden md:inline-flex fixed bottom-5 right-5 z-40 items-center gap-2.5 pl-1.5 pr-4 py-1.5 rounded-full bg-white/95 dark:bg-[#17171A]/95 backdrop-blur-md border border-stone-200/90 dark:border-zinc-700/80 shadow-lg shadow-black/10 dark:shadow-black/45 hover:shadow-xl hover:border-emerald-500/40 dark:hover:border-emerald-500/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50 transition-[box-shadow,border-color] cursor-pointer ${
            !isStreaming ? 'animate-cadence-ai-float' : ''
          }`}
        >
          <span className="relative flex items-center justify-center w-9 h-9 shrink-0">
            <span
              aria-hidden="true"
              className="absolute inset-0 rounded-full animate-cadence-ai-ring pointer-events-none"
              style={{
                border: `1.5px solid ${errorMsg ? '#f43f5e' : 'var(--accent-color)'}`,
              }}
            />
            <span
              className="relative z-10 w-9 h-9 rounded-full flex items-center justify-center text-white shadow-sm"
              style={{ backgroundColor: errorMsg ? '#e11d48' : 'var(--accent-color)' }}
            >
              {isStreaming ? (
                <Loader2 className="w-4 h-4 text-white animate-spin" />
              ) : (
                <Sparkles className="w-4 h-4 text-white animate-cadence-ai-sparkle" />
              )}
            </span>
          </span>
          <span className="flex flex-col items-start text-left leading-none">
            <span className="text-[13px] font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
              Ask Cadence
            </span>
            {(isStreaming || errorMsg) && (
              <span
                className={`text-[10px] font-medium mt-0.5 ${
                  errorMsg
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {errorMsg ? 'Unavailable' : 'Thinking...'}
              </span>
            )}
          </span>
        </motion.button>
      ) : isOpen ? (
        <motion.div
          key="cadence-ai-panel"
          layout
          initial={panelMotion.initial}
          animate={panelMotion.animate}
          exit={panelMotion.exit}
          transition={panelMotion.transition}
          className={containerClass}
          style={
            mode === 'mobile'
              ? {
                  paddingTop: 'env(safe-area-inset-top, 0px)',
                  paddingBottom: 'env(safe-area-inset-bottom, 0px)',
                }
              : undefined
          }
        >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className="w-7 h-7 rounded-md text-white flex items-center justify-center shrink-0"
            style={{ backgroundColor: 'var(--accent-color)' }}
          >
            <Bot className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-[13px] font-semibold text-[var(--text-primary)] leading-tight truncate">
              Cadence AI
            </div>
            <div className="text-[10.5px] text-[var(--text-muted)] truncate">
              {resumeName ? `Resume: ${resumeName}` : `Context: ${context.activeModule}`}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => handleSend('Give me my daily briefing for today.')}
            disabled={isStreaming}
            title="Daily Briefing"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-stone-200 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-900 text-[11px] font-medium text-zinc-700 dark:text-zinc-300 hover:bg-stone-100 dark:hover:bg-zinc-800 disabled:opacity-50 cursor-pointer"
          >
            <Sparkles className="w-3 h-3" style={{ color: 'var(--accent-color)' }} />
            <span>Briefing</span>
          </button>
          <button
            type="button"
            onClick={handleNewConversation}
            title="New conversation"
            className="p-1.5 rounded-md text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-stone-100 dark:hover:bg-zinc-800 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setShowHistory((v) => !v)}
            title="Conversation history"
            className={`p-1.5 rounded-md transition-colors cursor-pointer ${
              showHistory
                ? 'bg-stone-200/80 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100'
                : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-stone-100 dark:hover:bg-zinc-800'
            }`}
          >
            <History className="w-4 h-4" />
          </button>
          {mode === 'desktop' && (
            <>
              <button
                type="button"
                onClick={() =>
                  setSizeMode((m) =>
                    m === 'compact' ? 'expanded' : m === 'expanded' ? 'fullscreen' : 'compact'
                  )
                }
                title={
                  sizeMode === 'compact'
                    ? 'Expand panel'
                    : sizeMode === 'expanded'
                      ? 'Full screen'
                      : 'Restore compact size'
                }
                className="p-1.5 rounded-md text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-stone-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                {sizeMode === 'fullscreen' ? (
                  <Minimize2 className="w-3.5 h-3.5" />
                ) : (
                  <Maximize2 className="w-3.5 h-3.5" />
                )}
              </button>
              <button
                type="button"
                onClick={() => onOpenChange(false)}
                title="Minimize"
                className="p-1.5 rounded-md text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-stone-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <Minus className="w-4 h-4" />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            title="Close"
            className="p-1.5 rounded-md text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-stone-100 dark:hover:bg-zinc-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* History Drawer */}
      {showHistory ? (
        <div className="flex-1 overflow-y-auto p-3.5 space-y-1.5">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[12px] font-semibold text-zinc-600 dark:text-zinc-400">
              Recent Conversations
            </span>
            <button
              type="button"
              onClick={handleNewConversation}
              className="text-[11.5px] font-medium hover:underline cursor-pointer"
              style={{ color: 'var(--accent-color)' }}
            >
              + New Chat
            </button>
          </div>
          {conversations.length === 0 ? (
            <div className="text-[12px] text-zinc-500 dark:text-zinc-400 py-8 text-center">
              No saved conversations yet.
            </div>
          ) : (
            conversations.map((conv) => (
              <div
                key={conv.id}
                onClick={() => handleSelectConversation(conv.id)}
                className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border cursor-pointer transition-colors ${
                  conv.id === activeConvId
                    ? 'border-stone-300 dark:border-zinc-600 bg-stone-200/70 dark:bg-zinc-800'
                    : 'border-stone-200 dark:border-zinc-800 bg-white dark:bg-[#1a1a1d] hover:bg-stone-50 dark:hover:bg-zinc-800/70'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-[12.5px] font-medium text-zinc-900 dark:text-zinc-100 truncate">
                    {conv.title}
                  </div>
                  <div className="text-[10.5px] text-zinc-500 dark:text-zinc-400">
                    {new Date(conv.updatedAt).toLocaleString()}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={(e) => handleDeleteConversation(conv.id, e)}
                  className="p-1 rounded text-zinc-400 hover:text-rose-500 cursor-pointer"
                  title="Delete conversation"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      ) : (
        /* Messages Area */
        <div ref={scrollRef} className="flex-1 overflow-y-auto p-3.5 space-y-3">
          {(() => {
            const visibleCardPlanIds = new Set<string>();
            for (const m of messages) {
              for (const c of m.cards || []) {
                if (c.type === 'bulk_schedule') {
                  for (const it of c.items || []) {
                    if (it.planId) visibleCardPlanIds.add(String(it.planId));
                  }
                }
              }
            }
            const unattachedPlans = bulkPlans
              .filter((p) => !p.undone && p.completedCount > 0 && !visibleCardPlanIds.has(p.id))
              .slice(0, 3);
            if (unattachedPlans.length === 0) return null;
            const bulkPlansMap = Object.fromEntries(bulkPlans.map((p) => [p.id, p]));
            const cards: AiActionCardDTO[] = unattachedPlans.map((p) => ({
              id: `recent-bulk-${p.id}`,
              type: 'bulk_schedule',
              title: `Bulk Schedule (${p.completedCount}/${p.totalEvents})`,
              subtitle: `${p.totalBatches} batch(es) · DB-verified`,
              items: [
                {
                  planId: p.id,
                  status: p.status,
                  requestedCount: p.totalEvents,
                  totalEvents: p.totalEvents,
                  createdCount: p.completedCount,
                  completedCount: p.completedCount,
                  failedCount: p.failedCount,
                  skippedDuplicates: 0,
                  undone: p.undone,
                },
              ],
              action: { label: 'Open Calendar', module: 'calendar' },
            }));
            return (
              <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-[#1a1a1d] p-2.5 shadow-2xs">
                <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400 px-0.5">
                  Active Bulk Schedules
                </div>
                <AiActionCards
                  cards={cards}
                  bulkPlansById={bulkPlansMap}
                  onNavigateModule={(mod) => {
                    onNavigateModule(mod);
                    if (mode === 'mobile') onOpenChange(false);
                  }}
                  onRefreshModules={onRefreshModules}
                  onUpdateConfirmation={() => {}}
                  onBulkPlanUpdated={(updated) =>
                    setBulkPlans((prev) => prev.map((p) => (p.id === updated.id ? updated : p)))
                  }
                />
              </div>
            );
          })()}
          {messages.length === 0 && !isStreaming && (
            <div className="py-2 space-y-4">
              <div className="rounded-xl border border-stone-200 dark:border-zinc-800 bg-white dark:bg-[#1a1a1d] p-3.5 shadow-2xs">
                <div className="text-[13px] font-semibold text-zinc-900 dark:text-zinc-100 mb-1">
                  Cadence AI Workspace Assistant
                </div>
                <p className="text-[12px] text-zinc-600 dark:text-zinc-400 leading-relaxed">
                  Ask about your schedule, pending tasks, exam readiness, LeetCode &amp; GitHub progress,
                  internship pipeline, scraped jobs, market trends, or resume feedback.
                </p>
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400 px-0.5">
                  Suggested Prompts
                </div>
                <div className="grid grid-cols-1 gap-1.5">
                  {SUGGESTED_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => handleSend(prompt)}
                      className="text-left px-3 py-2 rounded-lg border border-stone-200 dark:border-zinc-800 bg-white dark:bg-[#1a1a1d] text-[12px] text-zinc-700 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-zinc-100 hover:border-stone-300 dark:hover:border-zinc-700 hover:bg-stone-50 dark:hover:bg-zinc-800/80 transition-colors cursor-pointer"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`max-w-[92%] rounded-xl px-3.5 py-2.5 ${
                  msg.role === 'user'
                    ? 'text-white text-[13px] shadow-2xs'
                    : 'bg-white dark:bg-[#1a1a1d] border border-stone-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-2xs'
                }`}
                style={msg.role === 'user' ? { backgroundColor: 'var(--accent-color)' } : undefined}
              >
                {msg.role === 'user' ? (
                  <div className="whitespace-pre-wrap break-words">{msg.content}</div>
                ) : (
                  <>
                    <MarkdownRenderer content={msg.content} />
                    <AiActionCards
                      cards={msg.cards}
                      pendingConfirmation={msg.pendingConfirmation}
                      bulkPlansById={Object.fromEntries(bulkPlans.map((p) => [p.id, p]))}
                      onNavigateModule={(mod) => {
                        onNavigateModule(mod);
                        if (mode === 'mobile') onOpenChange(false);
                      }}
                      onRefreshModules={onRefreshModules}
                      onUpdateConfirmation={(updated) =>
                        handleUpdateConfirmation(msg.id, updated)
                      }
                      onBulkPlanUpdated={(updated) =>
                        setBulkPlans((prev) => prev.map((p) => (p.id === updated.id ? updated : p)))
                      }
                    />
                  </>
                )}
              </div>
            </div>
          ))}

          {isStreaming && (
            <div className="flex flex-col items-start">
              <div className="max-w-[92%] rounded-xl px-3.5 py-2.5 bg-white dark:bg-[#1a1a1d] border border-stone-200 dark:border-zinc-800 shadow-2xs">
                {statusLabel && (
                  <div className="flex items-center gap-2 text-[12px] text-zinc-500 dark:text-zinc-400 mb-1">
                    <span
                      className="w-2 h-2 rounded-full animate-pulse"
                      style={{ backgroundColor: 'var(--accent-color)' }}
                    />
                    <span>{statusLabel}</span>
                  </div>
                )}
                {bulkProgress && (
                  <div className="mb-2 rounded-lg border border-stone-200 dark:border-zinc-800 bg-[#FAF9F7] dark:bg-[#141416] p-2.5 text-[11px] space-y-1.5 min-w-[230px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                        Bulk Scheduling · Batch {bulkProgress.currentBatch}/{bulkProgress.totalBatches}
                      </span>
                      <button
                        type="button"
                        onClick={handleStop}
                        className="px-1.5 py-0.5 rounded border border-rose-500/40 text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-stone-200 dark:bg-zinc-800 overflow-hidden">
                      <div
                        className="h-full transition-all duration-200"
                        style={{
                          width: `${Math.min(100, Math.round(((bulkProgress.completedCount + bulkProgress.failedCount) / Math.max(1, bulkProgress.totalEvents)) * 100))}%`,
                          backgroundColor: 'var(--accent-color)',
                        }}
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-zinc-600 dark:text-zinc-400 font-mono-num">
                      <span>Total: {bulkProgress.totalEvents}</span>
                      <span className="text-emerald-600 dark:text-emerald-400">
                        Created: {bulkProgress.completedCount}
                      </span>
                      <span>Remaining: {bulkProgress.remainingCount}</span>
                      {bulkProgress.failedCount > 0 && (
                        <span className="text-rose-500">Failed: {bulkProgress.failedCount}</span>
                      )}
                    </div>
                    {bulkProgress.message && (
                      <div className="text-zinc-500 dark:text-zinc-400 truncate">
                        {bulkProgress.message}
                      </div>
                    )}
                  </div>
                )}
                {streamingText && <MarkdownRenderer content={streamingText} />}
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-[12px] text-rose-600 dark:text-rose-400 flex items-center justify-between gap-2">
              <span>{errorMsg}</span>
              {lastFailedMessage && (
                <button
                  type="button"
                  onClick={() => handleSend(lastFailedMessage)}
                  className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded border border-rose-400/40 hover:bg-rose-500/20 cursor-pointer"
                >
                  <RotateCw className="w-3 h-3" />
                  <span>Retry</span>
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Input Footer */}
      <div className="border-t border-stone-200 dark:border-zinc-800 bg-white/95 dark:bg-[#161618]/95 backdrop-blur-xl p-2.5 shrink-0">
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,.docx,.txt,.md"
          onChange={handleResumeUpload}
          className="hidden"
        />
        <div className="flex items-end gap-2">
          <button
            type="button"
            disabled={uploadingResume || isStreaming}
            onClick={() => fileInputRef.current?.click()}
            title={resumeName ? `Replace resume (${resumeName})` : 'Upload resume (PDF/DOCX/TXT)'}
            className="p-2 rounded-lg border border-stone-200 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-stone-100 dark:hover:bg-zinc-800 disabled:opacity-50 shrink-0 cursor-pointer"
          >
            <Paperclip className="w-4 h-4" />
          </button>

          <textarea
            ref={textareaRef}
            rows={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void handleSend();
              }
            }}
            placeholder="Ask Cadence AI anything..."
            className="flex-1 resize-none rounded-lg border border-stone-200 dark:border-zinc-700 bg-stone-50 dark:bg-zinc-900 px-3 py-2 text-[13px] text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-stone-400 dark:focus:border-zinc-500 max-h-[120px]"
          />

          {isStreaming ? (
            <button
              type="button"
              onClick={handleStop}
              title="Stop generation"
              className="p-2 rounded-lg bg-rose-500 text-white hover:opacity-90 shrink-0 cursor-pointer"
            >
              <Square className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              disabled={!input.trim()}
              onClick={() => void handleSend()}
              title="Send message"
              className="p-2 rounded-lg text-white hover:opacity-90 disabled:opacity-40 shrink-0 cursor-pointer"
              style={{ backgroundColor: 'var(--accent-color)' }}
            >
              <Send className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
