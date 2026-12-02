# Data contract for Team 3 (cascade and dispatch)

Team 3 reads two JSON files and nothing else. Replace the stand-in files with the real ones and the
whole system follows. If the real files use other field names, map them in `src/data/index.js`; the
engine does not need to change.

| File | From | Holds |
|---|---|---|
| `src/data/team1-city.json` | Team 1 | assets, dependencies, reserves, teams, directives |
| `src/data/team2-reports.json` | Team 2 | every report, with its attack-or-fault score history |

Times are local wall-clock, ISO format without a zone: `"2026-12-01T18:36:00"`.

## team1-city.json

```jsonc
{
  "meta": { "city": "Be'er Sheva", "t0": "2026-12-01T18:00:00", "standin": false, "street_view_asset": "LGT-DALET" },
  "assets": [ /* see below */ ],
  "dependencies": [ /* see below */ ],
  "teams": [ /* see below */ ],
  "directives": [ { "id": "DIR-01", "issued_at": "…", "source": "…", "text": "…" } ]
}
```

**assets**

| Field | Required | Meaning |
|---|---|---|
| `id`, `name` | yes | |
| `sector` | yes | `water`, `power`, `comms`, `it`, `traffic`, `banking`, `health`, `welfare`, `lighting` |
| `owner` | yes | `municipal` or `external`. Decides who repairs: the city's crew, or a liaison task to the owner |
| `owner_name` | yes | Shown in tasks: "Get Israel Electric Corporation to repair …" |
| `lat`, `lng` | yes | Position on the map, and the start of the arrival-time calculation |
| `criticality` | yes | 1 to 5 |
| `population` | yes | People served |
| `resilience` | yes | 0 to 1. Used in the direct-impact term D |
| `life_critical` | no | `true` for a life-saving consumer. Triggers the 80 floor |
| `consumer` | no | `true` for a critical consumer that gets protect tasks (water tanker, generator) |
| `cyber` | no | `true` for a computer-controlled system. An attack on it is repaired by the cyber team |
| `buffers` | no | Reserves: `[{ "resource": "water", "label": "roof tank", "stock": 2300, "unit": "L", "use_per_hour": 2250 }]` |
| `response_min`, `recovery_min` | no | How fast the asset follows a loss, and recovers. Defaults 5 and 20 |

A reserve clock is `stock / use_per_hour`, drained only while the supply is short. Nothing is typed in hours.

**dependencies**: "consumer needs supplier"

| Field | Meaning |
|---|---|
| `consumer`, `supplier` | asset ids |
| `resource` | `water`, `power`, `comms`, `it`, `control`, or `network` |
| `strength` | 0 to 1: the share of the consumer that stops when the supplier is fully out |
| `delay_min` | optional: the link takes effect only after the supplier has been out this long |

`network` is a path an attack can spread along. It carries nothing for an ordinary fault.
`control` is bypassed once a crew has put the consumer on manual control.

**teams**

| Field | Meaning |
|---|---|
| `id`, `name`, `org` | |
| `skills` | list of skill keys, matched against what a task needs (see `src/engine/config.js`) |
| `lat`, `lng`, `speed_kmh` | base position and road speed, for arrival time |
| `desk` | `true` for a team that works from its desk (spokesperson, liaison): arrival time 0 |

## team2-reports.json

Every report is an incident.

```jsonc
{
  "reports": [
    {
      "id": "R-04",
      "time": "2026-12-01T18:36:00",
      "asset_id": "WTR-PS-N",          // null for a report about no asset (a false message)
      "title": "Pumps stopped at the North pumping station",
      "text": "All three pumps are stopped …",
      "source": "Mei Sheva field telemetry",
      "impact": 1.0,                   // 0 to 1: how much of the asset is out, according to the report
      "credibility": 0.95,             // 0 to 1: confidence in the report itself (the "confidence" in R)
      "expected_fix_min": 90,          // optional: repair time promised by an external owner
      "contradicts_directive": null,   // or a directive id: triggers the 60 floor
      "score_history": [               // newest last; Team 3 uses the one in force at each moment
        {
          "at": "2026-12-01T18:36:00",
          "p_attack": 0.88,            // optional: if missing it is computed from prior_p and signals
          "label": "attack",           // optional: attack / fault / unclear
          "prior_p": 0.03,
          "signals": [ { "group": "time", "text": "4 minutes after confirmed ransomware …", "llr": 3.0 } ]
        }
      ]
    }
  ]
}
```

If `p_attack` is missing, `src/engine/classify.js` computes it the way the task list describes: the
prior in log-odds plus the strongest signal of each group. That file is a stand-in for Team 2's function.

Two optional shortcuts, both resolved from `src/engine/config.js`:

- `"prior": "normal"` or `"elevated"` instead of `prior_p` (5% and 15%; elevated = INCD threat level raised).
- A signal can name an item of the evidence catalog instead of its own numbers:
  `{ "evidence": "E3", "text": "No Home Front Command alert for Be'er Sheva" }`. It counts ln(LR) of
  that item (E1 to E11, likelihood ratios from the research doc), in a group of its own.

**nciss** (optional, per report): the levels for the CISA-style severity shown beside R. Each number is
the index of a level listed in `CONFIG.NCISS.FACTORS` (from CISA's NCISS); the weights and bands are ours.

```jsonc
"nciss": { "functional": 6, "location": 7, "information": 6, "recoverability": 1,
           "cross_sector": 3, "people": 3, "life_safety": false }   // life_safety: at least Severe
```

## What Team 3 hands back

`npm run pipeline` (optionally `-- 18:38`) writes `out/team3-output.json`:

- `queue`: open incidents ranked by R, with D, K, U, confidence, the floor and its reason, and the cascade
- `reserve_clocks`: every reserve in use, when it runs out, and the chain of arithmetic behind it
- `tasks`: repair, protect and alert tasks, with the team (`dispatched` or `proposed`), arrival and finish time, deadline, and the escalation reason if any
- `assets`: inoperability now, expected down and expected back

## Numbers Team 3 assumes

All in `src/engine/config.js`: forecast horizon (6 h), hop limit (2), the R weights and the two floors,
dispatch round (10 min), mobilisation time, road factor, work minutes per skill, the skill each sector
needs for repair and each resource needs for protection.
