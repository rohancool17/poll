import React, { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Lock,
  Maximize2,
  Minimize2,
  Play,
  QrCode,
  RotateCcw,
  Settings,
  Square,
  Unlock,
  Users,
  X,
} from 'lucide-react';
import { apiFetch, getAdminToken, setAdminToken } from '../lib/api.js';
import { createMeetingSocket } from '../lib/socket.js';
import { LiveQuestionChart } from '../components/LiveCharts.jsx';

const THEME_CLASSES = {
  midnight: 'bg-gradient-to-br from-slate-950 via-slate-900 to-indigo-950 text-white',
  'emerald-pro': 'bg-gradient-to-br from-slate-950 via-teal-950 to-emerald-950 text-white',
  'clinical-light': 'bg-gradient-to-br from-slate-50 via-white to-sky-50 text-slate-900',
};

export default function PresenterPage() {
  const { meetingId } = useParams();
  const [state, setState] = useState(null);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [showQrModal, setShowQrModal] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [adminToken, setLocalToken] = useState(() => getAdminToken());
  const [pinInput, setPinInput] = useState('');
  const [showPinPrompt, setShowPinPrompt] = useState(false);
  const [pinError, setPinError] = useState('');

  const socketRef = useRef(null);
  const containerRef = useRef(null);

  useEffect(() => {
    apiFetch(`/api/public/meetings/${meetingId}/state`)
      .then((data) => {
        setState(data);
        const joinUrl = `${window.location.origin}/join/${data.meeting.code}`;
        return apiFetch(`/api/public/qr?url=${encodeURIComponent(joinUrl)}`);
      })
      .then((q) => setQrDataUrl(q.dataUrl))
      .catch((err) => console.error(err));

    const socket = createMeetingSocket();
    socketRef.current = socket;
    socket.emit('join_meeting_room', { meetingId, role: 'presenter' });
    socket.on('meeting_state', (nextState) => {
      setState(nextState);
    });
    return () => socket.disconnect();
  }, [meetingId]);

  const meeting = state?.meeting;
  const questions = state?.questions || [];
  const activeIdx = questions.findIndex((q) => q.id === meeting?.activeQuestionId);
  const currentIdx = activeIdx >= 0 ? activeIdx : 0;
  const currentQuestion = questions[currentIdx] || null;
  const isDark = meeting?.theme !== 'clinical-light';

  async function ensureAdminAction(fn) {
    if (!adminToken) {
      setShowPinPrompt(true);
      return;
    }
    try {
      await fn(adminToken);
    } catch (err) {
      if (err.status === 401) {
        setShowPinPrompt(true);
      } else {
        alert(err.message);
      }
    }
  }

  function goToSlide(idx) {
    if (!questions[idx]) return;
    ensureAdminAction(async (token) => {
      if (socketRef.current?.connected) {
        socketRef.current.emit('presenter_set_slide', {
          meetingId,
          questionId: questions[idx].id,
          adminToken: token,
        });
      } else {
        await apiFetch(`/api/admin/meetings/${meetingId}`, {
          method: 'PATCH',
          body: JSON.stringify({ activeQuestionId: questions[idx].id }),
        });
      }
    });
  }

  function updateControls(patch) {
    ensureAdminAction(async () => {
      await apiFetch(`/api/admin/meetings/${meetingId}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
    });
  }

  function resetCurrentSlide() {
    if (!currentQuestion) return;
    if (!window.confirm('Reset all recorded votes on this slide?')) return;
    ensureAdminAction(async () => {
      await apiFetch(`/api/admin/questions/${currentQuestion.id}/reset`, { method: 'POST' });
    });
  }

  function toggleFullscreen() {
    if (!document.fullscreenElement) {
      containerRef.current?.requestFullscreen?.();
    } else {
      document.exitFullscreen?.();
    }
  }

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (showPinPrompt) return;
      if (e.key === 'ArrowRight' || e.key === ' ') {
        e.preventDefault();
        if (currentIdx < questions.length - 1) goToSlide(currentIdx + 1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (currentIdx > 0) goToSlide(currentIdx - 1);
      } else if (e.key.toLowerCase() === 'f') {
        toggleFullscreen();
      } else if (e.key.toLowerCase() === 'h' && meeting) {
        updateControls({ hideResults: !meeting.hideResults });
      } else if (e.key.toLowerCase() === 'l' && meeting) {
        updateControls({ votingLocked: !meeting.votingLocked });
      } else if (e.key.toLowerCase() === 'q') {
        setShowQrModal((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentIdx, questions.length, meeting, showPinPrompt, adminToken]);

  async function handleUnlockPin(e) {
    e.preventDefault();
    setPinError('');
    try {
      const res = await apiFetch('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ pin: pinInput }),
      });
      setAdminToken(res.token);
      setLocalToken(res.token);
      setShowPinPrompt(false);
      setPinInput('');
    } catch (err) {
      setPinError(err.message || 'Invalid PIN');
    }
  }

  if (!state) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center">
        Loading presenter stage...
      </div>
    );
  }

  const themeClass = THEME_CLASSES[meeting.theme] || THEME_CLASSES.midnight;
  const agg = currentQuestion ? state.aggregations?.[currentQuestion.id] : null;
  const joinHostUrl = `${window.location.host}/join`;

  return (
    <div ref={containerRef} className={`min-h-screen flex flex-col justify-between ${themeClass}`}>
      {/* Top Join Instruction Banner */}
      <header
        className={`px-6 py-4 border-b flex flex-wrap items-center justify-between gap-4 ${
          isDark ? 'border-white/10 bg-black/20' : 'border-slate-200 bg-white/80 backdrop-blur-xs'
        }`}
      >
        <div className="flex items-center gap-3">
          <div
            className={`px-3.5 py-2 rounded-2xl border flex items-center gap-3 ${
              isDark ? 'bg-white/10 border-white/15' : 'bg-slate-100 border-slate-200'
            }`}
          >
            <span className={`text-sm font-medium ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
              Join at <strong className={isDark ? 'text-white' : 'text-slate-900'}>{joinHostUrl}</strong>
            </span>
            <span className="opacity-40">|</span>
            <span className={`text-sm ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
              Code{' '}
              <strong className="font-mono text-2xl font-extrabold tracking-widest text-sky-400 ml-1">
                {meeting.code}
              </strong>
            </span>
          </div>

          <button
            onClick={() => setShowQrModal(true)}
            className={`inline-flex items-center gap-2 px-3.5 py-2.5 rounded-2xl border text-sm font-semibold cursor-pointer ${
              isDark
                ? 'bg-white/10 hover:bg-white/15 border-white/15 text-white'
                : 'bg-white hover:bg-slate-50 border-slate-300 text-slate-800'
            }`}
            title="Show large QR Code (Q)"
          >
            <QrCode className="w-4 h-4 text-sky-400" />
            QR Code
          </button>
        </div>

        <div className="flex items-center gap-3">
          {meeting.status === 'live' ? (
            <span className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-bold bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              LIVE SESSION
            </span>
          ) : (
            <span className="inline-flex items-center px-3 py-1.5 rounded-full text-xs font-bold bg-amber-500/20 text-amber-400 border border-amber-500/30 uppercase">
              {meeting.status}
            </span>
          )}

          {meeting.votingLocked && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold bg-rose-500/20 text-rose-400 border border-rose-500/30">
              <Lock className="w-3.5 h-3.5" />
              VOTING LOCKED
            </span>
          )}

          <div
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border text-sm font-semibold ${
              isDark ? 'bg-white/10 border-white/15' : 'bg-slate-100 border-slate-200'
            }`}
          >
            <Users className="w-4 h-4 text-emerald-400" />
            <span>{state.participantCount} Doctors</span>
          </div>
        </div>
      </header>

      {/* Center Stage */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-6 sm:px-10 py-8 flex flex-col justify-center">
        {currentQuestion ? (
          <div key={currentQuestion.id} className="animate-pop-in">
            <div className="mb-8 text-center sm:text-left">
              {currentQuestion.type !== 'welcome' && (
                <div className="flex items-center justify-center sm:justify-between gap-4 mb-3">
                  <span className="text-xs font-bold uppercase tracking-widest text-sky-400">
                    Question {currentIdx + 1} of {questions.length}
                  </span>
                  <span className={`text-sm font-semibold ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                    {agg?.totalResponses || 0} response{agg?.totalResponses === 1 ? '' : 's'}
                  </span>
                </div>
              )}

              <h1
                className={`font-display font-extrabold leading-tight ${
                  currentQuestion.type === 'welcome'
                    ? 'text-4xl sm:text-5xl text-center'
                    : 'text-3xl sm:text-4xl'
                }`}
              >
                {currentQuestion.prompt}
              </h1>

              {currentQuestion.subtitle && (
                <p
                  className={`mt-2.5 text-lg ${
                    currentQuestion.type === 'welcome' ? 'text-center' : ''
                  } ${isDark ? 'text-slate-300' : 'text-slate-600'}`}
                >
                  {currentQuestion.subtitle}
                </p>
              )}
            </div>

            <LiveQuestionChart
              question={currentQuestion}
              aggregation={agg}
              dark={isDark}
              hideResults={meeting.hideResults}
              qrDataUrl={qrDataUrl}
              joinUrl={joinHostUrl}
              meetingCode={meeting.code}
            />
          </div>
        ) : (
          <div className="text-center opacity-70">No slides added to this meeting yet.</div>
        )}
      </main>

      {/* Bottom Presenter Control Dock */}
      <footer
        className={`px-6 py-3.5 border-t flex flex-wrap items-center justify-between gap-3 ${
          isDark ? 'border-white/10 bg-black/30' : 'border-slate-200 bg-white/90'
        }`}
      >
        <div className="flex items-center gap-2">
          <button
            onClick={() => goToSlide(currentIdx - 1)}
            disabled={currentIdx <= 0}
            className={`inline-flex items-center gap-1 px-3.5 py-2 rounded-xl text-sm font-semibold disabled:opacity-35 cursor-pointer ${
              isDark ? 'bg-white/10 hover:bg-white/20' : 'bg-slate-100 hover:bg-slate-200'
            }`}
          >
            <ChevronLeft className="w-4 h-4" />
            Prev
          </button>

          <span className="px-3 text-sm font-mono font-semibold">
            {questions.length > 0 ? `${currentIdx + 1} / ${questions.length}` : '0 / 0'}
          </span>

          <button
            onClick={() => goToSlide(currentIdx + 1)}
            disabled={currentIdx >= questions.length - 1}
            className={`inline-flex items-center gap-1 px-3.5 py-2 rounded-xl text-sm font-semibold disabled:opacity-35 cursor-pointer ${
              isDark ? 'bg-white/10 hover:bg-white/20' : 'bg-slate-100 hover:bg-slate-200'
            }`}
          >
            Next
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {meeting.status !== 'live' ? (
            <button
              onClick={() => updateControls({ status: 'live' })}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-semibold cursor-pointer"
            >
              <Play className="w-4 h-4" />
              Go Live
            </button>
          ) : (
            <button
              onClick={() => updateControls({ status: 'ended' })}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs sm:text-sm font-semibold cursor-pointer"
            >
              <Square className="w-3.5 h-3.5" />
              End Poll
            </button>
          )}

          <button
            onClick={() => updateControls({ votingLocked: !meeting.votingLocked })}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold cursor-pointer ${
              meeting.votingLocked
                ? 'bg-rose-600 text-white'
                : isDark
                ? 'bg-white/10 hover:bg-white/20'
                : 'bg-slate-100 hover:bg-slate-200'
            }`}
            title="Lock/Unlock Voting (L)"
          >
            {meeting.votingLocked ? <Unlock className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
            {meeting.votingLocked ? 'Unlock' : 'Lock'}
          </button>

          <button
            onClick={() => updateControls({ hideResults: !meeting.hideResults })}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold cursor-pointer ${
              meeting.hideResults
                ? 'bg-amber-500 text-slate-950'
                : isDark
                ? 'bg-white/10 hover:bg-white/20'
                : 'bg-slate-100 hover:bg-slate-200'
            }`}
            title="Hide/Reveal Results (H)"
          >
            {meeting.hideResults ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
            {meeting.hideResults ? 'Reveal' : 'Hide'}
          </button>

          {currentQuestion?.type !== 'welcome' && (
            <button
              onClick={resetCurrentSlide}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs sm:text-sm font-semibold cursor-pointer ${
                isDark ? 'bg-white/10 hover:bg-white/20' : 'bg-slate-100 hover:bg-slate-200'
              }`}
              title="Reset Slide Votes"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          )}

          <button
            onClick={toggleFullscreen}
            className={`p-2 rounded-xl cursor-pointer ${
              isDark ? 'bg-white/10 hover:bg-white/20' : 'bg-slate-100 hover:bg-slate-200'
            }`}
            title="Toggle Fullscreen (F)"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>

          <Link
            to={`/admin/meetings/${meetingId}`}
            className={`p-2 rounded-xl ${
              isDark ? 'bg-white/10 hover:bg-white/20' : 'bg-slate-100 hover:bg-slate-200'
            }`}
            title="Open Admin Builder & Data"
          >
            <Settings className="w-4 h-4" />
          </Link>
        </div>
      </footer>

      {/* Big QR Modal */}
      {showQrModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white text-slate-900 rounded-3xl p-8 max-w-md w-full text-center relative shadow-2xl animate-pop-in">
            <button
              onClick={() => setShowQrModal(false)}
              className="absolute right-4 top-4 p-2 rounded-xl text-slate-400 hover:text-slate-800 hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            <h2 className="font-display font-extrabold text-2xl mb-1">Scan to Join Poll</h2>
            <p className="text-sm text-slate-500 mb-5">{meeting.title}</p>
            {qrDataUrl && (
              <img src={qrDataUrl} alt="Join QR" className="w-64 h-64 mx-auto rounded-xl border border-slate-200 p-2" />
            )}
            <div className="mt-5 p-3 rounded-2xl bg-slate-100">
              <div className="text-xs text-slate-500 uppercase font-semibold">Or enter code at {joinHostUrl}</div>
              <div className="font-mono text-3xl font-extrabold tracking-widest text-sky-600 mt-1">
                {meeting.code}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Presenter Admin PIN Prompt */}
      {showPinPrompt && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white text-slate-900 rounded-3xl p-6 max-w-sm w-full shadow-2xl">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-display font-bold text-lg">Unlock Presenter Controls</h3>
              <button onClick={() => setShowPinPrompt(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-slate-500 mb-4">
              Enter your Admin PIN to change slides, lock voting, or reveal results from this screen.
            </p>
            <form onSubmit={handleUnlockPin} className="space-y-3">
              <input
                type="password"
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                placeholder="Admin PIN"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                autoFocus
                required
              />
              {pinError && <div className="text-xs text-rose-600">{pinError}</div>}
              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold cursor-pointer"
              >
                Unlock Controls
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
