# Risala Battle Design · على خُطى الرسالة

> A tactical **battle-design** game set at the dawn of Islam. You don't shoot your way through an arena: you prepare the community,
> design the battle lines, read the terrain and hold your ranks — across a 14-chapter story arc that runs from Makkah to Badr and back.
>
> لعبة تكتيكية عربية لتصميم المعركة في بواكير الإسلام: الإعداد والصبر والصفوف وآداب الحرب، لا القتال العشوائي.

<p align="center">
  <img src="docs/screenshots/makkah-plaza.jpg" width="48%" alt="Makkah plaza with the Kaaba, market stalls and crowds">
  <img src="docs/screenshots/stable-medina.jpg" width="48%" alt="Medina street with animated horses and villagers">
</p>
<p align="center">
  <img src="docs/screenshots/final-scene.jpg" width="48%" alt="Closing scene: the army enters Makkah">
  <img src="docs/screenshots/campaign-ui.jpg" width="48%" alt="Campaign and formation designer UI">
</p>

## Why it is not a battle royale

* **Story first.** 14 chapters follow the arc of the film *The Message*: steadfastness in Makkah, the Hijra, building the mosque, organising the community,
  training, taming horses, scouting, the march and finally the three-wave test at Badr.
* **Preparation decides the fight.** Morale, discipline, supplies, drills, mosque level and horse bond all feed the battle formula.
* **Design the formation.** Place front line, archers, flanks, reserves and cavalry on a terrain grid; see *why* a line holds or breaks.
* **Chivalry is a mechanic.** *Adab al-harb* (rules of engagement) changes the outcome; friendly fire drains your power.
* **Respectful by design.** No depiction of the Prophet or the Companions. People are anonymous and faceless.

## Features

| Area | What you get |
|---|---|
| Campaign | 14 chapters, per-chapter missions, free chapter navigation, autosave, auto-played finale |
| Formation designer | Terrain grid, 5 unit types, 3 enemy waves + a skirmish, per-lane reports with reasons |
| 3D open field | ~400 m² of desert with Makkah and Medina quarters, wells, oasis, enemy camp, minimap and objective markers |
| Roles | Commander, soldier, cavalry, builder mini-games (hold the line, timing, supplies) |
| Field missions | Collect water/logs, visit places, build wall segments, persuade volunteers, hunt wildlife, archery |
| Combat | Enemy javelins and archers, volunteers shoot back, a "power" meter rewards hits on enemies and punishes friendly fire |
| Mounts | Ride horses, donkeys and camels |
| Audio | Procedural desert wind and drums, intermittent, spatial cues |
| Mobile | Touch joystick, look pad, auto-turn, graphics quality (low / mid / high), Android WebView wrapper |

## Quick start

```bash
npm install
npm run fetch-assets   # downloads the CC0 textures, sky and animated models (see ASSETS.md)
npm run build          # bundles web/src/world.src.js -> web/world.js
npm run serve          # http://localhost:8910/index.html
```

The game also runs **without** the assets: it falls back to procedural textures, a procedural sky and simple procedural animals/people.

### Controls

| | Desktop | Touch | Gamepad |
|---|---|---|---|
| Move / turn | W S · A D | left stick | left stick |
| Look | mouse | drag right side · ⟲ ⟳ | right stick |
| Sprint / jump | Shift · Space | ركض · قفز | stick click · A |
| Interact / shoot | E · F | تفاعل · رمي | X · RT |
| Map | M | tap the minimap | — |

## Architecture

```
web/
  index.html      campaign + formation designer (vanilla JS)
  campaign.js     chapter layer: missions, save, navigation, waves
  cine.js         cutscene player with cross-fades into the game
  world.html      3D field shell
  src/world.src.js  Three.js world: terrain, towns, crowds, animals, combat, riding, quality levels
tools/fetch-assets.mjs   downloads and trims the CC0 assets
android/          no-Gradle WebView wrapper (aapt2 + javac + d8 + apksigner)
docs/DESIGN.md    campaign structure and mechanics
```

State is shared between pages through `localStorage` (`bd_save`, `bd_camp`, `bd_world`, `bd_cmd`, `bd_quality`, `bd_power`).

## Android

`android/build.ps1` builds a signed APK without Gradle (Windows + Android SDK build-tools + Android Studio JBR). The app serves the game from its
assets through a virtual secure origin so WebGL, audio and storage work offline.

## Status and roadmap

Prototype. Next: simplified collision for crowds, more chapter variety to reach a full hour of play, richer enemy AI, localisation.

## License

Code: [MIT](LICENSE). Third-party assets: see [ASSETS.md](ASSETS.md).
