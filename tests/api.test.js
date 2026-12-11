import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { io as ioClient } from 'socket.io-client';
import { createApp } from '../server/index.js';

function createTempDbPath() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'medipoll-test-'));
  return path.join(dir, 'test.db');
}

test('End-to-end Admin, Doctor registration, real-time Socket.IO voting, and CSV export', async () => {
  const dbPath = createTempDbPath();
  const { server, io, db } = createApp({ dbPath });

  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Admin login
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: process.env.ADMIN_PIN || 'admin123' }),
    });
    assert.equal(loginRes.status, 200);
    const { token } = await loginRes.json();
    assert.ok(token);

    // 2. Create a meeting
    const createRes = await fetch(`${baseUrl}/api/admin/meetings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        title: 'Nephrology Update Delhi',
        city: 'New Delhi',
        speakerName: 'Dr. S. Verma',
        requireSpecialty: true,
      }),
    });
    assert.equal(createRes.status, 201);
    const createdState = await createRes.json();
    const meetingId = createdState.meeting.id;
    const meetingCode = createdState.meeting.code;
    assert.match(meetingCode, /^\d{6}$/);

    // 3. Add an MCQ question and set meeting live on that question
    const addQRes = await fetch(`${baseUrl}/api/admin/meetings/${meetingId}/questions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        type: 'mcq',
        prompt: 'Preferred target BP in CKD patients?',
        options: [
          { label: '< 120/80 mmHg', isCorrect: true },
          { label: '< 140/90 mmHg', isCorrect: false },
        ],
        settings: { allowMultiple: false, showCorrectAnswer: true },
      }),
    });
    assert.equal(addQRes.status, 201);
    const afterAdd = await addQRes.json();
    const mcq = afterAdd.questions.find((q) => q.type === 'mcq');
    assert.ok(mcq);

    const goLiveRes = await fetch(`${baseUrl}/api/admin/meetings/${meetingId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ status: 'live', activeQuestionId: mcq.id }),
    });
    assert.equal(goLiveRes.status, 200);

    // 4. Doctor joins by code and registers with Name + Mobile
    const lookupRes = await fetch(`${baseUrl}/api/public/meetings/by-code/${meetingCode}`);
    assert.equal(lookupRes.status, 200);
    const lookupData = await lookupRes.json();
    assert.equal(lookupData.meeting.id, meetingId);

    // Invalid mobile rejected
    const badRegRes = await fetch(`${baseUrl}/api/public/meetings/${meetingId}/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Dr. Ananya Rao', mobile: '12345' }),
    });
    assert.equal(badRegRes.status, 400);

    // Valid +91 mobile accepted and normalized
    const regRes = await fetch(`${baseUrl}/api/public/meetings/${meetingId}/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Dr. Ananya Rao',
        mobile: '+91 9876543210',
        specialty: 'Nephrology',
        city: 'Delhi',
      }),
    });
    assert.equal(regRes.status, 200);
    const regData = await regRes.json();
    assert.equal(regData.participant.mobile, '9876543210');

    // 5. Connect presenter socket & doctor socket and verify real-time vote update
    const presenterSocket = ioClient(baseUrl, { transports: ['websocket'] });
    const doctorSocket = ioClient(baseUrl, { transports: ['websocket'] });

    await new Promise((resolve) => {
      let ready = 0;
      const done = () => {
        ready += 1;
        if (ready === 2) resolve();
      };
      presenterSocket.on('connect', () => {
        presenterSocket.emit('join_meeting_room', { meetingId, role: 'presenter' });
        done();
      });
      doctorSocket.on('connect', () => {
        doctorSocket.emit('join_meeting_room', { meetingId, role: 'audience' });
        done();
      });
    });

    const presenterUpdatePromise = new Promise((resolve) => {
      presenterSocket.on('meeting_state', (st) => {
        const agg = st.aggregations?.[mcq.id];
        if (agg && agg.totalResponses === 1) {
          resolve(agg);
        }
      });
    });

    const voteAck = await new Promise((resolve) => {
      doctorSocket.emit(
        'submit_vote',
        {
          meetingId,
          questionId: mcq.id,
          participantId: regData.participant.id,
          answer: { selectedOptionIds: [mcq.options[0].id] },
        },
        resolve
      );
    });
    assert.equal(voteAck.ok, true);

    const liveAgg = await presenterUpdatePromise;
    assert.equal(liveAgg.totalResponses, 1);
    assert.equal(liveAgg.options[0].count, 1);
    assert.equal(liveAgg.options[0].percentage, 100);

    presenterSocket.disconnect();
    doctorSocket.disconnect();

    // 6. Verify backend results + CSV export include Doctor Name & Mobile
    const resultsRes = await fetch(`${baseUrl}/api/admin/meetings/${meetingId}/results`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(resultsRes.status, 200);
    const results = await resultsRes.json();
    assert.equal(results.participants.length, 1);
    assert.equal(results.detailedResponses.length, 1);
    assert.equal(results.detailedResponses[0].doctor_name, 'Dr. Ananya Rao');
    assert.equal(results.detailedResponses[0].doctor_mobile, '9876543210');

    const csvRes = await fetch(`${baseUrl}/api/admin/meetings/${meetingId}/export/responses.csv`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(csvRes.status, 200);
    const csvText = await csvRes.text();
    assert.match(csvText, /Dr\. Ananya Rao/);
    assert.match(csvText, /\+91 9876543210/);
    assert.match(csvText, /< 120\/80 mmHg/);
  } finally {
    io.close();
    server.close();
    db.close();
    fs.rmSync(path.dirname(dbPath), { recursive: true, force: true });
  }
});
