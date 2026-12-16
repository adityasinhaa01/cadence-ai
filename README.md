<div align="center">

# Cadence

**An AI-powered, minimal productivity calendar and placement companion built for IT students and freshers.**

[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev/)
[![Fastify](https://img.shields.io/badge/Fastify-5-000000?style=flat-square&logo=fastify&logoColor=white)](https://fastify.dev/)
[![SQLite](https://img.shields.io/badge/SQLite-Drizzle_ORM-003B57?style=flat-square&logo=sqlite&logoColor=white)](https://orm.drizzle.team/)
[![Electron](https://img.shields.io/badge/Electron-35-47848F?style=flat-square&logo=electron&logoColor=white)](https://www.electronjs.org/)
[![Gemini](https://img.shields.io/badge/Google_Gemini-3.5_Flash--Lite-4285F4?style=flat-square&logo=googlegemini&logoColor=white)](https://ai.google.dev/)

</div>

---

Cadence combines a Notion / Google Calendar-inspired interface with **Gemini-powered exam & lecture planning**, **verified coding habit alarms** (LeetCode & GitHub), a **unified To-Do list**, an **internship/placement CRM**, and a **fresher-focused job scraper** — running local-first on **Node.js + SQLite** with an Electron desktop shell.

---

## Core Modules

### 1. Minimal Calendar & Task Engine
- **Views:** Day, Week, Month, and Pipeline views with a live red `Now` time indicator and dynamic side-by-side column expansion for overlapping events.
- **Sidebars:** Collapsible left sidebar (Modules + color-coded *My Calendars* toggles) and collapsible right sidebar (*Today & Module Insights*).
- **Themes & Quick-Add:** Light & Dark themes with customizable accent presets, 1-click calendar Reset, and Gemini-powered natural-language quick-add (e.g., `"OS revision 2 hrs tomorrow evening"`).

### 2. Unified To-Do List
- Aggregates tasks across **Calendar**, **AI Exam Planner**, **LeetCode/GitHub Habits**, and **Internship CRM** into one configurable view.
- Add custom tasks with **date, time, duration, and calendar category**, and filter by date scope (`Today` / `Next 7d` / `All`) or module source.

### 3. AI Exam & Syllabus Planner
- **Three-Date Planning:** Separate **Start Date**, **Syllabus End Date** (completes all lectures/topics), and **Final Exam Date** (dedicates the remaining window to spaced-repetition & PYQ revision).
- **Multi-Source Inputs:** Accepts **Syllabus** (text or multi-PDF), **Previous Year Questions / PYQs** (text or multi-PDF to boost high-yield topic weights), **Study Source** (YouTube playlists/video lists with durations, notes, or PDFs), and **Exam Timetable** (schedules intensive revision on free gap days between other exams).
- **Draft & Register Workflow:** Preview generated `Watch:` and revision blocks with strict `dailyHours` budget enforcement, then register to your calendar in 1 click or auto-rebalance missed sessions.

### 4. Verified Coding & Habit Alarms
- **LeetCode Verifier & Goal Planner:** Verifies daily accepted submissions via LeetCode GraphQL; supports both **Milestone Mode** (`Total Questions ÷ Days`) and **Direct Daily Target** mode.
- **GitHub Verifier:** Tracks daily public commits and PRs.
- **Pre-10:00 PM Native Alarms:** Background `node-cron` checks trigger native OS desktop notifications (via Electron or browser Notification API) before your configured warning time if daily goals are incomplete.

### 5. Internship & Placement CRM
- Track applications across `Saved → Applied → OA / Test → Interview → Offer / Rejected` in a Kanban pipeline.
- Automatically syncs OA deadlines and interview rounds onto your calendar.

### 6. Fresher & Intern Job Scraper
- Aggregates open software roles from public feeds (Remotive & Arbeitnow via `cheerio`), filters out senior roles with Gemini (or local keyword scoring), and offers 1-click **Save to CRM** and **Schedule Apply**.

---

## Monorepo Architecture

```text
Cadence/
├── apps/
│   ├── api/        # Node.js + Fastify + SQLite (better-sqlite3) + Drizzle ORM + node-cron
│   ├── web/        # React 19 + TypeScript + Vite + Tailwind CSS v4
│   └── desktop/    # Electron shell (system tray + native OS notifications)
├── packages/
│   └── shared/     # Shared TypeScript DTOs, Zod schemas, and theme presets
├── .env.example
└── pnpm-workspace.yaml
```

---

## Local Setup

1. **Clone & configure environment**
   ```bash
   git clone https://github.com/adityasinhaa01/cadence-ai.git
   cd cadence-ai
   cp .env.example .env
   ```
   Add your `GEMINI_API_KEY` (and optional `LEETCODE_USERNAME` / `GITHUB_USERNAME`) in `.env` or inside the in-app **Settings** modal.

2. **Install dependencies**
   ```bash
   pnpm install
   ```

3. **Run in development**
   ```bash
   pnpm dev
   ```
   - **Web UI:** `http://localhost:5173`
   - **Fastify API:** `http://127.0.0.1:3001`

4. **Launch Electron desktop shell (optional)**
   ```bash
   pnpm dev:desktop
   ```

---

## Roadmap

- [x] **Milestone 1:** Monorepo setup, SQLite + Drizzle schema, Node/Fastify API, Electron + React minimal Calendar UI (Light/Dark)
- [x] **Milestone 2:** Gemini AI Exam & Syllabus Planner + natural-language quick-add + auto-rebalancer
- [x] **Milestone 3:** LeetCode & GitHub habit verifiers + goal planner + pre-10 PM native desktop alarms
- [x] **Milestone 4:** Internship/Placement CRM + automated fresher Job Scraper + unified To-Do List
