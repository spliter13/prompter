// Zbiera próbki z mikrofonu i podaje je prosto do silnika mowy, z pominięciem reszty strony.
class MicTap extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buf = new Float32Array(4096); this.n = 0; this.out = null;
    this.port.onmessage = e => { this.out = e.data.port || null; };
  }

  process([input]) {
    const x = input[0];
    if (!x) return true;
    this.buf.set(x, this.n); this.n += x.length;
    if (this.n >= this.buf.length) {
      let s = 0;
      for (const v of this.buf) s += v * v;
      this.port.postMessage(Math.sqrt(s / this.buf.length));
      if (this.out) { const data = this.buf.slice(); this.out.postMessage({ data, stamp: Date.now() }, [data.buffer]); }
      this.n = 0;
    }
    return true;
  }
}
registerProcessor('mic-tap', MicTap);
