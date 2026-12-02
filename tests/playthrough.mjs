import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { chromium } from 'playwright';
import { build } from 'vite';

const dist = await mkdtemp(join(tmpdir(), 'dead-freight-test-'));
const baseUrl = new URL('https://dead-freight.test/Dead-Freight/');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2', '.woff': 'font/woff' };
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
  const result = await page.evaluate(() => {
    const g = window.testGame;
    function check(value, text) { if (!value) throw new Error(text); }
    function go(x, z, label) {
      const elapsed = g.activeClock;
      g.keys.clear();
      g.keys.add('KeyW');
      for (let i = 0; i < 1300; i++) {
        const dx = x - g.save.x, dz = z - g.save.z, distance = Math.hypot(dx, dz);
        if (distance < .045) break;
        g.save.yaw = Math.atan2(-dx, -dz);
        g.move(Math.min(.035, distance / 4.1));
      }
      g.keys.clear();
      g.activeClock = elapsed;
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
    const guard = g.guardList[0];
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
    go(-10.65, 32.09, 'crew access');
    interact('crewAccess', -10.65, 30.5);
    go(-10.65, 22.61, 'crew staircase');
    check(g.save.deck === 1, 'Entered crew deck');
    go(-10.65, 19.41, 'port passage');
    go(0, 19.41, 'central passage');
    go(0, 12.49, 'holding room');
    interact('brig', 0, 11.1);
    go(.3, 9.86, 'detained engineer');
    interact('crew', .3, 8.5);
    check(g.save.mission === 2 && g.save.stats.rescues === 1 && g.checkpoint.health === g.save.health, 'Crew checkpoint');
    check(g.hostages[0].releaseAt === g.activeClock && g.hostages[0].figure.root.visible, 'Released engineer reacts in the scene');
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
    check(g.save.mission === 3 && g.save.stats.rescues === 2, 'Captain checkpoint');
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
    go(5.65, -20.74, 'cross aisle');
    go(-10.66, -20.74, 'port cross aisle');
    go(-10.66, -26.44, 'seal record');
    interact('seal', -10.76, -27.8);
    check(g.save.mission === 4 && g.timing && g.save.stats.intel === 2, 'Started final countdown');
    go(-10.66, -39.87, 'forward port aisle');
    go(7.53, -40.7, 'restricted gate');
    interact('restricted', 7.53, -42.2);
    go(7.31, -49.87, 'signal interlock');
    interact('device', 7.31, -51.23);
    check(g.mode === 'puzzle', 'Device panel opened');
    const time = g.save.time;
    g.glyph((g.reference[0] + 1) % 4);
    g.simulate(.018);
    check(g.save.time < time - 3 && g.puzzleProgress === 0, 'Wrong glyph penalized timer');
    for (const glyph of g.reference) g.glyph(glyph);
    check(g.flags.includes('disarmed') && !g.timing && g.mode === 'play', 'Device disarmed');
    go(7.31, -44.2, 'container exit');
    go(3.35, -44.2, 'bow aisle');
    go(3.35, -57.4, 'bow');
    go(1.71, -57.4, 'extraction beacon');
    interact('extracted', .4, -58.2);
    check(g.mode === 'extraction' && g.checkpoint.complete, 'Saved extraction');
    g.clock = g.cinematicStart + 6.5;
    g.cinematic();
    check(g.mode === 'results', 'Results shown after extraction');
    return { mission: g.save.mission + 1, stats: g.save.stats, danger: g.save.danger };
  });
  await page.getByRole('heading', { name: 'Operation Complete' }).waitFor();
  assert(result.mission === 5 && result.stats.rescues === 2 && result.danger > 20);
  assert.equal(await page.locator('.debrief canvas').count(), 3);
  assert(await page.locator('#debrief-0').evaluate(canvas => canvas.getContext('2d').getImageData(0, 0, 1, 1).data[3] > 0));
  if (process.env.DEAD_FREIGHT_SHOTS) await page.screenshot({ path: '/tmp/dead-freight-debrief.png' });
  await page.reload();
  await page.getByRole('button', { name: 'Continue Operation' }).click();
  await page.getByRole('heading', { name: 'Operation Complete' }).waitFor();
  await page.getByRole('button', { name: 'Main Menu' }).click();
  await page.getByRole('button', { name: 'New Operation' }).click();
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
    Math.random = () => .02;
    try {
      for (let i = 0; i < 66; i++) g.simulate(.05);
    } finally {
      Math.random = savedRandom;
    }
    check(g.save.danger > 0 && g.save.health < 100, 'Sighting raises danger and enemy engagement causes damage');
    g.addDanger(90);
    g.simulate(.05);
    check(g.tier === 4 && g.guardList.some(unit => unit.spec.tier === 4 && unit.active), 'Lockdown mobilizes reserve guards');
    g.drop('spotter', g.save.x, g.save.z - .7, 0);
    g.updateInteraction();
    check(g.interaction?.id === 'loot-spotter', 'Scoped rifle can be recovered');
    g.interaction.act();
    g.select(3);
    g.perspective = 2;
  });
  await page.keyboard.press('Space');
  assert.equal(await page.evaluate(() => testGame.perspective), 3);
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
  assert.deepEqual(errors, []);
  console.log('Passed browser playthrough, checkpoint restart, guard escalation, weapon sights, scope, timer and extraction.', result);
} finally {
  await browser?.close();
  await rm(dist, { recursive: true, force: true });
}
