#!/usr/bin/env python3
"""
DraftSense MLBB — Automated Meta Hero Statistics Updater

Fetches updated Mobile Legends: Bang Bang (MLBB) hero Win Rate, Pick Rate, and
Ban Rate telemetry from public community / Moonton rank endpoints, recalculates
tier ratings (SS, S, A, B, Trap) across Mythical Glory+, Legend/Mythic, and
Pro/Tournament Meta brackets, and updates public/data/meta_heroes.json while
preserving tactical attributes, counter matrices, and synergy definitions.

Usage:
    python scripts/update_meta.py                 # Live fetch + update JSON
    python scripts/update_meta.py --dry-run       # Preview recalculated stats without writing
    python scripts/update_meta.py --verify        # Validate schema & referential integrity
"""

from __future__ import annotations

import argparse
import datetime
import json
import sys
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parent.parent
META_JSON_PATH = REPO_ROOT / "public" / "data" / "meta_heroes.json"

# Public community & Moonton rank telemetry JSON endpoints (ordered by priority)
PUBLIC_META_ENDPOINTS: list[dict[str, Any]] = [
    {
        "name": "Moonton Official Rank Stats API (Mythical Glory+)",
        "url": "https://api.gms.moontontech.com/api/gms/source/2669606/2756564",
        "method": "POST",
        "payload": {
            "pageSize": 150,
            "pageIndex": 1,
            "filters": [
                {"field": "bigrank", "operator": "eq", "value": "9"},
                {"field": "match_type", "operator": "eq", "value": "0"},
            ],
            "sorts": [{"data": {"field": "main_hero_win_rate", "order": "desc"}, "type": "sequence"}],
        },
        "bracket": "mythical_glory",
    },
    {
        "name": "Moonton Official Rank Stats API (All Rank / Legend-Mythic)",
        "url": "https://api.gms.moontontech.com/api/gms/source/2669606/2756564",
        "method": "POST",
        "payload": {
            "pageSize": 150,
            "pageIndex": 1,
            "filters": [
                {"field": "bigrank", "operator": "eq", "value": "7"},
                {"field": "match_type", "operator": "eq", "value": "0"},
            ],
            "sorts": [{"data": {"field": "main_hero_win_rate", "order": "desc"}, "type": "sequence"}],
        },
        "bracket": "legend_mythic",
    },
    {
        "name": "Community MLBB Meta Mirror (GET fallback)",
        "url": "https://mlbb-stats.ridwaanhall.com/api/hero-rank/?days=7&rank=glory&size=150",
        "method": "GET",
        "payload": None,
        "bracket": "mythical_glory",
    },
]

VALID_TIERS = {"SS", "S", "A", "B", "Trap"}
VALID_BRACKETS = ("mythical_glory", "legend_mythic", "pro_meta")


def normalize_name(name: str) -> str:
    """Normalize hero names to match JSON slugs or display names cleanly."""
    return (
        name.lower()
        .replace(" ", "_")
        .replace("-", "_")
        .replace("'", "")
        .replace(".", "")
        .strip()
    )


def calculate_tier(win_rate: float, pick_rate: float, ban_rate: float, bracket: str) -> str:
    """
    Deterministic tier classifier matching DraftSense MLBB rules:
      - Trap: Popular or contested hero with < 46.0% WR in the given bracket
      - SS:   Elite WR & high presence (ban + pick priority)
      - S:    Strong meta performer
      - A:    Viable / situational meta pick
      - B:    Niche / below-average priority
    """
    if win_rate < 46.0:
        return "Trap"

    presence = pick_rate + ban_rate * 0.85
    # Composite power index combining WR margin above 50% and draft presence
    power_index = (win_rate - 50.0) * 6.0 + min(presence, 95.0) * 0.42

    if bracket == "pro_meta":
        if win_rate >= 54.0 and presence >= 45.0:
            return "SS"
        if power_index >= 34.0 or (win_rate >= 53.0 and presence >= 30.0):
            return "S"
        if power_index >= 18.0 or win_rate >= 51.0:
            return "A"
        return "B"

    if (win_rate >= 53.5 and presence >= 38.0) or power_index >= 44.0:
        return "SS"
    if (win_rate >= 52.0 and presence >= 22.0) or power_index >= 28.0:
        return "S"
    if win_rate >= 50.0 or power_index >= 14.0:
        return "A"
    return "B"


def fetch_endpoint(endpoint: dict[str, Any], timeout: int = 18) -> dict[str, dict[str, float]]:
    """
    Fetch hero stats from a public endpoint and return:
        { normalized_hero_name: { "winRate": float, "pickRate": float, "banRate": float } }
    """
    headers = {
        "User-Agent": "DraftSense-MLBB-MetaUpdater/1.2 (+https://github.com/draftsense-mlbb)",
        "Accept": "application/json",
    }
    data_bytes = None
    if endpoint["method"] == "POST" and endpoint["payload"] is not None:
        data_bytes = json.dumps(endpoint["payload"]).encode("utf-8")
        headers["Content-Type"] = "application/json"

    req = urllib.request.Request(
        endpoint["url"],
        data=data_bytes,
        headers=headers,
        method=endpoint["method"],
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        raw = json.loads(resp.read().decode("utf-8"))

    records: list[dict[str, Any]] = []
    if isinstance(raw, dict):
        data_block = raw.get("data", {})
        if isinstance(data_block, dict) and isinstance(data_block.get("records"), list):
            records = data_block["records"]
        elif isinstance(data_block, list):
            records = data_block
        elif isinstance(raw.get("records"), list):
            records = raw["records"]

    parsed: dict[str, dict[str, float]] = {}
    for item in records:
        node = item.get("data", item) if isinstance(item, dict) else {}
        if not isinstance(node, dict):
            continue

        # Handle both nested Moonton GMS format and flat community mirror format
        hero_info = node.get("main_hero", {}).get("data", {}) if isinstance(node.get("main_hero"), dict) else {}
        hero_name = hero_info.get("name") or node.get("hero_name") or node.get("name")
        if not hero_name or not isinstance(hero_name, str):
            continue

        wr = node.get("main_hero_win_rate", node.get("win_rate"))
        pr = node.get("main_hero_appearance_rate", node.get("pick_rate"))
        br = node.get("main_hero_ban_rate", node.get("ban_rate"))
        if wr is None or pr is None or br is None:
            continue

        wr_f = float(wr)
        pr_f = float(pr)
        br_f = float(br)

        # Normalize ratios (0.542 -> 54.2%) if API returns decimals
        if 0.0 < wr_f <= 1.0:
            wr_f *= 100.0
        if 0.0 <= pr_f <= 1.0:
            pr_f *= 100.0
        if 0.0 <= br_f <= 1.0:
            br_f *= 100.0

        head_url = hero_info.get("head") or node.get("portrait") or node.get("head")
        entry: dict[str, Any] = {
            "winRate": round(wr_f, 1),
            "pickRate": round(pr_f, 1),
            "banRate": round(br_f, 1),
        }
        if isinstance(head_url, str) and head_url.startswith("http"):
            entry["avatarUrl"] = head_url
        parsed[normalize_name(hero_name)] = entry

    return parsed


def derive_pro_meta(glory_stats: dict[str, float], existing_pro: dict[str, Any]) -> dict[str, Any]:
    """
    Blend updated Mythical Glory+ telemetry with Pro/Tournament Meta weights
    (high-skill & coordinated macro heroes retain tournament priority shifts).
    """
    blended_wr = round(existing_pro["winRate"] * 0.55 + glory_stats["winRate"] * 0.45, 1)
    blended_pr = round(existing_pro["pickRate"] * 0.65 + glory_stats["pickRate"] * 0.35, 1)
    blended_br = round(existing_pro["banRate"] * 0.60 + glory_stats["banRate"] * 0.40, 1)
    return {
        "winRate": blended_wr,
        "pickRate": blended_pr,
        "banRate": blended_br,
        "tier": calculate_tier(blended_wr, blended_pr, blended_br, "pro_meta"),
    }


def verify_dataset(dataset: dict[str, Any]) -> list[str]:
    """Validate schema completeness and check for broken counter/synergy references."""
    errors: list[str] = []
    heroes = dataset.get("heroes", [])
    if len(heroes) < 40:
        errors.append(f"Expected >= 40 heroes, found {len(heroes)}")

    hero_ids = {h.get("id") for h in heroes if isinstance(h, dict)}
    for hero in heroes:
        hid = hero.get("id", "<missing>")
        for bracket in VALID_BRACKETS:
            bstats = hero.get("stats", {}).get(bracket)
            if not isinstance(bstats, dict):
                errors.append(f"{hid}: missing stats for bracket '{bracket}'")
                continue
            tier = bstats.get("tier")
            if tier not in VALID_TIERS:
                errors.append(f"{hid}: invalid tier '{tier}' in '{bracket}'")
            wr = bstats.get("winRate", 0)
            if wr < 46.0 and tier != "Trap":
                errors.append(f"{hid}: WR {wr}% in '{bracket}' should be classified as 'Trap'")
        for field in ("strongAgainst", "weakAgainst", "synergiesWith"):
            for ref in hero.get(field, []):
                if ref not in hero_ids:
                    errors.append(f"{hid}.{field}: unknown hero reference '{ref}'")

    return errors


def main() -> int:
    parser = argparse.ArgumentParser(description="Update DraftSense MLBB meta_heroes.json")
    parser.add_argument("--dry-run", action="store_true", help="Print summary without modifying meta_heroes.json")
    parser.add_argument("--verify", action="store_true", help="Verify meta_heroes.json integrity and exit")
    parser.add_argument("--recalculate-tiers", action="store_true", help="Recalculate tiers from existing JSON stats")
    args = parser.parse_args()

    if not META_JSON_PATH.exists():
        print(f"[ERROR] Dataset not found at {META_JSON_PATH}", file=sys.stderr)
        return 1

    with META_JSON_PATH.open("r", encoding="utf-8") as fh:
        dataset = json.load(fh)

    if args.verify:
        errors = verify_dataset(dataset)
        if errors:
            print(f"[FAIL] {len(errors)} validation issue(s) found:", file=sys.stderr)
            for err in errors:
                print(f"  - {err}", file=sys.stderr)
            return 1
        print(f"[OK] Verified {len(dataset['heroes'])} heroes across {len(VALID_BRACKETS)} brackets with zero broken refs.")
        return 0

    fetched_by_bracket: dict[str, dict[str, dict[str, float]]] = {}
    sources_used: list[str] = []

    if not args.recalculate_tiers:
        for endpoint in PUBLIC_META_ENDPOINTS:
            bracket = endpoint["bracket"]
            if bracket in fetched_by_bracket and fetched_by_bracket[bracket]:
                continue
            try:
                print(f"[INFO] Fetching {endpoint['name']}...")
                records = fetch_endpoint(endpoint)
                if records:
                    fetched_by_bracket[bracket] = records
                    sources_used.append(endpoint["name"])
                    print(f"[OK] Retrieved {len(records)} hero rows for '{bracket}'.")
            except (urllib.error.URLError, TimeoutError, json.JSONDecodeError, ValueError) as exc:
                print(f"[WARN] Could not reach {endpoint['name']}: {exc}")

    updated_count = 0
    for hero in dataset["heroes"]:
        keys_to_try = [hero["id"], normalize_name(hero["name"])]

        for bracket in ("mythical_glory", "legend_mythic"):
            live_map = fetched_by_bracket.get(bracket, {})
            matched = next((live_map[k] for k in keys_to_try if k in live_map), None)
            if matched:
                hero["stats"][bracket] = {
                    "winRate": matched["winRate"],
                    "pickRate": matched["pickRate"],
                    "banRate": matched["banRate"],
                    "tier": calculate_tier(
                        matched["winRate"],
                        matched["pickRate"],
                        matched["banRate"],
                        bracket,
                    ),
                }
                if matched.get("avatarUrl") and not hero.get("avatarUrl"):
                    hero["avatarUrl"] = matched["avatarUrl"]
                updated_count += 1
            elif args.recalculate_tiers:
                cur = hero["stats"][bracket]
                cur["tier"] = calculate_tier(cur["winRate"], cur["pickRate"], cur["banRate"], bracket)

        # Update Pro Meta by blending fresh Mythical Glory telemetry if retrieved
        glory_live = fetched_by_bracket.get("mythical_glory", {})
        matched_glory = next((glory_live[k] for k in keys_to_try if k in glory_live), None)
        if matched_glory:
            hero["stats"]["pro_meta"] = derive_pro_meta(matched_glory, hero["stats"]["pro_meta"])
        elif args.recalculate_tiers:
            cur_pro = hero["stats"]["pro_meta"]
            cur_pro["tier"] = calculate_tier(
                cur_pro["winRate"], cur_pro["pickRate"], cur_pro["banRate"], "pro_meta"
            )

    now_iso = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    dataset["lastUpdated"] = now_iso
    if sources_used:
        dataset["source"] = " + ".join(sources_used)

    errors = verify_dataset(dataset)
    if errors:
        print(f"[ERROR] Post-update validation failed ({len(errors)} errors):", file=sys.stderr)
        for err in errors[:10]:
            print(f"  - {err}", file=sys.stderr)
        return 1

    if args.dry_run:
        print(f"[DRY-RUN] Would update {updated_count} hero-bracket records (timestamp: {now_iso}).")
        return 0

    with META_JSON_PATH.open("w", encoding="utf-8", newline="\n") as fh:
        json.dump(dataset, fh, indent=2, ensure_ascii=False)
        fh.write("\n")

    print(
        f"[DONE] Updated {META_JSON_PATH.relative_to(REPO_ROOT)} "
        f"({updated_count} live bracket updates, timestamp={now_iso})."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
