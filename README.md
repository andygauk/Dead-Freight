# Dead Freight

**A single-player 3D stealth game aboard a hijacked cargo ship.**

[Play Dead Freight](https://andygauk.github.io/Dead-Freight/) · [Release history](https://github.com/andygauk/Dead-Freight/releases) · [MIT licence](LICENSE)

![The operative stands on the rain-swept stern of the MV Blackwater](docs/screenshots/v4/stern.webp)

V4 brings new rigged characters, directional reactions, North Atlantic weather and a danger-responsive soundscape to the five-mission campaign. The [V4 development report](docs/V4.md) includes a visual comparison with V3 and the test results.

Board the MV Blackwater, recover the crew, and track a suspicious container through five linked missions. Noise, sightings, and discovered bodies raise a persistent danger level. Guards investigate, search, coordinate, and bring in reinforcements as the situation escalates.

| Stern insertion | Blackwater guard |
| --- | --- |
| ![Third-person view of the boarding deck with objective, map, and weapon indicators](docs/screenshots/stern-insertion.webp) | ![A rigged mercenary scans the deck beneath the Blackwater sign](docs/screenshots/blackwater-guard.webp) |

## Play

Open [Dead Freight](https://andygauk.github.io/Dead-Freight/) in a desktop browser with WebGL 2. Select **New Operation** and click the play area when prompted to capture the mouse. If the browser blocks mouse capture, select **Use Keyboard Camera** on the pause screen. Saves live in the current browser. Balanced and High adjust render resolution when frame times rise. Low disables rain, searchlights, and dynamic shadows. The Camera motion setting controls optional camera roll and first-person head bob and defaults to zero when your system requests reduced motion.

| Action | Control |
| --- | --- |
| Move | W, A, S, D |
| Aim and turn | Mouse or arrow keys |
| Fire / steady aim | Left click / right click |
| Switch perspective | Space |
| Sprint / crouch | Shift / Ctrl |
| Interact / melee / reload | E / F / R |
| Select weapon | 1–4 |
| Ship map / mission log | M / Tab |
| Pause or release the mouse | Esc |

## Develop locally

Use Node.js 22.12 or newer and npm.

```sh
npm ci
npm run dev
```

Open the local URL that Vite prints. To test or build the game:

```sh
npx playwright install chromium
npm test
npm run build
```

Set `CHROME_BIN` to use an existing Chromium installation. The browser playthrough covers all five missions, pointer capture, arrow-key aiming, guard perception, hit reactions, checkpoint recovery, and the exploration debrief. The static build is written to `dist/`. GitHub Actions tests and deploys changes from `main` to GitHub Pages.

## Project layout

- [`src/`](src/) contains the Three.js renderer, guard AI, controls, missions, HUD, and synthesized audio.
- [`art/`](art/) contains the editable Blender guard rig and the source for all character variants. From the repository root, run `blender -b -t 2 -P art/build_guard.py` to generate the original guard. Append `-- operative`, `-- deckhand`, `-- engineer`, `-- vale`, `-- response`, or `-- lookout` to export another rig. Use Blender 4.3.
- [`tests/`](tests/) contains the automated browser playthrough.

## Release history

| Release | Highlights |
| --- | --- |
| [v3.0.0](https://github.com/andygauk/Dead-Freight/releases/tag/v3.0.0) | Arrow-key aiming, an editable Blender guard rig, guard perception driven by head turns, and GitHub Pages deployment |
| [v2.0.0](https://github.com/andygauk/Dead-Freight/releases/tag/v2.0.0) | Improved lighting and materials, adaptive render resolution, raw mouse input, and pointer-capture recovery |
| [v1.0.0](https://github.com/andygauk/Dead-Freight/releases/tag/v1.0.0) | Five-mission campaign, escalating danger, checkpoint saves, and a timed extraction |

See the [MIT licence](LICENSE) for reuse terms and [asset credits and licences](THIRD_PARTY_NOTICES.md) for the provenance of models, artwork, audio, and dependencies.
