import React, { useState } from 'react';
import { Sparkles, Loader2, AlertTriangle, RefreshCw } from 'lucide-react';
import { queryDairyAI } from '../../services/aiClient';

/**
 * Reusable AI Analysis Panel used across AI Tools modules.
 * Displays clear loading state, grounded AI summary, or helpful error when AI API key is unconfigured.
 */
export const AIInsightBanner = ({
  tool,
  title = 'AI विश्लेषण (AI Insights)',
  defaultPrompt,
  context,
  currentUser,
  isDark,
  buttonLabel = 'AI से विश्लेषण करवाएं (Analyze with AI)'
}) => {
  const [loading, setLoading] = useState(false);
  const [reply, setReply] = useState('');
  const [error, setError] = useState('');
  const [meta, setMeta] = useState(null);

  const runAnalysis = async () => {
    setLoading(true);
    setError('');
    const res = await queryDairyAI({
      tool,
      question: defaultPrompt,
      context,
      currentUser
    });
    setLoading(false);

    if (res.success) {
      setReply(res.reply);
      setMeta({ provider: res.provider, model: res.model });
    } else {
      setError(res.error || 'AI सेवा उपलब्ध नहीं है।');
    }
  };

  return (
    <div
      className={`rounded-2xl border p-4 transition-all ${
        isDark
          ? 'bg-gradient-to-br from-slate-900 via-slate-900 to-violet-950/40 border-violet-800/50 text-slate-100'
          : 'bg-gradient-to-br from-violet-50/70 via-white to-indigo-50/50 border-violet-200 text-slate-800'
      }`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
            isDark ? 'bg-violet-500/20 text-violet-300' : 'bg-violet-100 text-violet-700'
          }`}>
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <h4 className="text-sm font-extrabold">{title}</h4>
            <p className={`text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
              केवल आपके वास्तविक Supabase डेटा के आधार पर (Read-Only & Privacy-Safe)
            </p>
          </div>
        </div>

        <button
          onClick={runAnalysis}
          disabled={loading}
          className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-60 text-white text-xs font-extrabold shadow-sm transition-all active:scale-95 flex items-center justify-center gap-1.5 cursor-pointer"
        >
          {loading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>विश्लेषण जारी है...</span>
            </>
          ) : (
            <>
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{reply ? 'पुनः विश्लेषण करें' : buttonLabel}</span>
            </>
          )}
        </button>
      </div>

      {error && (
        <div className={`mt-3 p-3 rounded-xl border text-xs flex items-start gap-2 ${
          isDark
            ? 'bg-amber-950/50 border-amber-700/60 text-amber-200'
            : 'bg-amber-50 border-amber-300 text-amber-900'
        }`}>
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-500" />
          <div className="leading-relaxed">{error}</div>
        </div>
      )}

      {reply && (
        <div className={`mt-3 p-3.5 rounded-xl border text-xs sm:text-sm whitespace-pre-wrap leading-relaxed ${
          isDark
            ? 'bg-slate-950/70 border-slate-800 text-slate-200'
            : 'bg-white border-violet-100 text-slate-800'
        }`}>
          {reply}
          {meta && (
            <div className={`mt-2 pt-2 border-t text-[10px] font-semibold ${
              isDark ? 'border-slate-800 text-slate-500' : 'border-slate-100 text-slate-400'
            }`}>
              Verified Real-Data Summary • AI Engine: {meta.provider} ({meta.model})
            </div>
          )}
        </div>
      )}
    </div>
  );
};
