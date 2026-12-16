# Contributing to DA-IICT Verse

Thanks for wanting to help. DA-IICT Verse is a student-made, unofficial 3D playground of the DA-IICT campus. It's built on [OpenStreetMap](https://www.openstreetmap.org/) data. Students, alumni, OSM mappers, writers, and anyone who knows the campus can contribute.

This guide covers:

1. [Where the project is going](#where-the-project-is-going)
2. [Ways to contribute](#ways-to-contribute)
3. [Good first contributions](#good-first-contributions)
4. [Development setup](#development-setup)
5. [How the code works](#how-the-code-works)
6. [Fixing the map (OpenStreetMap)](#fixing-the-map-openstreetmap)
7. [Writing game content](#writing-game-content)
8. [Code conventions](#code-conventions)
9. [Pull request process](#pull-request-process)
10. [Ground rules](#ground-rules)

---

## Where the project is going

**The goal is a chill, walk-or-cycle sandbox of DA-IICT** that feels like campus to anyone who has lived there. There's no ending. You arrive as a Fresher at the Main Gate, find your hostel wing, make it to an LT on time, grab Maggi at Kaka's, and then roam freely, doing quests, racing, joining festivals, and hanging out.

Most players will open it from a WhatsApp or Instagram link, so it's **phones first**. Sharing happens through screenshots and easter eggs people talk about, not through accounts or online play.

Some principles guide the decisions:

- **Runs anywhere.** It's a static site plus plain Three.js. It must stay playable on a mid-range phone (target: 30 fps). Every feature should be judged by its cost in draw calls and bundle size.
- **Static only.** No backend, accounts, multiplayer, server leaderboards or chat. The only network calls allowed are free, keyless, CORS-open public APIs (such as Open-Meteo for weather), and each one needs a silent offline fallback.
- **Real campus, stylised look.** The layout comes from real OSM data, and the visuals are low-poly and warm. Accuracy matters more than detail.
- **Insider humour.** The content should make a DA-IICT student smile: Hinglish and Gujarati lines, campus memes, and real places. It should never be mean-spirited or target real people.
- **Original work.** We don't copy code, art, or text from other games.

### Roadmap

| Phase | Scope | Status |
|---|---|---|
| 1. Scaffold | Vite + TS + Three.js, sky, third-person character, touch joystick | Done |
| 2. Map pipeline | `fetch-osm.mjs` → `campus.json`; extruded buildings, path ribbons, instanced trees | Done |
| 3. Collision | Circle-vs-polygon against footprints, plus raycast camera walls | Done |
| 4. Landmarks and NPCs | Hand-built modules in `src/buildings/` (Main Gate, roads, water, academic blocks, LTs, hostels, Cafeteria and shops, SAC/OAT, sports); students and staff on the class-bell schedule; dogs, peacocks, squirrels and pigeons in `src/npc/` | Done (a final pass on the small leftover structures is still to come) |
| 5. Systems | First-day quest chain and side quests, ₹ wallet, XP levels (Fresher → Alumni), shops, races with local leaderboards, hostel-wing tally, achievements, full map with waypoints, photo mode, saving | Done |
| 6. Polish | Loading screen, mobile quality presets and settings sheet, live Gandhinagar weather (done); sounds and ambience, photo frames with story export (next) | Mostly done |
| 7. Festivals | Events engine (pick a fest from the Journal's 🎉 tab, HUD banner, map marker, NPC crowds) with stages for Synapse at the OAT, Navratri garba and Concours on the Ground | Done |
| 8. Identity and minigames | Easter eggs, cosmetics and wardrobe, garba / cricket / penalty minigames, more festival stages | Planned |

The detailed, up-to-date queue (with item sizes, owned files and status) is in **[docs/IDEAS.md](docs/IDEAS.md)**. Buildings are tracked in [docs/BUILDING_AGENTS.md](docs/BUILDING_AGENTS.md), and the game design is in [docs/DESIGN.md](docs/DESIGN.md).

---

## Ways to contribute

You don't need to write Three.js to help.

| If you are… | You could… |
|---|---|
| A DA-IICT student or alum | Report places that look wrong, suggest quests, write NPC lines, and tell us what's missing |
| An OSM mapper (or want to become one) | Add missing building names and heights on OpenStreetMap ([see below](#fixing-the-map-openstreetmap)) |
| A writer | Write chatter for students, Kaka, the guard, and the strict professor, plus quest text |
| A 3D or graphics person | Build signature landmarks from primitives, improve lighting and the sky, add water shaders |
| A web developer | Build HUD features, quests, minigames, festival stages, accessibility, and performance work |
| A tester | Play on your phone or laptop and file bugs with screenshots |

---

## Good first contributions

- **Name the unnamed buildings.** About 17 small structures on campus have no name in OSM. Fix them on OpenStreetMap.
- **Add building heights.** Only 22 of 52 buildings have `building:levels` set. If you know how many floors a building has, add the tag in OSM.
- **Write NPC lines.** Short and funny lines with real campus flavour. See [Writing game content](#writing-game-content).
- **Send photos of buildings that look wrong.** Many landmark details are guessed because no public photo exists. A phone photo of a facade, a name board or the Main Gate helps a lot.
- **Write loading tips.** One-line fresher tips for the loading screen go in `src/content/tips.ts`.
- **Add a mouse-sensitivity slider** to the ⚙️ settings sheet (`src/ui/settings.ts`).
- **Add sounds.** Footsteps, the class bell, peacock calls, crickets at night, rain (listen for the `verse:weather` event). Use small CC0 files and credit them (see [Adding audio](#adding-audio)).
- **Build a stage for a festival that doesn't have one.** Exam week, i.Fest, Uttarayan and Holi only get bunting today. See [Adding a festival stage](#adding-a-festival-stage).
- **Trim the main chunk.** The production build still warns that the main chunk is over 500 kB. Festival stages are already lazy-loaded; look for more that can be.

Look for issues labelled **`good first issue`** and **`help wanted`**. If you start something, comment on the issue so two people don't do the same work.

---

## Development setup

**Requirements:** Node.js **20.19+ or 22.12+**, npm, and a browser with WebGL2.

```bash
# 1. Fork the repo on GitHub, then:
git clone https://github.com/<your-username>/daiict-verse.git
cd daiict-verse
npm install

# 2. Run it
npm run dev            # http://localhost:5173

# 3. Before opening a PR
npm run build          # must pass: runs tsc type-check + vite build
```

Useful while developing:

- `?hour=<0-24>` in the URL overrides the IST clock, so `?hour=20` shows night and `?hour=18` shows dusk.
- `?weather=clear|rain|storm|fog`, `?event=<id>` (or `none`), `?quality=low|med|high|auto`, `?settings=1`, `?loading=hold` and `?animalSeed=<n>` force a state so you can test or screenshot it. The README lists them all.
- `?stats=1` shows FPS, draw calls and triangle count. `npm run shoot -- <slug|osmId|campus>` renders a building headlessly and prints its budget.
- `window.__verse` (dev only) exposes `player`, `cam` and `renderer`. For example, `__verse.player.x = 0` teleports you.
- `src/data/campus.json` is committed, so **you don't need network access to OSM** to work on the game.

---

## How the code works

```
OpenStreetMap ──(Overpass API)──▶ scripts/fetch-osm.mjs ──▶ src/data/campus.json
                                                                   │
                                                                   ▼
             src/world/campus.ts  (buildCampus) ──▶ merged meshes, solids, labels
                                                                   │
index.html ─▶ src/ui/loading.ts ─▶ src/main.ts (game loop) ◀── src/world/collision.ts
                                          │
src/player/input.ts ──────────────────────┤
                                          ├─▶ src/buildings/  (hand-built landmark modules)
                                          ├─▶ src/npc/        (students, staff, animals)
                                          ├─▶ src/world/weather.ts (live weather)
                                          ├─▶ src/systems/    (quests, wallet, shops, races, achievements,
                                          │                    festivals engine, quality presets)
                                          │      └─▶ src/events/ (festival stages, lazy-loaded)
                                          └─▶ src/ui/         (settings, minimap, full map, labels, photo,
                                                               radio, event banner, HUD)
```

**Startup.** `index.html` loads `src/ui/loading.ts` first, so the loading screen is up while the big main chunk (Three.js plus `campus.json`) downloads. It then imports `main.ts`, which reports its stages with `await loading.stage(...)` so the bar shows real progress.

**Coordinates.** Everything is in metres in a local frame. The origin is the campus centroid, `x` points **east**, and `z` points **south**. `y` is up. The fetch script projects lat/lon into this frame.

**Map pipeline (`scripts/fetch-osm.mjs`).**
- It queries Overpass for everything inside the campus boundary (OSM way [398144592](https://www.openstreetmap.org/way/398144592)) plus roads within 15 m of it. It tries several mirrors and retries on failure.
- It caches the raw response in `.cache/osm.json`, which is git-ignored.
- It stitches multipolygon relations into rings, projects them to metres, and sorts features into `buildings`, `areas` (pitch, water, wood, garden, parking), `paths`, `pois`, and the Main `gate`.
- Building height comes from `height`. Otherwise it uses `building:levels × 3.5 m`, and falls back to a default per building type.

```bash
npm run fetch-osm               # re-bake from the cache
npm run fetch-osm -- --refresh  # download fresh data from OSM
```

**World building (`src/world/campus.ts`).**
- Footprints become `ExtrudeGeometry`. Geometries that share a material are combined with `mergeGeometries`, which keeps draw calls low. **Please keep it this way.** A separate mesh per building would hurt mobile performance.
- Colours are per-vertex, chosen in `buildingColor()` by matching the building's name and type.
- Trees are `InstancedMesh`es, scattered with a seeded RNG (`mulberry32`) inside wood and garden areas. The seed keeps the layout the same on every load.
- `buildCampus()` returns `solids` (footprints for collision), `labels`, and `cameraBlockers`.

**Collision (`src/world/collision.ts`).** There's no physics engine. The player is a circle, and `resolve(x, z, r)` pushes it out of any building footprint and keeps it inside the campus boundary. A uniform grid of 16 m cells makes lookups cheap.

**Game loop (`src/main.ts`).** It handles input → camera-relative movement (sub-stepped so the scooter can't tunnel through walls) → collision → character animation → third-person camera (raycast against `cameraBlockers` so it doesn't clip into walls) → HUD → render. The day/night update runs every 30 seconds from IST time, and `weather.ts` layers rain, fog and storm on top of that sky each frame.

**Quality presets (`src/systems/quality.ts`).** Low, Medium and High set the pixel-ratio cap, shadows and shadow-map size, and the share of trees that get built. NPC and animal populations stay full at every tier. Auto guesses a tier from the device and steps down if measured FPS stays low. The choice is saved per device in `localStorage`. If your feature adds many instances, respect the tier's share.

**Festivals (`src/systems/events.ts`).** The player picks a fest in the Journal's 🎉 tab. While it's live, the engine shows the banner, marks the map, pulls part of the crowd there through `People.setCrowd`, and lazy-loads `src/events/<id>.ts` if one exists (otherwise it puts up bunting). Event definitions, dates and lines are in `src/content/events.ts`.

### Adding new systems

`main.ts` should stay small. Put new features in their own modules and call them from the loop:

- `src/buildings/<slug>.ts`: a hand-built landmark. It exports an `ItemModule` (see `src/buildings/types.ts`), claims the OSM ids it replaces, and is registered in `src/buildings/index.ts`. Use the parts in `kit.ts` and the props in `props.ts`, and check it with `npm run shoot -- <slug>`. Budget: 15,000 triangles and 6 draw calls or fewer per item.
- `src/npc/`: NPC agents and their state machines
- `src/events/<id>.ts`: a festival stage (see below)
- `src/content/`: all NPC chatter, quest, shop, achievement, festival and loading-tip text, kept separate from logic
- `src/systems/`: quests, wallet, XP, shops, races, achievements. Systems talk to each other through the typed event bus in `src/systems/bus.ts`.
- `src/ui/`: HUD panels and overlays
- `src/world/overrides.ts`: corrections to OSM data that can't or shouldn't be made upstream (see below)

Every feature should also add a **URL flag that forces its state** (like `?weather=rain` or `?event=navratri`) so it can be tested and screenshotted without waiting for the real conditions.

If you're unsure where something goes, open an issue or a draft PR and ask.

### Adding a festival stage

1. Make sure the fest has an entry in `src/content/events.ts` (id, name, icon, colour, place, daily window, crowd size, lines).
2. Create `src/events/<id>.ts` exporting `build(ctx: EventContext): EventStage | Promise<EventStage>` (types in `src/systems/events.ts`). The engine imports it only while the fest is live and disposes it when it ends, so it costs nothing the rest of the year.
3. Use `ctx.spot` and `ctx.setCrowd` to place the crowd, and merge or instance everything. Budget: fewer than 10 draw calls and under 2 ms per frame while live.
4. For minigame entry points, fire a cancelable `verse:minigame` window event (see `navratri.ts` and `concours.ts` for the contract) and show a fallback toast if nobody handles it.
5. Test with `?event=<id>` (add `&hour=21` for night).

### Adding audio

Only ship small, royalty-free (CC0) files in `public/audio/`, under 150 KB each, as ogg or mp3. List every source in `public/audio/SOURCES.md`. Lazy-load audio, and duck it while the radio is playing.

---

## Fixing the map (OpenStreetMap)

**The map in the game is only as good as OpenStreetMap.** If you fix a building on OSM, the fix shows up here the next time someone re-bakes the data, and it also helps every other app that uses OSM. Please fix things upstream whenever you can.

### Step by step

1. **Create a free account** at [openstreetmap.org](https://www.openstreetmap.org/user/new).
2. **Learn the basics.** The [iD editor walkthrough](https://learnosm.org/en/beginner/id-editor/) takes about 15 minutes. The built-in tutorial (Help → Walkthrough) is good too.
3. **Open the campus:** [openstreetmap.org/way/398144592](https://www.openstreetmap.org/way/398144592), then click **Edit**.
4. **Make your fix.** Common fixes for us:
   - Add `name=*` to unnamed buildings (for example `name=Kaka's Shop`).
   - Add `building:levels=*` (the number of floors above ground). This sets the height in the game.
   - Correct footprints, add missing buildings, footways, gardens, or courts.
   - Add individual trees as `natural=tree` nodes.
5. **Write a clear changeset comment**, for example *"Add building levels to DA-IICT hostel wings (local knowledge)"*.
6. **Re-bake and check in the game:**
   ```bash
   npm run fetch-osm -- --refresh
   npm run dev
   ```
   New edits can take a few minutes to reach the Overpass mirrors.
7. **Open a PR** with the updated `src/data/campus.json` and a link to your OSM changeset.

### OSM rules you must follow

- **Use your own knowledge** (walking around, counting floors) and the imagery layers built into the editor (Bing, Esri, and others).
- **Do not trace or copy from Google Maps or Google Earth, or any other source not explicitly licensed for OSM.** This is a copyright violation, and the OSM community will revert it. See [OSM's copyright guidance](https://wiki.openstreetmap.org/wiki/Copyright).
- Don't add private details (room numbers of individual people, security-sensitive information).
- Don't map things that don't exist. Don't add game-only stuff to OSM.

### When not to edit OSM

Some things belong in the game but not in OSM. Examples are a stylised height for one building, a game-only spawn point, or a hand-built landmark that replaces an OSM footprint. Put those in `src/world/overrides.ts` (create it if it doesn't exist yet) with a comment explaining why.

### Attribution

The data is © OpenStreetMap contributors under the [ODbL](https://www.openstreetmap.org/copyright). The attribution on the welcome screen must stay visible. Don't remove it.

---

## Writing game content

NPC lines, quest text, and signs are a big part of what makes this feel like DA-IICT.

- **Keep it short.** One line, readable in about 2 seconds.
- **Use the campus voice.** Hinglish and Gujarati are welcome, and so are real places, inside jokes, and exam-week pain.
- **Keep it kind.** Joke about situations (the 8 AM LT, the Cafeteria queue, Wi-Fi in the wings), not about real, identifiable people. Nothing casteist, communal, sexist, or otherwise hateful.
- **Use real places.** Use the names as they appear on campus so players recognise them.
- NPC chatter goes in `src/content/lines.ts`, grouped by speaker or mood. Quest, shop and achievement text goes in `src/content/quests.ts`.
- Festival names, dates and crowd chatter go in `src/content/events.ts`. Loading-screen tips go in `src/content/tips.ts`, and any controls they mention must match the real key bindings.
- Real-campus details that change (the events calendar, for example) are updated by hand in these files. A PR with the right dates is very welcome.
- **Mess menu:** edit `src/content/mess.ts`. Change the dishes for each day and meal, set `updated:` to today's date (YYYY-MM-DD), and fix the meal timings in `MEAL_HOURS` if they're wrong. After 14 days without an update, the game shows "menu may be old". Preview it with `?mess=lunch`, `?mess=sat:dinner` or `?mess=old`.

Not a coder? Open an issue with the **Content idea** template and paste your lines. Someone will wire them in.

---

## Code conventions

- **TypeScript, strict mode.** `npm run build` must pass with no type errors.
- **Plain Three.js.** Don't add React, a game engine, or a physics engine. Discuss any new runtime dependency in an issue first, because bundle size matters.
- **Performance first:**
  - Merge static geometry. Use `InstancedMesh` for anything repeated (trees, lamps, benches, NPCs).
  - Use cheap materials (`MeshLambertMaterial`, `MeshToonMaterial`). Avoid `MeshStandardMaterial` on large surfaces.
  - Don't allocate objects (such as `new Vector3()`) inside the game loop. Reuse scratch objects.
  - Test on a phone, or at least in Chrome DevTools' mobile emulation with CPU throttling.
- **Determinism.** Procedural world placement (trees, puddles) uses the seeded `mulberry32` RNG, not `Math.random()`, so the campus looks the same for everyone and bugs are easy to reproduce. Things that are random on purpose, like animal spots, should take a seed flag (`?animalSeed=<n>`).
- **Lazy-load heavy things** with `import()`: festival stages, minigames, audio.
- **Save data.** New fields in `SaveData` (`src/systems/save.ts`) must be optional so old saves still load. Per-device settings (like quality) go straight to `localStorage` instead.
- **Units are metres, and the frame is x = east, z = south.** Note the axis in comments when it isn't obvious.
- **Style.** Follow the existing code: 2-space indent, single quotes, semicolons, short focused modules, and comments that explain *why*. There's no linter or formatter config yet. If you'd like to add Prettier or ESLint, open an issue.
- **Don't commit** `dist/`, `.cache/`, `node_modules/`, or secrets.

---

## Pull request process

1. **Open or find an issue first** for anything bigger than a small fix, so we can agree on the approach.
2. **Create a branch** from `main`: `feat/landmark-main-gate`, `fix/collision-lt2`, `map/hostel-levels`, `content/kaka-lines`.
3. **Keep PRs focused.** One feature or fix per PR. Don't mix big `campus.json` re-bakes with unrelated code changes.
4. **Run `npm run build`** and play through the change locally.
5. **For anything visual, add screenshots or a short clip** to the PR. Before/after shots help a lot.
6. **Write a clear description:** what changed, why, and how to test it. Link the issue (`Closes #12`).
7. **Commit messages:** use a short imperative summary, for example `Add instanced path lamps that turn on at night`.

A maintainer will review your PR. Expect comments, which are normal and not a judgement on you. Once approved, it gets merged.

---

## Ground rules

- **Be respectful.** This is a friendly student project. Be kind in issues, PRs, and reviews. Harassment or discrimination of any kind won't be tolerated.
- **Keep it unofficial and safe.** Don't use official DA-IICT / DAU logos or imply endorsement. Don't add anything that exposes security-sensitive details about the campus.
- **Respect licences.** Only contribute code and assets you have the right to share. Don't copy from other games. Credit third-party assets and make sure their licences allow it.
- **Licensing of contributions.** By contributing, you agree your code is released under the project's [MIT License](LICENSE). Map data stays under the ODbL.

---

Questions? Open an issue with the **question** label. Welcome aboard, fresher.
