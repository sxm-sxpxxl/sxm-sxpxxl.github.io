// A fake Web Audio for node tests: time moves by hand, nodes record what was done to them.

// AudioParam: `log` keeps every call (never cleared), `value` is what the param would read right now.
class Param {
  constructor(ctx, v = 0) { this.ctx = ctx; this.base = v; this.events = []; this.log = []; }
  set value(v) { this.base = v; this.events = []; }
  get value() { return this.valueAt(this.ctx.currentTime); }
  valueAt(t) {
    let v = this.base, vt = 0;
    for (const e of this.events) {
      if (e.time <= t) { v = e.value; vt = e.time; continue; }
      if (e.type === 'set' || e.time === vt) return v;
      const k = (t - vt) / (e.time - vt);
      if (e.type === 'linear') return v + (e.value - v) * k;
      return v > 0 && e.value > 0 ? v * Math.pow(e.value / v, k) : v;
    }
    return v;
  }
  add(type, value, time) {
    this.log.push({ type, value, time, at: this.ctx.currentTime });
    this.events.push({ type, value, time });
    this.events.sort((a, b) => a.time - b.time);
    return this;
  }
  setValueAtTime(v, t) { return this.add('set', v, t); }
  linearRampToValueAtTime(v, t) { return this.add('linear', v, t); }
  exponentialRampToValueAtTime(v, t) { return this.add('exp', v, t); }
  cancelScheduledValues(t) { this.events = this.events.filter((e) => e.time < t); return this; }
  ramps(type) { return this.log.filter((e) => e.type === type); }
}

class Node {
  constructor(ctx, kind) { this.ctx = ctx; this.kind = kind; this.out = []; }
  connect(dest) { this.out.push(dest); return dest; }
  disconnect() { this.out = []; this.disconnected = true; }
}
class GainNode extends Node {
  constructor(ctx) { super(ctx, 'gain'); this.gain = new Param(ctx, 1); }
}
class BiquadFilterNode extends Node {
  constructor(ctx) { super(ctx, 'filter'); this.type = 'lowpass'; this.frequency = new Param(ctx, 350); this.Q = new Param(ctx, 1); }
}
class StereoPannerNode extends Node {
  constructor(ctx) { super(ctx, 'panner'); this.pan = new Param(ctx, 0); }
}
class AudioBufferSourceNode extends Node {
  constructor(ctx) {
    super(ctx, 'source'); this.buffer = null; this.loop = false; this.playbackRate = new Param(ctx, 1);
    this.startCalls = []; this.stopCalls = [];
  }
  start(at, offset) { this.startCalls.push([at, offset]); }
  stop(at) { this.stopCalls.push(at); }
  get stopped() { return this.stopCalls.length > 0; }
}

// A buffer with data: channel arrays are made on first use (a quiet sine, different per channel), so a test that
// never looks at the samples pays nothing.
export function fakeBuffer(duration, sampleRate = 44100, channels = 2, length = Math.round(duration * sampleRate)) {
  const data = [];
  return {
    duration, sampleRate, length, numberOfChannels: channels,
    getChannelData(c) {
      return data[c] ||= Float32Array.from({ length }, (_, i) => 0.5 * Math.sin(i * 0.01 * (c + 1)));
    },
  };
}

// Bytes a test can hand out: the "audio" is just its duration in seconds.
export const bytesFor = (seconds) => new Float64Array([seconds]).buffer;

// decodeMode: 'ok' (resolves at once) | 'fail' (rejects) | 'manual' (waits in pendingDecodes, resolve()/reject() by hand)
// decodeStyle: 'promise' | 'callback' (the old form: success and error callbacks, no returned promise)
// resumeTo: the state resume() leaves the context in ('running', or 'suspended' like a browser that did not allow sound)
export function fakeContext() {
  const ctx = {
    currentTime: 0, sampleRate: 44100, state: 'suspended', decodeMode: 'ok', decodeStyle: 'promise', resumeTo: 'running',
    buffers: [], gains: [], filters: [], panners: [], sources: [], decodeCalls: [], pendingDecodes: [], resumeCalls: 0,
    destination: { kind: 'destination', out: [] },
    advance(s) { ctx.currentTime += s; },
    createGain() { const n = new GainNode(ctx); ctx.gains.push(n); return n; },
    createBiquadFilter() { const n = new BiquadFilterNode(ctx); ctx.filters.push(n); return n; },
    createStereoPanner() { const n = new StereoPannerNode(ctx); ctx.panners.push(n); return n; },
    createBuffer(channels, length, sampleRate) { const b = fakeBuffer(length / sampleRate, sampleRate, channels, length); ctx.buffers.push(b); return b; },
    createBufferSource() { const n = new AudioBufferSourceNode(ctx); ctx.sources.push(n); return n; },
    resume() { ctx.resumeCalls++; ctx.state = ctx.resumeTo; return Promise.resolve(); },
    decodeAudioData(bytes, ok, fail) {
      // a real decode takes the buffer away from the caller: detach it, so a missing slice(0) shows up
      const copy = structuredClone(bytes, { transfer: [bytes] });
      const duration = new Float64Array(copy)[0];
      ctx.decodeCalls.push({ duration });
      const buffer = fakeBuffer(duration);
      const settle = (resolve, reject) => {
        if (ctx.decodeMode === 'fail') reject(new Error('EncodingError'));
        else if (ctx.decodeMode === 'manual') ctx.pendingDecodes.push({ resolve: () => resolve(buffer), reject: (e) => reject(e || new Error('EncodingError')) });
        else resolve(buffer);
      };
      if (ctx.decodeStyle === 'callback') { settle((b) => ok(b), (e) => fail(e)); return undefined; }
      return new Promise(settle);
    },
  };
  return ctx;
}

// the nodes behind a theme/sample source: source -> filter -> gain, or source -> gain
export const gainOf = (src) => { let n = src.out[0]; while (n && n.kind !== 'gain') n = n.out[0]; return n; };
export const filterOf = (src) => (src.out[0] && src.out[0].kind === 'filter' ? src.out[0] : null);

export function fakeTimers() {
  let now = 0, id = 0, seq = 0;
  const list = new Map();
  return {
    set(fn, ms) { const i = ++id; list.set(i, { fn, at: now + ms, seq: seq++ }); return i; },
    clear(i) { list.delete(i); },
    run(ms) {
      const end = now + ms;
      for (;;) {
        let best = null, bestId = null;
        for (const [i, t] of list) if (t.at <= end && (!best || t.at < best.at || (t.at === best.at && t.seq < best.seq))) { best = t; bestId = i; }
        if (!best) break;
        list.delete(bestId); now = best.at; best.fn();
      }
      now = end;
    },
    get pending() { return list.size; },
  };
}
