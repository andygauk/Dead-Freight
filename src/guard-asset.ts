import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import asset from './assets/blackwater-guard.glb?inline';

export async function loadGuardAsset() {
  const { scene } = await new GLTFLoader().loadAsync(asset);
  return scene;
}
