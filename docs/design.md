# Design notes

> **Status, 2026-12-12.** This is the design specification the interface was built from. It is kept as a reference and is not a description of the current build in every detail. Where they differ, the code is right. Known differences:
>
> - Team profiles are GRID aggregates, so the opponent rail shows measured side records and draft tendencies instead of scenario indexes.
> - The separate cloud-mode banner was removed; the header states "GRID aggregates as of" the cutoff date.
> - Pool-pressure cells show `comfort NN` without an `ESTIMATE` chip. The comfort index formula is in [methodology.md](./methodology.md).
> - Banned and Fearless-locked portraits stay visible with a small corner badge instead of a full overlay.
> - Role filters show an icon plus a text label.
> - Sections tagged `[Planned]` (for example the `/` search shortcut and cell popovers) are not built.

# Visual refresh — December 2026

The implemented visual direction uses soft editorial surfaces inspired by the supplied reference: cool off-white canvas, quiet dividers, generous panel radii, charcoal typography, pale yellow recommendations and restrained team accents. Dark mode uses the same hierarchy with muted green-charcoal surfaces. The existing coaching layout and all draft behavior are retained. No betting, promotions or unrelated reference layouts are introduced.

Typography uses locally available geometric sans fallbacks; Gilroy is not bundled. Recommendation buttons use dark ink on pale yellow in both themes. Map art and player markers retain their independent high-contrast palette. The following v2 specification remains the functional roadmap; its earlier surface, radius and font values are superseded by this refresh. Browser visual verification remains outstanding.

---

# C9 CHECKMATE: UI/UX Design System Specification (v2)

This document governs the UI/UX of **C9 CHECKMATE**, a League of Legends Fearless Draft planner and macro scouting desk. Read it before changing a component or adding a view.

**Status markers.** Every section is tagged so the document never claims more than the product does:
- `[Implemented]` exists in the current build .
- `[Planned]` specified here, not built yet.
- `[Verify]` a value or behavior that must be checked on a real screen before it is trusted.

All visible UI copy, README text and demo-video text must be in **English** (hackathon requirement).

---

## 1. UX Thesis

A first-time judge and a professional coaching staff must both get the point within five seconds. The first screen answers four questions without tabs or modals:

1. **What is happening now?** Opponent, `Game 3 of 5`, Cloud9 side, `Step 7 of 20 · Blue pick 2`, and a plain-English prompt.
2. **Why does it matter?** The opponent read and the single most exposed enemy role under Fearless pressure.
3. **What should we do, and what follows?** One dominant recommendation with Why, Evidence and Consequence.
4. **How far can we trust it?** Sample size, data window, and how well this kind of recommendation held up in a backtest. `[Planned]`

Question 4 is new in v2. The product's credibility rests on it, so it is a first-class part of the layout and not a footnote.

### Single-page flow

```text
Opponent read ─► Draft decision ─► Coach's call (Why / Evidence / Trust)
                       │
                       ▼
        Evidence: Fearless pressure, Game 1 → Game 5
                       │
                       ▼
        Reliability: backtest of this kind of call            [Planned]
                       │
                       ▼
        Consequence: early-game map (real replay or scenario)
```

Scrolling moves from **decision → proof → reliability → on-map consequence**. No core capability lives behind a hidden tab.

---

## 2. Identity and Naming (No Third-Party Logos)

Team logos, the Riot logo and Riot marks are **not used** anywhere in the UI, README or video, unless the organizers confirm in writing that they are allowed.

- **Team badge** `[Planned]`: a plain rounded-rectangle tile with a 2 to 4 letter code (`C9`, `TL`, `FLY`, `G2`, `T1`, `GEN`). One neutral typeface, one shape for every team. Do not imitate any real logo's shape, lettering or palette.
- **Color on the badge** comes from the *role in the match*, not the real team: `C9` badge uses `--c9`, the opponent badge uses `--opponent`.
- **Header form:** `C9 vs TL · Game 3 of 5`. Write the full name once in the dossier: `Team Liquid Alienware (TL)`.
- **Product name:** `C9 CHECKMATE` is used as a working name. If organizers object, switch to a neutral name; keep it in one constant so it is a one-line change. `[Verify]`
- **Champion portraits and map art:** use only assets whose terms allow it (Riot Data Dragon portraits are the approved source for tools; confirm with organizers). Do not ship ripped or composited game art. If the map texture's origin is unclear, replace it with an original vector minimap (see 5.7).
- **Required notice**, in the footer and README: *"C9 CHECKMATE was created under Riot Games' Legal Jibber Jabber policy using assets owned by Riot Games. Riot Games does not endorse or sponsor this project."* `[Planned]`

---

## 3. Color System (Revised)

### Why v2 changes the colors
v1 claimed three accents with one meaning each, but defined five tokens, used gold for four unrelated things (recommendation, caution, wards, jungle camps) and used cyan for both "Cloud9" and "primary button". A color that means two things teaches the user nothing. v2 gives each hue exactly one job.

### Surfaces and ink `[Implemented]`
```text
--canvas:      #0d1013   app background
--surface:     #14181d   cards, header, panels
--surface-2:   #1b2127   elevated controls, table headers
--draft:       #101419   draft stage and map frame
--draft-2:     #171c22   team headers, champion tiles, HUD bars
--ink:         #eceff1   primary text
--muted:       #8f99a1   secondary text (about 6:1 on --surface) [Verify]
--line:        #2a323a   decorative dividers only
```

### New: control border `[Planned]`
```text
--control-line: #5b6670  borders of buttons, inputs, selects, toggles
```
`--line` is too faint (roughly 1.3:1 against `--surface`) to mark something clickable. Interactive controls use `--control-line`, aiming for at least 3:1 against their background. `[Verify with a contrast checker]`

### Semantic hues: one meaning each

| Token | Hex | The only meaning | Never used for |
|---|---|---|---|
| `--c9` / `--c9-ink` | `#1fb5f2` / `#5fcbf6` | **The Cloud9 side**: its lineup bar, its champions' rings, its jungle path, its badge | buttons, links, focus |
| `--opponent` | `#ec6a62` | **The opponent and threats**: their lineup, exposed roles, pool exhaustion, kills | generic errors |
| `--decide` (was `--warning`) | `#e8b04a` | **The one recommended action right now**: Coach's Call top border and its button | cautions, wards, camps, highlights |
| `--ok` | `#62bd8c` | **Healthy / live / confirmed** | decoration |
| `--note` | `#7ba7c2` | **Neutral information** (summary callouts) | emphasis |

### Rules that follow
- **Primary and secondary controls are neutral** `[Planned]`: primary button = `--ink` text on `--surface-2` with `--control-line`; the active state uses an ink underline or filled ink chip. The header case-study button stops using cyan.
- **The only gold element on screen is the Coach's Call.** If two gold things are visible, one of them is wrong.
- **Map objects use a separate map palette**, not the semantic hues: camps = `#d8dde1` dots, wards = white diamonds, objectives = outlined icons. Only *team* tokens on the map use `--c9` and `--opponent`.
- **Caution/limited data** is shown by *shape and label* (dashed border + `LIMITED DATA` chip in `--muted`), not by another hue.
- **No** gradients, glassmorphism or glowing borders. Depth comes from 1px borders and surface steps.
- **Never rely on color alone.** Every signal pairs with a word or an icon: `You` / `Opponent`, `Healthy` / `Pinched` / `Few options left`, lock icon on Fearless-locked champions, slash on bans, skull and timer on dead champions.

---

## 4. Typography, Spacing and Shape

- **Font:** system UI sans (`ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto`). `font-variant-numeric: tabular-nums` globally so clocks, win rates and counts do not jitter. `[Implemented]`
- **Scale:**
  - Section headings 18 to 20px, bold.
  - Body, controls, table cells 14px.
  - Metadata and badges 12px, semibold.
  - **Minimum text size is 12px** `[Planned]`. v1 allowed 9 to 11px map labels; they will not be readable in a 1080p YouTube video. Map labels use 12px with a 2px outline in `--draft` for legibility.
- **Casing:** sentence case for headings, buttons and prose. ALL CAPS only for `ACTIVE TURN`, `RECOMMENDED NOW`, `VS` and data badges (`LIVE`, `AGGREGATE`, `ESTIMATE`, `INFERRED`).
- **Container:** `max-w-[1500px]`, `px-4 py-4`.
- **Radii:** 6 to 8px for panels, buttons and portraits. `rounded-full` only for status dots and map tokens.
- **Touch targets:** at least 40px height for anything tappable on touch layouts.

---

## 5. Page Anatomy

```text
┌───────────────────────────────────────────────────────────────────────────────┐
│ HEADER: C9 CHECKMATE · [C9] vs [TL] · Game 3/5 · Side · Mode · Undo/Redo      │
│         · Data-as-of chip · Share · More                                      │
├───────────────────┬───────────────────────────────────────┬───────────────────┤
│ LEFT (3)          │ CENTER (6)                            │ RIGHT (3)         │
│ Opponent read     │ Draft board (20 steps)                │ Coach's Call      │
│ + Macro scouting  │ Fearless vault · champion grid            │ + Trust block     │
├───────────────────┴───────────────────────────────────────┴───────────────────┤
│ EVIDENCE: Fearless pressure across the series (Game 1 → 5)                    │
├───────────────────────────────────────────────────────────────────────────────┤
│ RELIABILITY: How well has this kind of call worked? (backtest)       [Planned]│
├───────────────────────────────────────────────────────────────────────────────┤
│ CONSEQUENCE: Early-game map (Real replay | Scenario) + event feed             │
├───────────────────────────────────────────────────────────────────────────────┤
│ FOOTER: data sources and window · methodology link · Riot notice              │
└───────────────────────────────────────────────────────────────────────────────┘
```

### 5.1 Header `[Implemented, changes Planned]`
Single row at 1440px. Left to right:
1. Crest and `C9 CHECKMATE`; attribution text hidden below `lg`.
2. Matchup: `[C9] vs [Opponent ▾]`.
3. `Game X of 5` and segmented side toggle (`C9 Blue` | `C9 Red`).
4. **Mode toggle** `[Planned]`: `Simulate opponent` | `Enter opponent picks`. Default is Simulate.
5. **Undo / Redo** `[Planned]`: icon buttons with labels in tooltips, shortcuts `Ctrl/Cmd+Z` and `Ctrl/Cmd+Shift+Z`. Disabled with a visible reason when empty.
6. **Data chip**: `LIVE` in `--ok` only when the connection is actually live. Otherwise `AGGREGATE · N games · through <date>` in neutral. Never show a green dot for a cached snapshot.
7. Right side: `Share playbook` (only after the first action), one neutral primary button `Load LCS Playoffs #3000374 (G4)` (rename to a plain `Load case study: TL vs C9 G4` if the series ID confuses non-experts), and `More` (data inspector, new series).

### 5.2 Left rail: Opponent read `[Implemented]` + Macro scouting `[Planned]`
- Team badge, one-paragraph read, and **two** draft habits (lane-swap rate, last-pick reservation).
- **Macro scouting block** `[Planned]`: a compact list, each row ends with `n=`:
  - First-clear jungle route and first camp side.
  - First Blood, First Dragon, Voidgrubs: rate and median time.
  - Early lane-swap or invade rate.
  - Gold difference at 10 and 14 minutes.
  - Rows with fewer than 8 games get the dashed `LIMITED DATA` chip.
- `Most exposed role` callout (coral left border) when a cliff-drop of 10 or more comfort points exists.
- Native `<details>` glossary (Ban/pick, Fearless, Comfort index, Cliff-drop, Lane swap).

### 5.3 Center: Draft board `[Implemented]` + manual mode and undo `[Planned]`
- Turn header: `Step 7 of 20 · Blue pick 2` over a plain sentence (`Your turn: pick one champion for Jungle or any role.`). Timer off by default.
- Four phase pills and a *model estimate* chip (`ESTIMATE · C9 52 / TL 48`, dashed border). Clicking opens the formula (6.2).
- Fixed five-role lineups for Blue and Red, top bar in `--c9` or `--opponent`, `ACTIVE TURN` badge, `You` / `Opponent` label. Flex champions resolve into role slots.
- **Manual mode** `[Planned]`: during the opponent's turn, the champion grid is active for the user and the board says `Enter Team Liquid's pick`. In Simulate mode the opponent acts after a short delay with a visible `Opponent deciding…` state so the move is not a surprise.
- **Decision log** `[Planned]`: a slim list under the board showing the last five actions (`R3 · TL banned Ziggs`), each with an undo-to-here link.
- **Fearless vault** (Games 2 to 5): locked champions with lock badges. Show a count (`30 locked`) and collapse to two rows with `Show all`, so the champion grid stays on screen at 1440×900. `[Verify]`
- **Champion grid:** role filter, search, portraits with ban slash and lock overlays. Only champions that are legal this turn are enabled; disabled ones state why on focus (`Locked in Game 2`).
- Footer actions: `Auto-simulate 1 turn`, `Auto-simulate game`, `Reset game` (confirmation required), `Lock champions and start Game N+1`.

### 5.4 Right rail: Coach's Call `[Implemented]` + Trust block `[Planned]`
- Gold top border, `RECOMMENDED NOW`, champion portrait, full-width gold button (`Ban Pantheon`).
- **Why**, **Evidence**, **Projected consequence** shown inline, no hidden tooltips.
- **Evidence line format:** `Pantheon: 6-1 (85.7%) · n=7 · through 26 Sep 2026`. Always show wins-losses, sample size and the cutoff date. Statistics for a decision on date T use only games before T.
- **Trust block** `[Planned]`: a one-line reliability readout: `Calls like this matched the opponent's real next pick 41% of the time (n=212 decisions)`. Numbers come from the backtest, link to 5.6. If no backtest covers this case, say so: `No backtest for this situation`.
- Up to three alternatives, each with its heuristic score and an `ESTIMATE` chip.
- `Write a coach summary` button (on demand). The output carries an `AI-generated from aggregates` label.

### 5.5 Evidence matrix: Fearless pressure `[Implemented]`
- 5 players × 5 games table. Each cell: best remaining champion, comfort index, status pill (`Healthy`, `Pinched`, `Few options left`) with an icon, not color alone.
- Current game column is highlighted with an ink outline.
- Cell tooltip or popover: remaining champions, sample sizes, and how the index was computed.
- Below the table: per-player remaining pool and a neutral `Take [Champion] now` button when it is the user's turn.
- Mobile: horizontal scroll, `min-w-[640px]`, sticky first column.

### 5.6 Reliability panel `[Planned]`
Title: **How well have calls like this worked?**
- Three headline numbers with sample sizes: top-1 hit rate, top-3 hit rate, and the share of flagged cliff-drop players who lost the next game, each next to a baseline (most-picked champion, random from remaining pool).
- A small bar or dot chart with intervals, not bare percentages.
- Plain statement of limits: `Small samples. Treat as guidance, not prediction.`
- Link to `docs/methodology.md`.
- If the backtest is weak for a metric, the panel says so. Honest numbers are part of the pitch.

### 5.7 Consequence: Early-game map `[Implemented]` + labeling `[Planned]`
- **Mode switch:** `Real replay` | `Scenario`.
  - **Recorded GRID replay** plays a full recorded match. Locally it streams the original files at full resolution. On the hosted demo it plays derived replays from `public/replays` (one position sample every 6 s, whole match). The organizers confirmed that showing data points in any form is fine as long as the original GRID files are not committed as given. The map header says which of the two sources is in use.
  - **Scenario** is a model-generated illustration. It is labeled `SCENARIO · not a prediction` and the section title is `Illustrative scenario`, not `Projected consequence`, unless two clearly different drafts demonstrably produce different outputs. `[Verify]`
- Scoreboard (`C9 kills`, clock, `Gold Δ`, `Opp kills`), speed `15× / 30× / 60×`, trails toggle.
- Playback lifecycle (spawn, camps, kills with death timers, respawn, recall) stays. Derived events (recall detection, interpolation between samples) carry an `INFERRED` chip in the feed and a legend note.
- **Reduced motion** `[Planned]`: with `prefers-reduced-motion`, auto-play is off, motion is replaced by a step slider and a keyframe list.
- **Map art:** original vector minimap preferred. If a texture is kept, its license and origin are recorded in `docs/assets.md`.
- Right column: clickable event feed (jumps to 4 seconds before the event), objective bars, lane-swap directive.

### 5.8 Series complete screen `[Planned]`
After Game 5 (or once a team reaches 3 wins):
- Result line, the five-game draft recap, final Fearless vault, and where pressure peaked.
- Two actions: `Start new series` and `Share playbook`.

### 5.9 Footer `[Planned]`
One line of data provenance (`Aggregates built from GRID LoL series <first>–<last> on <date>; N valid series`), a methodology link, the Riot notice from section 2, and the repo link.

---

## 6. Trust and Provenance Components `[Planned]`

### 6.1 Data badges
Four chips, shape-coded so they work without color:

| Chip | Meaning | Style |
|---|---|---|
| `LIVE` | fetched from a live source right now | solid `--ok` text with dot |
| `AGGREGATE` | computed from official data, offline | solid neutral |
| `ESTIMATE` | heuristic model output | **dashed** border |
| `INFERRED` | derived by the app, not recorded | **dotted** border |

Every number on screen belongs to one of these four. Unlabeled numbers are bugs.

### 6.2 Evidence popover
Clicking any number opens a small popover: value, `n`, date window, source series range, formula in one sentence, link to the methodology section. Focus-trapped, closes on `Esc`.

### 6.3 Small samples
- `n < 8`: show a `LIMITED DATA` chip and an interval or `±`.
- `n < 3`: show the raw record (`2-1`) and no percentage.

---

## 7. States `[Planned]`

Every panel defines these six states. A panel without them is unfinished.

| State | Behavior |
|---|---|
| Loading | Skeleton shaped like the final content, no spinner-only panels |
| Empty (no data for this team) | Plain sentence plus what to do (`No games found for FLY in this window`) |
| Limited data | Content shown with the `LIMITED DATA` chip |
| Error | `role="alert"`, what failed, one retry button, and what still works |
| Offline / cloud mode | Banner: `Cloud demo uses aggregated GRID statistics. Real replay runs locally.` |
| Complete | Series-complete screen (5.8) |

**Persistence:** the draft is auto-saved to `localStorage` (wrapped in try/catch) and restored after refresh. `Reset game` and `Start a fresh series` ask for confirmation.

---

## 8. Responsive Behavior `[Implemented]`, retest `[Verify]`

- **Desktop 1024px+** (optimized 1280 to 1500): 3 + 6 + 3 stage, full evidence table, map and feed side by side.
- **Tablet 640 to 1023:** Dossier, Draft board (Blue and Red side by side), Coach's Call, scrolling evidence table, map and feed.
- **Mobile < 640:** single column, stacked lineups, 4-column champion grid, square map, no horizontal page scroll (previously verified at 390×844).
- **Required test sizes:** 1440×900, 1280×720, 390×844. At 1440×900 the champion grid must be at least partly visible without scrolling, including in Game 4 with the vault collapsed.

---

## 9. Accessibility `[Implemented]` + additions `[Planned]`

- Global `:focus-visible` ring: 2px `--ink` with 2px offset. (Cyan is reserved for the Cloud9 side, so focus no longer uses it.)
- `aria-label`, `aria-pressed`, `role="group"`, `role="alert"`, `aria-live="polite"` on filters, toggles, status and timers.
- **Keyboard:** `Ctrl/Cmd+Z` undo, `Ctrl/Cmd+Shift+Z` redo, `/` focuses champion search, `Enter` on a focused champion selects it, `Esc` closes popovers. Show the shortcuts in the `More` menu.
- **Reduced motion** honored everywhere (5.7).
- **Contrast:** text at least 4.5:1, control borders at least 3:1 `[Verify]`.
- API keys in the developer inspector use `type="password"` and never appear in URLs or logs.
- Do not communicate state with color alone (section 3).

---

## 10. Copy and Honesty Standards

- Lead with the verb: `Ban Pantheon`, `Take Rumble now`, `Play replay`.
- Never present heuristic values as calibrated probabilities. Use `ESTIMATE`, `heuristic`, `scenario`.
- Every statistic shows `n` and a date window.
- Avoid superlatives and claims of completeness (`100%`, `proves`, `the best`). Prefer `matched X of Y`.
- Say plainly what the cloud demo cannot do.
- Error copy states what happened and what still works.
- Internal codenames (`domino`, `cliff-drop` in headings) stay out of UI headings; use `Fearless pressure` and `Drop-off`. Cliff-drop is explained once in the glossary.

---

## 11. Demo and Video Legibility Rules `[Planned]`

The video is judged as part of the product (Presentation criterion).
- Record at 1080p, browser zoom at 110 to 125% so 12px text stays readable.
- Hide scrollbars and dev overlays; use a clean browser profile.
- One decision per scene: show Why, Evidence and Trust together on the Coach's Call card.
- Show the `ESTIMATE`, `AGGREGATE` and `INFERRED` chips on screen at least once. Honest labeling is a strength, not a footnote.
- No third-party logos or copyrighted music. Show the footer notice in one frame.
- Keep text on screen in English.

---

## 12. Acceptance Checklist

A screen or component ships only when:
- [ ] Each hue is used for its one assigned meaning (section 3).
- [ ] Nothing below 12px, no meaning conveyed by color alone.
- [ ] All six states exist (section 7).
- [ ] Every number carries a data badge and, if statistical, `n` and a date window.
- [ ] Undo works across turn, phase and game boundaries.
- [ ] No logos, ripped art or unlicensed assets; Riot notice present.
- [ ] Works at 1440×900, 1280×720 and 390×844, with no horizontal page scroll.
- [ ] Keyboard-only run through a full draft is possible.
- [ ] `prefers-reduced-motion` respected.
- [ ] Cloud build states honestly what it does not include.

---

## 13. Changes from v1

| Area | v1 | v2 |
|---|---|---|
| Accents | "3 accents", 5 tokens, gold used for 4 jobs, cyan for team and buttons | One job per hue; neutral controls; gold only for the recommendation |
| Identity | Team logos | Initial badges, Riot notice, asset audit |
| Trust | Evidence line only | Data badges, evidence popover, backtest panel, small-sample rules |
| Workflow | Reset only | Undo/redo, manual opponent mode, decision log, auto-save, confirmations |
| Scouting | 2 draft habits | Macro scouting block with `n` on every row |
| Map | "Projected consequence" | Real replay vs labeled scenario, inferred markers, reduced motion |
| States | Not specified | Six states per panel, series-complete screen, cloud-mode banner |
| Legibility | 9 to 11px map labels | 12px minimum with outline; video rules |
| Contrast | `--line` for all borders | Separate `--control-line` for interactive controls |
| Status | Everything described as shipped | `[Implemented]`, `[Planned]`, `[Verify]` markers |