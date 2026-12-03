import * as T from 'three';
import { Figure } from './actors';
import { heights, type Deck } from './data';
import { mesh, type World } from './world';
import type { Point } from './intel';

export type Item = Point & { id: string; text: string; model?: T.Object3D; range?: number; available: () => boolean; act: () => void };
export function prop(world: World, x: number, z: number, deck: Deck, name: string, lift = .1) {
  const g = new T.Group();
  g.position.set(x, heights[deck] + lift, z);
  switch (name) {
    case 'radio':
      g.add(mesh(.22, .11, .32, '#243b3d'), mesh(.14, .026, .1, '#6cab95', 0, .065, -.041, .4), mesh(.023, .022, .20, '#394342', .075, .036, -.21));
      break;
    case 'medical':
      g.add(mesh(.38, .17, .28, '#d1d1ba'), mesh(.16, .013, .05, '#b94438', 0, .091), mesh(.05, .014, .16, '#b94438', 0, .092));
      break;
    case 'food':
      g.add(mesh(.28, .10, .34, '#b89a62'), mesh(.26, .035, .32, '#7d5737', 0, .068), mesh(.12, .018, .17, '#b5ba76', 0, .09));
      break;
    case 'cargo':
      g.add(mesh(.69, .53, .52, '#374951'), mesh(.58, .045, .37, '#213440', 0, .276), mesh(.44, .021, .15, '#e47d50', 0, .303, 0, .68));
      break;
    case 'ammo':
      g.add(mesh(.33, .135, .22, '#5c6655'), mesh(.30, .042, .19, '#8c9470', 0, .073), mesh(.16, .005, .1, '#d6be80', 0, .098));
      break;
    case 'terminal':
      g.add(mesh(.52, .105, .40, '#25383e'), mesh(.47, .29, .08, '#38525b', 0, .16, -.13),
        mesh(.37, .19, .016, '#87c7b2', 0, .17, -.08, .60), mesh(.31, .026, .13, '#788d89', 0, .065, .08));
      break;
    case 'signal':
      g.add(mesh(.47, .84, .47, '#263c45', 0, .28), mesh(.73, .29, .60, '#53696e', 0, .68), mesh(.50, .023, .39, '#bb6f4b', 0, .837, .006, .85));
      for (let i = 0; i < 4; i++) g.add(mesh(.08, .022, .08, ['#76cdb9', '#d67c69', '#d1b06c', '#9ba9db'][i], -.16 + i * .106, .854, .04, .9));
      break;
    case 'beacon':
      g.add(mesh(.58, .26, .58, '#2d4247'), mesh(.15, .46, .16, '#6edac1', 0, .26, 0, 2.2));
      break;
    default:
      g.add(mesh(.31, .058, .38, '#758783'), mesh(.27, .015, .34, '#c0c2a5', 0, .039));
      for (const z of [-.085, -.03, .025, .08]) g.add(mesh(.16, .005, .012, '#586666', 0, .05, z));
  }
  world.scene.add(g);
  return g;
}
export function hostage(world: World, x: number, z: number, deck: Deck, captain = false) {
  const figure = new Figure(captain ? 'captain' : 'crew');
  figure.root.position.set(x, heights[deck], z);
  figure.root.rotation.y = Math.PI;
  world.scene.add(figure.root);
  return figure;
}
