import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

const DEFAULT_DB_PATH = process.env.DB_PATH || path.join(process.cwd(), 'data', 'polling.db');

export function createDatabase(dbPath = DEFAULT_DB_PATH) {
  const dir = path.dirname(dbPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS meetings (
      id TEXT PRIMARY KEY,
      code TEXT UNIQUE NOT NULL,
      title TEXT NOT NULL,
      city TEXT NOT NULL DEFAULT '',
      meeting_date TEXT NOT NULL DEFAULT '',
      speaker_name TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'draft',
      active_question_id TEXT,
      voting_locked INTEGER NOT NULL DEFAULT 0,
      hide_results INTEGER NOT NULL DEFAULT 0,
      require_specialty INTEGER NOT NULL DEFAULT 0,
      theme TEXT NOT NULL DEFAULT 'midnight',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS questions (
      id TEXT PRIMARY KEY,
      meeting_id TEXT NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
      sort_order INTEGER NOT NULL,
      type TEXT NOT NULL,
      prompt TEXT NOT NULL,
      subtitle TEXT NOT NULL DEFAULT '',
      options_json TEXT NOT NULL DEFAULT '[]',
      settings_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS participants (
      id TEXT PRIMARY KEY,
      meeting_id TEXT NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      mobile TEXT NOT NULL,
      specialty TEXT NOT NULL DEFAULT '',
      city TEXT NOT NULL DEFAULT '',
      joined_at TEXT NOT NULL,
      last_seen_at TEXT NOT NULL,
      UNIQUE(meeting_id, mobile)
    );

    CREATE TABLE IF NOT EXISTS responses (
      id TEXT PRIMARY KEY,
      meeting_id TEXT NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
      question_id TEXT NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
      participant_id TEXT NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
      answer_json TEXT NOT NULL,
      answer_text TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(question_id, participant_id)
    );

    CREATE INDEX IF NOT EXISTS idx_questions_meeting ON questions(meeting_id, sort_order);
    CREATE INDEX IF NOT EXISTS idx_participants_meeting ON participants(meeting_id, joined_at);
    CREATE INDEX IF NOT EXISTS idx_responses_question ON responses(question_id);
    CREATE INDEX IF NOT EXISTS idx_responses_meeting ON responses(meeting_id, created_at);
  `);

  seedIfEmpty(db);
  return db;
}

function seedIfEmpty(db) {
  const countRow = db.prepare('SELECT COUNT(*) as cnt FROM meetings').get();
  if (countRow.cnt > 0) return;

  const now = new Date().toISOString();
  const meetingId = crypto.randomUUID();
  const q1Id = crypto.randomUUID();
  const q2Id = crypto.randomUUID();
  const q3Id = crypto.randomUUID();
  const q4Id = crypto.randomUUID();
  const q5Id = crypto.randomUUID();
  const q6Id = crypto.randomUUID();

  db.prepare(`
    INSERT INTO meetings (
      id, code, title, city, meeting_date, speaker_name, description,
      status, active_question_id, voting_locked, hide_results, require_specialty, theme, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    meetingId,
    '102400',
    'Cardio-Metabolic Clinical Practice Forum',
    'Mumbai',
    new Date().toISOString().slice(0, 10),
    'Dr. Arvind Kulkarni, MD (Cardiology)',
    'Interactive clinical case polling for attending physicians across India.',
    'live',
    q1Id,
    0,
    0,
    1,
    'midnight',
    now,
    now
  );

  const insertQ = db.prepare(`
    INSERT INTO questions (id, meeting_id, sort_order, type, prompt, subtitle, options_json, settings_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertQ.run(
    q1Id,
    meetingId,
    0,
    'welcome',
    'Welcome to the Cardio-Metabolic Forum',
    'Scan the QR code or join with code 102400 to participate in live clinical polling.',
    '[]',
    JSON.stringify({}),
    now
  );

  insertQ.run(
    q2Id,
    meetingId,
    1,
    'mcq',
    'In a newly diagnosed T2DM patient with stage 2 hypertension and microalbuminuria, what is your preferred first-line add-on to Metformin?',
    'Select the most appropriate clinical option',
    JSON.stringify([
      { id: 'opt-1', label: 'SGLT2 Inhibitor + ARB', color: '#3b82f6', isCorrect: true },
      { id: 'opt-2', label: 'Sulfonylurea + CCB', color: '#8b5cf6', isCorrect: false },
      { id: 'opt-3', label: 'DPP-4 Inhibitor + Beta Blocker', color: '#10b981', isCorrect: false },
      { id: 'opt-4', label: 'Lifestyle modification alone for 6 months', color: '#f59e0b', isCorrect: false },
    ]),
    JSON.stringify({ allowMultiple: false, showCorrectAnswer: true, chartStyle: 'bars' }),
    now
  );

  insertQ.run(
    q3Id,
    meetingId,
    2,
    'word_cloud',
    'What is the #1 barrier to medication adherence you observe in your OPD patients?',
    'Enter 1 to 3 short words',
    '[]',
    JSON.stringify({ maxWords: 3 }),
    now
  );

  insertQ.run(
    q4Id,
    meetingId,
    3,
    'rating',
    'How confident are you in initiating dual RAAS + SGLT2 blockade in elderly patients (>70 yrs)?',
    '1 = Not confident at all, 5 = Very confident',
    '[]',
    JSON.stringify({ scaleMax: 5, minLabel: 'Not Confident', maxLabel: 'Very Confident' }),
    now
  );

  insertQ.run(
    q5Id,
    meetingId,
    4,
    'ranking',
    'Rank the factors that most influence your choice of anti-hypertensive therapy',
    'Order from most important (#1) to least (#4)',
    JSON.stringify([
      { id: 'rk-1', label: 'Cardio-renal outcome evidence', color: '#3b82f6' },
      { id: 'rk-2', label: 'Monthly cost to patient', color: '#10b981' },
      { id: 'rk-3', label: 'Once-daily dosing convenience', color: '#f59e0b' },
      { id: 'rk-4', label: 'Minimal side-effect profile', color: '#ec4899' },
    ]),
    JSON.stringify({}),
    now
  );

  insertQ.run(
    q6Id,
    meetingId,
    5,
    'open_ended',
    'Any clinical questions or real-world cases you would like the panel to address?',
    'Your question will appear on the speaker screen',
    '[]',
    JSON.stringify({}),
    now
  );
}

export function generateUniqueCode(db) {
  for (let i = 0; i < 20; i++) {
    const code = String(Math.floor(100000 + Math.random() * 900000));
    const existing = db.prepare('SELECT id FROM meetings WHERE code = ?').get(code);
    if (!existing) return code;
  }
  return String(Date.now()).slice(-6);
}

export function normalizeIndianMobile(input) {
  if (!input) return null;
  let digits = String(input).replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    digits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith('0')) {
    digits = digits.slice(1);
  }
  if (/^[6-9]\d{9}$/.test(digits)) {
    return digits;
  }
  return null;
}

export function parseQuestionRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    meetingId: row.meeting_id,
    sortOrder: row.sort_order,
    type: row.type,
    prompt: row.prompt,
    subtitle: row.subtitle,
    options: safeJsonParse(row.options_json, []),
    settings: safeJsonParse(row.settings_json, {}),
    createdAt: row.created_at,
  };
}

export function parseMeetingRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    code: row.code,
    title: row.title,
    city: row.city,
    meetingDate: row.meeting_date,
    speakerName: row.speaker_name,
    description: row.description,
    status: row.status,
    activeQuestionId: row.active_question_id,
    votingLocked: Boolean(row.voting_locked),
    hideResults: Boolean(row.hide_results),
    requireSpecialty: Boolean(row.require_specialty),
    theme: row.theme || 'midnight',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function safeJsonParse(str, fallback) {
  try {
    return JSON.parse(str);
  } catch {
    return fallback;
  }
}

export function getQuestionAggregation(db, questionRow) {
  const question = questionRow.options ? questionRow : parseQuestionRow(questionRow);
  const responses = db
    .prepare(
      `SELECT r.id, r.answer_json, r.answer_text, r.created_at, r.updated_at,
              p.id as participant_id, p.name as participant_name, p.mobile as participant_mobile, p.specialty as participant_specialty
       FROM responses r
       JOIN participants p ON p.id = r.participant_id
       WHERE r.question_id = ?
       ORDER BY r.updated_at DESC`
    )
    .all(question.id);

  const totalResponses = responses.length;

  if (question.type === 'mcq') {
    const counts = {};
    for (const opt of question.options) {
      counts[opt.id] = 0;
    }
    for (const r of responses) {
      const ans = safeJsonParse(r.answer_json, {});
      const ids = Array.isArray(ans.selectedOptionIds) ? ans.selectedOptionIds : [];
      for (const optId of ids) {
        if (optId in counts) counts[optId] += 1;
      }
    }
    return {
      questionId: question.id,
      type: question.type,
      totalResponses,
      options: question.options.map((opt) => ({
        ...opt,
        count: counts[opt.id] || 0,
        percentage: totalResponses > 0 ? Math.round(((counts[opt.id] || 0) / totalResponses) * 100) : 0,
      })),
    };
  }

  if (question.type === 'word_cloud') {
    const freq = new Map();
    for (const r of responses) {
      const ans = safeJsonParse(r.answer_json, {});
      const words = Array.isArray(ans.words) ? ans.words : [];
      for (const raw of words) {
        const cleaned = String(raw || '').trim();
        if (!cleaned) continue;
        const key = cleaned.toLowerCase();
        const prev = freq.get(key);
        if (prev) {
          prev.count += 1;
        } else {
          freq.set(key, { text: cleaned, count: 1 });
        }
      }
    }
    const words = Array.from(freq.values()).sort((a, b) => b.count - a.count).slice(0, 60);
    return {
      questionId: question.id,
      type: question.type,
      totalResponses,
      words,
    };
  }

  if (question.type === 'rating') {
    const scaleMax = Number(question.settings?.scaleMax) || 5;
    const distribution = {};
    for (let i = 1; i <= scaleMax; i++) distribution[i] = 0;
    let sum = 0;
    let validCount = 0;
    for (const r of responses) {
      const ans = safeJsonParse(r.answer_json, {});
      const val = Number(ans.value);
      if (Number.isFinite(val) && val >= 1 && val <= scaleMax) {
        distribution[val] = (distribution[val] || 0) + 1;
        sum += val;
        validCount += 1;
      }
    }
    const average = validCount > 0 ? Number((sum / validCount).toFixed(2)) : 0;
    return {
      questionId: question.id,
      type: question.type,
      totalResponses,
      scaleMax,
      average,
      distribution: Object.entries(distribution).map(([score, count]) => ({
        score: Number(score),
        count,
        percentage: validCount > 0 ? Math.round((count / validCount) * 100) : 0,
      })),
    };
  }

  if (question.type === 'ranking') {
    const n = question.options.length;
    const scoreMap = {};
    const firstPlaceMap = {};
    for (const opt of question.options) {
      scoreMap[opt.id] = 0;
      firstPlaceMap[opt.id] = 0;
    }
    for (const r of responses) {
      const ans = safeJsonParse(r.answer_json, {});
      const ranked = Array.isArray(ans.rankedOptionIds) ? ans.rankedOptionIds : [];
      ranked.forEach((optId, idx) => {
        if (optId in scoreMap) {
          scoreMap[optId] += Math.max(1, n - idx);
          if (idx === 0) firstPlaceMap[optId] += 1;
        }
      });
    }
    const rankedOptions = question.options
      .map((opt) => ({
        ...opt,
        score: scoreMap[opt.id] || 0,
        avgPoints: totalResponses > 0 ? Number(((scoreMap[opt.id] || 0) / totalResponses).toFixed(2)) : 0,
        firstChoiceCount: firstPlaceMap[opt.id] || 0,
      }))
      .sort((a, b) => b.score - a.score);

    return {
      questionId: question.id,
      type: question.type,
      totalResponses,
      options: rankedOptions,
    };
  }

  if (question.type === 'open_ended') {
    const entries = responses.map((r) => {
      const ans = safeJsonParse(r.answer_json, {});
      return {
        id: r.id,
        text: ans.text || r.answer_text,
        createdAt: r.updated_at,
      };
    });
    return {
      questionId: question.id,
      type: question.type,
      totalResponses,
      entries,
    };
  }

  return {
    questionId: question.id,
    type: question.type,
    totalResponses,
  };
}
