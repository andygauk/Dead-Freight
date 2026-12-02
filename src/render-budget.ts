export class RenderBudget {
  private scale = 1;
  private last = 0;
  private total = 0;
  private frames = 0;
  private fastWindows = 0;

  reset() {
    this.scale = 1;
    this.clearSamples();
  }

  private clearSamples() {
    this.last = this.total = this.frames = this.fastWindows = 0;
  }

  pixelRatio(width: number, height: number, deviceRatio: number, quality: string) {
    const cap = quality === 'Low' ? .78 : quality === 'High' ? 1.5 : 1.12;
    const pixels = quality === 'Low' ? 1_100_000 : quality === 'High' ? 3_100_000 : 1_900_000;
    return Math.min(deviceRatio, cap, Math.sqrt(pixels / (width * height))) * this.scale;
  }

  observe(timestamp: number, playing: boolean, quality: string) {
    if (!playing || quality === 'Low') {
      if (this.last) this.clearSamples();
      return false;
    }
    const elapsed = timestamp - this.last;
    this.last = timestamp;
    if (elapsed <= 0 || elapsed > 1000) return false;
    this.total += Math.min(elapsed, 100);
    this.frames++;
    if (this.total < 950 || this.frames < 10) return false;
    const average = this.total / this.frames;
    this.frames = this.total = 0;
    this.fastWindows = average < 18.5 ? this.fastWindows + 1 : 0;
    const previous = this.scale;
    if (average > 24) this.scale = Math.max(.56, this.scale - .12);
    if (this.fastWindows >= 4) {
      this.fastWindows = 0;
      this.scale = Math.min(1, this.scale + .06);
    }
    return previous !== this.scale;
  }
}
