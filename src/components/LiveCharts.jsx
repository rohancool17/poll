import React from 'react';
import { CheckCircle2, EyeOff, MessageSquareQuote, Star, Trophy, Users } from 'lucide-react';

const WORD_CLOUD_PALETTE = [
  '#38bdf8',
  '#34d399',
  '#fbbf24',
  '#f472b6',
  '#a78bfa',
  '#2dd4bf',
  '#fb7185',
  '#60a5fa',
];

export function LiveQuestionChart({
  question,
  aggregation,
  dark = true,
  hideResults = false,
  compact = false,
  qrDataUrl = '',
  joinUrl = '',
  meetingCode = '',
}) {
  if (!question) return null;

  if (question.type === 'welcome') {
    return (
      <div className="flex flex-col items-center justify-center text-center py-6 px-4 animate-pop-in">
        {qrDataUrl && (
          <div className="bg-white p-4 rounded-2xl shadow-2xl border border-slate-200 mb-6">
            <img src={qrDataUrl} alt="Join QR Code" className={compact ? 'w-40 h-40' : 'w-56 h-56'} />
          </div>
        )}
        <div
          className={`inline-flex items-center gap-3 px-6 py-3 rounded-2xl border text-lg font-semibold mb-4 ${
            dark
              ? 'bg-white/10 border-white/20 text-white'
              : 'bg-slate-100 border-slate-200 text-slate-800'
          }`}
        >
          <span>Join at</span>
          <span className="font-mono text-sky-400 font-bold">{joinUrl || `${window.location.host}/join`}</span>
          <span>•</span>
          <span>Code</span>
          <span className="font-mono text-2xl font-extrabold tracking-widest text-emerald-400">
            {meetingCode}
          </span>
        </div>
        <p className={`text-sm ${dark ? 'text-slate-300' : 'text-slate-500'}`}>
          Enter your name &amp; mobile number once to answer all live questions
        </p>
      </div>
    );
  }

  if (hideResults) {
    return (
      <div
        className={`flex flex-col items-center justify-center rounded-3xl border p-12 text-center ${
          dark
            ? 'bg-white/5 border-white/10 text-slate-200'
            : 'bg-slate-100/80 border-slate-200 text-slate-700'
        }`}
      >
        <div className="w-16 h-16 rounded-full bg-amber-500/20 text-amber-400 flex items-center justify-center mb-4">
          <EyeOff className="w-8 h-8" />
        </div>
        <h3 className="text-2xl font-bold mb-2">Results Hidden While Voting</h3>
        <p className={`max-w-md ${dark ? 'text-slate-300' : 'text-slate-500'}`}>
          {aggregation?.totalResponses || 0} response{aggregation?.totalResponses === 1 ? '' : 's'} recorded so far.
          Press <kbd className="px-2 py-0.5 rounded bg-black/20 font-mono text-xs">H</kbd> or click{' '}
          <strong>Reveal Results</strong> when ready.
        </p>
      </div>
    );
  }

  if (question.type === 'mcq') {
    const options = aggregation?.options || question.options || [];
    const total = aggregation?.totalResponses || 0;
    const showCorrect = Boolean(question.settings?.showCorrectAnswer);

    return (
      <div className="space-y-4 w-full">
        {options.map((opt, idx) => {
          const count = opt.count || 0;
          const pct = total > 0 ? Math.round((count / total) * 100) : 0;
          const barColor = opt.color || '#3b82f6';
          return (
            <div
              key={opt.id || idx}
              className={`rounded-2xl p-4 border transition-all duration-300 ${
                dark
                  ? 'bg-white/5 border-white/10'
                  : 'bg-white border-slate-200 shadow-sm'
              }`}
            >
              <div className="flex items-center justify-between gap-4 mb-2.5">
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className="w-3.5 h-3.5 rounded-full shrink-0"
                    style={{ backgroundColor: barColor }}
                  />
                  <span
                    className={`font-semibold truncate ${
                      compact ? 'text-base' : 'text-xl'
                    } ${dark ? 'text-white' : 'text-slate-900'}`}
                  >
                    {opt.label}
                  </span>
                  {showCorrect && opt.isCorrect && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 shrink-0">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Correct
                    </span>
                  )}
                </div>
                <div className="flex items-baseline gap-2 shrink-0">
                  <span className={`font-extrabold ${compact ? 'text-lg' : 'text-2xl'} ${dark ? 'text-white' : 'text-slate-900'}`}>
                    {pct}%
                  </span>
                  <span className={`text-sm font-medium ${dark ? 'text-slate-400' : 'text-slate-500'}`}>
                    ({count})
                  </span>
                </div>
              </div>
              <div className={`w-full rounded-full overflow-hidden ${compact ? 'h-3' : 'h-4'} ${dark ? 'bg-white/10' : 'bg-slate-100'}`}>
                <div
                  className="h-full rounded-full transition-all duration-700 ease-out"
                  style={{
                    width: `${Math.max(pct, count > 0 ? 3 : 0)}%`,
                    backgroundColor: barColor,
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  if (question.type === 'word_cloud') {
    const words = aggregation?.words || [];
    if (words.length === 0) {
      return (
        <EmptyResponses dark={dark} label="Waiting for doctors to submit words..." />
      );
    }
    const maxCount = Math.max(...words.map((w) => w.count), 1);
    const minCount = Math.min(...words.map((w) => w.count), 1);

    return (
      <div
        className={`rounded-3xl border p-8 flex flex-wrap items-center justify-center gap-x-6 gap-y-4 min-h-[260px] ${
          dark ? 'bg-white/5 border-white/10' : 'bg-white border-slate-200 shadow-sm'
        }`}
      >
        {words.map((w, idx) => {
          const ratio = maxCount === minCount ? 0.6 : (w.count - minCount) / (maxCount - minCount);
          const fontSize = compact ? 16 + ratio * 22 : 20 + ratio * 38;
          const color = WORD_CLOUD_PALETTE[idx % WORD_CLOUD_PALETTE.length];
          return (
            <span
              key={w.text}
              className="inline-flex items-baseline gap-1.5 font-display font-extrabold transition-all duration-500 animate-pop-in leading-tight"
              style={{ fontSize: `${Math.round(fontSize)}px`, color }}
              title={`${w.text}: ${w.count} mention${w.count > 1 ? 's' : ''}`}
            >
              {w.text}
              <span className={`text-xs font-semibold ${dark ? 'text-slate-400' : 'text-slate-500'}`}>
                {w.count > 1 ? `×${w.count}` : ''}
              </span>
            </span>
          );
        })}
      </div>
    );
  }

  if (question.type === 'rating') {
    const scaleMax = Number(aggregation?.scaleMax || question.settings?.scaleMax || 5);
    const avg = aggregation?.average || 0;
    const total = aggregation?.totalResponses || 0;
    const dist = aggregation?.distribution || [];

    return (
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-center">
        <div
          className={`rounded-3xl border p-8 text-center flex flex-col items-center justify-center ${
            dark ? 'bg-white/5 border-white/10' : 'bg-white border-slate-200 shadow-sm'
          }`}
        >
          <div className="inline-flex items-center gap-2 text-amber-400 mb-2">
            <Star className="w-7 h-7 fill-amber-400" />
            <span className="text-sm font-bold uppercase tracking-wider">Average Score</span>
          </div>
          <div className={`text-6xl font-display font-extrabold my-2 ${dark ? 'text-white' : 'text-slate-900'}`}>
            {total > 0 ? avg.toFixed(1) : '—'}
          </div>
          <div className={`text-sm ${dark ? 'text-slate-400' : 'text-slate-500'}`}>
            out of {scaleMax} ({total} rating{total === 1 ? '' : 's'})
          </div>
        </div>

        <div
          className={`md:col-span-2 rounded-3xl border p-6 space-y-3 ${
            dark ? 'bg-white/5 border-white/10' : 'bg-white border-slate-200 shadow-sm'
          }`}
        >
          {(dist.length > 0
            ? dist
            : Array.from({ length: scaleMax }, (_, i) => ({ score: i + 1, count: 0, percentage: 0 }))
          ).map((item) => (
            <div key={item.score} className="flex items-center gap-4">
              <div className={`w-10 font-bold text-right flex items-center justify-end gap-1 ${dark ? 'text-slate-200' : 'text-slate-700'}`}>
                <span>{item.score}</span>
                <Star className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />
              </div>
              <div className={`flex-1 h-4 rounded-full overflow-hidden ${dark ? 'bg-white/10' : 'bg-slate-100'}`}>
                <div
                  className="h-full rounded-full bg-gradient-to-r from-amber-400 to-orange-500 transition-all duration-700"
                  style={{ width: `${Math.max(item.percentage, item.count > 0 ? 4 : 0)}%` }}
                />
              </div>
              <div className={`w-20 text-right text-sm font-semibold ${dark ? 'text-slate-300' : 'text-slate-600'}`}>
                {item.percentage}% ({item.count})
              </div>
            </div>
          ))}
          <div className={`flex justify-between text-xs pt-2 ${dark ? 'text-slate-400' : 'text-slate-500'}`}>
            <span>{question.settings?.minLabel || 'Low'}</span>
            <span>{question.settings?.maxLabel || 'High'}</span>
          </div>
        </div>
      </div>
    );
  }

  if (question.type === 'ranking') {
    const options = aggregation?.options || question.options || [];
    const maxScore = Math.max(...options.map((o) => o.score || 0), 1);

    return (
      <div className="space-y-3.5">
        {options.map((opt, idx) => {
          const score = opt.score || 0;
          const widthPct = score > 0 ? Math.round((score / maxScore) * 100) : 0;
          return (
            <div
              key={opt.id || idx}
              className={`rounded-2xl p-4 border flex items-center gap-4 ${
                dark ? 'bg-white/5 border-white/10' : 'bg-white border-slate-200 shadow-sm'
              }`}
            >
              <div
                className={`w-11 h-11 rounded-xl flex items-center justify-center font-extrabold text-lg shrink-0 ${
                  idx === 0
                    ? 'bg-amber-400/20 text-amber-400 border border-amber-400/40'
                    : dark
                    ? 'bg-white/10 text-slate-200'
                    : 'bg-slate-100 text-slate-700'
                }`}
              >
                {idx === 0 ? <Trophy className="w-5 h-5" /> : `#${idx + 1}`}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className={`font-semibold truncate ${compact ? 'text-base' : 'text-lg'} ${dark ? 'text-white' : 'text-slate-900'}`}>
                    {opt.label}
                  </span>
                  <span className={`text-sm font-bold shrink-0 ${dark ? 'text-slate-300' : 'text-slate-600'}`}>
                    {score} pts {opt.firstChoiceCount ? `• ${opt.firstChoiceCount} #1 votes` : ''}
                  </span>
                </div>
                <div className={`w-full h-3 rounded-full overflow-hidden ${dark ? 'bg-white/10' : 'bg-slate-100'}`}>
                  <div
                    className="h-full rounded-full transition-all duration-700"
                    style={{
                      width: `${widthPct}%`,
                      backgroundColor: opt.color || '#3b82f6',
                    }}
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  if (question.type === 'open_ended') {
    const entries = aggregation?.entries || [];
    if (entries.length === 0) {
      return <EmptyResponses dark={dark} label="Waiting for doctors to submit questions or comments..." />;
    }
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 max-h-[460px] overflow-y-auto pr-1">
        {entries.map((entry) => (
          <div
            key={entry.id}
            className={`rounded-2xl p-5 border animate-pop-in flex flex-col justify-between ${
              dark
                ? 'bg-white/8 border-white/15 text-slate-100'
                : 'bg-white border-slate-200 text-slate-800 shadow-sm'
            }`}
          >
            <div className="flex items-start gap-2.5">
              <MessageSquareQuote className="w-5 h-5 text-sky-400 shrink-0 mt-0.5" />
              <p className="text-base leading-relaxed font-medium break-words">{entry.text}</p>
            </div>
          </div>
        ))}
      </div>
    );
  }

  return null;
}

function EmptyResponses({ dark, label }) {
  return (
    <div
      className={`rounded-3xl border border-dashed p-12 text-center flex flex-col items-center justify-center ${
        dark ? 'border-white/20 text-slate-300 bg-white/[0.02]' : 'border-slate-300 text-slate-500 bg-slate-50'
      }`}
    >
      <Users className="w-10 h-10 mb-3 opacity-60" />
      <p className="text-lg font-medium">{label}</p>
    </div>
  );
}
