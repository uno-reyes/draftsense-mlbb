# DraftSense MLBB

An interactive, dark-mode esports **Mobile Legends: Bang Bang (MLBB)** Meta Draft Simulator, Deterministic Predictive Win-Rate Calculator, and Tactical Coach.

## Features

- **Esports Broadcast HUD:** High-contrast dark aesthetic (`#0A0E17` / `#121826`) with Electric Cyan (`#00E5FF`) Allied Team, Crimson (`#FF2A5F`) Enemy Team, Gold (`#F5B700`) Meta/SS badges, and Emerald (`#10B981`) win-rate deltas. Zero broken images via crisp geometric hero crests, SVG lane icons, and automatic image error fallback.
- **Interactive Ban & Pick Arena:** Supports **6-Ban** and **10-Ban** standard Ranked/MPL draft sequences, free slot editing, 5 lane-assignable slots (`EXP`, `Jungle`, `Mid`, `Gold`, `Roam`) with automatic lane swapping, and a one-click **Quick Test / Auto-Fill Meta** button cycling 4 realistic Mythical Glory & Pro scenarios.
- **Rank Bracket Toggle:** Dynamically switches hero Win Rate, Pick Rate, Ban Rate, Tier (`SS`, `S`, `A`, `B`, `Trap`), and Trap Pick alerts (`<46% WR`) across **Mythical Glory+**, **Legend / Mythic**, and **Pro / Tournament Meta**.
- **Deterministic Predictive Win-Rate Engine (`src/utils/draftCalculator.ts`):**
  - **40% Base Meta Strength** (bracket win rate, tier score, draft presence, lane fit)
  - **30% Counter-Matchup Matrix** (explicit direct counters + systemic anti-dash, cleanse, anti-heal, anti-projectile, tank-shred, and backline-dive rules)
  - **30% Team Composition & Synergy** across 5 pillars scored 0–100 (*Frontline/Sustain*, *Hard CC*, *Burst vs Sustained DPS*, *Physical/Magic Damage Split*, *Early Tempo vs Late Scaling*)
- **Smart Pick & Counter Suggestions:** Highlights the **Top 5 Recommended Picks** whenever an empty lane slot is selected, alongside live composition warnings (*Missing Frontline Tank*, *No Reliable Hard CC*, *4+ Single-Damage-Type*, *Trap Pick Alerts*).
- **"Why They Are Winning" Tactical Coach (`src/utils/tacticalEngine.ts` & `src/utils/geminiCoach.ts`):**
  - Automatic Lineup Archetype Detection for both teams
  - Power Spike Timeline (**Early 0–6m**, **Mid 6–12m**, **Late 12+m**)
  - 3 Actionable Winning Tactics (Win Condition, Key Threat & Target Priority + Counter Items, Execution/Counterplay)
  - Optional **Deep AI Coach Breakdown** via `@google/genai` (configure via `.env` or in-app AI Coach settings modal) with a rich built-in rule-based tactical fallback.
- **Complete 133-Hero MLBB Roster (`public/data/meta_heroes.json`):** Includes every official Mobile Legends: Bang Bang hero through Season 41 (#1 Miya → #133 Hirara, including Lukas, Kalea, Zetian, Obsidia, Sora, Marcel, and Hirara), with automated daily updates via `scripts/update_meta.py` + `.github/workflows/update_meta.yml`.
- **Solo-Q Live Ranked Assistant (`Solo-Q Assistant` mode):** Pick your side (`Blue First Pick` or `Red Last Pick`), exact pick slot (`S1` 1st through `S5` 5th), and role (`EXP`, `Jungle`, `Mid`, `Gold`, `Roam`, or `Flex`), enter teammate & enemy picks/bans as they occur, and get **pick-order-aware** recommendations (Blind-Pick Safety + Flex value on early picks, Hard Counters + Comp Fixers on late/last picks, plus role-tailored ban suggestions and a one-click **Simulate Lobby Up To My Turn** button).

## Quick Start

```bash
npm install
npm run dev
```

Build for production:

```bash
npm run build
```

## Optional Gemini AI Coach Setup

Copy `.env.example` to `.env` and set your Gemini API key (or configure it directly in the app's **AI Coach** settings button):

```env
VITE_GEMINI_API_KEY=your_api_key_here
VITE_GEMINI_MODEL=gemini-2.5-flash
```

## Automated Meta Updater

```bash
# Fetch latest official Moonton GMS Mythical Glory+ & 4-region MPL telemetry
npm run sync:meta
```

## Creators & Contributors

- **Reyes, Uno C.** ([@uno-reyes](https://github.com/uno-reyes)) — Creator & Lead Architect
- **Aron James Lusares** ([@Sky-1Disciple1](https://github.com/Sky-1Disciple1)) — Contributor
- **Antigravity AI (Google DeepMind)** — Co-Engineering Partner
