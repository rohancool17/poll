import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Activity,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  CheckCircle2,
  Lock,
  Phone,
  Send,
  Sparkles,
  Star,
  User,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { apiFetch } from '../lib/api.js';
import { createMeetingSocket } from '../lib/socket.js';

function storageKey(meetingId) {
  return `medipoll_participant_${meetingId}`;
}

export default function JoinPage() {
  const { code: paramCode } = useParams();
  const navigate = useNavigate();

  const [codeInput, setCodeInput] = useState(paramCode || '');
  const [lookupError, setLookupError] = useState('');
  const [loadingMeeting, setLoadingMeeting] = useState(Boolean(paramCode));

  const [state, setState] = useState(null);
  const [participant, setParticipant] = useState(null);
  const [myResponses, setMyResponses] = useState({});
  const [connected, setConnected] = useState(false);

  // Registration form
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [specialty, setSpecialty] = useState('');
  const [city, setCity] = useState('');
  const [regError, setRegError] = useState('');
  const [registering, setRegistering] = useState(false);

  // Active question answer draft
  const [selectedIds, setSelectedIds] = useState([]);
  const [words, setWords] = useState(['', '', '']);
  const [ratingVal, setRatingVal] = useState(0);
  const [rankedIds, setRankedIds] = useState([]);
  const [openText, setOpenText] = useState('');
  const [submittingVote, setSubmittingVote] = useState(false);
  const [voteFeedback, setVoteFeedback] = useState({ type: '', text: '' });

  const socketRef = useRef(null);

  async function loadMeetingByCode(code) {
    const clean = String(code || '').replace(/\D/g, '');
    if (clean.length < 4) {
      setLookupError('Please enter a valid 6-digit meeting code.');
      return;
    }
    setLoadingMeeting(true);
    setLookupError('');
    try {
      const data = await apiFetch(`/api/public/meetings/by-code/${clean}`);
      setState(data);
      if (paramCode !== clean) {
        navigate(`/join/${clean}`, { replace: true });
      }
      // Restore saved participant if any
      const savedRaw = localStorage.getItem(storageKey(data.meeting.id));
      if (savedRaw) {
        try {
          const saved = JSON.parse(savedRaw);
          if (saved?.name && saved?.mobile) {
            const reAuth = await apiFetch(`/api/public/meetings/${data.meeting.id}/register`, {
              method: 'POST',
              body: JSON.stringify({
                name: saved.name,
                mobile: saved.mobile,
                specialty: saved.specialty || '',
                city: saved.city || '',
              }),
            });
            setParticipant(reAuth.participant);
            setMyResponses(reAuth.responses || {});
          }
        } catch {
          localStorage.removeItem(storageKey(data.meeting.id));
        }
      }
    } catch (err) {
      setLookupError(err.message || 'Meeting not found');
      setState(null);
    } finally {
      setLoadingMeeting(false);
    }
  }

  useEffect(() => {
    if (paramCode) {
      setCodeInput(paramCode);
      loadMeetingByCode(paramCode);
    }
  }, [paramCode]);

  // Connect Socket.IO once meeting is loaded
  useEffect(() => {
    if (!state?.meeting?.id) return;
    const meetingId = state.meeting.id;

    const socket = createMeetingSocket();
    socketRef.current = socket;

    socket.on('connect', () => {
      setConnected(true);
      socket.emit('join_meeting_room', { meetingId, role: 'audience' });
    });
    socket.on('disconnect', () => setConnected(false));
    socket.on('meeting_state', (nextState) => {
      setState(nextState);
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [state?.meeting?.id]);

  // Sync draft answer inputs when active question changes
  const activeQuestion = state?.activeQuestion || null;
  useEffect(() => {
    setVoteFeedback({ type: '', text: '' });
    if (!activeQuestion) return;

    const existing = myResponses[activeQuestion.id]?.answer;
    if (activeQuestion.type === 'mcq') {
      setSelectedIds(existing?.selectedOptionIds || []);
    } else if (activeQuestion.type === 'word_cloud') {
      const maxW = Number(activeQuestion.settings?.maxWords) || 3;
      const prevWords = existing?.words || [];
      setWords(Array.from({ length: maxW }, (_, i) => prevWords[i] || ''));
    } else if (activeQuestion.type === 'rating') {
      setRatingVal(existing?.value || 0);
    } else if (activeQuestion.type === 'ranking') {
      const defaultOrder = (activeQuestion.options || []).map((o) => o.id);
      setRankedIds(existing?.rankedOptionIds?.length ? existing.rankedOptionIds : defaultOrder);
    } else if (activeQuestion.type === 'open_ended') {
      setOpenText(existing?.text || '');
    }
  }, [activeQuestion?.id, participant?.id]);

  async function handleRegister(e) {
    e.preventDefault();
    if (!state?.meeting) return;
    setRegError('');
    setRegistering(true);
    try {
      const res = await apiFetch(`/api/public/meetings/${state.meeting.id}/register`, {
        method: 'POST',
        body: JSON.stringify({ name, mobile, specialty, city }),
      });
      setParticipant(res.participant);
      setMyResponses(res.responses || {});
      localStorage.setItem(storageKey(state.meeting.id), JSON.stringify(res.participant));
    } catch (err) {
      setRegError(err.message || 'Registration failed');
    } finally {
      setRegistering(false);
    }
  }

  function buildAnswerPayload() {
    if (!activeQuestion) return null;
    if (activeQuestion.type === 'mcq') return { selectedOptionIds: selectedIds };
    if (activeQuestion.type === 'word_cloud') return { words: words.map((w) => w.trim()).filter(Boolean) };
    if (activeQuestion.type === 'rating') return { value: ratingVal };
    if (activeQuestion.type === 'ranking') return { rankedOptionIds: rankedIds };
    if (activeQuestion.type === 'open_ended') return { text: openText.trim() };
    return null;
  }

  async function handleSubmitVote(e) {
    e.preventDefault();
    if (!state?.meeting || !activeQuestion || !participant) return;
    const answer = buildAnswerPayload();
    setSubmittingVote(true);
    setVoteFeedback({ type: '', text: '' });

    const onDone = (res) => {
      setSubmittingVote(false);
      if (res.ok) {
        setMyResponses((prev) => ({
          ...prev,
          [activeQuestion.id]: { answer, updatedAt: new Date().toISOString() },
        }));
        setVoteFeedback({ type: 'success', text: 'Response recorded! Thank you, Doctor.' });
      } else {
        setVoteFeedback({ type: 'error', text: res.error || 'Could not submit response' });
      }
    };

    if (socketRef.current?.connected) {
      socketRef.current.emit(
        'submit_vote',
        {
          meetingId: state.meeting.id,
          questionId: activeQuestion.id,
          participantId: participant.id,
          answer,
        },
        onDone
      );
    } else {
      try {
        const res = await apiFetch(`/api/public/meetings/${state.meeting.id}/vote`, {
          method: 'POST',
          body: JSON.stringify({
            questionId: activeQuestion.id,
            participantId: participant.id,
            answer,
          }),
        });
        onDone(res);
      } catch (err) {
        onDone({ ok: false, error: err.message });
      }
    }
  }

  function moveRankItem(idx, dir) {
    const target = idx + dir;
    if (target < 0 || target >= rankedIds.length) return;
    const next = [...rankedIds];
    [next[idx], next[target]] = [next[target], next[idx]];
    setRankedIds(next);
  }

  // Screen 1: Code Entry
  if (!state) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-slate-950 via-slate-900 to-indigo-950 text-white flex flex-col justify-center items-center p-4">
        <div className="w-full max-w-md">
          <div className="flex items-center justify-center gap-2.5 mb-8">
            <div className="w-10 h-10 rounded-xl bg-sky-500 text-slate-950 flex items-center justify-center">
              <Activity className="w-6 h-6" />
            </div>
            <span className="font-display font-extrabold text-2xl">MediPoll Live</span>
          </div>

          <div className="bg-white text-slate-900 rounded-3xl p-7 shadow-2xl">
            <h1 className="font-display font-extrabold text-2xl mb-1 text-center">Join Live Meeting</h1>
            <p className="text-sm text-slate-500 text-center mb-6">
              Enter the 6-digit code shown on the presentation screen
            </p>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                loadMeetingByCode(codeInput);
              }}
              className="space-y-4"
            >
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value.replace(/\D/g, ''))}
                placeholder="e.g. 102400"
                className="w-full text-center font-mono text-3xl font-extrabold tracking-[0.25em] py-4 rounded-2xl border-2 border-slate-200 focus:border-sky-500 focus:outline-none"
                autoFocus
                required
              />

              {lookupError && (
                <div className="text-sm text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5 text-center">
                  {lookupError}
                </div>
              )}

              <button
                type="submit"
                disabled={loadingMeeting}
                className="w-full py-3.5 rounded-2xl bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white font-bold text-base flex items-center justify-center gap-2 cursor-pointer"
              >
                {loadingMeeting ? 'Joining...' : 'Join Meeting'}
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          </div>

          <p className="text-center text-xs text-slate-400 mt-6">
            <Link to="/" className="hover:text-white underline">
              Back to Home
            </Link>
          </p>
        </div>
      </div>
    );
  }

  const { meeting } = state;

  // Screen 2: Doctor Registration (Name + Mobile Number)
  if (!participant) {
    return (
      <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col justify-center items-center p-4">
        <div className="w-full max-w-md">
          <div className="text-center mb-5">
            <span className="inline-block font-mono text-xs font-bold px-3 py-1 rounded-full bg-sky-100 text-sky-800 mb-2">
              Meeting Code: {meeting.code}
            </span>
            <h1 className="font-display font-extrabold text-2xl text-slate-900">{meeting.title}</h1>
            {(meeting.city || meeting.speakerName) && (
              <p className="text-xs text-slate-500 mt-1">
                {[meeting.city, meeting.speakerName].filter(Boolean).join(' • ')}
              </p>
            )}
          </div>

          <div className="bg-white rounded-3xl border border-slate-200 p-6 sm:p-7 shadow-xl">
            <h2 className="font-display font-bold text-lg mb-1">Doctor Check-In</h2>
            <p className="text-xs text-slate-500 mb-5">
              Please enter your details once to participate in all live poll questions.
            </p>

            <form onSubmit={handleRegister} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                  Doctor Name *
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Dr. Rajesh Sharma"
                    className="w-full pl-10 pr-4 py-3 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                  Mobile Number *
                </label>
                <div className="flex">
                  <span className="inline-flex items-center px-3.5 rounded-l-xl border border-r-0 border-slate-300 bg-slate-100 text-slate-700 text-sm font-semibold">
                    +91
                  </span>
                  <div className="relative flex-1">
                    <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="tel"
                      inputMode="numeric"
                      required
                      maxLength={10}
                      value={mobile}
                      onChange={(e) => setMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
                      placeholder="9876543210"
                      className="w-full pl-9 pr-4 py-3 rounded-r-xl border border-slate-300 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                  </div>
                </div>
              </div>

              {meeting.requireSpecialty && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Specialty (Optional)
                    </label>
                    <input
                      type="text"
                      value={specialty}
                      onChange={(e) => setSpecialty(e.target.value)}
                      placeholder="Cardiology"
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      City (Optional)
                    </label>
                    <input
                      type="text"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="Mumbai"
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                </div>
              )}

              {regError && (
                <div className="text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2.5">
                  {regError}
                </div>
              )}

              <button
                type="submit"
                disabled={registering}
                className="w-full py-3.5 rounded-2xl bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                {registering ? 'Checking in...' : 'Continue to Live Poll'}
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          </div>
        </div>
      </div>
    );
  }

  // Screen 3: Live Synced Voting UI
  const alreadyVoted = activeQuestion && Boolean(myResponses[activeQuestion.id]);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Compact Mobile Header */}
      <header className="bg-white border-b border-slate-200 px-4 py-3 sticky top-0 z-20">
        <div className="max-w-lg mx-auto flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="font-display font-bold text-sm truncate">{meeting.title}</div>
            <div className="text-[11px] text-slate-500 truncate">
              {participant.name} • +91 {participant.mobile}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-[11px] font-semibold ${
                connected
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  : 'bg-amber-50 text-amber-700 border border-amber-200'
              }`}
            >
              {connected ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
              {connected ? 'Live' : 'Reconnecting'}
            </span>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-lg w-full mx-auto px-4 py-6 flex flex-col justify-center">
        {meeting.status === 'draft' ? (
          <WaitingCard
            title="Waiting for Presenter"
            subtitle="You're checked in! The poll will begin shortly as soon as the speaker starts."
          />
        ) : meeting.status === 'ended' ? (
          <WaitingCard
            title="Meeting Poll Ended"
            subtitle="Thank you for participating, Doctor! Your responses have been recorded."
          />
        ) : !activeQuestion || activeQuestion.type === 'welcome' ? (
          <WaitingCard
            title={activeQuestion?.prompt || 'You are checked in!'}
            subtitle="Keep this screen open — the first question will appear here automatically in real time."
          />
        ) : (
          <form onSubmit={handleSubmitVote} className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 shadow-sm space-y-5 animate-pop-in">
            <div>
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-sky-600">
                  Live Question
                </span>
                {alreadyVoted && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full">
                    <CheckCircle2 className="w-3 h-3" />
                    Answered
                  </span>
                )}
              </div>
              <h2 className="font-display font-bold text-xl text-slate-900 leading-snug">
                {activeQuestion.prompt}
              </h2>
              {activeQuestion.subtitle && (
                <p className="text-xs text-slate-500 mt-1.5">{activeQuestion.subtitle}</p>
              )}
            </div>

            {meeting.votingLocked ? (
              <div className="rounded-2xl bg-rose-50 border border-rose-200 p-5 text-center text-rose-700">
                <Lock className="w-6 h-6 mx-auto mb-2" />
                <div className="font-semibold text-sm">Voting is locked for this question</div>
                <div className="text-xs opacity-80 mt-0.5">Wait for the presenter to move to the next slide.</div>
              </div>
            ) : (
              <>
                {/* MCQ */}
                {activeQuestion.type === 'mcq' && (
                  <div className="space-y-2.5">
                    {(activeQuestion.options || []).map((opt) => {
                      const isSelected = selectedIds.includes(opt.id);
                      const allowMultiple = Boolean(activeQuestion.settings?.allowMultiple);
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            if (allowMultiple) {
                              setSelectedIds((prev) =>
                                prev.includes(opt.id) ? prev.filter((x) => x !== opt.id) : [...prev, opt.id]
                              );
                            } else {
                              setSelectedIds([opt.id]);
                            }
                          }}
                          className={`w-full text-left p-4 rounded-2xl border-2 transition-all flex items-center justify-between gap-3 cursor-pointer ${
                            isSelected
                              ? 'border-sky-600 bg-sky-50/70 shadow-xs'
                              : 'border-slate-200 hover:border-slate-300 bg-white'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span
                              className="w-3.5 h-3.5 rounded-full shrink-0"
                              style={{ backgroundColor: opt.color || '#3b82f6' }}
                            />
                            <span className="font-semibold text-sm sm:text-base text-slate-900">
                              {opt.label}
                            </span>
                          </div>
                          <div
                            className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                              isSelected ? 'border-sky-600 bg-sky-600 text-white' : 'border-slate-300'
                            }`}
                          >
                            {isSelected && <CheckCircle2 className="w-3.5 h-3.5" />}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Word Cloud */}
                {activeQuestion.type === 'word_cloud' && (
                  <div className="space-y-2.5">
                    {words.map((val, idx) => (
                      <input
                        key={idx}
                        type="text"
                        maxLength={40}
                        value={val}
                        onChange={(e) => {
                          const next = [...words];
                          next[idx] = e.target.value;
                          setWords(next);
                        }}
                        placeholder={`Word ${idx + 1}${idx === 0 ? ' (required)' : ' (optional)'}`}
                        className="w-full px-4 py-3 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                      />
                    ))}
                  </div>
                )}

                {/* Rating */}
                {activeQuestion.type === 'rating' && (
                  <div className="space-y-3">
                    <div
                      className={`grid gap-2 ${
                        Number(activeQuestion.settings?.scaleMax) > 5 ? 'grid-cols-5' : 'grid-cols-5'
                      }`}
                    >
                      {Array.from(
                        { length: Number(activeQuestion.settings?.scaleMax) || 5 },
                        (_, i) => i + 1
                      ).map((num) => {
                        const active = ratingVal === num;
                        return (
                          <button
                            key={num}
                            type="button"
                            onClick={() => setRatingVal(num)}
                            className={`py-3.5 rounded-2xl border-2 font-bold text-base flex flex-col items-center justify-center gap-1 transition-all cursor-pointer ${
                              active
                                ? 'border-amber-500 bg-amber-50 text-amber-700'
                                : 'border-slate-200 hover:border-slate-300 text-slate-700'
                            }`}
                          >
                            <Star
                              className={`w-5 h-5 ${
                                active ? 'text-amber-500 fill-amber-500' : 'text-slate-300'
                              }`}
                            />
                            <span>{num}</span>
                          </button>
                        );
                      })}
                    </div>
                    <div className="flex justify-between text-xs text-slate-500 px-1">
                      <span>{activeQuestion.settings?.minLabel || 'Low'}</span>
                      <span>{activeQuestion.settings?.maxLabel || 'High'}</span>
                    </div>
                  </div>
                )}

                {/* Ranking */}
                {activeQuestion.type === 'ranking' && (
                  <div className="space-y-2.5">
                    {rankedIds.map((id, idx) => {
                      const opt = (activeQuestion.options || []).find((o) => o.id === id);
                      if (!opt) return null;
                      return (
                        <div
                          key={id}
                          className="p-3.5 rounded-2xl border border-slate-200 bg-slate-50/70 flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span className="w-7 h-7 rounded-lg bg-sky-600 text-white text-xs font-bold flex items-center justify-center shrink-0">
                              #{idx + 1}
                            </span>
                            <span className="text-sm font-semibold text-slate-900 truncate">
                              {opt.label}
                            </span>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => moveRankItem(idx, -1)}
                              disabled={idx === 0}
                              className="p-1.5 rounded-lg bg-white border border-slate-200 disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowUp className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => moveRankItem(idx, 1)}
                              disabled={idx === rankedIds.length - 1}
                              className="p-1.5 rounded-lg bg-white border border-slate-200 disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowDown className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Open Ended */}
                {activeQuestion.type === 'open_ended' && (
                  <div>
                    <textarea
                      rows={4}
                      maxLength={600}
                      value={openText}
                      onChange={(e) => setOpenText(e.target.value)}
                      placeholder="Type your clinical question or answer here..."
                      className="w-full p-4 rounded-2xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                    <div className="text-right text-[11px] text-slate-400 mt-1">
                      {openText.length} / 600
                    </div>
                  </div>
                )}

                {voteFeedback.text && (
                  <div
                    className={`rounded-xl px-4 py-3 text-sm font-medium flex items-center gap-2 ${
                      voteFeedback.type === 'success'
                        ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                        : 'bg-rose-50 text-rose-700 border border-rose-200'
                    }`}
                  >
                    {voteFeedback.type === 'success' && <CheckCircle2 className="w-4 h-4 shrink-0" />}
                    <span>{voteFeedback.text}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submittingVote}
                  className="w-full py-3.5 rounded-2xl bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white font-bold text-base flex items-center justify-center gap-2 shadow-sm cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                  {submittingVote
                    ? 'Submitting...'
                    : alreadyVoted
                    ? 'Update My Response'
                    : 'Submit Response'}
                </button>
              </>
            )}
          </form>
        )}
      </main>
    </div>
  );
}

function WaitingCard({ title, subtitle }) {
  return (
    <div className="bg-white rounded-3xl border border-slate-200 p-8 text-center shadow-sm animate-pop-in">
      <div className="w-14 h-14 rounded-2xl bg-sky-50 text-sky-600 flex items-center justify-center mx-auto mb-4">
        <Sparkles className="w-7 h-7" />
      </div>
      <h2 className="font-display font-bold text-xl text-slate-900 mb-2">{title}</h2>
      <p className="text-sm text-slate-500 leading-relaxed">{subtitle}</p>
    </div>
  );
}
