import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import guard from './assets/blackwater-guard.glb?no-inline';
import operative from './assets/blackwater-operative.glb?no-inline';
import deckhand from './assets/blackwater-deckhand.glb?no-inline';
import engineer from './assets/blackwater-engineer.glb?no-inline';
import vale from './assets/blackwater-vale.glb?no-inline';
import response from './assets/blackwater-response.glb?no-inline';
import lookout from './assets/blackwater-lookout.glb?no-inline';

const urls = { guard, operative, deckhand, engineer, vale, response, lookout };
export type CharacterRole = keyof typeof urls;

const loader = new GLTFLoader();
export async function loadCharacter(role: CharacterRole) {
  return (await loader.loadAsync(urls[role])).scene;
}
