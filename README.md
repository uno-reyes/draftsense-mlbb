# DraftSense MLBB

**Live App:** [draftsense-mlbb.vercel.app](https://draftsense-mlbb.vercel.app)

An esports-grade, dark-mode **Mobile Legends: Bang Bang (MLBB · Patch 2.2.23)** Meta Draft Simulator, Deterministic Predictive Win-Rate Engine, Solo-Q Live Ranked Copilot, Reactive Build/Emblem Optimizer, and AI Tactical Coach — backed by live **Moonton GMS Glory+** data and **698-game MPL ID/PH/MY/KH Pro Tournament telemetry**.

---

## Key Features

### 1. 5v5 Draft Arena & On-Site Tournament Speed Draft
- **Exact Patch 2.2.23 Lobby Sequences:** Supports **Tournament Lobby** (2-Phase 10-Ban with Red-first Phase-2 bans/picks) and **Custom Lobby** (6-Ban / 10-Ban upfront bans + 1-2-2-2-2-1 Snake Picks).
- **On-Site Stage Shot Clock & Hotkeys:** Auto-resetting **30s Ban / 45s Pick** (`30B/45P`, `30s`, `45s`, `60s`) turn clock, **Quick Draft Omnibox** synced to the exact turn order, **`1–5` hotkeys** to instant-lock Top-5 picks/bans, and **`Ctrl+Z` Undo**.
- **Optional BO3 / BO5 Series Tracker & Optional Global Ban (Fearless Draft):** Switch between `Single`, `BO3`, and `BO5`, optionally toggle **Global Ban (Fearless)** to automatically lock out heroes played in earlier games of the series, log game winners to track live prediction accuracy, and **Copy Discord Draft Cards** in 1 click.

### 2. Enemy Ban-Tell Foresight & Phase-Partnered AI Drafter
- **Enemy Ban-Tell Inference (`src/utils/predictionEngine.ts`):** Decodes what the enemy’s bans telegraph they plan to pick or protect (e.g., banning *Diggie* → AoE Setters *Atlas/Tigreal/Minotaur/Kalea*; banning *Khufra/Phoveus* → Dash Carries *Fanny/Ling/Joy/Harith*; banning *Baxia/Luo Yi* → UBE Sustain *Angela/Floryn/Estes/Masha/Fredrinn*), surfacing **`Deny Ban-Tell`** bans and **1-click Steal** targets.
- **Auto-Refreshing AI Live Draft Partner (`src/utils/geminiCoach.ts`):** Switches context automatically for **Your Ban**, **Your Pick**, **Enemy Ban/Pick Watch**, and **5v5 Matchup Review**, backed by 1-step mathematical Win-Delta lookahead, 698-game MPL priority, and all 5 combat scenarios.
- **Auto-Switch to Best Lane:** Automatically snaps your active pick slot to the highest-value lane (respecting manual lane overrides).

### 3. Deterministic Win-Rate, Counter & Combat Engine
- **4-Pillar Calibrated Win Probability (`src/utils/draftCalculator.ts`):**
  - **34% Meta Strength** (Empirical Bayes shrunk WR + 698-game MPL contest authority + lane compatibility %)
  - **28% Counter & Kit Matrix** (Live Moonton GMS empirical WR deltas + exact antisymmetric pairwise kit rules across all 8,778 matchups)
  - **24% Team Composition Pillars** (Frontline/Sustain, Hard CC, Burst/DPS Balance, Physical/Magic Split, Tempo, Objective, Wave Clear, Mobility + 5-Comp Matrix *Poke / Engage / Split / Catch / Protect*)
  - **14% Range, Speed & Skill Combos (`src/utils/combatMechanics.ts`):** Detects Patch 2.2.23 combos including **AoE Wombo-Combo**, **UBE Unkillable Sustain Core**, **Global Vision & Pick-Off Web**, **Unpurifiable Suppress Delete** (*Franco / Barats* only — *Revamped Kaja* updated to AoE lasso), **Artillery Siege**, and **Backline Dive**.
- **0:00–18:00 Match Power Curve:** Live minute-by-minute win trajectory using Moonton GMS time-bucket win rates (`6m / 10m / 14m / 18m`).

### 4. Solo-Q Live Ranked Copilot
- Configure your side (**Blue First Pick** / **Red Last Pick**), exact pick slot (**S1–S5**), and lane (**EXP / Jungle / Mid / Gold / Roam / Flex**).
- **120-Permutation AI Auto-Lane Predictor** for both teammates and enemies (while keeping your chosen lane locked and manually adjustable at any time).
- Optional **Auto-Refresh AI Solo-Q Coach** + 1-click **"My Build & Emblem →"** handoff once your pick locks.

### 5. Reactive Builds, Emblems & Battle Spells Studio
- **Dynamic Flex Archetypes (`Full Tank` / `Semi-Tank` / `Full Damage`):** Automatically adapts builds for *Revamped Masha* and 35+ flex heroes based on lane, teammate frontline, and enemy threats, with a 1-click `Auto | Tank | Semi | Dmg` switcher.
- **Patch 2.2.23 Items & Talents:** Includes *Chastise Pauldron*, reworked Hybrid-DEF *Dominance Ice*, *War Cry*, *Temporal Reign*, early minute 2:00–4:30 component rushes, and 1-click **AI Optimize My Team** powered by full hero skill scaling & 10-hero matchup dossiers.

### 6. Complete 133-Hero Roster & Daily Meta Sync
- Covers all **133 MLBB heroes** through Season 42 / Patch 2.2.23 (including *Hirara, Marcel, Obsidia, Sora, Zetian, Kalea, Lukas, Suyou, Zhuxin*, and Patch 2.1.x–2.2.23 revamps for *Kaja, Masha, Grock, Rafaela, Eudora, Aulus, Popol & Kupa, Freya, Alice*).
- Automated daily meta updates via `scripts/update_meta.py` and `.github/workflows/update_meta.yml`.

---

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

Copy `.env.example` to `.env` and set your Gemini API key (or configure it directly in the in-app **AI Coach** settings modal):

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
