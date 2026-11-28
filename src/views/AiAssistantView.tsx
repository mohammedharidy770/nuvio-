import React, { useRef, useState } from 'react';
import { Check, Send, Trash2 } from 'lucide-react';
import type { AiActionResult, AppLanguage, ChatMessage } from '../types';
import { t } from '../lib/i18n';

interface AiAssistantViewProps {
  language: AppLanguage;
  messages: ChatMessage[];
  onSendMessage: (
    message: string
  ) => Promise<{ reply: string; actions: AiActionResult[] }>;
  onClearChat: () => Promise<void>;
}

export const AiAssistantView: React.FC<AiAssistantViewProps> = ({
  language,
  messages,
  onSendMessage,
  onClearChat,
}) => {
  const dict = t(language);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const submitPrompt = async (promptText: string) => {
    const clean = promptText.trim();
    if (!clean || loading) return;
    setInput('');
    setError(null);
    setLoading(true);
    try {
      await onSendMessage(clean);
      setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'AI request failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col h-[calc(100vh-11rem)] min-h-[500px]">
      <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            {dict.ai.title}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {dict.ai.subtitle}
          </p>
        </div>
        {messages.length > 0 && (
          <button
            type="button"
            onClick={() => void onClearChat()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>{dict.ai.clearChat}</span>
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-5 space-y-4">
        {messages.length === 0 ? (
          <div className="py-10 max-w-xl mx-auto space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {dict.ai.suggestions.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() => void submitPrompt(suggestion)}
                  className="text-start rounded-lg border border-slate-200 dark:border-slate-800 p-3 text-xs text-slate-700 dark:text-slate-300 hover:border-blue-500 dark:hover:border-blue-500 transition-colors cursor-pointer"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex flex-col ${
                msg.role === 'user' ? 'items-end' : 'items-start'
              }`}
            >
              <div
                className={`max-w-[85%] rounded-xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                  msg.role === 'user'
                    ? 'bg-blue-600 text-white'
                    : 'border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100'
                }`}
              >
                {msg.text}
              </div>

              {msg.actions && msg.actions.length > 0 && (
                <div className="mt-2 space-y-1.5 max-w-[85%]">
                  {msg.actions.map((act, idx) => (
                    <div
                      key={`${msg.id}-act-${idx}`}
                      className="flex items-center gap-2 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30 px-3 py-1.5 text-xs text-emerald-800 dark:text-emerald-300"
                    >
                      <Check className="w-3.5 h-3.5 shrink-0" />
                      <span className="font-semibold">{dict.ai.executedAction}:</span>
                      <span>{act.summary}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))
        )}

        {loading && (
          <div className="text-xs text-slate-500 animate-pulse">
            {language === 'ar' ? 'جاري التفكير والتنفيذ...' : 'Thinking and executing...'}
          </div>
        )}

        {error && (
          <div className="rounded-lg border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-4 py-2.5 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        )}
        <div ref={endRef} />
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submitPrompt(input);
        }}
        className="p-4 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={dict.ai.placeholder}
          className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer shrink-0"
        >
          <Send className="w-4 h-4" />
          <span>{dict.ai.send}</span>
        </button>
      </form>
    </div>
  );
};
