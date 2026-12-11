import crypto from 'node:crypto';
import {
  getQuestionAggregation,
  normalizeIndianMobile,
  parseMeetingRow,
  parseQuestionRow,
} from './db.js';

export function buildMeetingState(db, meetingId) {
  const meetingRow = db.prepare('SELECT * FROM meetings WHERE id = ?').get(meetingId);
  if (!meetingRow) return null;

  const meeting = parseMeetingRow(meetingRow);
  const questionRows = db
    .prepare('SELECT * FROM questions WHERE meeting_id = ? ORDER BY sort_order ASC, created_at ASC')
    .all(meetingId);
  const questions = questionRows.map(parseQuestionRow);

  let activeQuestion = questions.find((q) => q.id === meeting.activeQuestionId) || null;
  if (!activeQuestion && questions.length > 0 && meeting.status === 'live') {
    activeQuestion = questions[0];
  }

  const participantCountRow = db
    .prepare('SELECT COUNT(*) as cnt FROM participants WHERE meeting_id = ?')
    .get(meetingId);

  const aggregations = {};
  for (const q of questions) {
    aggregations[q.id] = getQuestionAggregation(db, q);
  }

  return {
    meeting,
    questions,
    activeQuestion,
    participantCount: participantCountRow.cnt,
    aggregations,
  };
}

export function formatAnswerSummary(question, answerPayload) {
  if (question.type === 'mcq') {
    const ids = Array.isArray(answerPayload.selectedOptionIds) ? answerPayload.selectedOptionIds : [];
    const labels = ids
      .map((id) => question.options.find((o) => o.id === id)?.label)
      .filter(Boolean);
    return labels.join(', ');
  }
  if (question.type === 'word_cloud') {
    const words = Array.isArray(answerPayload.words) ? answerPayload.words : [];
    return words.map((w) => String(w).trim()).filter(Boolean).join(', ');
  }
  if (question.type === 'rating') {
    return String(answerPayload.value ?? '');
  }
  if (question.type === 'ranking') {
    const ids = Array.isArray(answerPayload.rankedOptionIds) ? answerPayload.rankedOptionIds : [];
    const labels = ids
      .map((id, idx) => {
        const label = question.options.find((o) => o.id === id)?.label;
        return label ? `${idx + 1}. ${label}` : null;
      })
      .filter(Boolean);
    return labels.join(' | ');
  }
  if (question.type === 'open_ended') {
    return String(answerPayload.text || '').trim();
  }
  return '';
}

export function attachSocketHandlers(io, db) {
  io.on('connection', (socket) => {
    socket.on('join_meeting_room', ({ meetingId, role }) => {
      if (!meetingId) return;
      socket.join(`meeting:${meetingId}`);
      socket.data.meetingId = meetingId;
      socket.data.role = role || 'audience';

      const state = buildMeetingState(db, meetingId);
      if (state) {
        socket.emit('meeting_state', sanitizeStateForRole(state, role));
      }
    });

    socket.on('presenter_set_slide', ({ meetingId, questionId, adminToken }) => {
      if (!isValidSocketAdmin(adminToken)) return;
      const now = new Date().toISOString();
      db.prepare('UPDATE meetings SET active_question_id = ?, updated_at = ? WHERE id = ?').run(
        questionId || null,
        now,
        meetingId
      );
      broadcastMeetingState(io, db, meetingId);
    });

    socket.on('presenter_update_controls', ({ meetingId, status, votingLocked, hideResults, theme, adminToken }) => {
      if (!isValidSocketAdmin(adminToken)) return;
      const row = db.prepare('SELECT * FROM meetings WHERE id = ?').get(meetingId);
      if (!row) return;

      const nextStatus = status ?? row.status;
      const nextLocked = typeof votingLocked === 'boolean' ? (votingLocked ? 1 : 0) : row.voting_locked;
      const nextHide = typeof hideResults === 'boolean' ? (hideResults ? 1 : 0) : row.hide_results;
      const nextTheme = theme ?? row.theme;
      const now = new Date().toISOString();

      let nextActiveId = row.active_question_id;
      if (nextStatus === 'live' && !nextActiveId) {
        const firstQ = db
          .prepare('SELECT id FROM questions WHERE meeting_id = ? ORDER BY sort_order ASC LIMIT 1')
          .get(meetingId);
        if (firstQ) nextActiveId = firstQ.id;
      }

      db.prepare(
        `UPDATE meetings
         SET status = ?, voting_locked = ?, hide_results = ?, theme = ?, active_question_id = ?, updated_at = ?
         WHERE id = ?`
      ).run(nextStatus, nextLocked, nextHide, nextTheme, nextActiveId, now, meetingId);

      broadcastMeetingState(io, db, meetingId);
    });

    socket.on('submit_vote', ({ meetingId, questionId, participantId, answer }, callback) => {
      try {
        const result = saveVote(db, { meetingId, questionId, participantId, answer });
        if (!result.ok) {
          if (callback) callback(result);
          return;
        }
        broadcastMeetingState(io, db, meetingId);
        if (callback) callback({ ok: true, response: result.response });
      } catch (err) {
        if (callback) callback({ ok: false, error: err.message || 'Failed to record response' });
      }
    });
  });
}

export function saveVote(db, { meetingId, questionId, participantId, answer }) {
  const meeting = db.prepare('SELECT * FROM meetings WHERE id = ?').get(meetingId);
  if (!meeting) return { ok: false, error: 'Meeting not found' };
  if (meeting.status !== 'live') return { ok: false, error: 'Meeting is not currently live' };
  if (meeting.voting_locked) return { ok: false, error: 'Voting is currently locked by the presenter' };

  const qRow = db.prepare('SELECT * FROM questions WHERE id = ? AND meeting_id = ?').get(questionId, meetingId);
  if (!qRow) return { ok: false, error: 'Question not found' };
  const question = parseQuestionRow(qRow);
  if (question.type === 'welcome') return { ok: false, error: 'Welcome slide does not accept votes' };

  const participant = db
    .prepare('SELECT * FROM participants WHERE id = ? AND meeting_id = ?')
    .get(participantId, meetingId);
  if (!participant) return { ok: false, error: 'Participant session not found. Please re-enter your name and mobile number.' };

  const normalizedAnswer = validateAndNormalizeAnswer(question, answer);
  if (!normalizedAnswer.ok) {
    return { ok: false, error: normalizedAnswer.error };
  }

  const summary = formatAnswerSummary(question, normalizedAnswer.data);
  const now = new Date().toISOString();

  db.prepare('UPDATE participants SET last_seen_at = ? WHERE id = ?').run(now, participantId);

  const existing = db
    .prepare('SELECT id FROM responses WHERE question_id = ? AND participant_id = ?')
    .get(questionId, participantId);

  const responseId = existing?.id || crypto.randomUUID();

  if (existing) {
    db.prepare(
      `UPDATE responses
       SET answer_json = ?, answer_text = ?, updated_at = ?
       WHERE id = ?`
    ).run(JSON.stringify(normalizedAnswer.data), summary, now, existing.id);
  } else {
    db.prepare(
      `INSERT INTO responses (id, meeting_id, question_id, participant_id, answer_json, answer_text, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      responseId,
      meetingId,
      questionId,
      participantId,
      JSON.stringify(normalizedAnswer.data),
      summary,
      now,
      now
    );
  }

  return {
    ok: true,
    response: {
      id: responseId,
      questionId,
      answer: normalizedAnswer.data,
      answerText: summary,
      updatedAt: now,
    },
  };
}

function validateAndNormalizeAnswer(question, answer) {
  if (!answer || typeof answer !== 'object') {
    return { ok: false, error: 'Invalid answer payload' };
  }

  if (question.type === 'mcq') {
    const validIds = new Set(question.options.map((o) => o.id));
    const selected = (Array.isArray(answer.selectedOptionIds) ? answer.selectedOptionIds : [])
      .filter((id) => validIds.has(id));
    const unique = [...new Set(selected)];
    if (unique.length === 0) return { ok: false, error: 'Please select at least one option' };
    if (!question.settings?.allowMultiple && unique.length > 1) {
      return { ok: true, data: { selectedOptionIds: [unique[0]] } };
    }
    return { ok: true, data: { selectedOptionIds: unique } };
  }

  if (question.type === 'word_cloud') {
    const maxWords = Number(question.settings?.maxWords) || 3;
    const rawWords = Array.isArray(answer.words)
      ? answer.words
      : String(answer.text || '')
          .split(',')
          .map((s) => s.trim());
    const cleaned = rawWords
      .map((w) => String(w || '').trim().slice(0, 40))
      .filter(Boolean)
      .slice(0, maxWords);
    if (cleaned.length === 0) return { ok: false, error: 'Please enter at least one word' };
    return { ok: true, data: { words: cleaned } };
  }

  if (question.type === 'rating') {
    const scaleMax = Number(question.settings?.scaleMax) || 5;
    const val = Number(answer.value);
    if (!Number.isInteger(val) || val < 1 || val > scaleMax) {
      return { ok: false, error: `Please select a rating between 1 and ${scaleMax}` };
    }
    return { ok: true, data: { value: val } };
  }

  if (question.type === 'ranking') {
    const validIds = new Set(question.options.map((o) => o.id));
    const ranked = (Array.isArray(answer.rankedOptionIds) ? answer.rankedOptionIds : []).filter((id) =>
      validIds.has(id)
    );
    const unique = [...new Set(ranked)];
    if (unique.length === 0) return { ok: false, error: 'Please rank the options' };
    return { ok: true, data: { rankedOptionIds: unique } };
  }

  if (question.type === 'open_ended') {
    const text = String(answer.text || '').trim().slice(0, 600);
    if (!text) return { ok: false, error: 'Please enter your response' };
    return { ok: true, data: { text } };
  }

  return { ok: false, error: 'Unsupported question type' };
}

export function sanitizeStateForRole(state, role) {
  if (!state) return null;
  if (role === 'audience' && state.meeting.hideResults) {
    const strippedAggregations = {};
    for (const [qId, agg] of Object.entries(state.aggregations || {})) {
      strippedAggregations[qId] = {
        questionId: qId,
        type: agg.type,
        totalResponses: agg.totalResponses,
        hidden: true,
      };
    }
    return { ...state, aggregations: strippedAggregations };
  }
  return state;
}

export function broadcastMeetingState(io, db, meetingId) {
  const state = buildMeetingState(db, meetingId);
  if (!state) return;
  io.to(`meeting:${meetingId}`).emit('meeting_state', state);
}

const activeAdminTokens = new Set();

export function registerAdminToken(token) {
  activeAdminTokens.add(token);
}

export function isValidAdminToken(token) {
  if (!token) return false;
  return activeAdminTokens.has(token);
}

function isValidSocketAdmin(token) {
  return isValidAdminToken(token);
}

export function registerOrUpdateParticipant(db, { meetingId, name, mobile, specialty = '', city = '' }) {
  const cleanMobile = normalizeIndianMobile(mobile);
  if (!cleanMobile) {
    return { ok: false, error: 'Please enter a valid 10-digit Indian mobile number (starting with 6-9).' };
  }
  const cleanName = String(name || '').trim();
  if (cleanName.length < 2) {
    return { ok: false, error: 'Please enter your full name.' };
  }

  const now = new Date().toISOString();
  const existing = db
    .prepare('SELECT * FROM participants WHERE meeting_id = ? AND mobile = ?')
    .get(meetingId, cleanMobile);

  if (existing) {
    db.prepare(
      `UPDATE participants
       SET name = ?, specialty = ?, city = ?, last_seen_at = ?
       WHERE id = ?`
    ).run(cleanName, String(specialty || existing.specialty || '').trim(), String(city || existing.city || '').trim(), now, existing.id);

    const updated = db.prepare('SELECT * FROM participants WHERE id = ?').get(existing.id);
    return { ok: true, participant: mapParticipant(updated), isReturning: true };
  }

  const id = crypto.randomUUID();
  db.prepare(
    `INSERT INTO participants (id, meeting_id, name, mobile, specialty, city, joined_at, last_seen_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(id, meetingId, cleanName, cleanMobile, String(specialty || '').trim(), String(city || '').trim(), now, now);

  const created = db.prepare('SELECT * FROM participants WHERE id = ?').get(id);
  return { ok: true, participant: mapParticipant(created), isReturning: false };
}

function mapParticipant(row) {
  return {
    id: row.id,
    meetingId: row.meeting_id,
    name: row.name,
    mobile: row.mobile,
    specialty: row.specialty,
    city: row.city,
    joinedAt: row.joined_at,
    lastSeenAt: row.last_seen_at,
  };
}
