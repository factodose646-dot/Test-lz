/**
 * Audio synthesis worker.
 *
 * Renders every procedural sound (music tracks, ambience loops, SFX bank) off the main thread.
 * Previously this ran synchronously on the first tap in the lobby and froze the UI for seconds
 * on phones, and then again every 1.5s while "pre-warming" music tracks (also during matches).
 *
 * Protocol:
 *   main -> worker: { type: 'start', sampleRate }
 *   worker -> main: { kind: 'sfx' | 'track' | 'amb' | 'sfx-done' | 'all-done', ... }
 * All sample data is sent as transferable Float32Arrays.
 */
import { createProceduralSfxBankTasks } from './SfxSynth.js';
import { renderSequencerTrack, SEQUENCER_TRACKS } from './MusicManager.js';
import {
  buildWindBuffer,
  buildOceanBuffer,
  buildCricketsBuffer,
  buildBirdChirpVariants,
} from './AmbienceManager.js';

/** Minimal AudioBuffer stand-in: the synth code only needs getChannelData(). */
function createRawBuffer(channels, length, sampleRate) {
  const data = [];
  for (let i = 0; i < channels; i += 1) data.push(new Float32Array(length));
  return {
    numberOfChannels: channels,
    length,
    sampleRate,
    data,
    getChannelData(i) {
      return data[i];
    },
  };
}

const toWire = (raw) => (raw ? { sr: raw.sampleRate, channels: raw.data } : null);
const collect = (wires, out) => {
  for (const w of wires) {
    if (w) for (const c of w.channels) out.push(c.buffer);
  }
  return out;
};

const TRACK_ORDER = ['menu', 'plane', 'calm', 'combat', 'final_zone', 'victory', 'defeat'];

function run(sampleRate) {
  const post = (msg, wires) => globalThis.postMessage(msg, collect(wires, []));
  const sr = sampleRate || 44100;

  const postTrack = (id) => {
    const def = SEQUENCER_TRACKS[id];
    if (!def) return;
    const rendered = renderSequencerTrack(createRawBuffer, sr, def);
    const base = toWire(rendered.baseBuffer);
    const combat = toWire(rendered.combatBuffer);
    post({ kind: 'track', id, base, combat }, [base, combat]);
  };

  // 1. Lobby music first, then ambience, then SFX (UI taps), then the remaining tracks.
  postTrack('menu');

  const wind = toWire(buildWindBuffer(createRawBuffer, sr));
  post({ kind: 'amb', name: 'wind', buf: wind }, [wind]);
  const ocean = toWire(buildOceanBuffer(createRawBuffer, sr));
  post({ kind: 'amb', name: 'ocean', buf: ocean }, [ocean]);
  const crickets = toWire(buildCricketsBuffer(createRawBuffer, sr));
  post({ kind: 'amb', name: 'crickets', buf: crickets }, [crickets]);
  const birds = buildBirdChirpVariants(createRawBuffer, sr).map(toWire);
  post({ kind: 'amb', name: 'birds', bufs: birds }, birds);

  const { bank, tasks } = createProceduralSfxBankTasks(createRawBuffer, sr);
  for (let i = 0; i < tasks.length; i += 1) {
    const id = tasks[i]();
    const variants = bank.get(id).map(toWire);
    bank.delete(id);
    post({ kind: 'sfx', id, variants }, variants);
  }
  post({ kind: 'sfx-done' }, []);

  for (const id of TRACK_ORDER) {
    if (id !== 'menu') postTrack(id);
  }
  post({ kind: 'all-done' }, []);
}

globalThis.onmessage = (event) => {
  const msg = event.data;
  if (!msg || msg.type !== 'start') return;
  try {
    run(msg.sampleRate);
  } catch (err) {
    globalThis.postMessage({ kind: 'error', message: String(err && err.message ? err.message : err) });
  }
};
