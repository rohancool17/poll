import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Database,
  MonitorPlay,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';

export default function HomePage() {
  const [code, setCode] = useState('');
  const navigate = useNavigate();

  function handleJoin(e) {
    e.preventDefault();
    const clean = code.replace(/\D/g, '');
    if (!clean) return;
    navigate(`/join/${clean}`);
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-indigo-950 text-white">
      <header className="max-w-6xl mx-auto px-6 py-5 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-sky-500 text-slate-950 flex items-center justify-center">
            <Activity className="w-5 h-5" />
          </div>
          <span className="font-display font-extrabold text-xl tracking-tight">MediPoll Live</span>
        </div>

        <Link
          to="/admin"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-sm font-semibold transition-colors"
        >
          <ShieldCheck className="w-4 h-4 text-sky-400" />
          Organizer Admin
        </Link>
      </header>

      <main className="max-w-6xl mx-auto px-6 py-12 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
        <div className="lg:col-span-7 space-y-6">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-sky-500/15 border border-sky-400/30 text-sky-300 text-xs font-semibold">
            Real-Time Medical Conference Polling • India
          </div>

          <h1 className="font-display font-extrabold text-4xl sm:text-5xl leading-tight">
            Engage Doctors Live. Capture Every Response &amp; Contact.
          </h1>

          <p className="text-slate-300 text-lg max-w-2xl leading-relaxed">
            Run interactive Mentimeter-style polls at CME meetings, medical symposiums, and advisory boards across India. Doctors scan a QR code, enter their Name &amp; Mobile Number, and vote live on the big screen.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
            <FeatureItem
              icon={<Smartphone className="w-5 h-5 text-sky-400" />}
              title="Doctor Check-In"
              desc="Captures Name & +91 Mobile Number once per meeting."
            />
            <FeatureItem
              icon={<MonitorPlay className="w-5 h-5 text-emerald-400" />}
              title="Live Big-Screen Sync"
              desc="MCQ, Word Cloud, Rating, Ranking & Q&A update instantly."
            />
            <FeatureItem
              icon={<Database className="w-5 h-5 text-amber-400" />}
              title="Full Backend Data"
              desc="See exact doctor-wise answers & export Excel CSV anytime."
            />
            <FeatureItem
              icon={<BarChart3 className="w-5 h-5 text-violet-400" />}
              title="Multi-City Ready"
              desc="Clone any meeting deck in 1 click for your next city."
            />
          </div>
        </div>

        <div className="lg:col-span-5">
          <div className="bg-white text-slate-900 rounded-3xl p-7 sm:p-8 shadow-2xl">
            <h2 className="font-display font-extrabold text-2xl mb-1">Attending a Meeting?</h2>
            <p className="text-sm text-slate-500 mb-6">
              Enter the 6-digit meeting code from the projector screen
            </p>

            <form onSubmit={handleJoin} className="space-y-4">
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                placeholder="102400"
                className="w-full text-center font-mono text-3xl font-extrabold tracking-[0.25em] py-4 rounded-2xl border-2 border-slate-200 focus:border-sky-500 focus:outline-none"
              />
              <button
                type="submit"
                className="w-full py-3.5 rounded-2xl bg-sky-600 hover:bg-sky-700 text-white font-bold text-base flex items-center justify-center gap-2 cursor-pointer"
              >
                Join Live Poll
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>

            <div className="mt-6 pt-5 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
              <span>Want to try the preloaded CME demo?</span>
              <Link to="/join/102400" className="font-bold text-sky-600 hover:underline">
                Try Code 102400 →
              </Link>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

function FeatureItem({ icon, title, desc }) {
  return (
    <div className="flex items-start gap-3 p-3.5 rounded-2xl bg-white/5 border border-white/10">
      <div className="mt-0.5 shrink-0">{icon}</div>
      <div>
        <div className="font-semibold text-sm text-white flex items-center gap-1.5">
          {title}
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 opacity-80" />
        </div>
        <div className="text-xs text-slate-400 mt-0.5">{desc}</div>
      </div>
    </div>
  );
}
