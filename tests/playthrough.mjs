import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { chromium } from 'playwright';
import { build } from 'vite';

const dist = await mkdtemp(join(tmpdir(), 'dead-freight-test-'));
const baseUrl = new URL('https://dead-freight.test/Dead-Freight/');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2', '.woff': 'font/woff', '.mp3': 'audio/mpeg' };
let browser;
try {
  await build({
    logLevel: 'error',
    build: { outDir: dist, emptyOutDir: true },
    plugins: [{
      name: 'playthrough-fixture',
      enforce: 'pre',
      transform(source, id) {
        if (!id.endsWith('/src/main.ts')) return;
        assert(source.includes('try { new Game(); }'), 'game entry point changed');
        return source.replace('try { new Game(); }', 'try { globalThis.testGame = new Game(); }');
      },
    }],
  });
  browser = await chromium.launch({
    executablePath: process.env.CHROME_BIN || undefined,
    args: ['--enable-webgl', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
  });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  // Serve the static build through the browser fixture without a network listener.
  await page.route(baseUrl.href + '**', async route => {
    const path = new URL(route.request().url()).pathname.slice(baseUrl.pathname.length) || 'index.html';
    try { await route.fulfill({ contentType: types[extname(path)], body: await readFile(join(dist, path)) }); }
    catch { await route.fulfill({ status: 404, body: 'Missing test asset' }); }
  });
  await page.addInitScript(() => {
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = callback => {
      if (callback === window.testGame?.frame) return 0;
      return raf(callback);
    };
  });
  await page.goto(baseUrl.href);
  assert.equal(await page.evaluate(() => document.getElementById('unsupported').hidden), true, errors.join(' / '));
  await page.getByRole('heading', { name: /DEAD\s*FREIGHT/i }).waitFor();
  const art = await page.evaluate(async () => {
    const image = new Image();
    image.src = './night-watch.webp';
    await image.decode();
    return image.naturalWidth;
  });
  assert(art > 1000);
  if (process.env.DEAD_FREIGHT_SHOTS) await page.screenshot({ path: '/tmp/dead-freight-menu.png' });
  await page.getByRole('button', { name: 'Controls', exact: true }).click();
  await page.getByText('Cycle perspective').waitFor();
  await page.getByText('Mouse / ↑ ↓ ← →', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByLabel('Graphics quality').selectOption('Low');
  await page.getByLabel('Camera motion').fill('0');
  assert.equal(await page.locator('#motionOut').textContent(), '0%');
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.evaluate(() => {
    const canvas = testGame.renderer.domElement;
    const request = canvas.requestPointerLock.bind(canvas);
    window.captureAttempts = [];
    canvas.requestPointerLock = options => {
      window.captureAttempts.push(Boolean(options?.unadjustedMovement));
      if (options?.unadjustedMovement) return Promise.reject(new DOMException('Raw input unavailable', 'NotSupportedError'));
      return request();
    };
  });
  await page.getByRole('button', { name: 'New Operation' }).click();
  await page.getByRole('heading', { name: 'Mission Briefing' }).waitFor();
  await page.getByText('This is Control.', { exact: false }).waitFor();
  assert.equal(await page.evaluate(() => document.pointerLockElement), null);
  assert.equal(await page.evaluate(() => localStorage.getItem('dead-freight.checkpoint.v2')), null);
  const briefingAudio = page.locator('.briefing-content audio');
  const briefingTrack = await briefingAudio.elementHandle();
  await page.waitForFunction(track => track.currentTime > 0 && !track.paused, briefingTrack);
  await page.keyboard.press('Escape');
  assert.equal(await briefingTrack.evaluate(track => track.paused), true);
  await page.getByRole('button', { name: 'New Operation' }).click();
  const skippedTrack = await briefingAudio.elementHandle();
  await page.waitForFunction(track => track.currentTime > 0 && !track.paused, skippedTrack);
  await page.getByRole('button', { name: 'Begin Insertion' }).click();
  assert.equal(await skippedTrack.evaluate(track => track.paused), true);
  await page.keyboard.press('Space');
  await page.waitForFunction(() => document.pointerLockElement?.tagName === 'CANVAS');
  assert.deepEqual(await page.evaluate(() => window.captureAttempts), [true, false]);
  await page.waitForFunction(() => {
    const guard = testGame.guardList[0];
    return guard?.figure.root.getObjectByName('Blackwater_Mercenary')?.isSkinnedMesh;
  });
  await page.waitForFunction(() => {
    const g = window.testGame;
    const skinned = (figure, name) => figure.root.getObjectByName(name)?.isSkinnedMesh;
    return skinned(g.spy, 'Blackwater_Operative')
      && skinned(g.guardList.find(guard => guard.role === 'response').figure, 'Blackwater_Response')
      && skinned(g.guardList.find(guard => guard.role === 'lookout').figure, 'Blackwater_Lookout')
      && ['Blackwater_Engineer', 'Blackwater_Deckhand', 'Captain_Vale'].every((name, i) => skinned(g.hostages[i].figure, name));
  });
  const initialAim = await page.evaluate(() => ({
    yaw: testGame.save.yaw, pitch: testGame.pitch, x: testGame.save.x, z: testGame.save.z,
  }));
  await page.keyboard.down('ArrowRight');
  await page.keyboard.down('ArrowUp');
  const keyAim = await page.evaluate(() => {
    testGame.simulate(.10);
    return { yaw: testGame.save.yaw, pitch: testGame.pitch, x: testGame.save.x, z: testGame.save.z };
  });
  await page.keyboard.up('ArrowRight');
  await page.keyboard.up('ArrowUp');
  assert(keyAim.yaw < initialAim.yaw - .12 && keyAim.pitch > initialAim.pitch + .10);
  assert.deepEqual([keyAim.x, keyAim.z], [initialAim.x, initialAim.z]);
  await page.evaluate(() => {
    const { camera, renderBudget, world } = testGame;
    const check = (value, note) => { if (!value) throw new Error(note); };
    const yaw = testGame.save.yaw;
    const pitch = testGame.pitch;
    const before = camera.position.clone();
    window.dispatchEvent(new MouseEvent('mousemove', { movementX: 120, movementY: -24 }));
    testGame.updateCamera(0);
    check(Math.abs(testGame.save.yaw - yaw) > .25 && camera.position.distanceTo(before) > .5,
      'Mouse turn reaches the shoulder camera on the same update even with no elapsed time');
    testGame.save.yaw = yaw;
    testGame.pitch = pitch;
    testGame.updateCamera(0, true);

    const fullRatio = renderBudget.pixelRatio(1920, 1080, 1, 'Balanced');
    let lowered = false;
    for (let t = 40; t < 2700; t += 40) lowered = renderBudget.observe(t, true, 'Balanced') || lowered;
    check(lowered && renderBudget.pixelRatio(1920, 1080, 1, 'Balanced') < fullRatio, 'Slow frames reduce drawing-buffer size');
    renderBudget.reset();
    const lightCount = () => world.scene.children.filter(object => object.isPointLight && object.visible).length;
    world.update(1, .016, 0, 'Balanced', camera.position);
    const count = lightCount();
    world.update(2.7, .016, 4, 'Balanced', camera.position.clone().set(8, 1.7, -41));
    check(lightCount() === count && count === 5, 'Crossing compartments and alarm changes keep the same shader light counts');
    world.update(2.8, .016, 4, 'Low', camera.position);
    check(!world.weather.rain.visible, 'Low graphics omit precipitation');
    world.update(2.9, .016, 4, 'Balanced', camera.position.clone().set(0, -2, 23));
    check(!world.weather.rain.visible, 'Crew deck shelters the camera from precipitation');
    world.update(3, .016, 4, 'Balanced', camera.position.clone().set(0, 2, 34));
    check(world.weather.rain.visible, 'Exposed weather deck renders precipitation');
    document.exitPointerLock();
  });
  await page.getByText('Mouse capture ended. Resume to recapture it.').waitFor();
  await page.getByRole('button', { name: 'Resume Operation' }).click();
  await page.waitForFunction(() => document.pointerLockElement?.tagName === 'CANVAS');
  await page.keyboard.press('Space');
  assert.equal(await page.evaluate(() => testGame.perspective), 1);
  await page.keyboard.press('Space');
  assert.equal(await page.evaluate(() => testGame.perspective), 2);
  await page.keyboard.press('Space');
  assert.equal(await page.evaluate(() => testGame.perspective), 0);
  await page.keyboard.press('m');
  await page.getByRole('heading', { name: 'Ship Map' }).waitFor();
  await page.getByRole('button', { name: 'Bridge deck' }).click();
  assert.equal(await page.evaluate(() => testGame.mapDeck), 2);
  await page.getByRole('button', { name: 'Close Map' }).click();
  await page.keyboard.press('Tab');
  await page.getByRole('heading', { name: 'Mission Log' }).waitFor();
  await page.getByRole('button', { name: 'Return to Operation' }).click();
  if (process.env.DEAD_FREIGHT_SHOTS) {
    await page.evaluate(() => {
      testGame.simulate(.016);
      testGame.world.update(1, .016, 0, 'Balanced', testGame.camera.position);
      testGame.renderer.clear();
      testGame.renderer.render(testGame.world.scene, testGame.camera);
    });
    await page.screenshot({ path: '/tmp/dead-freight-game.png' });
    await page.evaluate(() => {
      const g = testGame;
      g.camera.position.set(1.52, 1.52, 32.06);
      g.camera.lookAt(0, 1.19, 34);
      g.renderer.render(g.world.scene, g.camera);
      document.getElementById('hud').hidden = true;
    });
    await page.screenshot({ path: '/tmp/dead-freight-operative.png' });
    await page.evaluate(() => {
      document.getElementById('hud').hidden = false;
      testGame.updateCamera(0, true);
    });
    const orientation = await page.evaluate(() => {
      const g = testGame;
      const guard = g.guardList[0];
      const oldYaw = guard.figure.root.rotation.y;
      guard.figure.root.rotation.y = Math.PI;
      guard.figure.turnHead(-.39);
      g.spy.root.visible = false;
      g.camera.position.set(guard.position.x + .75, 1.57, guard.position.z + 2.25);
      g.camera.lookAt(guard.position.x, 1.47, guard.position.z);
      g.world.update(1, .016, 0, 'Balanced', g.camera.position);
      g.renderer.render(g.world.scene, g.camera);
      document.getElementById('hud').hidden = true;
      return oldYaw;
    });
    await page.screenshot({ path: '/tmp/dead-freight-guard-in-game.png' });
    await page.evaluate(oldYaw => {
      const guard = testGame.guardList[0];
      guard.figure.root.rotation.y = oldYaw;
      guard.figure.turnHead(guard.headYaw);
      document.getElementById('hud').hidden = false;
      testGame.updateCamera(0, true);
    }, orientation);
  }
  const playthrough = ({ quiet, live }) => {
    const g = window.testGame;
    function check(value, text) { if (!value) throw new Error(text); }
    function go(x, z, label) {
      const elapsed = g.activeClock;
      g.keys.clear();
      g.keys.add('KeyW');
      if (quiet && g.save.mission === 0) g.keys.add('ControlLeft');
      if (quiet && live && g.save.mission !== 0) g.keys.add('ShiftLeft');
      for (let i = 0; i < 1300; i++) {
        const dx = x - g.save.x, dz = z - g.save.z, distance = Math.hypot(dx, dz);
        if (distance < .045) break;
        g.save.yaw = Math.atan2(-dx, -dz);
        const step = Math.min(.04, distance / (g.keys.has('ShiftLeft') ? 6.75 : 4.1));
        if (quiet && (g.save.mission === 0 || live)) {
          g.simulate(step);
          check(g.playing, `Operative down during ${label} (${g.save.x.toFixed(1)}, ${g.save.z.toFixed(1)}, danger ${g.save.danger}, ${g.activeClock.toFixed(1)}s)`);
        } else g.move(step);
      }
      g.keys.clear();
      if (!quiet) g.activeClock = elapsed;
      check(Math.hypot(x - g.save.x, z - g.save.z) < .13, `Blocked at ${label}: ${g.save.x.toFixed(2)}, ${g.save.z.toFixed(2)}, deck ${g.save.deck}, ramp ${g.currentRamp}`);
    }
    function interact(id, x, z) {
      g.save.yaw = Math.atan2(g.save.x - x, g.save.z - z);
      g.updateCamera(.1, true);
      g.updateInteraction();
      check(g.interaction?.id === id, `Expected ${id}; got ${g.interaction?.id} at ${g.save.x}, ${g.save.z} deck ${g.save.deck}`);
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE' }));
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyE' }));
    }
    const click = (selector) => {
      const button = document.querySelector(selector);
      check(button && !button.disabled, `Expected enabled button ${selector}`);
      button.click();
    };
    const closeCase = () => click('[data-action="resume"]');
    const choice = value => click(`[data-action="case-choice"][data-value="${value}"]`);
    const question = id => click(`[data-action="question"][data-value="${id}"]`);
    g.keyboardCamera = true;
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyI' }));
    check(document.querySelector('.case-clues').textContent.includes('Missing · Patrol radio intercept'), 'Opening case board identifies the first missing clue');
    check(document.querySelectorAll('.case-question').length === 1, 'Later questions follow discoveries');
    closeCase();
    const guard = g.guardList[0];
    if (quiet) {
      go(-5.52, 34.3, 'port locker');
      interact('spareRadio', -6.63, 34);
      go(-5.58, 32.09, 'clear the locker');
      check(!guard.dead && g.save.stats.shots === 0 && g.save.caseFile.evidence.includes('radio') && g.save.danger === 0, 'The spare lets the operative leave the stern patrol undisturbed');
    } else {
      g.perspective = 1;
      g.save.yaw = Math.atan2(g.save.x - guard.position.x, g.save.z - guard.position.z);
      g.pitch = 0;
      g.updateCamera(.1, true);
      g.fire();
      check(guard.dead && g.save.stats.hits === 1 && g.save.mags.hush === 7, 'Suppressed pistol headshot');
      const fallAngle = () => Math.max(Math.abs(guard.figure.body.rotation.x), Math.abs(guard.figure.body.rotation.z));
      const start = fallAngle();
      guard.figure.animate(g.activeClock + .42, 0, false, false, 0, 0, true, .08);
      const middle = fallAngle();
      guard.figure.animate(g.activeClock + .76, 0, false, false, 0, 0, true, .08);
      check(middle > start + .2 && fallAngle() > middle + .35, 'Defeat blends from standing to a settled pose');
      go(guard.position.x, guard.position.z + 1.23, 'stern patrol');
      interact('radio', guard.position.x, guard.position.z);
      check(g.save.mission === 1 && g.checkpoint.flags.includes('radio'), 'Radio checkpoint');
      const infantry = g.items.find(item => item.id === 'loot-stern');
      interact(infantry.id, infantry.x, infantry.z);
      check(g.save.reserve['9 mm'] === 22, 'Compatible ammunition only');
      g.select(0);
      check(g.equipped === 'sidearm', 'Service pistol selection');
      g.reload();
      g.activeClock += 2;
      g.simulate(.016);
      check(g.save.mags.sidearm === 12 && g.save.reserve['9 mm'] === 10, 'Scarce reload');
      g.select(0);
      go(0, 31, 'aft crossing');
    }
    go(-10.65, 32.09, 'crew access');
    interact('crewAccess', -10.65, 30.5);
    go(-10.65, 22.61, 'crew staircase');
    check(g.save.deck === 1, 'Entered crew deck');
    if (!quiet || !live) {
      go(-9.1, 22.61, 'clear the stairs');
      go(-9.1, 24.54, 'galley entrance');
      go(-6.65, 24.54, 'galley watch board');
      if (quiet) {
        interact('watchBoard', -5.55, 24.93);
        check(g.save.caseFile.evidence.includes('roster'), 'Galley watch discrepancy is filed');
        closeCase();
      } else {
        interact('food', -5.82, 25.37);
        check(g.save.health === 100 && g.save.healthSupplies.join() === 'food', 'Rations can be packed at full health');
      }
      go(-9.1, 24.54, 'galley return');
      go(-9.1, 19.41, 'port passage entrance');
    }
    go(-10.65, 19.41, 'port passage');
    go(0, 19.41, 'central passage');
    go(0, 12.49, 'holding room');
    if (quiet) {
      go(0, 19.41, 'crew service passage');
      go(2.0, 20.1, 'intercom dresser');
      interact('dressing', 3.04, 20.1);
      go(5.85, 20.1, 'quarters north');
      go(6.98, 24.82, 'quarters bedside');
      interact('crew2', 5.7, 25.3);
      interact('talk-crew2', 5.7, 25.3);
      check(document.querySelector('[data-value="mara-testimony"]').disabled, 'Mara needs aid and an initial interview');
      question('mara-arrival');
      check(document.querySelector('[data-value="mara-testimony"]').disabled, 'The cuff tag alone does not unlock testimony');
      click('[data-action="give-aid"]');
      question('mara-testimony');
      check(g.save.caseFile.evidence.includes('witness'), 'Mara contributes corroborating testimony');
      closeCase();
      go(6.98, 20.1, 'quarters north back');
      go(0, 20.1, 'holding room passage');
      go(0, 12.49, 'holding room');
    }
    interact('brig', 0, 11.1);
    go(.3, 9.86, 'detained engineer');
    interact('crew', .3, 8.5);
    check(g.save.mission === 2 && g.save.stats.rescues === (quiet ? 2 : 1) && g.checkpoint.health === g.save.health, 'Crew checkpoint');
    check(g.hostages[0].releaseAt === g.activeClock && g.hostages[0].figure.root.visible, 'Released engineer reacts in the scene');
    if (!quiet) {
      check(g.checkpoint.healthSupplies.join() === 'food', 'Stored rations are recorded at the next checkpoint');
      window.healthRecord = structuredClone(g.checkpoint);
    }
    if (quiet) {
      interact('talk-crew', .3, 8.5);
      question('sen-relay');
      closeCase();
      go(2.7, 8.1, 'engine corridor');
      go(2.7, 7.4, 'round engine bulkhead');
      go(4.5, 7.63, 'engine station');
      interact('channelCard', 5.35, 7.62);
      closeCase();
      if (!live) {
        go(5.72, 7.72, 'auxiliary load terminal');
        interact('engineLog', 6.55, 7.7);
        check(g.save.caseFile.evidence.includes('engine'), 'Engine readings corroborate the galley tally');
        closeCase();
      }
      go(2.7, live ? 7.45 : 7.65, 'engine return');
      go(2.7, 8.2, 'brig return');
      go(.3, 8.2, 'brig aisle');
    }
    go(.3, 19.41, 'crew return');
    go(-10.65, 19.41, 'port return');
    go(-10.65, 32.84, 'stern return');
    check(g.save.deck === 0, 'Returned to weather deck');
    go(9.95, 32.84, 'stern crossing');
    go(9.95, 23.9, 'bridge access');
    interact('bridgeAccess', 9.95, 22.35);
    go(9.95, 9.44, 'bridge staircase');
    check(g.save.deck === 2, 'Reached bridge deck');
    go(8.16, 9.44, 'bridge landing');
    go(8.16, 11.55, 'bridge entrance');
    go(6.8, 11.55, 'wheelhouse');
    go(6.8, 10.5, 'wheelhouse aisle');
    go(-3.23, 10.5, 'captain');
    interact('captain', -4.5, 10.5);
    check(g.save.mission === 3 && g.save.stats.rescues === (quiet ? 3 : 2), 'Captain checkpoint');
    if (quiet) {
      interact('talk-captain', -4.5, 10.5);
      check(document.querySelector('[data-value="vale-route"]').disabled, 'Vale holds back the alternate route before evidence');
      closeCase();
      go(-4.6, 9.1, 'navigation drawer');
      interact('routeDrawer', -4.6, 8.22);
      closeCase();
      go(0, 9.23, 'archive console');
      interact('replay', 0, 8.25);
      choice(2);
      check(document.querySelector('.case-feedback').textContent.includes('timestamps'), 'Wrong archive order gives feedback');
      for (const frame of [1, 2, 0]) choice(frame);
      check(g.save.caseFile.evidence.includes('replay'), 'Splice chronologically valid security frames');
      closeCase();
      go(4.6, 9.25, 'relay console');
      interact('relay', 4.6, 8.27);
      if (g.tier < 3) {
        for (const channel of [2, 1, 0]) choice(channel);
        check(g.save.caseFile.evidence.includes('deadletter'), 'Decoded dispatch corroborates the hidden route');
      } else check(document.querySelector('.case-locked').textContent.includes('Lockdown'), 'Lockdown cuts the live relay only');
      closeCase();
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyI' }));
      check(document.querySelector('.case-board').textContent.includes('A public handoff is available'), 'Case board recognizes corroboration from either proof route');
      click('[data-action="case-tab"][data-value="1"]');
      check(document.querySelector('.case-links').textContent.includes('hidden chart shows where the ship was going'), 'Dossier connects independent sources');
      click('[data-action="case-tab"][data-value="2"]');
      check(document.querySelector('.case-body').textContent.includes('Can I put your account on the record?'), 'Dossier retains interview transcript');
      closeCase();
      check(g.checkpoint.caseFile.interviews.includes('mara-testimony'), 'Interviews survive a checkpoint');
    }
    go(6.8, 10.5, 'bridge return');
    go(6.8, 11.55, 'bridge door return');
    go(8.16, 11.55, 'landing return');
    go(8.16, 9.44, 'stair approach');
    go(9.95, 9.44, 'stair top');
    go(9.95, 23.25, 'stair descent');
    go(11.63, 23.25, 'starboard passage');
    go(11.63, 4.68, 'cargo approach');
    go(9.3, 4.24, 'cargo gate');
    interact('cargoGate', 9.3, 2.7);
    go(9.3, .63, 'cargo access');
    go(5.65, .63, 'central starboard aisle');
    go(5.65, -12.64, 'manifest');
    interact('manifest', 5.65, -14);
    check(g.save.caseFile.evidence.includes('manifest') && g.mode === 'case', 'Manifest filed and opened');
    closeCase();
    go(5.65, -20.74, 'cross aisle');
    go(-10.66, -20.74, 'port cross aisle');
    if (quiet) {
      go(-9.75, -21.36, 'survey ladder');
      interact('ladderUsed', -9.75, -22.1);
      go(-9.75, -25.6, 'survey platform');
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyG' }));
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyG' }));
      const dx = -10.02 - g.save.x, dz = -37.27 - g.save.z;
      g.save.yaw = Math.atan2(-dx, -dz);
      g.pitch = Math.atan2(4.56 - g.ground - 1.65, Math.hypot(dx, dz));
      g.updateCamera(.3, true);
      g.updateInteraction();
      check(g.surveyReady && !g.viewWeapon.visible, 'Survey plate is clear and centred in the field glass');
      g.fire();
      check(g.save.stats.shots === 0, 'Observation cannot discharge the equipped firearm');
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE' }));
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyE' }));
      check(g.save.caseFile.evidence.includes('inspection'), 'Optical observation records independent cargo evidence');
      check(g.checkpoint.x === -9.75 && g.checkpoint.z === -21.54 && g.checkpoint.deck === 0,
        'Survey evidence saves at the foot of the ladder');
      window.surveyRecord = structuredClone(g.checkpoint);
      closeCase();
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyG' }));
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyG' }));
      go(-9.75, -24.15, 'survey platform exit');
      interact('ladderDown', -9.75, -23.19);
      go(-10.66, -21.2, 'port return after survey');
    }
    go(-10.66, -26.44, 'seal record');
    interact('seal', -10.76, -27.8);
    check(document.querySelector('.evidence-use').textContent.includes('marked for recall'), 'The clue explains what it contributes to the match');
    click('[data-action="open-case"]');
    check(document.querySelector('.case-clues').textContent.includes('Both cargo records are filed.'), 'The clue opens its question with both pieces ready');
    click('[data-action="case-piece"][data-value="route"]');
    check(document.querySelector('.case-clues').textContent.includes('Verify the route for a public handoff'), 'The destination question shows its own proof requirements');
    closeCase();
    check(g.save.mission === 3 && !g.timing, 'Raw records leave time to investigate');
    if (!quiet) window.cargoRecord = structuredClone(g.checkpoint);
    go(-10.66, -28.27, 'cargo tally');
    interact('tally', -10.67, -29.22);
    choice(0);
    check(g.save.mission === 3 && document.querySelector('.case-feedback').textContent.includes('double stamp'), 'Wrong consignment gives a deduction hint');
    choice(1);
    check(g.save.mission === 4 && g.timing && g.save.stats.intel >= 3 && g.checkpoint.caseFile.evidence.includes('match'), 'Corroboration starts final countdown and saves evidence');
    closeCase();
    go(-10.66, -39.87, 'forward port aisle');
    go(7.53, -40.7, 'restricted gate');
    interact('restricted', 7.53, -42.2);
    if (!quiet) window.isolationRecord = structuredClone(g.checkpoint);
    go(7.31, -49.87, 'signal interlock');
    interact('device', 7.31, -51.23);
    check(g.mode === 'puzzle', 'Device panel opened');
    const time = g.save.time;
    g.glyph((g.reference[0] + 1) % 4);
    g.simulate(.018);
    check(g.save.time < time - 3 && g.puzzleProgress === 0, 'Wrong glyph penalized timer');
    for (const glyph of g.reference) g.glyph(glyph);
    check(g.flags.includes('disarmed') && !g.timing && g.mode === 'play', 'Device disarmed');
    if (!quiet) window.disarmedRecord = structuredClone(g.checkpoint);
    go(7.31, -44.2, 'container exit');
    go(3.35, -44.2, 'bow aisle');
    go(3.35, -57.4, 'bow');
    go(1.71, -57.4, 'extraction beacon');
    interact('extracted', .4, -58.2);
    check(document.querySelector('[data-value="public"]').disabled === !quiet, 'Public handoff requires corroboration');
    click(quiet ? '[data-value="public"]' : '[data-value="sealed"]');
    check(g.mode === 'extraction' && g.checkpoint.complete, 'Saved extraction');
    g.clock = g.cinematicStart + 6.5;
    g.cinematic();
    check(g.mode === 'results', 'Results shown after extraction');
    return { mission: g.save.mission + 1, stats: g.save.stats, danger: g.save.danger, dispatch: g.save.caseFile.evidence.includes('deadletter') };
  };
  const result = await page.evaluate(playthrough, { quiet: false });
  const recovery = await page.evaluate(() => ({ health: window.healthRecord, cargo: window.cargoRecord, isolation: window.isolationRecord, disarmed: window.disarmedRecord }));
  await page.getByRole('heading', { name: 'Operation Complete' }).waitFor();
  assert(result.mission === 5 && result.stats.rescues === 2 && result.danger > 5);
  await page.getByRole('heading', { name: 'The witnesses go first' }).waitFor();
  assert.equal(await page.locator('.debrief canvas').count(), 3);
  assert(await page.locator('#debrief-0').evaluate(canvas => canvas.getContext('2d').getImageData(0, 0, 1, 1).data[3] > 0));
  if (process.env.DEAD_FREIGHT_SHOTS) await page.screenshot({ path: '/tmp/dead-freight-debrief.png' });
  await page.reload();
  await page.getByRole('button', { name: 'Continue Operation' }).click();
  await page.getByRole('heading', { name: 'Operation Complete' }).waitFor();
  await page.getByRole('button', { name: 'Main Menu' }).click();
  await page.getByRole('button', { name: 'New Operation' }).click();
  await page.getByRole('button', { name: 'Begin Insertion' }).click();
  await page.keyboard.press('Space');
  await page.evaluate(() => {
    const g = window.testGame;
    const check = (value, note) => { if (!value) throw new Error(note); };
    const [patrol] = g.guardList;
    check(g.world.navigation({ x: -6.4, z: 28 }, { x: -2.3, z: 28 }, 0).length >= 4, 'Patrol navigation goes around cover');
    patrol.yaw = Math.atan2(patrol.position.x - g.save.x, patrol.position.z - g.save.z) + 1.1;
    patrol.headYaw = .52;
    g.simulate(.025);
    const away = patrol.awareness;
    patrol.headYaw = -.52;
    g.simulate(.025);
    check(away === 0 && patrol.awareness > 0, 'Patrol vision follows the visible head turn rather than only the torso');
    const head = patrol.figure.root.getObjectByName('head');
    const chest = patrol.figure.root.getObjectByName('chest');
    const hips = patrol.figure.root.getObjectByName('hips');
    check(head?.isBone && Math.abs(head.rotation.y + chest.rotation.y + hips.rotation.y - patrol.headYaw) < .0001, 'The animated Blender head matches the gaze offset');
    patrol.awareness = 0;
    patrol.yaw = 0;
    g.emitNoise(g.spy.root.position, 0, 22, 'another-guard');
    g.simulate(.05);
    check(patrol.state === 'Investigating', 'Guards investigate nearby enemy noise');
    patrol.yaw = Math.PI;
    const savedRandom = Math.random;
    const incomingFire = g.audio.incomingFire;
    let incomingReports = 0;
    g.audio.incomingFire = (...args) => { incomingReports++; incomingFire.apply(g.audio, args); };
    Math.random = () => .02;
    try {
      for (let i = 0; i < 66; i++) g.simulate(.05);
    } finally {
      Math.random = savedRandom;
      g.audio.incomingFire = incomingFire;
    }
    check(g.save.danger > 0 && g.save.health < 100, 'Sighting raises danger and enemy engagement causes damage');
    check(incomingReports > 0, 'A guard firing at the player uses the incoming-fire sound');
    g.addDanger(90);
    g.simulate(.05);
    check(g.tier === 4 && g.guardList.some(unit => unit.spec.tier === 4 && unit.active), 'Lockdown mobilizes reserve guards');
    g.openStation('relay');
    check(document.querySelector('.case-locked').textContent.includes('Lockdown'), 'Lockdown disables the optional relay');
    g.resume(true);
    g.drop('spotter', g.save.x, g.save.z - .7, 0);
    g.updateInteraction();
    check(g.interaction?.id === 'loot-spotter', 'Scoped rifle can be recovered');
    g.interaction.act();
    g.select(3);
    g.perspective = 0;
  });
  await page.keyboard.press('Space');
  assert.equal(await page.evaluate(() => testGame.perspective), 1);
  await page.keyboard.press('Space');
  assert.equal(await page.evaluate(() => testGame.perspective), 3);
  assert(await page.evaluate(() => !document.querySelector('#scope').hidden && document.querySelector('#reticle').hidden));
  const optic = await page.evaluate(() => {
    const g = testGame;
    g.updateCamera(.045);
    const openingFov = g.camera.fov;
    g.updateCamera(.35);
    g.updateHud();
    return { openingFov, fov: g.camera.fov, hidden: !g.viewWeapon.visible && !g.spy.root.visible, label: document.querySelector('#scopeReadout').textContent };
  });
  assert(optic.hidden && optic.openingFov > optic.fov && optic.fov < 26 && optic.label.includes('3×'));
  assert.deepEqual(await page.evaluate(() => {
    const g = window.testGame;
    const render = g.renderer.render;
    const passes = [];
    g.renderer.render = scene => passes.push(scene === g.view ? 'weapon' : 'world');
    try { g.frame(performance.now()); }
    finally { g.renderer.render = render; }
    return passes;
  }), ['world']);
  await page.keyboard.press('BracketRight');
  await page.keyboard.press('BracketRight');
  await page.keyboard.down('KeyX');
  await page.evaluate(() => { testGame.updateCamera(.35); testGame.updateHud(); });
  assert(await page.evaluate(() => testGame.camera.fov < 11 && document.querySelector('#scopeReadout').textContent.includes('8× / STEADY')));
  assert(await page.evaluate(() => {
    const g = testGame;
    g.settings.motion = 1;
    g.recoil = 0;
    g.updateCamera(.4, true);
    const steady = g.camera.getWorldDirection(g.forward.clone());
    g.keys.delete('KeyX');
    g.updateCamera(.4, true);
    const swaying = g.camera.getWorldDirection(g.forward.clone());
    const aligned = swaying.distanceTo(g.forward) < 1e-8;
    g.settings.motion = 0;
    g.updateCamera(.4, true);
    const neutral = g.camera.getWorldDirection(g.forward.clone());
    return aligned && swaying.distanceTo(neutral) > .0001 && steady.distanceTo(neutral) < swaying.distanceTo(neutral) * .2;
  }));
  await page.keyboard.up('KeyX');
  await page.keyboard.press('Space');
  assert.equal(await page.evaluate(() => testGame.perspective), 0);
  await page.evaluate(() => {
    const g = window.testGame;
    const patrol = g.guardList[0], at = patrol.position;
    const hp = patrol.hp;
    const original = [at.x, at.z];
    g.hurtGuard(patrol, 12);
    if (patrol.dead || patrol.hp !== hp - 12 || patrol.staggerUntil <= g.activeClock) throw new Error('Surviving hit starts a stagger');
    g.simulate(.065);
    if (at.x !== original[0] || at.z !== original[1] || Math.abs(patrol.figure.body.position.x) + Math.abs(patrol.figure.body.position.z) < .013)
      throw new Error('Stagger briefly interrupts translation and produces a visible recoil');
    const source = g.spy.root.position.clone().add(g.forward);
    const initialHealth = g.save.health;
    g.damage(2, source);
    g.simulate(.055);
    if (g.damageFlash <= 0 || g.save.health >= initialHealth || Math.abs(g.spy.body.position.z) < .015)
      throw new Error('Player takes damage and visibly recoils');
  });
  await page.evaluate(() => testGame.damage(1000));
  await page.getByRole('heading', { name: 'Operation Failed' }).waitFor();
  await page.getByRole('button', { name: 'Restart Checkpoint' }).click();
  assert.deepEqual(await page.evaluate(() => [testGame.save.health, testGame.save.danger, testGame.save.mission]), [100, 0, 0]);
  await page.evaluate(() => {
    testGame.save.mission = 4;
    testGame.save.time = .02;
    testGame.simulate(.05);
  });
  await page.getByText('The isolation window closed.', { exact: false }).waitFor();
  await page.getByRole('button', { name: 'Main Menu' }).click();
  await page.evaluate(() => {
    testGame.renderer.domElement.requestPointerLock = () => Promise.reject(new DOMException('Capture denied', 'NotAllowedError'));
  });
  await page.getByRole('button', { name: 'New Operation' }).click();
  await page.getByRole('button', { name: 'Begin Insertion' }).click();
  await page.keyboard.press('Space');
  await page.getByText('Mouse capture was blocked. Resume to try again.').waitFor();
  await page.getByRole('button', { name: 'Use Keyboard Camera' }).click();
  await page.keyboard.down('ArrowLeft');
  await page.evaluate(() => testGame.simulate(.10));
  await page.keyboard.up('ArrowLeft');
  assert(await page.evaluate(() => document.pointerLockElement === null && testGame.playing && testGame.save.yaw > .12));
  await page.evaluate(() => {
    const g = window.testGame;
    const guard = g.guardList[0];
    const x = guard.position.x + .82, z = guard.position.z;
    g.save.yaw = Math.atan2(g.save.x - x, g.save.z - z);
    g.pitch = -.042;
    g.perspective = 1;
    g.updateCamera(.016, true);
    const random = Math.random;
    Math.random = () => .5;
    try { g.fire(); } finally { Math.random = random; }
    if (guard.dead || guard.hp !== 75 || guard.nearMissAt !== g.activeClock || g.save.stats.hits !== 0)
      throw new Error('A clear near miss triggers a flinch without counting as damage');
  });
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Main Menu' }).click();
  await page.getByLabel('Difficulty').selectOption('Operative');
  await page.getByRole('button', { name: 'New Operation' }).click();
  await page.getByRole('button', { name: 'Begin Insertion' }).click();
  await page.keyboard.press('Space');
  await page.getByRole('button', { name: 'Use Keyboard Camera' }).click();
  await page.evaluate(() => {
    const g = window.testGame;
    g.load({ ...g.save, seed: 8761 });
    g.persist();
    // The ambience mixer uses a wall-clock random draw. Keep patrol chance reproducible.
    g.audio.listener = () => {};
    let rng = 7421;
    Math.random = () => ((rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0) / 2 ** 32);
  });
  const live = process.env.DEAD_FREIGHT_LIVE !== '0';
  const quiet = await page.evaluate(playthrough, { quiet: true, live });
  const surveyRecord = await page.evaluate(() => window.surveyRecord);
  assert(quiet.mission === 5 && quiet.stats.kills === 0 && quiet.stats.shots === 0 && quiet.stats.rescues === 3);
  if (!live) assert(quiet.dispatch);
  await page.getByRole('heading', { name: 'The record goes public' }).waitFor();
  await page.reload();
  await page.getByRole('button', { name: 'Continue Operation' }).click();
  await page.getByRole('heading', { name: 'The record goes public' }).waitFor();
  await page.evaluate(() => {
    const { caseFile, healthSupplies, ...record } = testGame.save;
    const flags = ['radio', 'crewAccess', 'brig', 'crew', 'bridgeAccess', 'captain', 'cargoGate', 'manifest'];
    const legacy = { ...record, version: 1, mission: 3, complete: false, deck: 0, x: 5.65, z: -12.64, flags };
    localStorage.removeItem('dead-freight.checkpoint.v2');
    localStorage.setItem('dead-freight.checkpoint.v1', JSON.stringify(legacy));
  });
  await page.reload();
  await page.getByRole('button', { name: 'Continue Operation' }).click();
  assert.deepEqual(await page.evaluate(() => [testGame.save.version, testGame.save.mission, ...testGame.save.caseFile.evidence]), [2, 3, 'radio', 'manifest', 'voyage']);
  assert.deepEqual(await page.evaluate(() => testGame.save.healthSupplies), []);
  await page.keyboard.press('i');
  await page.getByRole('heading', { name: 'Intelligence Dossier' }).waitFor();
  await page.getByRole('button', { name: /Evidence/ }).click();
  await page.getByText('Public cargo manifest').waitFor();
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('dead-freight.checkpoint.v1')).version), 1);
  await page.getByRole('button', { name: 'Case Board' }).click();
  await page.getByText('Missing · Handwritten seal card', { exact: true }).waitFor();
  await page.getByRole('dialog').getByText('Find the handwritten seal card in the port cargo aisle.', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Open ship map' }).click();
  assert.match(await page.locator('#mapIntel').textContent(), /Intel stations.*Handwritten seal card/);

  const continueCheckpoint = async record => {
    await page.evaluate(value => localStorage.setItem('dead-freight.checkpoint.v2', JSON.stringify(value)), record);
    await page.reload();
    await page.getByRole('button', { name: 'Continue Operation' }).click();
    await page.waitForFunction(() => testGame.playing);
    assert.deepEqual(await page.evaluate(() => testGame.save), record);
  };

  await continueCheckpoint(recovery.health);
  assert.equal(await page.locator('#healthSupplies').textContent(), '1');
  await page.keyboard.press('h');
  assert.deepEqual(await page.evaluate(() => [testGame.save.health, testGame.save.healthSupplies.length]), [100, 1]);
  await page.evaluate(() => { testGame.save.health = 48; });
  await page.keyboard.press('h');
  assert.deepEqual(await page.evaluate(() => [testGame.save.health, testGame.save.healthSupplies.length, testGame.items.find(item => item.id === 'food').available()]), [78, 0, false]);
  await page.keyboard.press('h');
  assert.equal(await page.evaluate(() => testGame.save.health), 78);

  await continueCheckpoint(recovery.cargo);
  await page.keyboard.press('i');
  await page.getByRole('heading', { name: 'Identify the container' }).waitFor();
  await page.getByText('Both cargo records are filed.', { exact: false }).waitFor();
  await page.getByRole('button', { name: /Evidence/ }).click();
  await page.getByText('Public cargo manifest', { exact: true }).waitFor();
  await page.getByText('Handwritten seal card', { exact: true }).waitFor();

  await continueCheckpoint(surveyRecord);
  await page.keyboard.down('KeyA');
  await page.evaluate(() => testGame.simulate(.08));
  await page.keyboard.up('KeyA');
  assert(await page.evaluate(x => testGame.save.x < x - .1 && testGame.save.caseFile.evidence.includes('inspection'), surveyRecord.x));

  await continueCheckpoint(recovery.isolation);
  await page.evaluate(() => {
    const g = window.testGame;
    g.load({ ...g.save, x: 7.31, z: -49.87, yaw: 0, time: 2 });
  });
  await page.keyboard.press('e');
  await page.getByRole('heading', { name: 'Signal Interlock' }).waitFor();
  const wrong = await page.evaluate(() => (testGame.reference[0] + 1) % 4 + 1);
  await page.keyboard.press(String(wrong));
  await page.getByRole('heading', { name: 'Operation Failed' }).waitFor();
  await page.getByText('The isolation window closed.', { exact: false }).waitFor();
  await page.getByRole('button', { name: 'Restart Checkpoint' }).click();
  assert.deepEqual(await page.evaluate(() => testGame.save), recovery.isolation);

  await continueCheckpoint(recovery.disarmed);
  await page.keyboard.press('i');
  await page.getByRole('heading', { name: 'Reach extraction' }).waitFor();
  await page.getByRole('button', { name: /Evidence/ }).click();
  await page.getByText('Passenger list recovered', { exact: true }).waitFor();
  assert.deepEqual(errors, []);
  console.log('Passed both extraction outcomes, cargo and device checkpoint reloads, timer recovery, guard escalation, and optics.', { combat: result, observation: quiet });
} finally {
  await browser?.close();
  await rm(dist, { recursive: true, force: true });
}
