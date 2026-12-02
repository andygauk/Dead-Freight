# Dead Freight

Dead Freight is a single-player 3D stealth-action game set aboard the MV Blackwater. Five missions take you from the stern to the crew deck, bridge, cargo maze, and bow. Rescue the captain, identify the suspect container, disarm its device, and signal for extraction.

## Play locally

Use Node.js 20.19 or newer and a desktop browser with WebGL 2, a keyboard, and a mouse.

```sh
npm ci
npm run dev
```

Open the local address Vite prints. Click **New Operation** to capture the mouse. The **arrow keys** turn and tilt the same camera. If the browser blocks mouse capture, choose **Use Keyboard Camera** from Pause. Press **Space** to skip the insertion cinematic or cycle cameras during play. **M** opens the deck map, **Tab** opens the mission log, and **Esc** pauses. Press **1** again while carrying a recovered service pistol to switch between pistols.

Shots, sprints, discoveries, and confirmed sightings affect the guards around you. Danger carries across missions. Crouch to reduce noise, use cover to break line of sight, and search fallen patrols for compatible ammunition. The game saves checkpoints to this browser's local storage.

Balanced and High automatically lower the 3D render resolution when frame times rise. The HUD keeps its native resolution. Mouse capture uses raw input when the browser supports it and falls back to standard pointer lock. If capture ends, resume from the pause screen.

## Build and deploy

```sh
npm run build
npm run preview
```

Serve the contents of `dist/` over HTTP or HTTPS. The build uses relative asset URLs and works from a static host or a subdirectory. The game runs entirely in the browser and uses browser storage for saves and settings.

## Verify

```sh
npm run check
npx playwright install chromium
npm test
```

Set `CHROME_BIN` to a local Chromium executable if one is already installed. The browser test builds the game, exercises the menus and pointer lock, traverses all five missions, checks disarming and extraction, then reloads the saved results.

## Guard model

[Blackwater guard](art/blackwater-guard.blend) is the editable Blender mesh and armature. The game shares one skinned GLB across guards and drives the joints from patrol and combat state. The head direction also sets the AI's vision cone.

To rebuild the mesh and the game asset with Blender 4.3, run `blender -b -t 2 -P art/build_guard.py` from the repository root.
