import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BarChart2,
  Check,
  Cloud,
  Download,
  ListOrdered,
  MessageSquare,
  MonitorPlay,
  Plus,
  QrCode,
  RotateCcw,
  Save,
  Sparkles,
  Star,
  Trash2,
  Users,
} from 'lucide-react';
import { apiFetch, downloadWithAuth, setAdminToken } from '../lib/api.js';
import { createMeetingSocket } from '../lib/socket.js';
import { LiveQuestionChart } from '../components/LiveCharts.jsx';
import { StatusBadge } from './AdminDashboardPage.jsx';

const SLIDE_TYPES = [
  { type: 'mcq', label: 'Multiple Choice', icon: BarChart2, desc: 'Bars & percentages' },
  { type: 'word_cloud', label: 'Word Cloud', icon: Cloud, desc: '1-3 words from doctors' },
  { type: 'rating', label: 'Rating Scale', icon: Star, desc: '1-5 or 1-10 score' },
  { type: 'ranking', label: 'Ranking', icon: ListOrdered, desc: 'Prioritize options' },
  { type: 'open_ended', label: 'Open Ended / Q&A', icon: MessageSquare, desc: 'Free text answers' },
  { type: 'welcome', label: 'Welcome / QR', icon: QrCode, desc: 'Title & QR join card' },
];

const OPTION_COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6', '#06b6d4'];

export default function AdminMeetingBuilderPage() {
  const { meetingId } = useParams();
  const navigate = useNavigate();

  const [state, setState] = useState(null);
  const [resultsData, setResultsData] = useState(null);
  const [selectedQId, setSelectedQId] = useState(null);
  const [activeTab, setActiveTab] = useState('build'); // 'build' | 'results'
  const [resultsSubTab, setResultsSubTab] = useState('charts'); // 'charts' | 'doctors' | 'responses'

  const [draftQ, setDraftQ] = useState(null);
  const [savingQ, setSavingQ] = useState(false);
  const [savedNotice, setSavedNotice] = useState('');

  const [meetingDraft, setMeetingDraft] = useState(null);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [showAddMenu, setShowAddMenu] = useState(false);

  async function fetchMeetingAndResults() {
    try {
      const data = await apiFetch(`/api/admin/meetings/${meetingId}/results`);
      setState({
        meeting: data.meeting,
        questions: data.questions,
        activeQuestion: data.activeQuestion,
        participantCount: data.participantCount,
        aggregations: data.aggregations,
      });
      setResultsData({
        participants: data.participants || [],
        detailedResponses: data.detailedResponses || [],
      });
      setMeetingDraft(data.meeting);
      if (!selectedQId && data.questions.length > 0) {
        setSelectedQId(data.questions[0].id);
      }
      const joinUrl = `${window.location.origin}/join/${data.meeting.code}`;
      apiFetch(`/api/public/qr?url=${encodeURIComponent(joinUrl)}`)
        .then((q) => setQrDataUrl(q.dataUrl))
        .catch(() => {});
    } catch (err) {
      if (err.status === 401) {
        setAdminToken('');
        navigate('/admin/login');
        return;
      }
      alert(err.message);
    }
  }

  useEffect(() => {
    fetchMeetingAndResults();
  }, [meetingId]);

  useEffect(() => {
    const socket = createMeetingSocket();
    socket.emit('join_meeting_room', { meetingId, role: 'admin' });
    socket.on('meeting_state', (nextState) => {
      setState(nextState);
      if (activeTab === 'results') {
        apiFetch(`/api/admin/meetings/${meetingId}/results`)
          .then((d) =>
            setResultsData({
              participants: d.participants || [],
              detailedResponses: d.detailedResponses || [],
            })
          )
          .catch(() => {});
      }
    });
    return () => socket.disconnect();
  }, [meetingId, activeTab]);

  useEffect(() => {
    if (!state) return;
    const found = state.questions.find((q) => q.id === selectedQId) || state.questions[0] || null;
    if (found) {
      setDraftQ(JSON.parse(JSON.stringify(found)));
    } else {
      setDraftQ(null);
    }
  }, [selectedQId, state?.questions?.length]);

  async function handleAddSlide(type) {
    setShowAddMenu(false);
    const defaultPrompts = {
      mcq: 'New Multiple Choice Question',
      word_cloud: 'Enter 1-3 words describing your clinical perspective',
      rating: 'Rate your agreement on a scale of 1 to 5',
      ranking: 'Rank the following clinical factors in order of priority',
      open_ended: 'Share your question or feedback for the panel',
      welcome: `Welcome to ${state?.meeting?.title || 'our CME Session'}`,
    };
    const defaultOptions =
      type === 'mcq' || type === 'ranking'
        ? [
            { label: 'Option A', color: OPTION_COLORS[0], isCorrect: false },
            { label: 'Option B', color: OPTION_COLORS[1], isCorrect: false },
            { label: 'Option C', color: OPTION_COLORS[2], isCorrect: false },
          ]
        : [];
    const defaultSettings =
      type === 'rating'
        ? { scaleMax: 5, minLabel: 'Strongly Disagree', maxLabel: 'Strongly Agree' }
        : type === 'word_cloud'
        ? { maxWords: 3 }
        : type === 'mcq'
        ? { allowMultiple: false, showCorrectAnswer: false }
        : {};

    try {
      const updated = await apiFetch(`/api/admin/meetings/${meetingId}/questions`, {
        method: 'POST',
        body: JSON.stringify({
          type,
          prompt: defaultPrompts[type],
          subtitle: type === 'welcome' ? `Join using code ${state?.meeting?.code}` : '',
          options: defaultOptions,
          settings: defaultSettings,
        }),
      });
      setState(updated);
      const newest = updated.questions[updated.questions.length - 1];
      if (newest) setSelectedQId(newest.id);
    } catch (err) {
      alert(err.message);
    }
  }

  async function handleSaveQuestion(e) {
    e?.preventDefault();
    if (!draftQ) return;
    setSavingQ(true);
    try {
      const updated = await apiFetch(`/api/admin/questions/${draftQ.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          prompt: draftQ.prompt,
          subtitle: draftQ.subtitle,
          options: draftQ.options,
          settings: draftQ.settings,
        }),
      });
      setState(updated);
      setSavedNotice('Slide saved!');
      setTimeout(() => setSavedNotice(''), 2000);
    } catch (err) {
      alert(err.message);
    } finally {
      setSavingQ(false);
    }
  }

  async function handleDeleteQuestion(qId) {
    if (!window.confirm('Delete this slide and its responses?')) return;
    try {
      const updated = await apiFetch(`/api/admin/questions/${qId}`, { method: 'DELETE' });
      setState(updated);
      if (selectedQId === qId) {
        setSelectedQId(updated.questions[0]?.id || null);
      }
    } catch (err) {
      alert(err.message);
    }
  }

  async function handleMoveQuestion(idx, direction) {
    if (!state) return;
    const list = [...state.questions];
    const targetIdx = idx + direction;
    if (targetIdx < 0 || targetIdx >= list.length) return;
    [list[idx], list[targetIdx]] = [list[targetIdx], list[idx]];
    const orderedIds = list.map((q) => q.id);
    try {
      const updated = await apiFetch(`/api/admin/meetings/${meetingId}/questions/reorder`, {
        method: 'PATCH',
        body: JSON.stringify({ orderedIds }),
      });
      setState(updated);
    } catch (err) {
      alert(err.message);
    }
  }

  async function handleUpdateMeeting(patch) {
    try {
      const updated = await apiFetch(`/api/admin/meetings/${meetingId}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      setState(updated);
      setMeetingDraft(updated.meeting);
    } catch (err) {
      alert(err.message);
    }
  }

  async function handleResetQuestionVotes(qId) {
    if (!window.confirm('Clear all recorded votes for this slide?')) return;
    try {
      const updated = await apiFetch(`/api/admin/questions/${qId}/reset`, { method: 'POST' });
      setState(updated);
      await fetchMeetingAndResults();
    } catch (err) {
      alert(err.message);
    }
  }

  if (!state) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center text-slate-500">
        Loading meeting studio...
      </div>
    );
  }

  const { meeting, questions, aggregations, participantCount } = state;
  const activeAgg = draftQ ? aggregations[draftQ.id] : null;
  const joinUrl = `${window.location.host}/join`;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Header */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              to="/admin"
              className="p-2 rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100"
              title="Back to Dashboard"
            >
              <ArrowLeft className="w-5 h-5" />
            </Link>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="font-display font-bold text-base sm:text-lg truncate">{meeting.title}</h1>
                <StatusBadge status={meeting.status} />
              </div>
              <p className="text-xs text-slate-500">
                Join Code: <strong className="font-mono text-slate-800">{meeting.code}</strong> •{' '}
                {participantCount} Doctor{participantCount === 1 ? '' : 's'} joined
              </p>
            </div>
          </div>

          {/* Center Tabs */}
          <div className="hidden md:inline-flex p-1 rounded-xl bg-slate-100">
            <button
              onClick={() => setActiveTab('build')}
              className={`px-4 py-1.5 rounded-lg text-sm font-semibold cursor-pointer ${
                activeTab === 'build' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Build Slides ({questions.length})
            </button>
            <button
              onClick={() => {
                setActiveTab('results');
                fetchMeetingAndResults();
              }}
              className={`px-4 py-1.5 rounded-lg text-sm font-semibold cursor-pointer ${
                activeTab === 'results' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Doctor Data &amp; Results
            </button>
          </div>

          <div className="flex items-center gap-2">
            {meeting.status !== 'live' ? (
              <button
                onClick={() => handleUpdateMeeting({ status: 'live' })}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-semibold cursor-pointer"
              >
                Go Live
              </button>
            ) : (
              <button
                onClick={() => handleUpdateMeeting({ status: 'ended' })}
                className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs sm:text-sm font-semibold cursor-pointer"
              >
                End Poll
              </button>
            )}

            <Link
              to={`/present/${meeting.id}`}
              target="_blank"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-semibold"
            >
              <MonitorPlay className="w-4 h-4" />
              Present
            </Link>
          </div>
        </div>

        {/* Mobile Tab Switcher */}
        <div className="md:hidden flex border-t border-slate-100 px-4 py-2 gap-2">
          <button
            onClick={() => setActiveTab('build')}
            className={`flex-1 py-1.5 rounded-lg text-xs font-semibold ${
              activeTab === 'build' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'
            }`}
          >
            Build Slides
          </button>
          <button
            onClick={() => {
              setActiveTab('results');
              fetchMeetingAndResults();
            }}
            className={`flex-1 py-1.5 rounded-lg text-xs font-semibold ${
              activeTab === 'results' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'
            }`}
          >
            Doctor Data &amp; Results
          </button>
        </div>
      </header>

      {activeTab === 'build' ? (
        <div className="max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6 flex-1">
          {/* Left: Slide List */}
          <aside className="lg:col-span-3 space-y-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Slides ({questions.length})
                </h2>
                <div className="relative">
                  <button
                    onClick={() => setShowAddMenu((v) => !v)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Slide
                  </button>
                  {showAddMenu && (
                    <div className="absolute right-0 mt-2 w-64 bg-white rounded-2xl border border-slate-200 shadow-xl p-2 z-40">
                      {SLIDE_TYPES.map((st) => {
                        const Icon = st.icon;
                        return (
                          <button
                            key={st.type}
                            onClick={() => handleAddSlide(st.type)}
                            className="w-full flex items-center gap-3 p-2.5 rounded-xl hover:bg-slate-50 text-left cursor-pointer"
                          >
                            <div className="w-8 h-8 rounded-lg bg-sky-50 text-sky-600 flex items-center justify-center shrink-0">
                              <Icon className="w-4 h-4" />
                            </div>
                            <div>
                              <div className="text-sm font-semibold text-slate-900">{st.label}</div>
                              <div className="text-[11px] text-slate-500">{st.desc}</div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              <div className="space-y-2">
                {questions.map((q, idx) => {
                  const meta = SLIDE_TYPES.find((s) => s.type === q.type) || SLIDE_TYPES[0];
                  const Icon = meta.icon;
                  const isSelected = draftQ?.id === q.id;
                  const isActive = meeting.activeQuestionId === q.id;
                  return (
                    <div
                      key={q.id}
                      onClick={() => setSelectedQId(q.id)}
                      className={`group rounded-xl p-3 border transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-sky-50 border-sky-400 shadow-xs'
                          : 'bg-slate-50/70 border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-bold text-slate-400">{idx + 1}.</span>
                          <Icon className="w-3.5 h-3.5 text-sky-600" />
                          <span className="text-[11px] font-semibold text-slate-600">{meta.label}</span>
                        </div>
                        <div className="flex items-center gap-0.5 opacity-80 group-hover:opacity-100">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleMoveQuestion(idx, -1);
                            }}
                            disabled={idx === 0}
                            className="p-1 rounded hover:bg-white disabled:opacity-30 cursor-pointer"
                            title="Move up"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleMoveQuestion(idx, 1);
                            }}
                            disabled={idx === questions.length - 1}
                            className="p-1 rounded hover:bg-white disabled:opacity-30 cursor-pointer"
                            title="Move down"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteQuestion(q.id);
                            }}
                            className="p-1 rounded hover:bg-rose-100 text-rose-500 cursor-pointer"
                            title="Delete slide"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                      <div className="text-xs font-medium text-slate-800 line-clamp-2">{q.prompt}</div>
                      {isActive && (
                        <span className="inline-block mt-1.5 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-emerald-100 text-emerald-700">
                          Active on Screen
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Meeting Metadata Settings */}
            {meetingDraft && (
              <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3">
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Meeting Settings
                </h2>
                <div>
                  <label className="text-xs font-medium text-slate-600">Title</label>
                  <input
                    type="text"
                    value={meetingDraft.title}
                    onChange={(e) => setMeetingDraft({ ...meetingDraft, title: e.target.value })}
                    className="w-full mt-1 px-3 py-1.5 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-xs font-medium text-slate-600">City</label>
                    <input
                      type="text"
                      value={meetingDraft.city}
                      onChange={(e) => setMeetingDraft({ ...meetingDraft, city: e.target.value })}
                      className="w-full mt-1 px-3 py-1.5 rounded-lg border border-slate-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-slate-600">Projector Theme</label>
                    <select
                      value={meetingDraft.theme}
                      onChange={(e) => setMeetingDraft({ ...meetingDraft, theme: e.target.value })}
                      className="w-full mt-1 px-2 py-1.5 rounded-lg border border-slate-300 text-sm"
                    >
                      <option value="midnight">Midnight Navy</option>
                      <option value="emerald-pro">Clinical Emerald</option>
                      <option value="clinical-light">Clean Light</option>
                    </select>
                  </div>
                </div>
                <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(meetingDraft.requireSpecialty)}
                    onChange={(e) =>
                      setMeetingDraft({ ...meetingDraft, requireSpecialty: e.target.checked })
                    }
                  />
                  Show optional Specialty / City field on join form
                </label>
                <button
                  onClick={() =>
                    handleUpdateMeeting({
                      title: meetingDraft.title,
                      city: meetingDraft.city,
                      theme: meetingDraft.theme,
                      requireSpecialty: meetingDraft.requireSpecialty,
                    })
                  }
                  className="w-full py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
                >
                  Save Meeting Settings
                </button>
              </div>
            )}
          </aside>

          {/* Center: Question Editor + Live Chart Preview */}
          <section className="lg:col-span-9 space-y-6">
            {draftQ ? (
              <>
                <form
                  onSubmit={handleSaveQuestion}
                  className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <span className="px-2.5 py-1 rounded-lg bg-sky-50 text-sky-700 text-xs font-bold uppercase">
                        {SLIDE_TYPES.find((s) => s.type === draftQ.type)?.label || draftQ.type}
                      </span>
                      {savedNotice && (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600">
                          <Check className="w-3.5 h-3.5" />
                          {savedNotice}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleUpdateMeeting({ activeQuestionId: draftQ.id })}
                        className={`px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer ${
                          meeting.activeQuestionId === draftQ.id
                            ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                            : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {meeting.activeQuestionId === draftQ.id ? 'Active Slide' : 'Push to Screen'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleResetQuestionVotes(draftQ.id)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-300 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Reset Votes
                      </button>
                      <button
                        type="submit"
                        disabled={savingQ}
                        className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold cursor-pointer"
                      >
                        <Save className="w-3.5 h-3.5" />
                        {savingQ ? 'Saving...' : 'Save Slide'}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                      Question / Slide Heading
                    </label>
                    <input
                      type="text"
                      required
                      value={draftQ.prompt}
                      onChange={(e) => setDraftQ({ ...draftQ, prompt: e.target.value })}
                      className="w-full px-4 py-3 rounded-xl border border-slate-300 text-base font-semibold focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                      Subtitle / Instructions for Doctors
                    </label>
                    <input
                      type="text"
                      value={draftQ.subtitle || ''}
                      onChange={(e) => setDraftQ({ ...draftQ, subtitle: e.target.value })}
                      placeholder="Optional helper text shown below the question"
                      className="w-full px-4 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                  </div>

                  {(draftQ.type === 'mcq' || draftQ.type === 'ranking') && (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                          Answer Options
                        </label>
                        <button
                          type="button"
                          onClick={() =>
                            setDraftQ({
                              ...draftQ,
                              options: [
                                ...(draftQ.options || []),
                                {
                                  id: crypto.randomUUID ? crypto.randomUUID() : `opt-${Date.now()}`,
                                  label: `Option ${(draftQ.options?.length || 0) + 1}`,
                                  color: OPTION_COLORS[(draftQ.options?.length || 0) % OPTION_COLORS.length],
                                  isCorrect: false,
                                },
                              ],
                            })
                          }
                          className="inline-flex items-center gap-1 text-xs font-semibold text-sky-600 hover:text-sky-700 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Add Option
                        </button>
                      </div>

                      <div className="space-y-2">
                        {(draftQ.options || []).map((opt, idx) => (
                          <div key={opt.id || idx} className="flex items-center gap-2.5">
                            <input
                              type="color"
                              value={opt.color || '#3b82f6'}
                              onChange={(e) => {
                                const next = [...draftQ.options];
                                next[idx] = { ...opt, color: e.target.value };
                                setDraftQ({ ...draftQ, options: next });
                              }}
                              className="w-9 h-9 rounded-lg border border-slate-200 cursor-pointer p-0.5"
                            />
                            <input
                              type="text"
                              value={opt.label}
                              onChange={(e) => {
                                const next = [...draftQ.options];
                                next[idx] = { ...opt, label: e.target.value };
                                setDraftQ({ ...draftQ, options: next });
                              }}
                              className="flex-1 px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
                              required
                            />
                            {draftQ.type === 'mcq' && (
                              <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 px-2 py-1 rounded-lg bg-slate-50 border border-slate-200 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={Boolean(opt.isCorrect)}
                                  onChange={(e) => {
                                    const next = [...draftQ.options];
                                    next[idx] = { ...opt, isCorrect: e.target.checked };
                                    setDraftQ({ ...draftQ, options: next });
                                  }}
                                />
                                Correct
                              </label>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                const next = draftQ.options.filter((_, i) => i !== idx);
                                setDraftQ({ ...draftQ, options: next });
                              }}
                              disabled={draftQ.options.length <= 2}
                              className="p-2 rounded-lg text-slate-400 hover:text-rose-600 disabled:opacity-30 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        ))}
                      </div>

                      {draftQ.type === 'mcq' && (
                        <div className="flex flex-wrap gap-6 pt-2">
                          <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean(draftQ.settings?.allowMultiple)}
                              onChange={(e) =>
                                setDraftQ({
                                  ...draftQ,
                                  settings: { ...(draftQ.settings || {}), allowMultiple: e.target.checked },
                                })
                              }
                            />
                            Allow multiple selections
                          </label>
                          <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean(draftQ.settings?.showCorrectAnswer)}
                              onChange={(e) =>
                                setDraftQ({
                                  ...draftQ,
                                  settings: {
                                    ...(draftQ.settings || {}),
                                    showCorrectAnswer: e.target.checked,
                                  },
                                })
                              }
                            />
                            Highlight correct answer on screen
                          </label>
                        </div>
                      )}
                    </div>
                  )}

                  {draftQ.type === 'rating' && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">Scale Max</label>
                        <select
                          value={draftQ.settings?.scaleMax || 5}
                          onChange={(e) =>
                            setDraftQ({
                              ...draftQ,
                              settings: { ...(draftQ.settings || {}), scaleMax: Number(e.target.value) },
                            })
                          }
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                        >
                          <option value={5}>1 to 5 Stars</option>
                          <option value={10}>1 to 10 Scale</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">Low Label</label>
                        <input
                          type="text"
                          value={draftQ.settings?.minLabel || ''}
                          onChange={(e) =>
                            setDraftQ({
                              ...draftQ,
                              settings: { ...(draftQ.settings || {}), minLabel: e.target.value },
                            })
                          }
                          placeholder="Not Confident"
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">High Label</label>
                        <input
                          type="text"
                          value={draftQ.settings?.maxLabel || ''}
                          onChange={(e) =>
                            setDraftQ({
                              ...draftQ,
                              settings: { ...(draftQ.settings || {}), maxLabel: e.target.value },
                            })
                          }
                          placeholder="Very Confident"
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                        />
                      </div>
                    </div>
                  )}

                  {draftQ.type === 'word_cloud' && (
                    <div className="max-w-xs">
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Words per Doctor
                      </label>
                      <select
                        value={draftQ.settings?.maxWords || 3}
                        onChange={(e) =>
                          setDraftQ({
                            ...draftQ,
                            settings: { ...(draftQ.settings || {}), maxWords: Number(e.target.value) },
                          })
                        }
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                      >
                        <option value={1}>1 word</option>
                        <option value={2}>2 words</option>
                        <option value={3}>3 words</option>
                        <option value={5}>5 words</option>
                      </select>
                    </div>
                  )}
                </form>

                {/* Live Chart Preview Card */}
                <div className="bg-slate-900 text-white rounded-3xl p-6 sm:p-8 shadow-lg">
                  <div className="flex items-center justify-between gap-3 mb-4">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-sky-400">
                      <Sparkles className="w-3.5 h-3.5" />
                      Live Projector Preview
                    </span>
                    <span className="text-xs text-slate-400">
                      {activeAgg?.totalResponses || 0} recorded response{activeAgg?.totalResponses === 1 ? '' : 's'}
                    </span>
                  </div>
                  <h3 className="text-xl sm:text-2xl font-display font-bold mb-1">{draftQ.prompt}</h3>
                  {draftQ.subtitle && <p className="text-sm text-slate-300 mb-6">{draftQ.subtitle}</p>}
                  <LiveQuestionChart
                    question={draftQ}
                    aggregation={activeAgg}
                    dark={true}
                    compact={true}
                    qrDataUrl={qrDataUrl}
                    joinUrl={joinUrl}
                    meetingCode={meeting.code}
                  />
                </div>
              </>
            ) : (
              <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-12 text-center text-slate-500">
                Click <strong>Add Slide</strong> on the left to add your first question.
              </div>
            )}
          </section>
        </div>
      ) : (
        /* Doctor Data & Results View */
        <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-8 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="inline-flex p-1 rounded-xl bg-slate-200/70">
              <button
                onClick={() => setResultsSubTab('charts')}
                className={`px-4 py-2 rounded-lg text-sm font-semibold cursor-pointer ${
                  resultsSubTab === 'charts' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                Live Charts ({questions.filter((q) => q.type !== 'welcome').length})
              </button>
              <button
                onClick={() => setResultsSubTab('doctors')}
                className={`px-4 py-2 rounded-lg text-sm font-semibold cursor-pointer ${
                  resultsSubTab === 'doctors' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                Doctors Attended ({resultsData?.participants?.length || 0})
              </button>
              <button
                onClick={() => setResultsSubTab('responses')}
                className={`px-4 py-2 rounded-lg text-sm font-semibold cursor-pointer ${
                  resultsSubTab === 'responses' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                Individual Responses ({resultsData?.detailedResponses?.length || 0})
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() =>
                  downloadWithAuth(
                    `/api/admin/meetings/${meetingId}/export/participants.csv`,
                    `doctors_${meeting.code}.csv`
                  )
                }
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-sm font-semibold cursor-pointer"
              >
                <Users className="w-4 h-4 text-emerald-600" />
                Export Doctors CSV
              </button>
              <button
                onClick={() =>
                  downloadWithAuth(
                    `/api/admin/meetings/${meetingId}/export/responses.csv`,
                    `responses_${meeting.code}.csv`
                  )
                }
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold cursor-pointer"
              >
                <Download className="w-4 h-4" />
                Export Detailed Responses CSV
              </button>
            </div>
          </div>

          {resultsSubTab === 'charts' && (
            <div className="space-y-6">
              {questions
                .filter((q) => q.type !== 'welcome')
                .map((q, idx) => (
                  <div key={q.id} className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs">
                    <div className="flex items-start justify-between gap-4 mb-4">
                      <div>
                        <span className="text-xs font-bold uppercase tracking-wider text-sky-600">
                          Question {idx + 1} • {q.type.replace('_', ' ')}
                        </span>
                        <h3 className="text-lg font-display font-bold text-slate-900 mt-0.5">{q.prompt}</h3>
                      </div>
                      <span className="text-sm font-semibold text-slate-500 shrink-0">
                        {aggregations[q.id]?.totalResponses || 0} votes
                      </span>
                    </div>
                    <LiveQuestionChart
                      question={q}
                      aggregation={aggregations[q.id]}
                      dark={false}
                      compact={true}
                    />
                  </div>
                ))}
            </div>
          )}

          {resultsSubTab === 'doctors' && (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                      <th className="py-3.5 px-4 font-semibold">#</th>
                      <th className="py-3.5 px-4 font-semibold">Doctor Name</th>
                      <th className="py-3.5 px-4 font-semibold">Mobile Number</th>
                      <th className="py-3.5 px-4 font-semibold">Specialty</th>
                      <th className="py-3.5 px-4 font-semibold">City</th>
                      <th className="py-3.5 px-4 font-semibold">Questions Answered</th>
                      <th className="py-3.5 px-4 font-semibold">Joined At</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(resultsData?.participants || []).length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-10 text-center text-slate-500">
                          No doctors have joined this meeting yet.
                        </td>
                      </tr>
                    ) : (
                      resultsData.participants.map((p, idx) => (
                        <tr key={p.id} className="hover:bg-slate-50">
                          <td className="py-3 px-4 text-slate-400">{idx + 1}</td>
                          <td className="py-3 px-4 font-semibold text-slate-900">{p.name}</td>
                          <td className="py-3 px-4 font-mono text-slate-700">+91 {p.mobile}</td>
                          <td className="py-3 px-4 text-slate-600">{p.specialty || '—'}</td>
                          <td className="py-3 px-4 text-slate-600">{p.city || '—'}</td>
                          <td className="py-3 px-4 font-bold text-emerald-600">{p.answeredCount}</td>
                          <td className="py-3 px-4 text-xs text-slate-500">
                            {new Date(p.joinedAt).toLocaleString('en-IN')}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {resultsSubTab === 'responses' && (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                      <th className="py-3.5 px-4 font-semibold">Doctor Name</th>
                      <th className="py-3.5 px-4 font-semibold">Mobile</th>
                      <th className="py-3.5 px-4 font-semibold">Question</th>
                      <th className="py-3.5 px-4 font-semibold">Recorded Answer</th>
                      <th className="py-3.5 px-4 font-semibold">Timestamp</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(resultsData?.detailedResponses || []).length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-10 text-center text-slate-500">
                          No answers recorded yet.
                        </td>
                      </tr>
                    ) : (
                      resultsData.detailedResponses.map((r) => (
                        <tr key={r.id} className="hover:bg-slate-50">
                          <td className="py-3 px-4 font-semibold text-slate-900">{r.doctor_name}</td>
                          <td className="py-3 px-4 font-mono text-slate-700">+91 {r.doctor_mobile}</td>
                          <td className="py-3 px-4 text-slate-700 max-w-xs truncate" title={r.question_prompt}>
                            {r.question_prompt}
                          </td>
                          <td className="py-3 px-4 font-medium text-sky-700">{r.answer_text}</td>
                          <td className="py-3 px-4 text-xs text-slate-500">
                            {new Date(r.updated_at).toLocaleString('en-IN')}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
