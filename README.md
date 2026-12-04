# Dead Freight

**A single-player 3D espionage adventure aboard a hijacked cargo ship.**

[Published edition](https://andygauk.github.io/Dead-Freight/) · [Release history](https://github.com/andygauk/Dead-Freight/releases) · [MIT licence](LICENSE)

![The operative stands on the rain-swept stern of the MV Blackwater](docs/screenshots/v4/stern.webp)

V5.2, **Licence to Think**, sends you aboard the MV Blackwater to rescue its crew and find out what happened to twelve passengers missing from the official roll. Open the case board with **I** to see which clues fit together and what you still need. Compare records in the field, question rescued crew, and use the field glass to verify cargo from a distance. The proof you bring to the bow determines which handoffs are available.

Noise, sightings, and discovered bodies still raise the danger level. The stern patrol’s spare radio gives you a way into the ship without attacking him. See the [V5 development report](docs/V5.md) for the new systems, scope comparisons, and test results. The [V4 report](docs/V4.md) documents the previous release.

## Play

Open the standalone HTML or the locally served static build in a desktop browser with WebGL 2. Select **New Operation** to hear Control’s briefing or read the transcript. Choose **Begin Insertion** whenever you’re ready. If the browser blocks mouse capture, select **Use Keyboard Camera** on the pause screen. Saves live in the current browser and origin. Use the same browser and file location when continuing a standalone game. V5.2 can resume V4 and V5 checkpoints available to the same origin. Balanced and High adjust render resolution when frame times rise. Low disables rain, searchlights, and dynamic shadows. The Camera motion setting controls optional camera roll and first-person head bob and defaults to zero when your system requests reduced motion.

| Action | Control |
| --- | --- |
| Move | W, A, S, D |
| Aim and turn | Mouse or arrow keys |
| Fire / steady aim | Left click / right click |
| Switch perspective | Space |
| Sprint / crouch | Shift / Ctrl |
| Interact / melee / reload | E / F / R |
| Use a stored health supply | H |
| Select weapon | 1–4 |
| Ship map / mission log / case board | M / Tab / I |
| Field glass | G after recovering a patrol radio |
| Optical zoom / steady optics | `[` and `]` or mouse wheel / X or right click |
| Pause or release the mouse | Esc |

With the Heron M7 equipped, **Space** cycles through third person, first person, and the scope. Pick up health supplies with **E** at any health level. **H** uses the oldest supply when injured, and the supply count carries forward with checkpoints.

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

Set `CHROME_BIN` to use an existing Chromium installation. The Chromium suite covers all five missions, both outcomes, a shot-free completion with patrol AI active, input and optics, guard escalation, device timing, and V4 checkpoint migration. Run `DEAD_FREIGHT_LIVE=0 npm test` to exercise the live relay at low alert with the same route. The static build is written to `dist/`. GitHub Actions tests and deploys changes from `main` to GitHub Pages.

## Project layout

- [`src/`](src/) contains the Three.js renderer, guard AI, controls, missions, HUD, and synthesized audio.
- [`art/`](art/) contains the editable Blender guard rig and the source for all character variants. From the repository root, run `blender -b -t 2 -P art/build_guard.py` to generate the original guard. Append `-- operative`, `-- deckhand`, `-- engineer`, `-- vale`, `-- response`, or `-- lookout` to export another rig. Use Blender 4.3.
- [`tests/`](tests/) contains the automated browser playthrough.

## Release history

| Release | Highlights |
| --- | --- |
| v5.0.0 | Intelligence dossier, crew conversations, cargo corroboration, field glass, and alternate handoffs |
| v4.0.0 | Skinned character roles, ship weather, danger-responsive audio, and visual debrief |
| [v3.0.0](https://github.com/andygauk/Dead-Freight/releases/tag/v3.0.0) | Arrow-key aiming, an editable Blender guard rig, guard perception driven by head turns, and GitHub Pages deployment |
| [v2.0.0](https://github.com/andygauk/Dead-Freight/releases/tag/v2.0.0) | Improved lighting and materials, adaptive render resolution, raw mouse input, and pointer-capture recovery |
| [v1.0.0](https://github.com/andygauk/Dead-Freight/releases/tag/v1.0.0) | Five-mission campaign, escalating danger, checkpoint saves, and a timed extraction |

See the [MIT licence](LICENSE) for reuse terms and [asset credits and licences](THIRD_PARTY_NOTICES.md) for the provenance of models, artwork, audio, and dependencies.
