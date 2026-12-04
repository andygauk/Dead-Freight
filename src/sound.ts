import type { Vector3 } from 'three';
import type { Deck } from './data';

export class Sound {
  private context?: AudioContext;
  private output?: GainNode;
  private noise?: AudioBuffer;
  private ambience?: GainNode;
  private airFilter?: BiquadFilterNode;
  private motors?: GainNode;
  private tension?: GainNode;
  private alarmAt = 0;
  private beatAt = 0;
  private creakAt = 0;
  audioEnabled = true;

  start(volume: number) {
    if (!this.context) {
      if (!window.AudioContext) return;
      const context = this.context = new AudioContext();
      const output = this.output = context.createGain();
      output.connect(context.destination);
      const buffer = this.noise = context.createBuffer(1, context.sampleRate * 3, context.sampleRate);
      const samples = buffer.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
      const wind = context.createBufferSource();
      wind.buffer = buffer;
      wind.loop = true;
      const filter = this.airFilter = context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 540;
      this.ambience = context.createGain();
      this.ambience.gain.value = .15;
      wind.connect(filter).connect(this.ambience).connect(output);
      wind.start();
      const motor = context.createOscillator();
      motor.frequency.value = 43;
      const motorGain = this.motors = context.createGain();
      motorGain.gain.value = .027;
      motor.connect(motorGain).connect(output);
      motor.start();
      const tension = this.tension = context.createGain();
      tension.gain.value = 0;
      tension.connect(output);
      for (const [frequency, amplitude] of [[54.8, .62], [82.3, .22], [109.9, .16]]) {
        const voice = context.createOscillator();
        voice.frequency.value = frequency;
        const level = context.createGain();
        level.gain.value = amplitude;
        voice.connect(level).connect(tension);
        voice.start();
      }
    }
    this.volume(volume);
    void this.context.resume();
  }
  volume(value: number) {
    if (this.output && this.context) this.output.gain.setTargetAtTime(this.audioEnabled ? value : 0, this.context.currentTime, .09);
  }
  active(value: boolean, volume: number) {
    this.audioEnabled = value;
    this.volume(volume);
  }
  listener(eye: Vector3, direction: Vector3, deck: Deck, danger: number, onDeck: boolean, remaining?: number) {
    const c = this.context;
    if (!c) return;
    const at = c.currentTime, l = c.listener;
    l.positionX.setValueAtTime(eye.x, at);
    l.positionY.setValueAtTime(eye.y, at);
    l.positionZ.setValueAtTime(eye.z, at);
    l.forwardX.setValueAtTime(direction.x, at);
    l.forwardY.setValueAtTime(direction.y, at);
    l.forwardZ.setValueAtTime(direction.z, at);
    const engine = deck === 1 && eye.z < 10;
    const bridge = deck === 2 && eye.z > 6.2 && eye.z < 14.5 && Math.abs(eye.x) < 7.5;
    const inside = onDeck && (deck === 1 || bridge);
    this.ambience?.gain.setTargetAtTime(inside ? .055 : .23, at, .4);
    this.airFilter?.frequency.setTargetAtTime(inside ? (engine ? 225 : 365) : 720, at, .46);
    this.motors?.gain.setTargetAtTime(engine ? .097 : bridge ? .012 : deck === 1 ? .048 : .026, at, .56);
    const pressure = Math.min(1, (danger / 100) ** 1.4 + (remaining !== undefined ? .21 : 0));
    this.tension?.gain.setTargetAtTime(.079 * pressure, at, .58);
    if (pressure > .21 && at > this.beatAt) {
      this.beatAt = at + 2.15 - pressure;
      this.tone(61, 44, .28, .055 * pressure);
      this.tone(82.3, 82.3, .29, .022 * pressure, .19);
    }
    if (at > this.creakAt) {
      this.creakAt = at + 6 + Math.random() * 5;
      this.texture(engine ? .82 : .48, engine ? 315 : 540, inside ? .047 : .112);
    }
    if (danger >= 60 && at > this.alarmAt) {
      this.alarmAt = at + 4.4;
      this.tone(405, 315, .53, .037);
      this.tone(405, 315, .53, .037, .72);
    }
  }
  texture(duration: number, frequency: number, gain: number, position?: Vector3, high = false) {
    const c = this.context, master = this.output, buffer = this.noise;
    if (!c || !master || !buffer || !this.audioEnabled) return;
    const at = c.currentTime;
    const source = c.createBufferSource();
    source.buffer = buffer;
    const filter = c.createBiquadFilter(), envelope = c.createGain();
    filter.type = high ? 'highpass' : 'lowpass';
    filter.frequency.value = frequency;
    envelope.gain.setValueAtTime(gain, at);
    envelope.gain.exponentialRampToValueAtTime(.001, at + duration);
    source.connect(filter).connect(envelope);
    if (position) {
      const pan = c.createPanner();
      pan.panningModel = 'HRTF';
      pan.distanceModel = 'inverse';
      pan.refDistance = 2.5;
      pan.rolloffFactor = 1.3;
      pan.positionX.value = position.x;
      pan.positionY.value = position.y;
      pan.positionZ.value = position.z;
      envelope.connect(pan).connect(master);
      source.onended = () => pan.disconnect();
    } else envelope.connect(master);
    source.start(at, Math.random() * 1.6);
    source.stop(at + duration);
  }
  tone(frequency: number, end: number, length: number, volume: number, delay = 0) {
    const c = this.context, master = this.output;
    if (!c || !master || !this.audioEnabled) return;
    const at = c.currentTime + delay, tone = c.createOscillator(), gain = c.createGain();
    tone.frequency.setValueAtTime(frequency, at);
    tone.frequency.exponentialRampToValueAtTime(end, at + length);
    gain.gain.setValueAtTime(volume, at);
    gain.gain.exponentialRampToValueAtTime(.001, at + length);
    tone.connect(gain).connect(master);
    tone.start(at);
    tone.stop(at + length);
  }
  foot(p: Vector3, fast = false, deck: Deck = 0) {
    const floor = deck === 0 ? 1100 : deck === 2 ? 430 : p.z < 11 ? 825 : 680;
    this.texture(.125, floor, fast ? .28 : .15, p);
    this.texture(.040, deck === 0 ? 2600 : 1800, deck === 0 ? .078 : .041, p, true);
  }
  gun(p: Vector3, quiet: boolean) {
    this.texture(quiet ? .10 : .23, quiet ? 1220 : 2850, quiet ? .35 : .74, p);
    this.texture(quiet ? .035 : .102, quiet ? 2100 : 460, quiet ? .12 : .40, p, quiet);
  }
  incomingFire(source: Vector3, nearMiss: boolean) {
    this.texture(.095, 2400, .76, source, true);
    this.texture(.29, 680, .62, source);
    if (nearMiss) this.tone(1470, 460, .09, .16);
  }
  impact(p: Vector3, heavy: boolean) {
    this.texture(heavy ? .31 : .13, heavy ? 405 : 820, heavy ? .42 : .28, p);
    if (heavy) this.texture(.10, 1320, .21, p, true);
  }
  injury() {
    this.texture(.18, 420, .24);
    this.tone(108, 54, .19, .14);
  }
  door(p: Vector3) {
    this.texture(.55, 680, .31, p);
    this.texture(.081, 2120, .21, p, true);
  }
  release(p: Vector3) {
    this.texture(.16, 1720, .13, p, true);
    this.tone(247, 331, .30, .055);
  }
  radio() {
    this.tone(735, 735, .12, .055);
    this.tone(980, 980, .11, .042, .10);
    this.texture(.26, 1150, .045);
  }
}
