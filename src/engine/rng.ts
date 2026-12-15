const streamTags = { market: 0x6d61726b, pipeline: 0x70697065, deals: 0x6465616c, retention: 0x7265746e, people: 0x70656f70, recruiting: 0x72656372, events: 0x6576656e };

export type Stream = keyof typeof streamTags;

export interface RngState {
  algorithm: 'xorshift32-v1';
  masterSeed: number;
  streams: Record<Stream, number>;
}

function mix32(value: number): number {
  value = Math.imul(value ^ (value >>> 16), 0x7feb352d);
  value = Math.imul(value ^ (value >>> 15), 0x846ca68b);
  return ((value ^ (value >>> 16)) >>> 0) || 1;
}

export function createRng(seed: number): RngState {
  const masterSeed = seed >>> 0;
  return {
    algorithm: 'xorshift32-v1',
    masterSeed,
    streams: {
      market: mix32(masterSeed ^ streamTags.market),
      pipeline: mix32(masterSeed ^ streamTags.pipeline),
      deals: mix32(masterSeed ^ streamTags.deals),
      retention: mix32(masterSeed ^ streamTags.retention),
      people: mix32(masterSeed ^ streamTags.people),
      recruiting: mix32(masterSeed ^ streamTags.recruiting),
      events: mix32(masterSeed ^ streamTags.events),
    },
  };
}

export function createDraws(rng: RngState) {
  const state: RngState = { ...rng, streams: { ...rng.streams } };
  return {
    state,
    draw(stream: Stream): number {
      let value = state.streams[stream];
      value ^= value << 13;
      value ^= value >>> 17;
      value ^= value << 5;
      state.streams[stream] = value >>> 0;
      return state.streams[stream] / 0x1_0000_0000;
    },
  };
}
