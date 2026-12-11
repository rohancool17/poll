# MediPoll Live — Single-Tenant Medical Conference Polling App

A Mentimeter-style real-time audience polling web app designed for medical meetings, CME sessions, and doctor symposiums across India.

## Features
- **Single-Tenant Architecture**: Simple single-organization setup with PIN-protected Admin backend (`ADMIN_PIN` in `.env`).
- **Doctor Identity Capture**: Every doctor joining a meeting enters their **Full Name** and **10-digit Indian Mobile Number** (`+91` normalized, optional Specialty/City). Rejoining restores their session without duplicating records.
- **Real-Time Sync (Socket.IO)**:
  - Presenter slide navigation automatically updates every connected doctor's phone screen.
  - Votes update presenter charts live in real time.
  - Supports **Multiple Choice**, **Word Cloud**, **Rating Scale (1–5 / 1–10)**, **Ranking**, **Open Ended / Q&A**, and **Welcome / QR Code** slides.
- **Presenter Projector Mode (`/present/:meetingId`)**:
  - Keyboard shortcuts: `←` / `→` / `Space` (prev/next slide), `H` (hide/reveal results), `L` (lock/unlock voting), `Q` (big QR overlay), `F` (fullscreen).
  - Three themes: Midnight Navy, Clinical Emerald, Clean Light.
- **Backend Data & Excel-Ready CSV Exports**:
  - View meeting-wise & global **Captured Doctors Directory**.
  - View **Doctor-to-Answer** audit records (Name, Mobile, Question, Answer, Timestamp).
  - Download `doctors_<code>.csv`, `responses_<code>.csv`, and `all_doctors_directory.csv`.
  - Clone any meeting in 1 click for the next city.

## Quick Start

1. **Install dependencies** (already done if cloned/initialized):
   ```bash
   npm install
   ```

2. **Configure `.env`**:
   ```env
   PORT=3001
   ADMIN_PIN=admin123
   APP_NAME=MediPoll Live
   DB_PATH=./data/polling.db
   ```
   *(Change `ADMIN_PIN` before deploying to production.)*

3. **Development mode** (Backend + Vite HMR):
   ```bash
   npm run dev
   ```
   - Frontend: `http://localhost:5173`
   - Backend API: `http://localhost:3001`

4. **Production mode** (Single server serving built frontend + API + WebSockets):
   ```bash
   npm run build
   npm start
   ```
   Open `http://localhost:3001`

## Demo Meeting Preloaded
On first run, a demo meeting is seeded with Join Code **`102400`**:
- Doctor Join URL: `/join/102400`
- Admin Backend: `/admin` (Default PIN: `admin123`)
