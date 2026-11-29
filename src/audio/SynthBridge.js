/**
 * Main-thread side of the audio synthesis worker (see synthWorker.js).
 *
 * start() is called once at boot so the lobby never has to synthesise audio on the UI thread.
 * Consumers (AudioManager) subscribe after their AudioContext exists; every message received
 * so far is replayed, then new ones are delivered as they arrive.
 *
 * If Workers are unavailable or the worker errors, isActive() becomes false and the audio
 * classes fall back to their original synchronous rendering.
 */
const SYNTH_SAMPLE_RATE = 44100; // WebAudio resamples buffers to the context rate automatically.

class SynthBridge {
  constructor() {
    /** @type {Worker | null} */
    this.worker = null;
    this.failed = false;
    this.started = false;
    this.allDone = false;
    /** Messages that arrived before anyone subscribed (freed once replayed). */
    /** @type {Array<any>} */
    this.received = [];
    /** @type {Set<(msg: any) => void>} */
    this.listeners = new Set();
    /** @type {Set<() => void>} */
    this.failListeners = new Set();
  }

  start() {
    if (this.started) return this.isActive();
    this.started = true;
    if (typeof Worker === 'undefined') {
      this.failed = true;
      return false;
    }
    try {
      this.worker = new Worker(new URL('./synthWorker.js', import.meta.url), { type: 'module' });
      this.worker.onmessage = (event) => this._onMessage(event.data);
      this.worker.onerror = () => this._fail();
      this.worker.onmessageerror = () => this._fail();
      this.worker.postMessage({ type: 'start', sampleRate: SYNTH_SAMPLE_RATE });
      return true;
    } catch {
      this._fail();
      return false;
    }
  }

  isActive() {
    return this.started && !this.failed && Boolean(this.worker);
  }

  _onMessage(msg) {
    if (!msg) return;
    if (msg.kind === 'error') {
      this._fail();
      return;
    }
    if (msg.kind === 'all-done') this.allDone = true;
    if (this.listeners.size === 0) {
      this.received.push(msg);
    } else {
      for (const cb of this.listeners) cb(msg);
    }
    if (msg.kind === 'all-done' && this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
  }

  _fail() {
    if (this.failed) return;
    if (this.allDone) return;
    this.failed = true;
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    for (const cb of this.failListeners) cb();
  }

  /**
   * @param {(msg: any) => void} onMessage
   * @param {() => void} [onFail]
   * @returns {() => void} unsubscribe
   */
  subscribe(onMessage, onFail) {
    this.listeners.add(onMessage);
    if (onFail) this.failListeners.add(onFail);
    const backlog = this.received;
    this.received = [];
    for (const msg of backlog) onMessage(msg);
    return () => {
      this.listeners.delete(onMessage);
      if (onFail) this.failListeners.delete(onFail);
    };
  }
}

export const audioSynthBridge = new SynthBridge();

/**
 * Copies a worker wire buffer ({ sr, channels }) into a real AudioBuffer.
 * @param {BaseAudioContext} ctx
 * @param {{ sr: number, channels: Float32Array[] } | null} wire
 * @returns {AudioBuffer | null}
 */
export function wireToAudioBuffer(ctx, wire) {
  if (!wire || !wire.channels.length) return null;
  const buf = ctx.createBuffer(wire.channels.length, wire.channels[0].length, wire.sr);
  for (let i = 0; i < wire.channels.length; i += 1) {
    if (typeof buf.copyToChannel === 'function') {
      buf.copyToChannel(wire.channels[i], i);
    } else {
      buf.getChannelData(i).set(wire.channels[i]);
    }
  }
  return buf;
}
