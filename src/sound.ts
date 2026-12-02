import type { Vector3 } from 'three';

export class Sound {
  private context?: AudioContext;
  private output?: GainNode;
  private noise?: AudioBuffer;
  private ambience?: GainNode;
  private alarmAt = 0;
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
      const filter = context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 540;
      this.ambience = context.createGain();
      this.ambience.gain.value = .15;
      wind.connect(filter).connect(this.ambience).connect(output);
      wind.start();
      const motor = context.createOscillator();
      motor.frequency.value = 43;
      const motorGain = context.createGain();
      motorGain.gain.value = .027;
      motor.connect(motorGain).connect(output);
      motor.start();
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
  listener(eye: Vector3, direction: Vector3, indoors: boolean, danger: number) {
    const c = this.context;
    if (!c) return;
    const at = c.currentTime, l = c.listener;
    l.positionX.setValueAtTime(eye.x, at);
    l.positionY.setValueAtTime(eye.y, at);
    l.positionZ.setValueAtTime(eye.z, at);
    l.forwardX.setValueAtTime(direction.x, at);
    l.forwardY.setValueAtTime(direction.y, at);
    l.forwardZ.setValueAtTime(direction.z, at);
    this.ambience?.gain.setTargetAtTime(indoors ? .075 : .25, at, .25);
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
  foot(p: Vector3, fast = false) { this.texture(.13, 780, fast ? .29 : .15, p); this.texture(.045, 2140, .075, p, true); }
  gun(p: Vector3, quiet: boolean) { this.texture(quiet ? .13 : .29, quiet ? 1300 : 2600, quiet ? .37 : .86, p); }
  radio() { this.texture(.35, 1750, .36, undefined, true); this.tone(470, 360, .16, .06); }
}
