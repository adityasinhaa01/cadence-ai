# Cadence

An AI-powered, minimal productivity calendar and placement companion built for IT students and freshers.

Cadence combines a Notion/Google Calendar-inspired interface with Gemini-powered exam planning, verified coding habit alarms (LeetCode & GitHub), an internship/placement CRM, and a fresher-focused web job scraper — running local-first on **Node.js + SQLite** with a clean path to cloud sync.

---

## Core Modules

1. **Minimal Calendar & Task Engine**
   - Day, Week, Month, and Pipeline views with a collapsible Today & Insights panel
   - Light & Dark themes with minimal accent customization
   - Natural-language quick add (e.g., `"OS revision 2 hrs tomorrow evening"`)

2. **AI Exam & Syllabus Planner**
   - Input exam dates, preparation window, daily study budget, and syllabus (text or PDF)
   - Generates weighted study blocks and spaced-repetition revision slots via Gemini
   - Automatically rebalances remaining sessions when days are missed

3. **Verified Coding & Habit Alarms**
   - **LeetCode Tracker:** Verifies daily accepted submissions and triggers a pre-10:00 PM warning if incomplete
   - **GitHub Tracker:** Tracks daily commits, PRs, and coding streaks
   - Custom daily/weekly productivity goals

4. **Internship & Placement CRM**
   - Track applications across `Saved → Applied → OA / Test → Interview → Offer / Rejected`
   - Automatically syncs OA deadlines and interview rounds onto your calendar

5. **Job & Internship Scraper**
   - Aggregates open fresher, intern, and new-grad IT roles from public job boards and feeds
   - Uses Gemini to filter out senior roles and surface relevant matches with 1-click save/schedule

---

## Tech Stack

- **Frontend:** React, TypeScript, Vite, Tailwind CSS
- **Desktop:** Electron (native OS notifications, system tray, background cron)
- **Backend:** Node.js, TypeScript, Fastify
- **Database:** SQLite + Drizzle ORM (designed for future PostgreSQL migration)
- **AI:** Google Gemini API (`@google/genai`, Gemini 3.5 Flash-Lite)
- **Automation & Scraping:** `node-cron`, `cheerio`, `playwright`

---

## Roadmap

- [ ] **Milestone 1:** Monorepo setup, SQLite + Drizzle schema, Node/Fastify API, Electron + React minimal Calendar UI (Light/Dark)
- [ ] **Milestone 2:** Gemini AI Exam & Syllabus Planner + natural-language quick-add + auto-rebalancer
- [ ] **Milestone 3:** LeetCode & GitHub habit verifiers + pre-10 PM native desktop alarms
- [ ] **Milestone 4:** Internship/Placement CRM + automated fresher Job Scraper

---

## Local Setup (Coming in Milestone 1)

1. Copy `.env.example` to `.env` and add your Gemini API key:
   ```bash
   cp .env.example .env
   ```
2. Install dependencies and start the local app (instructions will be updated as Milestone 1 is scaffolded).
