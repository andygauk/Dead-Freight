import * as T from 'three';

function canvasTexture(width: number, height: number, paint: (context: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  paint(canvas.getContext('2d')!);
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  return texture;
}

export const glowTexture = () => canvasTexture(64, 64, context => {
  const glow = context.createRadialGradient(32, 32, 0, 32, 32, 32);
  glow.addColorStop(0, '#ffffffc4');
  glow.addColorStop(.12, '#ffffff65');
  glow.addColorStop(.42, '#ffffff18');
  glow.addColorStop(1, '#ffffff00');
  context.fillStyle = glow;
  context.fillRect(0, 0, 64, 64);
});

const hash = (x: number, y: number) => {
  const n = Math.sin(x * 127.1 + y * 311.7 + 52.2) * 43758.5453;
  return n - Math.floor(n);
};
function noise(x: number, y: number, period: number) {
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j;
  const sx = u * u * (3 - 2 * u), sy = v * v * (3 - 2 * v);
  const column = i % period, next = (column + 1) % period;
  return T.MathUtils.lerp(T.MathUtils.lerp(hash(column, j), hash(next, j), sx),
    T.MathUtils.lerp(hash(column, j + 1), hash(next, j + 1), sx), sy);
}
export function nightSky() {
  const texture = canvasTexture(768, 256, context => {
    const image = context.createImageData(768, 256);
    for (let y = 0; y < image.height; y++) for (let x = 0; x < image.width; x++) {
      const u = x / image.width, v = y / image.height;
      const horizon = Math.exp(-Math.abs(v - .5) * 11);
      const cloud = noise(u * 12 + v * 5, v * 26, 12) * .69 + noise(u * 36, v * 69, 36) * .31;
      const band = Math.max(0, 1 - Math.abs(v - .45) * 4.7);
      const clouds = T.MathUtils.smoothstep(cloud, .40, .81) * band;
      const pixel = (x + y * image.width) * 4;
      image.data[pixel] = 9 + horizon * 18 + clouds * 21;
      image.data[pixel + 1] = 17 + horizon * 30 + clouds * 28;
      image.data[pixel + 2] = 30 + horizon * 37 + clouds * 28;
      image.data[pixel + 3] = 255;
    }
    context.putImageData(image, 0, 0);
  });
  texture.mapping = T.EquirectangularReflectionMapping;
  return texture;
}

export function containerPaint() {
  return canvasTexture(256, 256, context => {
    context.fillStyle = '#e4e2da';
    context.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 1600; i++) {
      const x = hash(i, 8) * 256, y = hash(i, 9) * 256;
      context.fillStyle = i % 3 ? '#46474528' : '#ffffff80';
      context.fillRect(x, y, 1 + hash(i, 1) * 5, .35 + hash(i, 2) * 1.6);
    }
    for (let i = 0; i < 80; i++) {
      const x = hash(i, 3) * 256, h = hash(i, 4) * 116 + 8;
      const gradient = context.createLinearGradient(x, 0, x, h);
      gradient.addColorStop(0, '#372917a3');
      gradient.addColorStop(1, '#37291700');
      context.fillStyle = gradient;
      context.fillRect(x, 0, 1 + hash(i, 5) * 6, h);
    }
  });
}
