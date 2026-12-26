import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bot,
  History,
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
  AiContextPayloadDTO,
  AiConversationDTO,
  AiMessageDTO,
  AiPendingConfirmationDTO,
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
  const [isExpanded, setIsExpanded] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [conversations, setConversations] = useState<AiConversationDTO[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | undefined>(undefined);
  const [messages, setMessages] = useState<AiMessageDTO[]>([]);
  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [statusLabel, setStatusLabel] = useState<string | null>(null);
  const [streamingText, setStreamingText] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastFailedMessage, setLastFailedMessage] = useState<string | null>(null);
  const [resumeName, setResumeName] = useState<string | null>(null);
  const [uploadingResume, setUploadingResume] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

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

  useEffect(() => {
    if (isOpen) {
      void loadConversations();
      void loadResumeMeta();
    }
  }, [isOpen, loadConversations, loadResumeMeta]);

  // Android back-button / browser history integration for mobile full-screen sheet
  useEffect(() => {
    if (mode !== 'mobile' || !isOpen) return;
    const stateTag = { cadenceAiOpen: true };
    window.history.pushState(stateTag, '');

    const onPopState = () => {
      onOpenChange(false);
    };
    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('popstate', onPopState);
    };
  }, [mode, isOpen, onOpenChange]);

  // Auto-scroll to bottom when messages or streaming text change
  useEffect(() => {
    if (!scrollRef.current) return;
    scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages, streamingText, statusLabel]);

  // Auto-resize textarea
  useEffect(() => {
    if (!textareaRef.current) return;
    textareaRef.current.style.height = 'auto';
    textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 120)}px`;
  }, [input]);

  const handleSelectConversation = async (id: string) => {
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
          } else if (ev.type === 'delta') {
            setStatusLabel(null);
            setStreamingText((prev) => prev + ev.text);
          } else if (ev.type === 'done') {
            setIsStreaming(false);
            setStatusLabel(null);
            setStreamingText('');
            setActiveConvId(ev.conversation.id);
            setMessages((prev) => [
              ...prev.filter((m) => m.id !== optimisticId),
              { ...optimisticUser, conversationId: ev.conversation.id },
              ev.message,
            ]);
            void loadConversations();
            if (ev.mutatedModules.length > 0) {
              onRefreshModules(ev.mutatedModules);
            }
          } else if (ev.type === 'error') {
            setErrorMsg(ev.error);
            setLastFailedMessage(trimmed);
            setIsStreaming(false);
            setStatusLabel(null);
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

  // Desktop floating button when closed
  if (mode === 'desktop' && !isOpen) {
    return (
      <button
        type="button"
        onClick={() => onOpenChange(true)}
        aria-label="Open Cadence AI Assistant"
        className="hidden md:inline-flex fixed bottom-5 right-5 z-40 items-center gap-2 px-3.5 py-2.5 rounded-full bg-[var(--accent)] text-white shadow-lg border border-white/15 hover:brightness-110 active:scale-95 transition-all"
      >
        <Sparkles className="w-4 h-4" />
        <span className="text-[12.5px] font-semibold tracking-tight">Cadence AI</span>
        {isStreaming && (
          <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
        )}
      </button>
    );
  }

  if (!isOpen) return null;

  const containerClass =
    mode === 'mobile'
      ? 'fixed inset-0 z-50 flex flex-col bg-[var(--bg)] text-[var(--text-primary)]'
      : isExpanded
        ? 'hidden md:flex fixed bottom-5 right-5 z-50 w-[min(780px,calc(100vw-40px))] h-[min(760px,calc(100vh-88px))] flex-col rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-2xl overflow-hidden'
        : 'hidden md:flex fixed bottom-5 right-5 z-50 w-[410px] h-[580px] max-h-[calc(100vh-88px)] flex-col rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-2xl overflow-hidden';

  return (
    <div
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
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-[var(--border)] bg-[var(--surface-elevated)] shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-[var(--accent)]/15 border border-[var(--accent)]/30 flex items-center justify-center shrink-0">
            <Bot className="w-4 h-4 text-[var(--accent)]" />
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
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[var(--border)] text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-hover)] disabled:opacity-50"
          >
            <Sparkles className="w-3 h-3 text-[var(--accent)]" />
            <span>Briefing</span>
          </button>
          <button
            type="button"
            onClick={handleNewConversation}
            title="New conversation"
            className="p-1.5 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
          >
            <Plus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setShowHistory((v) => !v)}
            title="Conversation history"
            className={`p-1.5 rounded-md transition-colors ${
              showHistory
                ? 'bg-[var(--accent)]/15 text-[var(--accent)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-hover)]'
            }`}
          >
            <History className="w-4 h-4" />
          </button>
          {mode === 'desktop' && (
            <>
              <button
                type="button"
                onClick={() => setIsExpanded((v) => !v)}
                title={isExpanded ? 'Restore size' : 'Expand'}
                className="p-1.5 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
              >
                {isExpanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
              </button>
              <button
                type="button"
                onClick={() => onOpenChange(false)}
                title="Minimize"
                className="p-1.5 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
              >
                <Minus className="w-4 h-4" />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            title="Close"
            className="p-1.5 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* History Drawer */}
      {showHistory ? (
        <div className="flex-1 overflow-y-auto p-3 space-y-1.5 bg-[var(--bg)]">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[12px] font-semibold text-[var(--text-secondary)]">
              Recent Conversations
            </span>
            <button
              type="button"
              onClick={handleNewConversation}
              className="text-[11.5px] text-[var(--accent)] hover:underline"
            >
              + New Chat
            </button>
          </div>
          {conversations.length === 0 ? (
            <div className="text-[12px] text-[var(--text-muted)] py-8 text-center">
              No saved conversations yet.
            </div>
          ) : (
            conversations.map((conv) => (
              <div
                key={conv.id}
                onClick={() => handleSelectConversation(conv.id)}
                className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border cursor-pointer transition-colors ${
                  conv.id === activeConvId
                    ? 'border-[var(--accent)] bg-[var(--accent)]/10'
                    : 'border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-hover)]'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-[12.5px] font-medium text-[var(--text-primary)] truncate">
                    {conv.title}
                  </div>
                  <div className="text-[10.5px] text-[var(--text-muted)]">
                    {new Date(conv.updatedAt).toLocaleString()}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={(e) => handleDeleteConversation(conv.id, e)}
                  className="p-1 rounded text-[var(--text-muted)] hover:text-rose-400"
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
        <div ref={scrollRef} className="flex-1 overflow-y-auto p-3.5 space-y-3 bg-[var(--bg)]">
          {messages.length === 0 && !isStreaming && (
            <div className="py-4 space-y-4">
              <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3.5">
                <div className="text-[13px] font-semibold text-[var(--text-primary)] mb-1">
                  Cadence AI Workspace Assistant
                </div>
                <p className="text-[12px] text-[var(--text-secondary)] leading-relaxed">
                  Ask about your schedule, pending tasks, exam readiness, LeetCode &amp; GitHub progress,
                  internship pipeline, scraped jobs, market trends, or resume feedback.
                </p>
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)] px-0.5">
                  Suggested Prompts
                </div>
                <div className="grid grid-cols-1 gap-1.5">
                  {SUGGESTED_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => handleSend(prompt)}
                      className="text-left px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[12px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--accent)]/50 hover:bg-[var(--surface-hover)] transition-colors"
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
                className={`max-w-[92%] rounded-xl px-3 py-2 ${
                  msg.role === 'user'
                    ? 'bg-[var(--accent)] text-white text-[13px]'
                    : 'bg-[var(--surface)] border border-[var(--border)] text-[var(--text-primary)]'
                }`}
              >
                {msg.role === 'user' ? (
                  <div className="whitespace-pre-wrap break-words">{msg.content}</div>
                ) : (
                  <>
                    <MarkdownRenderer content={msg.content} />
                    <AiActionCards
                      cards={msg.cards}
                      pendingConfirmation={msg.pendingConfirmation}
                      onNavigateModule={(mod) => {
                        onNavigateModule(mod);
                        if (mode === 'mobile') onOpenChange(false);
                      }}
                      onRefreshModules={onRefreshModules}
                      onUpdateConfirmation={(updated) =>
                        handleUpdateConfirmation(msg.id, updated)
                      }
                    />
                  </>
                )}
              </div>
            </div>
          ))}

          {isStreaming && (
            <div className="flex flex-col items-start">
              <div className="max-w-[92%] rounded-xl px-3 py-2 bg-[var(--surface)] border border-[var(--border)]">
                {statusLabel && (
                  <div className="flex items-center gap-2 text-[12px] text-[var(--text-muted)] mb-1">
                    <span className="w-2 h-2 rounded-full bg-[var(--accent)] animate-pulse" />
                    <span>{statusLabel}</span>
                  </div>
                )}
                {streamingText && <MarkdownRenderer content={streamingText} />}
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-[12px] text-rose-300 flex items-center justify-between gap-2">
              <span>{errorMsg}</span>
              {lastFailedMessage && (
                <button
                  type="button"
                  onClick={() => handleSend(lastFailedMessage)}
                  className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded border border-rose-400/40 hover:bg-rose-500/20"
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
      <div className="border-t border-[var(--border)] bg-[var(--surface-elevated)] p-2.5 shrink-0">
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
            className="p-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-hover)] disabled:opacity-50 shrink-0"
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
            className="flex-1 resize-none rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)] max-h-[120px]"
          />

          {isStreaming ? (
            <button
              type="button"
              onClick={handleStop}
              title="Stop generation"
              className="p-2 rounded-lg bg-rose-500 text-white hover:opacity-90 shrink-0"
            >
              <Square className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              disabled={!input.trim()}
              onClick={() => void handleSend()}
              title="Send message"
              className="p-2 rounded-lg bg-[var(--accent)] text-white hover:opacity-90 disabled:opacity-40 shrink-0"
            >
              <Send className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
