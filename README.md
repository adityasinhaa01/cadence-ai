<div align="center">

<img src="docs/assets/logo.png" alt="Cadence Logo" width="84" height="84" />

# Cadence

**Plan exams. Ship code. Land offers.**

An all-in-one, AI-powered productivity workspace and placement companion built for computer science students and freshers — available across **Web**, **Linux**, **Windows**, **macOS**, and **Android**.

<p>
  <a href="https://cadence-ai-plum.vercel.app"><img src="https://img.shields.io/badge/Live_Web_App-cadence--ai-6366F1?style=for-the-badge&logo=vercel&logoColor=white" alt="Live Web App" /></a>
  <a href="https://github.com/adityasinhaa01/cadence-ai/releases/latest"><img src="https://img.shields.io/badge/Download-Latest_Release-10B981?style=for-the-badge&logo=github&logoColor=white" alt="Latest Release" /></a>
</p>

<p>
  <img src="https://img.shields.io/badge/TypeScript-5.x-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black" alt="React 19" />
  <img src="https://img.shields.io/badge/Fastify-5-111113?style=flat-square&logo=fastify&logoColor=white" alt="Fastify 5" />
  <img src="https://img.shields.io/badge/Turso-libSQL-4FF8D2?style=flat-square&logo=turso&logoColor=black" alt="Turso libSQL" />
  <img src="https://img.shields.io/badge/Electron-35-47848F?style=flat-square&logo=electron&logoColor=white" alt="Electron 35" />
  <img src="https://img.shields.io/badge/Android-Capacitor-3DDC84?style=flat-square&logo=android&logoColor=black" alt="Android Capacitor" />
  <img src="https://img.shields.io/badge/Google_Gemini-BYOK-4285F4?style=flat-square&logo=googlegemini&logoColor=white" alt="Google Gemini" />
</p>

<br />

<img src="docs/assets/cadence-tour.gif" alt="Cadence Workspace Tour" width="92%" />

*Animated walkthrough across Calendar, To-Do List, AI Exam Planner, Coding & Habits, Internship CRM, and Job Scraper.*

</div>

---

## Overview

Cadence replaces scattered spreadsheets, calendar tabs, habit trackers, and sticky notes with a single workspace where your **academics**, **daily coding streaks**, and **internship/placement pipeline** stay synchronized in real time.

### Platform Support

| Platform | Artifacts | Capabilities |
| :--- | :--- | :--- |
| **Web** | [cadence-ai-plum.vercel.app](https://cadence-ai-plum.vercel.app) | Instant browser access, always running the latest build |
| **Linux** | `.AppImage`, `.deb` | Native desktop shell, system tray, OS notifications, update alerts |
| **Windows** | `.exe` | Native installer, desktop alarms, update alerts |
| **macOS** | `.dmg` | Native macOS application, OS notification center |
| **Android** | `.apk` | Mobile drawer, bottom dock, native local alarms, in-place updates |

---

## Product Tour & Modules

### 1. Minimal Calendar & Scheduling Engine

#### Week View (Full 24-Hour Grid)
<img src="docs/assets/calendar-week.png" alt="Cadence Calendar Week View" width="100%" />

**About this view:** Displays a complete 24-hour (`12:00 AM – 12:00 AM`) weekly timeline with color-coded calendar categories on the left, live `Today` & module insights on the right, and a natural-language quick-add command bar at the top (e.g., `"OS revision 2 hrs tomorrow evening"`). Overnight and multi-day blocks automatically span from the start time to midnight and continue seamlessly from `12:00 AM` on the following day.

---

#### Day View
<img src="docs/assets/calendar-day.png" alt="Cadence Calendar Day View" width="100%" />

**About this view:** Focuses on a single day's full 24-hour schedule with side-by-side column layout for overlapping blocks, 1-click time-slot creation, and live completion toggles.

---

#### Month View
<img src="docs/assets/calendar-month.png" alt="Cadence Calendar Month View" width="100%" />

**About this view:** Provides a bird's-eye monthly overview across all visible calendars. Multi-day study plans, exam blocks, and overnight sessions appear across every date they span, with quick-click scheduling on any day cell.

---

#### Pipeline View
<img src="docs/assets/calendar-pipeline.png" alt="Cadence Calendar Pipeline View" width="100%" />

**About this view:** Organizes scheduled events and tasks into status-based columns (`Scheduled`, `Completed`, `Missed`) so you can review progress across study sessions, coding alarms, and placement deadlines at a glance.

---

### 2. Unified To-Do List

<img src="docs/assets/todo-list.png" alt="Cadence Unified To-Do List" width="100%" />

**About this view:** Aggregates tasks from **Calendar**, **Exam Planner**, **Coding & Habits**, and **Internship CRM** into one filterable list (`Today`, `Next 7d`, `All`). Create custom tasks with a title, detailed notes, start/end dates, and start/end times, and edit or complete them inline.

---

### 3. AI Exam & Syllabus Planner

<img src="docs/assets/exam-planner.png" alt="Cadence AI Exam Planner" width="100%" />

**About this view:** Uses Google Gemini (with your own BYOK key) and a three-date planning model—**Prep Start Date**, **Syllabus End Date**, and **Final Exam Date**—to build a structured study schedule. Upload syllabus PDFs or text, previous-year questions (PYQs) to boost high-yield topic weights, YouTube playlists/notes, and your exam timetable, then register the generated blocks to your calendar in one click or auto-rebalance missed sessions.

---

### 4. Verified Coding & Habit Alarms

<img src="docs/assets/coding-habits.png" alt="Cadence Coding and Habit Alarms" width="100%" />

**About this view:** Verifies daily **LeetCode** submissions via GraphQL and **GitHub** commits directly from GitHub's live contribution graph. Includes inline **Goal & Milestone Planners** inside both LeetCode and GitHub cards, 6-month contribution heatmaps, dedicated cards and custom heatmaps for personal daily goals, and pre-10:00 PM native OS warning alarms when daily targets are incomplete.

---

### 5. Internship & Placement CRM (Full Kanban Board)

<img src="docs/assets/internship-crm.png" alt="Cadence Internship CRM Full Kanban Board" width="100%" />

**About this view:** Full 6-stage Kanban pipeline (`Saved` → `Applied` → `OA / Test` → `Interview` → `Offer` → `Rejected`) for managing internship and full-time applications. Moving cards or setting OA deadlines and interview times automatically syncs reminders onto your Calendar.

---

### 6. Fresher & Intern Job Scraper

<img src="docs/assets/job-scraper.png" alt="Cadence Job Scraper" width="100%" />

**About this view:** Scrapes fresher and intern software roles from JobSpy, public job feeds, and optional Firecrawl-powered company career pages. Extracts skills from your pasted resume, filters roles strictly against your target keywords, displays matched skills on each card, and provides 1-click **Save to CRM** and **Schedule Apply** actions.

---

### 7. Unified Settings, Profile & BYOK Configuration

<img src="docs/assets/settings-modal.png" alt="Cadence Settings and Profile Modal" width="100%" />

**About this view:** Consolidates account details (name, initials, email, API connection status, and Sign Out), live **Light / Dark** theme switching, accent color presets, personal **Gemini** & **Firecrawl** API keys, LeetCode/GitHub handles, and habit alarm timing into a single modal.

---

## Monorepo Architecture

```text
Cadence/
├── apps/
│   ├── api/                 # Node.js + Fastify 5 + Drizzle ORM (Turso / Postgres / SQLite)
│   ├── web/                 # React 19 + TypeScript + Vite + Tailwind CSS v4
│   ├── desktop/             # Electron 35 shell (system tray + native OS notifications)
│   └── mobile/              # Capacitor Android wrapper + local notifications
├── services/
│   └── jobspy-bridge/       # Python FastAPI microservice for JobSpy scraping
├── packages/
│   └── shared/              # Shared TypeScript DTOs, Zod schemas, and theme presets
├── .github/workflows/       # Automated multi-platform release pipeline (APK, AppImage, deb, exe, dmg)
└── Dockerfile               # Production container for API + JobSpy bridge
```

---

## Local Setup

1. **Clone and configure environment**
   ```bash
   git clone https://github.com/adityasinhaa01/cadence-ai.git
   cd cadence-ai
   cp .env.example .env
   ```
   Optionally configure `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` (defaults to local SQLite `./data/cadence.db` if omitted), plus `GEMINI_API_KEY` in `.env` or inside in-app **Settings**.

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

<div align="center">
  <sub>Built with TypeScript, React, Fastify, Drizzle ORM, Turso, Electron, and Capacitor.</sub>
</div>
