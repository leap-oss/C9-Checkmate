# Asset Provenance and Licensing (`docs/assets.md`)

This document records the source, delivery method, and licensing terms of every visual asset used in **C9 CHECKMATE**.

| Asset Category | Location / URL | Origin & Delivery | Licensing & Fallback |
| :--- | :--- | :--- | :--- |
| **Champion Portraits** | `https://ddragon.leagueoflegends.com/cdn/16.24.1/img/champion/<Key>.png` | Official **Riot Games Data Dragon CDN** (`DDRAGON_VERSION = "16.24.1"`). Loaded directly from Riot's CDN at runtime; **no champion image files are stored in this repository**. | Used under Riot Games' [Legal Jibber Jabber](https://www.riotgames.com/en/legal) policy for free community tools. `ChampionAvatar` and `MiniChampImg` automatically fall back to 2-letter text initials on `onError`. |
| **Summoner's Rift Minimap Base** | `https://ddragon.leagueoflegends.com/cdn/16.24.1/img/map/map11.png` | Official **Riot Games Data Dragon CDN** (`MapId: 11`, verified via `cdn/16.24.1/data/en_US/map.json`). Loaded directly from Riot's CDN at runtime; **no Riot map textures are stored in this repository**. | Used under Riot Games' [Legal Jibber Jabber](https://www.riotgames.com/en/legal) policy. `RiftMacroCanvas` renders a darkened/desaturated treatment beneath first-party tactical SVG layers and automatically falls back to `/assets/rift-schematic.svg` on `onError`. |
| **Fallback Schematic Minimap** | `public/assets/rift-schematic.svg` | **Original first-party vector SVG** created specifically for this project (geometric lanes, river, jungle quadrants, and bases). | MIT licensed with project source code. Used automatically whenever external CDN imagery is blocked or offline. |
| **Tactical Map Overlays** | Inline `<svg>` and labels in `src/components/rift/RiftMacroCanvas.tsx` | **Original first-party SVG geometry** (lane guides, schematic turret landmarks, neutral `#d8dde1` camp markers, labeled Voidgrub/Baron and Dragon pits, and team movement vectors). | MIT licensed with project source code. Turret landmarks are illustrative and do not represent live structure status. |
| **Team Identifiers** | `src/components/common/TeamEmblem.tsx` | **Original first-party text badges** (`C9`, `TL`, `FLY`, `G2`, `T1`, `GEN`) rendered as uniform rounded-rectangle tiles colored strictly by match role (`--c9` for Cloud9, `--opponent` for opponent). | Zero third-party team logos or Riot trademarks are bundled or fetched. |
| **Application Icons** | `public/logo.svg`, `public/logo.png`, `src/app/icon.png`, `src/app/apple-icon.png`, `src/app/favicon.ico` | **Original first-party tactical chessboard/checkmate emblem** generated for this prototype. | MIT licensed with project source code. |

## Required Riot Attribution Notice

Displayed in the application footer and `README.md`:

> *C9 CHECKMATE was created under Riot Games' Legal Jibber Jabber policy using assets owned by Riot Games. Riot Games does not endorse or sponsor this project.*
