import crypto from 'node:crypto';
import express from 'express';
import QRCode from 'qrcode';
import {
  generateUniqueCode,
  getQuestionAggregation,
  parseMeetingRow,
  parseQuestionRow,
} from '../db.js';
import {
  broadcastMeetingState,
  buildMeetingState,
  isValidAdminToken,
  registerAdminToken,
  registerOrUpdateParticipant,
  saveVote,
} from '../socket.js';

const DEFAULT_COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6', '#06b6d4'];

export function createApiRouter(db, io) {
  const router = express.Router();
  const adminPin = process.env.ADMIN_PIN || 'admin123';

  function extractToken(req) {
    const auth = req.headers.authorization || '';
    if (auth.startsWith('Bearer ')) return auth.slice(7).trim();
    if (req.query.token) return String(req.query.token);
    return '';
  }

  function requireAdmin(req, res, next) {
    const token = extractToken(req);
    if (!isValidAdminToken(token)) {
      return res.status(401).json({ error: 'Unauthorized. Please sign in as Admin.' });
    }
    next();
  }

  // --- Auth ---
  router.post('/auth/login', (req, res) => {
    const { pin } = req.body || {};
    if (String(pin || '') !== String(adminPin)) {
      return res.status(401).json({ error: 'Invalid Admin PIN' });
    }
    const token = crypto.randomBytes(24).toString('hex');
    registerAdminToken(token);
    res.json({ ok: true, token });
  });

  router.get('/auth/check', (req, res) => {
    const token = extractToken(req);
    res.json({ authenticated: isValidAdminToken(token) });
  });

  // --- Public / Audience ---
  router.get('/public/qr', async (req, res) => {
    try {
      const url = String(req.query.url || '');
      if (!url) return res.status(400).json({ error: 'Missing url parameter' });
      const dataUrl = await QRCode.toDataURL(url, {
        width: 420,
        margin: 2,
        color: { dark: '#0f172a', light: '#ffffff' },
      });
      res.json({ dataUrl });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  router.get('/public/meetings/by-code/:code', (req, res) => {
    const code = String(req.params.code || '').replace(/\D/g, '');
    const row = db.prepare('SELECT * FROM meetings WHERE code = ?').get(code);
    if (!row) {
      return res.status(404).json({ error: 'No meeting found with that 6-digit code.' });
    }
    const state = buildMeetingState(db, row.id);
    res.json(state);
  });

  router.get('/public/meetings/:id/state', (req, res) => {
    const state = buildMeetingState(db, req.params.id);
    if (!state) return res.status(404).json({ error: 'Meeting not found' });
    res.json(state);
  });

  router.post('/public/meetings/:id/register', (req, res) => {
    const meetingRow = db.prepare('SELECT * FROM meetings WHERE id = ?').get(req.params.id);
    if (!meetingRow) return res.status(404).json({ error: 'Meeting not found' });

    const { name, mobile, specialty, city } = req.body || {};
    const result = registerOrUpdateParticipant(db, {
      meetingId: meetingRow.id,
      name,
      mobile,
      specialty,
      city,
    });
    if (!result.ok) {
      return res.status(400).json({ error: result.error });
    }

    const existingResponses = db
      .prepare('SELECT question_id, answer_json, answer_text, updated_at FROM responses WHERE participant_id = ?')
      .all(result.participant.id);

    const responseMap = {};
    for (const r of existingResponses) {
      try {
        responseMap[r.question_id] = {
          answer: JSON.parse(r.answer_json),
          answerText: r.answer_text,
          updatedAt: r.updated_at,
        };
      } catch {
        // ignore
      }
    }

    broadcastMeetingState(io, db, meetingRow.id);
    res.json({
      ok: true,
      participant: result.participant,
      isReturning: result.isReturning,
      responses: responseMap,
    });
  });

  router.post('/public/meetings/:id/vote', (req, res) => {
    const { questionId, participantId, answer } = req.body || {};
    const result = saveVote(db, {
      meetingId: req.params.id,
      questionId,
      participantId,
      answer,
    });
    if (!result.ok) {
      return res.status(400).json({ error: result.error });
    }
    broadcastMeetingState(io, db, req.params.id);
    res.json(result);
  });

  // --- Admin Overview & Meetings ---
  router.get('/admin/overview', requireAdmin, (req, res) => {
    const meetingsCount = db.prepare('SELECT COUNT(*) as cnt FROM meetings').get().cnt;
    const liveCount = db.prepare("SELECT COUNT(*) as cnt FROM meetings WHERE status = 'live'").get().cnt;
    const participantsCount = db.prepare('SELECT COUNT(*) as cnt FROM participants').get().cnt;
    const uniqueDoctorsCount = db.prepare('SELECT COUNT(DISTINCT mobile) as cnt FROM participants').get().cnt;
    const responsesCount = db.prepare('SELECT COUNT(*) as cnt FROM responses').get().cnt;
    res.json({
      meetingsCount,
      liveCount,
      participantsCount,
      uniqueDoctorsCount,
      responsesCount,
    });
  });

  router.get('/admin/meetings', requireAdmin, (req, res) => {
    const rows = db.prepare('SELECT * FROM meetings ORDER BY created_at DESC').all();
    const meetings = rows.map((row) => {
      const m = parseMeetingRow(row);
      const qCount = db.prepare('SELECT COUNT(*) as cnt FROM questions WHERE meeting_id = ?').get(m.id).cnt;
      const pCount = db.prepare('SELECT COUNT(*) as cnt FROM participants WHERE meeting_id = ?').get(m.id).cnt;
      const rCount = db.prepare('SELECT COUNT(*) as cnt FROM responses WHERE meeting_id = ?').get(m.id).cnt;
      return {
        ...m,
        questionCount: qCount,
        participantCount: pCount,
        responseCount: rCount,
      };
    });
    res.json({ meetings });
  });

  router.post('/admin/meetings', requireAdmin, (req, res) => {
    const { title, city, meetingDate, speakerName, description, requireSpecialty, theme } = req.body || {};
    if (!String(title || '').trim()) {
      return res.status(400).json({ error: 'Meeting title is required' });
    }

    const id = crypto.randomUUID();
    const code = generateUniqueCode(db);
    const now = new Date().toISOString();
    const welcomeId = crypto.randomUUID();

    db.prepare(`
      INSERT INTO meetings (
        id, code, title, city, meeting_date, speaker_name, description,
        status, active_question_id, voting_locked, hide_results, require_specialty, theme, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      code,
      String(title).trim(),
      String(city || '').trim(),
      String(meetingDate || new Date().toISOString().slice(0, 10)),
      String(speakerName || '').trim(),
      String(description || '').trim(),
      'draft',
      welcomeId,
      0,
      0,
      requireSpecialty ? 1 : 0,
      theme || 'midnight',
      now,
      now
    );

    db.prepare(`
      INSERT INTO questions (id, meeting_id, sort_order, type, prompt, subtitle, options_json, settings_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      welcomeId,
      id,
      0,
      'welcome',
      `Welcome to ${String(title).trim()}`,
      `Scan the QR code or join using code ${code}`,
      '[]',
      '{}',
      now
    );

    const state = buildMeetingState(db, id);
    res.status(201).json(state);
  });

  router.get('/admin/meetings/:id', requireAdmin, (req, res) => {
    const state = buildMeetingState(db, req.params.id);
    if (!state) return res.status(404).json({ error: 'Meeting not found' });
    res.json(state);
  });

  router.patch('/admin/meetings/:id', requireAdmin, (req, res) => {
    const row = db.prepare('SELECT * FROM meetings WHERE id = ?').get(req.params.id);
    if (!row) return res.status(404).json({ error: 'Meeting not found' });

    const body = req.body || {};
    const now = new Date().toISOString();

    const nextStatus = body.status ?? row.status;
    let nextActiveQuestionId =
      body.activeQuestionId !== undefined ? body.activeQuestionId : row.active_question_id;

    if (nextStatus === 'live' && !nextActiveQuestionId) {
      const firstQ = db
        .prepare('SELECT id FROM questions WHERE meeting_id = ? ORDER BY sort_order ASC LIMIT 1')
        .get(row.id);
      if (firstQ) nextActiveQuestionId = firstQ.id;
    }

    db.prepare(`
      UPDATE meetings
      SET title = ?, city = ?, meeting_date = ?, speaker_name = ?, description = ?,
          status = ?, active_question_id = ?, voting_locked = ?, hide_results = ?,
          require_specialty = ?, theme = ?, updated_at = ?
      WHERE id = ?
    `).run(
      body.title !== undefined ? String(body.title).trim() : row.title,
      body.city !== undefined ? String(body.city).trim() : row.city,
      body.meetingDate !== undefined ? String(body.meetingDate) : row.meeting_date,
      body.speakerName !== undefined ? String(body.speakerName).trim() : row.speaker_name,
      body.description !== undefined ? String(body.description).trim() : row.description,
      nextStatus,
      nextActiveQuestionId,
      body.votingLocked !== undefined ? (body.votingLocked ? 1 : 0) : row.voting_locked,
      body.hideResults !== undefined ? (body.hideResults ? 1 : 0) : row.hide_results,
      body.requireSpecialty !== undefined ? (body.requireSpecialty ? 1 : 0) : row.require_specialty,
      body.theme !== undefined ? String(body.theme) : row.theme,
      now,
      row.id
    );

    broadcastMeetingState(io, db, row.id);
    res.json(buildMeetingState(db, row.id));
  });

  router.post('/admin/meetings/:id/duplicate', requireAdmin, (req, res) => {
    const sourceRow = db.prepare('SELECT * FROM meetings WHERE id = ?').get(req.params.id);
    if (!sourceRow) return res.status(404).json({ error: 'Meeting not found' });

    const { city, title, meetingDate } = req.body || {};
    const newId = crypto.randomUUID();
    const newCode = generateUniqueCode(db);
    const now = new Date().toISOString();

    const sourceQuestions = db
      .prepare('SELECT * FROM questions WHERE meeting_id = ? ORDER BY sort_order ASC')
      .all(sourceRow.id);

    let newActiveQuestionId = null;
    const clonedQuestions = sourceQuestions.map((q) => {
      const qId = crypto.randomUUID();
      if (q.id === sourceRow.active_question_id) newActiveQuestionId = qId;
      return { ...q, newId: qId };
    });
    if (!newActiveQuestionId && clonedQuestions.length > 0) {
      newActiveQuestionId = clonedQuestions[0].newId;
    }

    db.prepare(`
      INSERT INTO meetings (
        id, code, title, city, meeting_date, speaker_name, description,
        status, active_question_id, voting_locked, hide_results, require_specialty, theme, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      newId,
      newCode,
      String(title || `${sourceRow.title} (Copy)`).trim(),
      String(city ?? sourceRow.city).trim(),
      String(meetingDate || new Date().toISOString().slice(0, 10)),
      sourceRow.speaker_name,
      sourceRow.description,
      'draft',
      newActiveQuestionId,
      0,
      0,
      sourceRow.require_specialty,
      sourceRow.theme,
      now,
      now
    );

    const insertQ = db.prepare(`
      INSERT INTO questions (id, meeting_id, sort_order, type, prompt, subtitle, options_json, settings_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const q of clonedQuestions) {
      const updatedSubtitle = q.type === 'welcome' ? q.subtitle.replace(sourceRow.code, newCode) : q.subtitle;
      insertQ.run(
        q.newId,
        newId,
        q.sort_order,
        q.type,
        q.prompt,
        updatedSubtitle,
        q.options_json,
        q.settings_json,
        now
      );
    }

    res.status(201).json(buildMeetingState(db, newId));
  });

  router.delete('/admin/meetings/:id', requireAdmin, (req, res) => {
    const info = db.prepare('DELETE FROM meetings WHERE id = ?').run(req.params.id);
    if (info.changes === 0) return res.status(404).json({ error: 'Meeting not found' });
    res.json({ ok: true });
  });

  // --- Questions / Slides ---
  router.post('/admin/meetings/:id/questions', requireAdmin, (req, res) => {
    const meetingRow = db.prepare('SELECT * FROM meetings WHERE id = ?').get(req.params.id);
    if (!meetingRow) return res.status(404).json({ error: 'Meeting not found' });

    const { type, prompt, subtitle, options, settings } = req.body || {};
    if (!type || !String(prompt || '').trim()) {
      return res.status(400).json({ error: 'Question type and prompt are required' });
    }

    const maxRow = db
      .prepare('SELECT COALESCE(MAX(sort_order), -1) as max_order FROM questions WHERE meeting_id = ?')
      .get(meetingRow.id);
    const sortOrder = Number(maxRow.max_order) + 1;

    const normalizedOptions = (Array.isArray(options) ? options : []).map((opt, idx) => ({
      id: opt.id || crypto.randomUUID(),
      label: String(opt.label || `Option ${idx + 1}`).trim(),
      color: opt.color || DEFAULT_COLORS[idx % DEFAULT_COLORS.length],
      isCorrect: Boolean(opt.isCorrect),
    }));

    const qId = crypto.randomUUID();
    const now = new Date().toISOString();

    db.prepare(`
      INSERT INTO questions (id, meeting_id, sort_order, type, prompt, subtitle, options_json, settings_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      qId,
      meetingRow.id,
      sortOrder,
      type,
      String(prompt).trim(),
      String(subtitle || '').trim(),
      JSON.stringify(normalizedOptions),
      JSON.stringify(settings || {}),
      now
    );

    if (!meetingRow.active_question_id) {
      db.prepare('UPDATE meetings SET active_question_id = ?, updated_at = ? WHERE id = ?').run(
        qId,
        now,
        meetingRow.id
      );
    }

    broadcastMeetingState(io, db, meetingRow.id);
    res.status(201).json(buildMeetingState(db, meetingRow.id));
  });

  router.patch('/admin/meetings/:id/questions/reorder', requireAdmin, (req, res) => {
    const { orderedIds } = req.body || {};
    if (!Array.isArray(orderedIds)) {
      return res.status(400).json({ error: 'orderedIds array is required' });
    }
    const updateStmt = db.prepare('UPDATE questions SET sort_order = ? WHERE id = ? AND meeting_id = ?');
    orderedIds.forEach((qId, idx) => {
      updateStmt.run(idx, qId, req.params.id);
    });
    broadcastMeetingState(io, db, req.params.id);
    res.json(buildMeetingState(db, req.params.id));
  });

  router.patch('/admin/questions/:questionId', requireAdmin, (req, res) => {
    const row = db.prepare('SELECT * FROM questions WHERE id = ?').get(req.params.questionId);
    if (!row) return res.status(404).json({ error: 'Question not found' });

    const body = req.body || {};
    const existing = parseQuestionRow(row);

    const nextOptions =
      body.options !== undefined
        ? (Array.isArray(body.options) ? body.options : []).map((opt, idx) => ({
            id: opt.id || crypto.randomUUID(),
            label: String(opt.label || `Option ${idx + 1}`).trim(),
            color: opt.color || DEFAULT_COLORS[idx % DEFAULT_COLORS.length],
            isCorrect: Boolean(opt.isCorrect),
          }))
        : existing.options;

    const nextSettings = body.settings !== undefined ? body.settings : existing.settings;

    db.prepare(`
      UPDATE questions
      SET type = ?, prompt = ?, subtitle = ?, options_json = ?, settings_json = ?
      WHERE id = ?
    `).run(
      body.type ?? existing.type,
      body.prompt !== undefined ? String(body.prompt).trim() : existing.prompt,
      body.subtitle !== undefined ? String(body.subtitle).trim() : existing.subtitle,
      JSON.stringify(nextOptions),
      JSON.stringify(nextSettings),
      existing.id
    );

    broadcastMeetingState(io, db, existing.meetingId);
    res.json(buildMeetingState(db, existing.meetingId));
  });

  router.delete('/admin/questions/:questionId', requireAdmin, (req, res) => {
    const row = db.prepare('SELECT * FROM questions WHERE id = ?').get(req.params.questionId);
    if (!row) return res.status(404).json({ error: 'Question not found' });

    db.prepare('DELETE FROM questions WHERE id = ?').run(row.id);
    const meetingRow = db.prepare('SELECT * FROM meetings WHERE id = ?').get(row.meeting_id);
    if (meetingRow && meetingRow.active_question_id === row.id) {
      const nextQ = db
        .prepare('SELECT id FROM questions WHERE meeting_id = ? ORDER BY sort_order ASC LIMIT 1')
        .get(row.meeting_id);
      db.prepare('UPDATE meetings SET active_question_id = ? WHERE id = ?').run(
        nextQ?.id || null,
        row.meeting_id
      );
    }

    broadcastMeetingState(io, db, row.meeting_id);
    res.json(buildMeetingState(db, row.meeting_id));
  });

  router.post('/admin/questions/:questionId/reset', requireAdmin, (req, res) => {
    const row = db.prepare('SELECT * FROM questions WHERE id = ?').get(req.params.questionId);
    if (!row) return res.status(404).json({ error: 'Question not found' });

    db.prepare('DELETE FROM responses WHERE question_id = ?').run(row.id);
    broadcastMeetingState(io, db, row.meeting_id);
    res.json(buildMeetingState(db, row.meeting_id));
  });

  // --- Backend Results, Doctors Directory & CSV Export ---
  router.get('/admin/meetings/:id/results', requireAdmin, (req, res) => {
    const state = buildMeetingState(db, req.params.id);
    if (!state) return res.status(404).json({ error: 'Meeting not found' });

    const participants = db
      .prepare(
        `SELECT p.*,
                (SELECT COUNT(*) FROM responses r WHERE r.participant_id = p.id) as answered_count
         FROM participants p
         WHERE p.meeting_id = ?
         ORDER BY p.joined_at DESC`
      )
      .all(req.params.id)
      .map((p) => ({
        id: p.id,
        name: p.name,
        mobile: p.mobile,
        specialty: p.specialty,
        city: p.city,
        joinedAt: p.joined_at,
        lastSeenAt: p.last_seen_at,
        answeredCount: p.answered_count,
      }));

    const detailedResponses = db
      .prepare(
        `SELECT r.id, r.question_id, r.answer_text, r.created_at, r.updated_at,
                q.prompt as question_prompt, q.type as question_type, q.sort_order,
                p.id as participant_id, p.name as doctor_name, p.mobile as doctor_mobile, p.specialty as doctor_specialty
         FROM responses r
         JOIN questions q ON q.id = r.question_id
         JOIN participants p ON p.id = r.participant_id
         WHERE r.meeting_id = ?
         ORDER BY r.updated_at DESC`
      )
      .all(req.params.id);

    res.json({
      ...state,
      participants,
      detailedResponses,
    });
  });

  router.get('/admin/doctors', requireAdmin, (req, res) => {
    const doctors = db
      .prepare(
        `SELECT p.id, p.name, p.mobile, p.specialty, p.city as doctor_city, p.joined_at,
                m.id as meeting_id, m.title as meeting_title, m.city as meeting_city, m.meeting_date, m.code as meeting_code,
                (SELECT COUNT(*) FROM responses r WHERE r.participant_id = p.id) as answered_count
         FROM participants p
         JOIN meetings m ON m.id = p.meeting_id
         ORDER BY p.joined_at DESC`
      )
      .all();
    res.json({ doctors });
  });

  router.get('/admin/meetings/:id/export/participants.csv', requireAdmin, (req, res) => {
    const meeting = db.prepare('SELECT * FROM meetings WHERE id = ?').get(req.params.id);
    if (!meeting) return res.status(404).json({ error: 'Meeting not found' });

    const rows = db
      .prepare(
        `SELECT p.name, p.mobile, p.specialty, p.city, p.joined_at, p.last_seen_at,
                (SELECT COUNT(*) FROM responses r WHERE r.participant_id = p.id) as answered_count
         FROM participants p
         WHERE p.meeting_id = ?
         ORDER BY p.joined_at ASC`
      )
      .all(req.params.id);

    const csv = toCsv(
      ['Meeting Title', 'Meeting City', 'Meeting Date', 'Doctor Name', 'Mobile Number', 'Specialty', 'City', 'Questions Answered', 'Joined At'],
      rows.map((r) => [
        meeting.title,
        meeting.city,
        meeting.meeting_date,
        r.name,
        `+91 ${r.mobile}`,
        r.specialty,
        r.city,
        r.answered_count,
        r.joined_at,
      ])
    );

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="doctors_${meeting.code}.csv"`);
    res.send('\uFEFF' + csv);
  });

  router.get('/admin/meetings/:id/export/responses.csv', requireAdmin, (req, res) => {
    const meeting = db.prepare('SELECT * FROM meetings WHERE id = ?').get(req.params.id);
    if (!meeting) return res.status(404).json({ error: 'Meeting not found' });

    const rows = db
      .prepare(
        `SELECT q.sort_order, q.type, q.prompt,
                p.name as doctor_name, p.mobile as doctor_mobile, p.specialty as doctor_specialty, p.city as doctor_city,
                r.answer_text, r.updated_at
         FROM responses r
         JOIN questions q ON q.id = r.question_id
         JOIN participants p ON p.id = r.participant_id
         WHERE r.meeting_id = ?
         ORDER BY q.sort_order ASC, r.updated_at ASC`
      )
      .all(req.params.id);

    const csv = toCsv(
      ['Meeting Title', 'Meeting Code', 'Meeting City', 'Meeting Date', 'Slide #', 'Question Type', 'Question', 'Doctor Name', 'Mobile Number', 'Specialty', 'Doctor City', 'Answer', 'Recorded At'],
      rows.map((r) => [
        meeting.title,
        meeting.code,
        meeting.city,
        meeting.meeting_date,
        r.sort_order + 1,
        r.type,
        r.prompt,
        r.doctor_name,
        `+91 ${r.doctor_mobile}`,
        r.doctor_specialty,
        r.doctor_city,
        r.answer_text,
        r.updated_at,
      ])
    );

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="responses_${meeting.code}.csv"`);
    res.send('\uFEFF' + csv);
  });

  router.get('/admin/export/all-doctors.csv', requireAdmin, (req, res) => {
    const rows = db
      .prepare(
        `SELECT p.name, p.mobile, p.specialty, p.city as doctor_city, p.joined_at,
                m.title as meeting_title, m.code as meeting_code, m.city as meeting_city, m.meeting_date,
                (SELECT COUNT(*) FROM responses r WHERE r.participant_id = p.id) as answered_count
         FROM participants p
         JOIN meetings m ON m.id = p.meeting_id
         ORDER BY p.joined_at DESC`
      )
      .all();

    const csv = toCsv(
      ['Doctor Name', 'Mobile Number', 'Specialty', 'Doctor City', 'Meeting Title', 'Meeting Code', 'Meeting City', 'Meeting Date', 'Questions Answered', 'Joined At'],
      rows.map((r) => [
        r.name,
        `+91 ${r.mobile}`,
        r.specialty,
        r.doctor_city,
        r.meeting_title,
        r.meeting_code,
        r.meeting_city,
        r.meeting_date,
        r.answered_count,
        r.joined_at,
      ])
    );

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="all_doctors_directory.csv"');
    res.send('\uFEFF' + csv);
  });

  return router;
}

function toCsv(headers, rows) {
  const escapeCell = (val) => {
    const str = String(val ?? '');
    if (/[",\r\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const lines = [headers.map(escapeCell).join(',')];
  for (const row of rows) {
    lines.push(row.map(escapeCell).join(','));
  }
  return lines.join('\r\n');
}
