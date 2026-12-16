# DA-IICT Verse

**DA-IICT, in your browser.** Walk or cycle around a 3D version of the DA-IICT campus in Gandhinagar. The campus is built from real [OpenStreetMap](https://www.openstreetmap.org/way/398144592) data, and the day and night follow real IST time. You don't need to sign up or install anything.

> An unofficial, student-made campus playground. It is not affiliated with or endorsed by DA-IICT / Dhirubhai Ambani University.

The recipe is simple: OpenStreetMap footprints turned into low-poly 3D buildings, a third-person character, and a campus full of students, animals, quests and races.

---

## What works today

**The campus**
- **The real layout.** It has 52 buildings from OpenStreetMap, plus paths, gardens, woods, the Ground, the courts, the Lotus Pond and the perimeter wall.
- **Hand-built landmarks.** The signature places are modelled from photos, not just extruded footprints:
  - **Main Gate:** pillars, arch, DA-IICT and DAU logos, security cabin and boom barrier.
  - **Roads and paths:** kerbs, a median, speed breakers, zebra crossings and streetlights.
  - **Water:** the Lotus Pond with lotus flowers and animated water, the square pond and the two wells.
  - **Academic:** Admin, the Resource Centre, Faculty Blocks 1–4, the CEP Block and Lab Building (with walkable courtyards) and LT1–3.
  - **Hostels:** boys' wings A–H, Block L & M, and the House of Residence Women.
  - **Student life:** the Cafeteria, NesCafe, the clinic and the campus shops, plus SAC1, SAC2 and the OAT stage.
  - **Sports:** the Ground with goalposts and a cricket pitch, the basketball and volleyball courts, and floodlights.
- **Campus props.** Lamp posts, benches, planters, cycle stands, parked cycles and bikes, water tanks and solar panels. Windows and lamps glow at night.

**Moving around**
- **Walk or cycle.** Move with WASD or the arrow keys, hold Shift to run, and press `C` to hop on the cycle. Drag to look around and scroll to zoom.
- **Touch controls.** On phones and tablets, a virtual joystick moves you and dragging on the right side looks around.
- **Collision.** You can't walk through buildings or past the campus wall, and the camera doesn't clip through walls.

**A living campus**
- **Real IST day/night.** The sky, sun and lighting follow the actual time in Gandhinagar.
- **Students and staff.** Students follow the class-bell schedule between the hostels, LTs, labs, the Resource Centre and the Cafeteria. Staff include the gate guard, Kaka, canteen staff and a strict professor. They talk in speech bubbles with Hinglish and Gujarati campus lines.
- **Campus animals.** Dogs, peacocks, squirrels and pigeons wander around and run away if you get too close.

**Game systems**
- **Quests.** The first-day chain (the guard checks your ID, you find your hostel wing, attend a lecture, then eat lunch) unlocks free roam. Side quests include Maggi at Kaka's, library hours, golden hour at the Lotus Pond, a Faculty Block tour, a NesCafe night-owl run and Synapse rehearsal at the OAT.
- **Levels and ₹ wallet.** Earn XP and pocket money to go from Fresher to Sophomore, Junior, Senior and Alumni.
- **Campus shops.** Buy food at the Cafeteria, Kaka's Shop, NesCafe, the Amul Parlour, the Juice Centre, Laxmi Bakery and Kool Cafe: thali, cutting chai, Maggi, bun maska, lassi, sugarcane juice and more.
- **Races.** The Bell sprint (from your wing to an LT before the bell) and the Gate dash (from the Main Gate to the Cafeteria), on foot or by cycle. Each has a leaderboard of your best times, and there's a daily hostel-wing tally.
- **Achievements.** 15 of them, from *First Steps* and *Maggi Monk* to *Wing Pride* and *Alumni*.
- **Saving.** Progress, wallet, quests and your character are saved in your browser.

**HUD and extras**
- **Minimap and full campus map.** Press `M` for the full map, with a waypoint to wherever you pick. The HUD shows where you are ("You're near: Cafeteria") and floating building names.
- **Journal.** Press `J` to see your quests and achievements. Press `E` to talk, shop or start a race.
- **Photo mode.** Press `P` to take a picture of the campus with a caption, and download it as a PNG.
- **Campus radio.** Press `R`, or tap 📻 in the top bar, to play Gujarati music. **Desi Dhamaka** plays garba, dayro and folk (Char Char Bangdi, Kinjal Dave, Geeta Rabari), and **Gujarati FM** plays everyday Gujarati hits (Khalasi, Vhalam Aavo Ne, Chhello Divas). Songs stream from official YouTube uploads, so no audio ships with the game.
- **Your own character.** Pick a name and your shirt, skin and pants colours.

### Controls

| Key | Action |
|---|---|
| WASD / arrows | Move |
| Shift | Run (or pedal faster) |
| Drag / scroll | Look around / zoom |
| `C` | Get on or off the cycle |
| `E` | Interact: talk, shop, start a race |
| `J` | Journal |
| `M` | Full map |
| `P` | Photo mode |
| `R` | Radio |
| `Esc` | Close the map, photo or menus |

## Where it's headed

DA-IICT Verse is meant to be a **chill sandbox**. There's no ending: you wander, do quests, race, and hang out. You start as a **Fresher** at the Main Gate and level up to Alumni.

| Phase | What | Status |
|---|---|---|
| 1 | Scaffold: renderer, sky, third-person player, touch joystick | Done |
| 2 | OSM map pipeline: buildings, paths, areas, trees | Done |
| 3 | Collision against footprints and camera walls | Done |
| 4 | Hand-built landmarks, NPC students and staff, campus animals | Done (a final pass on the small leftover structures is still to come) |
| 5 | Quests (first-day chain), ₹ wallet, XP levels, shops, races, achievements, full map | Done |
| 6 | Polish: sounds, loading screen, mobile performance, live weather | Up next |
| 7 | Campus events (Synapse, Navratri garba, Exam week), minigames, cosmetics | Planned |
| 8 | Multiplayer: presence, name tags, chat, online count | Later |

Good places to start helping are listed in **[CONTRIBUTING.md](CONTRIBUTING.md#good-first-contributions)**.

## Tech stack

| Part | What we use |
|---|---|
| Rendering | [Three.js](https://threejs.org/) (plain, with no React or game engine) |
| Language and build | TypeScript + [Vite](https://vite.dev/) |
| Map data | [OpenStreetMap](https://www.openstreetmap.org/), fetched once via the [Overpass API](https://wiki.openstreetmap.org/wiki/Overpass_API) and baked into `src/data/campus.json` |
| Physics | None. We use a hand-written 2D circle-vs-polygon collision check |

There are no runtime map requests and no backend. The whole game is a static site.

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
| `npm run shoot -- <slug\|osmId\|campus>` | Renders screenshots of one building module (or the whole campus) in a headless browser and prints its triangle and draw-call counts |

**Dev tips**
- Add `?hour=21` to the URL to see the campus at 9 PM (any value from 0–24 works).
- Add `?stats=1` to show FPS, draw calls and triangle count.
- Add `?view=<slug|osm id|campus>&angle=front|side|back|oblique|top` to frame the camera on one building.
- In dev mode, `window.__verse` gives you the live `player`, `cam` and `renderer` objects in the browser console.

## Project layout

```
index.html              Page shell, welcome screen, and HUD markup
src/
  main.ts               Renderer, scene, day/night, game loop, UI wiring
  style.css             Global styles
  data/campus.json      Baked OSM data (generated, but committed)
  world/                campus.json → meshes (buildings, paths, areas, trees), collision, geometry helpers
  buildings/            Hand-built landmark modules, one per item (main-gate, water, cep-block, boys-hostels, …)
    kit.ts              Shared building parts: prisms, windows, parapets, stairs, signs, water tanks, solar panels
    props.ts            Instanced props: lamps, benches, planters, cycles, bikes, AC units
    index.ts            Registry of the modules
  player/               Character, bicycle, keyboard/mouse/touch input
  npc/                  Students and staff (bell schedule, walk graph) and campus animals
  systems/              Quests, levels and wallet, shops, races, achievements, markers, saving
  content/              All game text: NPC lines, quests, shops, achievements
  audio/                Radio stations
  ui/                   Minimap, full map, labels, waypoint, speech bubbles, photo mode, radio, systems HUD
scripts/
  fetch-osm.mjs         OSM → campus.json pipeline
  shoot.mjs             Headless screenshot and budget tool
```

**Coordinates:** everything is in **metres**, with the origin at the campus centroid. `x` points east and `z` points south.

## Contributing

Contributions are welcome, and you don't have to be a graphics programmer. Here are some ways to help:

- **Fix the map.** If a building is missing, has the wrong height, or has no name, fix it on [OpenStreetMap](https://www.openstreetmap.org/way/398144592). Then everyone benefits, including this game.
- **Write lines.** NPC chatter, campus memes, Hinglish and Gujarati one-liners.
- **Refine landmarks.** Share photos of buildings that look off, or improve their modules in `src/buildings/`.
- **Write code.** Sounds, events, minigames, performance work.

Read **[CONTRIBUTING.md](CONTRIBUTING.md)** for setup, conventions, and how to edit OpenStreetMap properly.

## Credits and attribution

- **Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)**, available under the [Open Database License (ODbL)](https://opendatacommons.org/licenses/odbl/). If you fork or deploy this project, keep the OSM attribution visible in the game. The welcome screen footer already shows it.
- Built with [Three.js](https://threejs.org/) and [Vite](https://vite.dev/).

## License

The code is released under the [MIT License](LICENSE). The map data in `src/data/campus.json` is © OpenStreetMap contributors and stays under the [ODbL](https://opendatacommons.org/licenses/odbl/).
