// Mikrofon: jeden strumień dla rozpoznawania mowy i dla nagrania wideo.
export class Mic {
  constructor(onLevel) { this.onLevel = onLevel; this.floor = 0.01; this.loudAt = 0; this.stream = null; }

  get track() { return this.stream ? this.stream.getAudioTracks()[0] : null; }
  get on() { return !!this.track && this.track.readyState === 'live'; }
  // od ilu ms jest cicho
  silence() { return this.on && this.loudAt ? performance.now() - this.loudAt : 0; }

  // Wołać z dotknięcia: przeglądarka pyta wtedy o zgodę.
  async open({ denoise = false } = {}) {
    if (this.on) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw Object.assign(new Error('brak'), { name: 'NotSupportedError' });
    const AC = window.AudioContext || window.webkitAudioContext;
    this.ctx ||= new AC({ latencyHint: 'interactive' });
    const wake = this.ctx.resume().catch(() => {});
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: denoise, autoGainControl: true, channelCount: 1 } });
    await wake;
    if (this.ctx.state !== 'running') await this.ctx.resume();
    if (!this.loaded) { await this.ctx.audioWorklet.addModule(new URL('./mic-worklet.js', import.meta.url)); this.loaded = true; }
    this.src = this.ctx.createMediaStreamSource(this.stream);
    this.tap = new AudioWorkletNode(this.ctx, 'mic-tap', { numberOfInputs: 1, numberOfOutputs: 0 });
    this.tap.port.onmessage = e => this.level(e.data);
    this.src.connect(this.tap);
    if (this.sink) this.pipe(this.sink);
    this.track.addEventListener('ended', () => this.onEnded?.());
  }

  level(rms) {
    // szum tła: szybko w dół, powoli w górę
    this.floor = rms < this.floor ? this.floor * 0.8 + rms * 0.2 : this.floor * 0.995 + Math.min(rms, this.floor * 3) * 0.005;
    if (rms > Math.max(0.004, this.floor * 2.5)) this.loudAt = performance.now();
    this.onLevel?.(rms);
  }

  get rate() { return this.ctx ? this.ctx.sampleRate : 48000; }

  // Kanał prosto do silnika mowy.
  pipe(worker) {
    this.sink = worker;
    if (!this.tap || !worker) return;
    const ch = new MessageChannel();
    worker.postMessage({ type: 'port', port: ch.port2 }, [ch.port2]);
    this.tap.port.postMessage({ port: ch.port1 }, [ch.port1]);
  }

  async wakeUp() { if (this.ctx && this.on && this.ctx.state !== 'running') await this.ctx.resume().catch(() => {}); }

  close() {
    this.src?.disconnect(); this.tap?.disconnect(); this.tap = this.src = null;
    this.stream?.getTracks().forEach(t => t.stop()); this.stream = null;
    this.ctx?.suspend().catch(() => {});
  }
}
