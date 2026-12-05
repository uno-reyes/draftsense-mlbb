# DraftSense MLBB (Android)

Native Android (Kotlin + Jetpack Compose) Esports Meta Draft Simulator & Tactical Coach for Mobile Legends: Bang Bang (MLBB), rewritten from the original web application.

## Features
- **5v5 Draft Arena & Predictive Win-Rate Engine**: 6-Ban and 10-Ban Ranked & MPL Tournament sequences across all 133 MLBB heroes (`assets/meta_heroes.json`), Unified Multi-Signal Power Index, empirical counters, 8-pillar composition radar, 6m–18m power-spike curve, 5-Comp counter matrix, vulnerability alerts, and Deep Coach breakdowns.
- **Solo-Q Draft Assistant**: 1-2-2-2-2-1 Snake Draft pick-stage advisor (`Blind Early`, `Mid Bridge`, `Late Counter`), blind-pick safety scoring, carry agency, open threat tracking, and 1-tap simulated Solo-Q lobbies.
- **Adaptive Counter-Builds & Laning**: Dynamic 6-item counter-builds, Boots + Roam Blessings, Battle Spells, Emblems, team triggers, and 1v1 lane matchup win probabilities.
- **Strategy Playbook & Land of Dawn Map**: Interactive Vector/Terrain Land of Dawn map with 7 timeline event overlays (`0:00 Spawns` to `16:00 Evolved Lord`), 5 Season 42 / Project NEXT map variants, and 6 ranked pro historical strategies.
- **Personal Hero Pool**: Tag heroes as `Main`, `Comfort`, or `Avoid` (persisted locally) to weight pick recommendations.

## Optional Gemini AI Deep Coach
The built-in tactical rule engine works completely offline out of the box. To enable live Gemini Deep Coach breakdowns, configure `GEMINI_API_KEY` in the **Secrets panel in AI Studio**.
