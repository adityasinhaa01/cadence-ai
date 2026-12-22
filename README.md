<div align="center">

<img src="docs/assets/logo.png" alt="Cadence Logo" width="84" height="84" />

# Cadence

### **Plan exams. Ship code. Land offers.**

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

</div>

---

## ✨ Why Cadence?

Replace scattered spreadsheets, calendar tabs, habit trackers, and sticky notes with one calm, unified workspace where your **academics**, **daily coding streaks**, and **job/internship pipeline** stay automatically synced.

| Platform | Distribution | Key Capabilities |
| :--- | :--- | :--- |
| 🌐 **Web** | [cadence-ai-plum.vercel.app](https://cadence-ai-plum.vercel.app) | Instant access, always up to date |
| 🐧 **Linux** | `.AppImage` · `.deb` | Native desktop window, system tray, OS notifications |
| 🪟 **Windows** | `.exe` | Native installer, desktop alarms, auto-update alerts |
| 🍎 **macOS** | `.dmg` | Native desktop build, OS notification center |
| 🤖 **Android** | `.apk` | Mobile-first drawer, bottom dock, native local alarms |

---

## 📸 Product Showcase

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/assets/calendar-week.png" alt="24-Hour Week Calendar" />
      <br />
      <sub><b>Full 24-Hour Calendar & Multi-Day Events</b> — Day, Week, Month & Pipeline views</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/assets/coding-habits.png" alt="Coding & Habit Tracker" />
      <br />
      <sub><b>Verified Coding & Habit Alarms</b> — Live LeetCode & GitHub heatmaps + custom goals</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/assets/calendar-month.png" alt="Month View" />
      <br />
      <sub><b>Month Overview</b> — Spans multi-day study & exam blocks cleanly across dates</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/assets/calendar-day.png" alt="Day Focus View" />
      <br />
      <sub><b>Day Focus View</b> — Natural-language quick-add & Today Insights sidebar</sub>
    </td>
  </tr>
</table>

---

## 🚀 Core Modules

### 📅 1. Minimal Calendar & Task Engine
- **4 Views:** Switch seamlessly between **Day**, **Week**, **Month**, and **Pipeline** views with a live red `Now` time indicator and dynamic side-by-side layout for overlapping blocks.
- **Full 24-Hour & Overnight Support:** Displays the complete `00:00 – 24:00` cycle and splits overnight/multi-day events cleanly across every spanned day.
- **AI Natural-Language Quick-Add:** Type `"OS revision 2 hrs tomorrow evening"` in the command bar to schedule blocks instantly via Gemini.

### ✅ 2. Unified To-Do List
- Aggregates tasks from **Calendar**, **AI Exam Planner**, **LeetCode/GitHub Habits**, and **Internship CRM** into one place.
- Supports **start/end dates**, **start/end times**, **detailed task notes**, inline editing, and date-scope filters (`Today` / `Next 7d` / `All`).

### 🎓 3. AI Exam & Syllabus Planner
- **Three-Date Planning:** Separate **Prep Start Date**, **Syllabus End Date** (finishes all lectures/topics), and **Final Exam Date** (dedicates the remaining days to spaced-repetition & PYQ revision).
- **Multi-Source Inputs:** Upload **Syllabus PDFs/text**, **PYQs** (boosts high-yield topic weights), **YouTube playlists / notes**, and **Exam Timetables** (maximizes revision on gap days).
- **1-Click Calendar Sync & Auto-Rebalance:** Register generated `Watch:` and revision blocks straight to your calendar and rebalance missed sessions automatically.

### 🔥 4. Verified Coding & Habit Alarms
- **Live LeetCode & GitHub Verification:** Queries LeetCode GraphQL and GitHub's live contribution graph directly for accurate daily counts, streaks, and 6-month heatmaps.
- **Inline Goal & Milestone Planners:** Configure **Daily Targets** or **Milestone Plans** (`Total ÷ Days`) directly inside both LeetCode and GitHub cards.
- **Custom Daily Goals with Heatmaps:** Every custom habit gets its own dedicated card, streak counter, alarm toggle, and 6-month activity heatmap.
- **Pre-10 PM Native Alarms:** Fires OS notifications on Desktop, Android, and Web before your configured warning time if daily targets are still pending.

### 💼 5. Internship CRM & Fresher Job Scraper
- **Kanban Pipeline:** Track applications across `Saved → Applied → OA / Test → Interview → Offer / Rejected` with automatic calendar sync for OA deadlines and interviews.
- **Resume-Matched Job Scraper:** Aggregates fresher/intern roles via `JobSpy` + public feeds + optional Firecrawl career pages, extracts skills from your resume, and offers 1-click **Save to CRM** and **Schedule Apply**.

### 🛡️ 6. Multi-User Auth, BYOK & Admin Console
- **Isolated Workspaces:** Per-user authentication, private BYOK keys (`Gemini` & `Firecrawl`), and unified **Settings & Profile** modal (Light/Dark theme, accent colors, profile, and sign out).
- **Admin Console:** User activity inspector, role management, and manual **Push App Update** broadcasts to notify Desktop & Android users when new releases drop.

---

## 🏗️ Monorepo Architecture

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

## 🛠️ Local Setup

1. **Clone & configure environment**
   ```bash
   git clone https://github.com/adityasinhaa01/cadence-ai.git
   cd cadence-ai
   cp .env.example .env
   ```
   Optionally configure `TURSO_DATABASE_URL` & `TURSO_AUTH_TOKEN` (defaults to local SQLite `./data/cadence.db` if omitted), plus `GEMINI_API_KEY` in `.env` or inside in-app **Settings**.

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
  <sub>Built with TypeScript, React, Fastify, Drizzle ORM, Turso, Electron & Capacitor.</sub>
</div>
