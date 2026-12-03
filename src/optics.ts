export const magnifications = [3, 5, 8] as const;
export const surveyPlate = { x: -10.02, y: 4.56, z: -37.27 };

export function opticalFov(magnification: number) {
  return Math.atan(Math.tan(67 * Math.PI / 360) / magnification) * 360 / Math.PI;
}
