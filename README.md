# DA-IICT Verse

**DA-IICT, in your browser.** Walk or cycle around a 3D version of the DA-IICT campus in Gandhinagar. The campus is built from real [OpenStreetMap](https://www.openstreetmap.org/way/398144592) data, and the day and night follow real IST time. You don't need to sign up or install anything.

> An unofficial, student-made campus playground. It is not affiliated with or endorsed by DA-IICT / Dhirubhai Ambani University.

The recipe is simple: OpenStreetMap footprints turned into low-poly 3D buildings, a third-person character, and (coming soon) live multiplayer.

---

## What works today

- **The real campus.** It has 52 buildings from OSM: LT1–3, CEP, Lab Building, the Resource Centre, hostel wings A–H, HoR Women, the Cafeteria, Kaka's, and more. Paths, gardens, the Ground, and the Lotus Pond are there too.
- **Walk or cycle.** Move with WASD or the arrow keys, hold Shift to run, and press `C` to hop on the cycle. Drag to look around and scroll to zoom.
- **Touch controls.** On phones and tablets, a virtual joystick moves you and dragging on the right side looks around.
- **Collision.** You can't walk through buildings or past the campus wall, and the camera doesn't clip through walls.
- **Real IST day/night.** The sky, sun and lighting follow the actual time in Gandhinagar.
- **Campus radio.** Press `R`, or tap 📻 in the top bar, to play Gujarati music. **Desi Dhamaka** plays garba, dayro and folk (Char Char Bangdi, Kinjal Dave, Geeta Rabari), and **Gujarati FM** plays everyday Gujarati hits (Khalasi, Vhalam Aavo Ne, Chhello Divas). Songs stream from official YouTube uploads, so no audio ships with the game.
- **Minimap and place labels.** The HUD shows where you are ("You're near: Cafeteria").
- **Your own character.** Pick a name and your shirt, skin and pants colours. They're saved in your browser.

## Where it's headed

DA-IICT Verse is meant to be a **chill sandbox**. There's no ending: you wander, do quests, race your friends, and hang out. You start as a **Fresher** at the Main Gate and level up to Alumni.

| Phase | What | Status |
|---|---|---|
| 1 | Scaffold: renderer, sky, third-person player, touch joystick | Done |
| 2 | OSM map pipeline: buildings, paths, areas, trees | Done |
| 3 | Collision against footprints and camera walls | Done |
| 4 | Hand-built landmarks, NPC students, campus animals (peacocks, dogs, squirrels) | Up next |
| 5 | Quests (first-day chain), ₹ wallet, XP levels, races, achievements | Planned |
| 6 | Multiplayer: presence, name tags, chat, online count (Cloudflare Workers + Durable Objects) | Planned |
| 7 | Polish: sounds, loading screen, mobile performance | Planned |

The full design (storyline, systems, NPC list, events like Synapse and Navratri garba) is in **[docs/DESIGN.md](docs/DESIGN.md)**. Good places to start helping are listed in **[CONTRIBUTING.md](CONTRIBUTING.md#good-first-contributions)**.

## Tech stack

| Part | What we use |
|---|---|
| Rendering | [Three.js](https://threejs.org/) (plain, with no React or game engine) |
| Language and build | TypeScript + [Vite](https://vite.dev/) |
| Map data | [OpenStreetMap](https://www.openstreetmap.org/), fetched once via the [Overpass API](https://wiki.openstreetmap.org/wiki/Overpass_API) and baked into `src/data/campus.json` |
| Physics | None. We use a hand-written 2D circle-vs-polygon collision check |
| Multiplayer (planned) | Cloudflare Workers + Durable Objects over WebSocket |

There are no runtime map requests and no backend yet. The whole game is a static site.

## Quick start

You need **Node.js 20.19+ or 22.12+** (Vite 8 requires one of these).

```bash
git clone https://github.com/jash0803/daiict-verse.git
cd daiict-verse
npm install
npm run dev        # open the URL it prints (usually http://localhost:5173)
```

| Command | What it does |
|---|---|
| `npm run dev` | Starts the dev server with hot reload |
| `npm run build` | Type-checks with `tsc`, then builds to `dist/` |
| `npm run preview` | Serves the production build locally |
| `npm run fetch-osm` | Rebuilds `src/data/campus.json` from the cached OSM response (add `-- --refresh` to download fresh data) |

**Dev tips**
- Add `?hour=21` to the URL to see the campus at 9 PM (any value from 0–24 works).
- In dev mode, `window.__verse` gives you the live `player`, `cam` and `renderer` objects in the browser console.

## Project layout

```
index.html              Page shell, welcome screen, and HUD markup
src/
  main.ts               Renderer, scene, day/night, game loop, UI wiring
  style.css             All styles
  data/campus.json      Baked OSM data (generated, but committed)
  world/
    campus.ts           Turns campus.json into meshes: buildings, paths, areas, trees
    collision.ts        2D collision against building footprints, using a grid
    geo.ts              Small geometry helpers (point-in-polygon, distances, seeded RNG)
    types.ts            Types for the campus data
  player/
    character.ts        Low-poly character and bicycle
    input.ts            Keyboard, mouse and touch input
  ui/
    minimap.ts          Minimap canvas
    labels.ts           Floating place labels
scripts/
  fetch-osm.mjs         OSM → campus.json pipeline
docs/
  DESIGN.md             Design doc and roadmap
```

**Coordinates:** everything is in **metres**, with the origin at the campus centroid. `x` points east and `z` points south.

## Contributing

Contributions are welcome, and you don't have to be a graphics programmer. Here are some ways to help:

- **Fix the map.** If a building is missing, has the wrong height, or has no name, fix it on [OpenStreetMap](https://www.openstreetmap.org/way/398144592). Then everyone benefits, including this game.
- **Write lines.** NPC chatter, campus memes, Hinglish and Gujarati one-liners.
- **Build landmarks.** The Main Gate, the LT façades, Kaka's, the OAT stage.
- **Write code.** NPCs, quests, multiplayer, performance work.

Read **[CONTRIBUTING.md](CONTRIBUTING.md)** for setup, conventions, and how to edit OpenStreetMap properly.

## Credits and attribution

- **Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)**, available under the [Open Database License (ODbL)](https://opendatacommons.org/licenses/odbl/). If you fork or deploy this project, keep the OSM attribution visible in the game. The welcome screen footer already shows it.
- Built with [Three.js](https://threejs.org/) and [Vite](https://vite.dev/).

## License

The code is released under the [MIT License](LICENSE). The map data in `src/data/campus.json` is © OpenStreetMap contributors and stays under the [ODbL](https://opendatacommons.org/licenses/odbl/).
