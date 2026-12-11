import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  Calendar,
  Copy,
  Download,
  ExternalLink,
  LogOut,
  MapPin,
  MonitorPlay,
  Plus,
  QrCode,
  Search,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { apiFetch, downloadWithAuth, setAdminToken } from '../lib/api.js';

export default function AdminDashboardPage() {
  const navigate = useNavigate();
  const [overview, setOverview] = useState(null);
  const [meetings, setMeetings] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [activeTab, setActiveTab] = useState('meetings');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newCity, setNewCity] = useState('');
  const [newDate, setNewDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [newSpeaker, setNewSpeaker] = useState('');
  const [newRequireSpecialty, setNewRequireSpecialty] = useState(true);

  const [duplicateTarget, setDuplicateTarget] = useState(null);
  const [dupTitle, setDupTitle] = useState('');
  const [dupCity, setDupCity] = useState('');

  const [qrModal, setQrModal] = useState(null);

  async function loadAll() {
    setLoading(true);
    try {
      const [ov, mt, docs] = await Promise.all([
        apiFetch('/api/admin/overview'),
        apiFetch('/api/admin/meetings'),
        apiFetch('/api/admin/doctors'),
      ]);
      setOverview(ov);
      setMeetings(mt.meetings || []);
      setDoctors(docs.doctors || []);
    } catch (err) {
      if (err.status === 401) {
        setAdminToken('');
        navigate('/admin/login');
        return;
      }
      console.error(err);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function handleCreateMeeting(e) {
    e.preventDefault();
    if (!newTitle.trim()) return;
    try {
      const created = await apiFetch('/api/admin/meetings', {
        method: 'POST',
        body: JSON.stringify({
          title: newTitle,
          city: newCity,
          meetingDate: newDate,
          speakerName: newSpeaker,
          requireSpecialty: newRequireSpecialty,
        }),
      });
      setShowCreateModal(false);
      setNewTitle('');
      setNewCity('');
      setNewSpeaker('');
      navigate(`/admin/meetings/${created.meeting.id}`);
    } catch (err) {
      alert(err.message);
    }
  }

  async function handleDuplicateMeeting(e) {
    e.preventDefault();
    if (!duplicateTarget) return;
    try {
      const res = await apiFetch(`/api/admin/meetings/${duplicateTarget.id}/duplicate`, {
        method: 'POST',
        body: JSON.stringify({
          title: dupTitle,
          city: dupCity,
          meetingDate: new Date().toISOString().slice(0, 10),
        }),
      });
      setDuplicateTarget(null);
      await loadAll();
      navigate(`/admin/meetings/${res.meeting.id}`);
    } catch (err) {
      alert(err.message);
    }
  }

  async function handleDeleteMeeting(meeting) {
    if (!window.confirm(`Delete "${meeting.title}" and all its recorded doctor responses?`)) return;
    try {
      await apiFetch(`/api/admin/meetings/${meeting.id}`, { method: 'DELETE' });
      await loadAll();
    } catch (err) {
      alert(err.message);
    }
  }

  async function handleStatusToggle(meeting, nextStatus) {
    try {
      await apiFetch(`/api/admin/meetings/${meeting.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      await loadAll();
    } catch (err) {
      alert(err.message);
    }
  }

  async function openQrModal(meeting) {
    const joinUrl = `${window.location.origin}/join/${meeting.code}`;
    try {
      const { dataUrl } = await apiFetch(`/api/public/qr?url=${encodeURIComponent(joinUrl)}`);
      setQrModal({ meeting, joinUrl, dataUrl });
    } catch (err) {
      alert(err.message);
    }
  }

  function handleLogout() {
    setAdminToken('');
    navigate('/admin/login');
  }

  const filteredMeetings = meetings.filter((m) => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return true;
    return (
      m.title.toLowerCase().includes(q) ||
      m.city.toLowerCase().includes(q) ||
      m.code.includes(q) ||
      m.speakerName.toLowerCase().includes(q)
    );
  });

  const filteredDoctors = doctors.filter((d) => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return true;
    return (
      d.name.toLowerCase().includes(q) ||
      d.mobile.includes(q) ||
      (d.specialty || '').toLowerCase().includes(q) ||
      (d.meeting_city || '').toLowerCase().includes(q) ||
      (d.meeting_title || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Top Navbar */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Link to="/" className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-sky-600 text-white flex items-center justify-center shadow-sm">
                <Activity className="w-5 h-5" />
              </div>
              <div>
                <span className="font-display font-bold text-lg tracking-tight">MediPoll Live</span>
                <span className="ml-2 text-xs font-semibold px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 border border-sky-200">
                  Admin Backend
                </span>
              </div>
            </Link>
          </div>

          <div className="flex items-center gap-3">
            <Link
              to="/join"
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-100"
            >
              <ExternalLink className="w-4 h-4" />
              Audience View
            </Link>
            <button
              onClick={() => setShowCreateModal(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold shadow-sm cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              New Meeting
            </button>
            <button
              onClick={handleLogout}
              className="p-2 rounded-xl text-slate-500 hover:text-slate-800 hover:bg-slate-100 cursor-pointer"
              title="Sign Out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
        {/* KPI Cards */}
        {overview && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
            <KpiCard
              icon={<Calendar className="w-5 h-5 text-sky-600" />}
              label="Total Meetings"
              value={overview.meetingsCount}
              sub={`${overview.liveCount} currently live`}
            />
            <KpiCard
              icon={<Users className="w-5 h-5 text-emerald-600" />}
              label="Unique Doctors Captured"
              value={overview.uniqueDoctorsCount}
              sub={`${overview.participantsCount} total check-ins`}
            />
            <KpiCard
              icon={<BarChart3 className="w-5 h-5 text-violet-600" />}
              label="Recorded Responses"
              value={overview.responsesCount}
              sub="All linked to Name & Mobile"
            />
            <KpiCard
              icon={<Sparkles className="w-5 h-5 text-amber-600" />}
              label="Tenant Mode"
              value="Single"
              sub="Dedicated Brand Workspace"
            />
          </div>
        )}

        {/* Tabs + Search */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div className="inline-flex p-1 rounded-xl bg-slate-200/70 self-start">
            <button
              onClick={() => setActiveTab('meetings')}
              className={`px-4 py-2 rounded-lg text-sm font-semibold transition-all cursor-pointer ${
                activeTab === 'meetings'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Meetings ({meetings.length})
            </button>
            <button
              onClick={() => setActiveTab('doctors')}
              className={`px-4 py-2 rounded-lg text-sm font-semibold transition-all cursor-pointer ${
                activeTab === 'doctors'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Captured Doctors ({doctors.length})
            </button>
          </div>

          <div className="flex items-center gap-3">
            <div className="relative flex-1 sm:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  activeTab === 'meetings'
                    ? 'Search meeting, city, code...'
                    : 'Search doctor name, mobile, city...'
                }
                className="w-full pl-10 pr-4 py-2 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            {activeTab === 'doctors' && (
              <button
                onClick={() => downloadWithAuth('/api/admin/export/all-doctors.csv', 'all_doctors_directory.csv')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold cursor-pointer shrink-0"
              >
                <Download className="w-4 h-4" />
                Export All Doctors CSV
              </button>
            )}
          </div>
        </div>

        {/* Content */}
        {loading ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-slate-500">
            Loading workspace data...
          </div>
        ) : activeTab === 'meetings' ? (
          filteredMeetings.length === 0 ? (
            <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-12 text-center">
              <h3 className="text-lg font-semibold text-slate-800 mb-1">No meetings found</h3>
              <p className="text-sm text-slate-500 mb-4">
                Create your first medical conference poll to get a 6-digit code &amp; QR.
              </p>
              <button
                onClick={() => setShowCreateModal(true)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-sky-600 text-white text-sm font-semibold cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Create Meeting
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {filteredMeetings.map((m) => (
                <div
                  key={m.id}
                  className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm hover:shadow-md transition-shadow flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3 mb-3">
                      <div className="flex items-center gap-2 flex-wrap">
                        <StatusBadge status={m.status} />
                        <span className="font-mono text-xs font-bold px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700">
                          Code: {m.code}
                        </span>
                      </div>
                      <button
                        onClick={() => openQrModal(m)}
                        className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                        title="Show Join QR Code"
                      >
                        <QrCode className="w-4 h-4" />
                      </button>
                    </div>

                    <Link
                      to={`/admin/meetings/${m.id}`}
                      className="text-lg font-display font-bold text-slate-900 hover:text-sky-600 transition-colors block mb-1.5"
                    >
                      {m.title}
                    </Link>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 mb-4">
                      {m.city && (
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5" />
                          {m.city}
                        </span>
                      )}
                      {m.meetingDate && (
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5" />
                          {m.meetingDate}
                        </span>
                      )}
                      {m.speakerName && <span>Speaker: {m.speakerName}</span>}
                    </div>

                    <div className="grid grid-cols-3 gap-2 p-3 rounded-xl bg-slate-50 border border-slate-100 text-center mb-5">
                      <div>
                        <div className="text-lg font-bold text-slate-900">{m.questionCount}</div>
                        <div className="text-[11px] text-slate-500 font-medium">Slides</div>
                      </div>
                      <div>
                        <div className="text-lg font-bold text-emerald-600">{m.participantCount}</div>
                        <div className="text-[11px] text-slate-500 font-medium">Doctors</div>
                      </div>
                      <div>
                        <div className="text-lg font-bold text-sky-600">{m.responseCount}</div>
                        <div className="text-[11px] text-slate-500 font-medium">Responses</div>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
                    <div className="flex items-center gap-2">
                      <Link
                        to={`/admin/meetings/${m.id}`}
                        className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
                      >
                        Edit &amp; Data
                      </Link>
                      <Link
                        to={`/present/${m.id}`}
                        target="_blank"
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-700 text-xs font-semibold border border-sky-200"
                      >
                        <MonitorPlay className="w-3.5 h-3.5" />
                        Present
                      </Link>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {m.status !== 'live' ? (
                        <button
                          onClick={() => handleStatusToggle(m, 'live')}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                        >
                          Go Live
                        </button>
                      ) : (
                        <button
                          onClick={() => handleStatusToggle(m, 'ended')}
                          className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold cursor-pointer"
                        >
                          End
                        </button>
                      )}
                      <button
                        onClick={() => {
                          setDuplicateTarget(m);
                          setDupTitle(m.title);
                          setDupCity('');
                        }}
                        className="p-2 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 cursor-pointer"
                        title="Clone for another city"
                      >
                        <Copy className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => handleDeleteMeeting(m)}
                        className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                        title="Delete meeting"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )
        ) : (
          /* Captured Doctors Directory */
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                    <th className="py-3.5 px-4 font-semibold">Doctor Name</th>
                    <th className="py-3.5 px-4 font-semibold">Mobile Number</th>
                    <th className="py-3.5 px-4 font-semibold">Specialty / City</th>
                    <th className="py-3.5 px-4 font-semibold">Meeting Attended</th>
                    <th className="py-3.5 px-4 font-semibold">Answers</th>
                    <th className="py-3.5 px-4 font-semibold">Joined At</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredDoctors.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-slate-500">
                        No doctors have registered yet. Share a meeting code or QR code to start capturing!
                      </td>
                    </tr>
                  ) : (
                    filteredDoctors.map((doc) => (
                      <tr key={doc.id} className="hover:bg-slate-50/70">
                        <td className="py-3.5 px-4 font-semibold text-slate-900">{doc.name}</td>
                        <td className="py-3.5 px-4 font-mono text-slate-700">+91 {doc.mobile}</td>
                        <td className="py-3.5 px-4 text-slate-600">
                          {[doc.specialty, doc.doctor_city].filter(Boolean).join(' • ') || '—'}
                        </td>
                        <td className="py-3.5 px-4">
                          <Link
                            to={`/admin/meetings/${doc.meeting_id}`}
                            className="text-sky-600 hover:underline font-medium"
                          >
                            {doc.meeting_title}
                          </Link>
                          <div className="text-xs text-slate-400">
                            {doc.meeting_city || 'India'} • Code {doc.meeting_code}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 font-semibold text-emerald-700">
                          {doc.answered_count}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-slate-500">
                          {new Date(doc.joined_at).toLocaleString('en-IN')}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>

      {/* Create Meeting Modal */}
      {showCreateModal && (
        <Modal title="Create New Medical Meeting" onClose={() => setShowCreateModal(false)}>
          <form onSubmit={handleCreateMeeting} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Meeting Title *</label>
              <input
                type="text"
                required
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="e.g., Diabetes & Renal Care CME"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">City / Venue</label>
                <input
                  type="text"
                  value={newCity}
                  onChange={(e) => setNewCity(e.target.value)}
                  placeholder="e.g., Bengaluru"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Meeting Date</label>
                <input
                  type="date"
                  value={newDate}
                  onChange={(e) => setNewDate(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Speaker / Moderator</label>
              <input
                type="text"
                value={newSpeaker}
                onChange={(e) => setNewSpeaker(e.target.value)}
                placeholder="e.g., Dr. Meera Nair, MD"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>
            <label className="flex items-center gap-2.5 text-sm text-slate-700 pt-1 cursor-pointer">
              <input
                type="checkbox"
                checked={newRequireSpecialty}
                onChange={(e) => setNewRequireSpecialty(e.target.checked)}
                className="rounded border-slate-300 text-sky-600 focus:ring-sky-500"
              />
              Also ask Doctors for optional Specialty / City (Name &amp; Mobile are always required)
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="px-4 py-2 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold cursor-pointer"
              >
                Create &amp; Add Questions
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Duplicate Modal */}
      {duplicateTarget && (
        <Modal title="Clone Meeting for Another City" onClose={() => setDuplicateTarget(null)}>
          <form onSubmit={handleDuplicateMeeting} className="space-y-4">
            <p className="text-sm text-slate-600">
              Copies all slides &amp; questions from <strong>{duplicateTarget.title}</strong> with a fresh 6-digit code and zero prior votes.
            </p>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">New Meeting Title *</label>
              <input
                type="text"
                required
                value={dupTitle}
                onChange={(e) => setDupTitle(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">New City</label>
              <input
                type="text"
                value={dupCity}
                onChange={(e) => setDupCity(e.target.value)}
                placeholder="e.g., Hyderabad"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDuplicateTarget(null)}
                className="px-4 py-2 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold cursor-pointer"
              >
                Clone Meeting
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* QR Code Modal */}
      {qrModal && (
        <Modal title={`Join QR Code — ${qrModal.meeting.code}`} onClose={() => setQrModal(null)}>
          <div className="text-center space-y-4">
            <p className="text-sm text-slate-600 font-medium">{qrModal.meeting.title}</p>
            <div className="inline-block p-4 bg-white rounded-2xl border border-slate-200 shadow-sm">
              <img src={qrModal.dataUrl} alt="Meeting QR" className="w-56 h-56 mx-auto" />
            </div>
            <div className="bg-slate-100 rounded-xl p-3 text-xs font-mono text-slate-700 break-all">
              {qrModal.joinUrl}
            </div>
            <div className="flex justify-center gap-3">
              <button
                onClick={() => {
                  navigator.clipboard?.writeText(qrModal.joinUrl);
                }}
                className="px-4 py-2 rounded-xl bg-slate-900 text-white text-sm font-semibold cursor-pointer"
              >
                Copy Join Link
              </button>
              <a
                href={qrModal.dataUrl}
                download={`meeting_${qrModal.meeting.code}_qr.png`}
                className="px-4 py-2 rounded-xl bg-sky-600 text-white text-sm font-semibold"
              >
                Download QR PNG
              </a>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

function KpiCard({ icon, label, value, sub }) {
  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">{label}</span>
        <div className="w-9 h-9 rounded-xl bg-slate-50 flex items-center justify-center">{icon}</div>
      </div>
      <div className="text-3xl font-display font-extrabold text-slate-900">{value}</div>
      <div className="text-xs text-slate-500 mt-1">{sub}</div>
    </div>
  );
}

export function StatusBadge({ status }) {
  if (status === 'live') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
        <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
        LIVE
      </span>
    );
  }
  if (status === 'ended') {
    return (
      <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold bg-slate-100 text-slate-600 border border-slate-200">
        ENDED
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200">
      DRAFT
    </span>
  );
}

function Modal({ title, onClose, children }) {
  return (
    <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden animate-pop-in">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <h3 className="font-display font-bold text-lg text-slate-900">{title}</h3>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-6">{children}</div>
      </div>
    </div>
  );
}
