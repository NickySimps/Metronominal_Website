let cachedNoiseBuffer = null;
let cachedNoiseSampleRate = 0;

function getSharedNoiseBuffer(audioContext) {
  if (cachedNoiseBuffer && cachedNoiseSampleRate === audioContext.sampleRate) {
    return cachedNoiseBuffer;
  }
  const bufferSize = audioContext.sampleRate * 2;
  const buffer = audioContext.createBuffer(1, bufferSize, audioContext.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < bufferSize; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  cachedNoiseBuffer = buffer;
  cachedNoiseSampleRate = audioContext.sampleRate;
  return buffer;
}

const PITCH_POW_TABLE = {};
for (let i = -24; i <= 24; i++) {
  PITCH_POW_TABLE[i] = Math.pow(2, i / 12);
}

function getPitchMult(pitchShift = 0) {
  const p = Math.round(pitchShift || 0);
  return PITCH_POW_TABLE[p] !== undefined ? PITCH_POW_TABLE[p] : Math.pow(2, p / 12);
}

const SoundSynth = {
  /**
   * Plays a crisp synthesized high metronome click (modeled after Click1.mp3:
   * 1700Hz woody body + 2250Hz overtone + 550Hz thump + 4500Hz sharp 4ms snap).
   */
  playClick1: (
    audioContext,
    time,
    {
      volume = 1.0,
      frequency = 1700,
      filterFrequency = 4500,
      attack = 0.001,
      decay = 0.018,
      sustain = 0.08,
      release = 0.014,
      pitchShift = 0,
    } = {},
    destination = null,
    lifetime = null
  ) => {
    if (lifetime && !lifetime.active) return;
    const pMult = getPitchMult(pitchShift);
    const out = destination || audioContext.destination;
    const dur = Math.max(0.012, attack + decay + release);

    // Primary crisp wood/plastic click body (1700Hz -> slight downward drop)
    const osc1 = audioContext.createOscillator();
    if (lifetime && !lifetime.ownSource(osc1)) return;
    const gain1 = audioContext.createGain();
    osc1.type = "triangle";
    osc1.frequency.setValueAtTime(frequency * 1.12 * pMult, time);
    osc1.frequency.exponentialRampToValueAtTime(Math.max(40, frequency * 0.92 * pMult), time + Math.max(0.006, decay));
    gain1.gain.setValueAtTime(0.0001, time);
    gain1.gain.linearRampToValueAtTime(volume * 0.88, time + Math.max(0.0008, attack));
    gain1.gain.exponentialRampToValueAtTime(Math.max(0.0001, volume * Math.max(0.01, sustain) * 0.45), time + attack + decay);
    gain1.gain.exponentialRampToValueAtTime(0.0001, time + dur + 0.006);
    osc1.connect(gain1);
    gain1.connect(out);

    // Upper woody harmonic + subtle low knock
    const osc2 = audioContext.createOscillator();
    if (lifetime && !lifetime.ownSource(osc2)) return;
    const gain2 = audioContext.createGain();
    osc2.type = "sine";
    osc2.frequency.setValueAtTime(frequency * 1.32 * pMult, time);
    osc2.frequency.exponentialRampToValueAtTime(Math.max(40, frequency * 0.34 * pMult), time + Math.max(0.008, decay * 0.8));
    gain2.gain.setValueAtTime(0.0001, time);
    gain2.gain.linearRampToValueAtTime(volume * 0.42, time + Math.max(0.0008, attack));
    gain2.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    osc2.connect(gain2);
    gain2.connect(out);

    // Crisp 4.5kHz transient tick snap
    const noise = audioContext.createBufferSource();
    if (lifetime && !lifetime.ownSource(noise)) return;
    const bp = audioContext.createBiquadFilter();
    const nGain = audioContext.createGain();
    noise.buffer = getSharedNoiseBuffer(audioContext);
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(Math.min(18000, filterFrequency * pMult), time);
    bp.Q.setValueAtTime(2.2, time);
    nGain.gain.setValueAtTime(0.0001, time);
    nGain.gain.linearRampToValueAtTime(volume * 0.65, time + 0.001);
    nGain.gain.exponentialRampToValueAtTime(0.0001, time + Math.min(0.018, dur * 0.7));
    noise.connect(bp);
    bp.connect(nGain);
    nGain.connect(out);

    osc1.start(time);
    osc2.start(time);
    noise.start(time);
    const stopAt = time + dur + 0.025;
    osc1.stop(stopAt);
    osc2.stop(stopAt);
    noise.stop(stopAt);
  },

  /**
   * Plays a crisp synthesized lower metronome click (modeled after Click2.mp3:
   * 850Hz woody tock + 250Hz warm low knock + 5100Hz tight click transient).
   */
  playClick2: (
    audioContext,
    time,
    {
      volume = 1.0,
      frequency = 850,
      filterFrequency = 5100,
      attack = 0.001,
      decay = 0.016,
      sustain = 0.08,
      release = 0.014,
      pitchShift = 0,
    } = {},
    destination = null,
    lifetime = null
  ) => {
    if (lifetime && !lifetime.active) return;
    const pMult = getPitchMult(pitchShift);
    const out = destination || audioContext.destination;
    const dur = Math.max(0.012, attack + decay + release);

    // Lower resonant woody body (850Hz)
    const osc1 = audioContext.createOscillator();
    if (lifetime && !lifetime.ownSource(osc1)) return;
    const gain1 = audioContext.createGain();
    osc1.type = "triangle";
    osc1.frequency.setValueAtTime(frequency * 1.15 * pMult, time);
    osc1.frequency.exponentialRampToValueAtTime(Math.max(40, frequency * 0.72 * pMult), time + Math.max(0.006, decay));
    gain1.gain.setValueAtTime(0.0001, time);
    gain1.gain.linearRampToValueAtTime(volume * 0.8, time + Math.max(0.0008, attack));
    gain1.gain.exponentialRampToValueAtTime(Math.max(0.0001, volume * Math.max(0.01, sustain) * 0.4), time + attack + decay);
    gain1.gain.exponentialRampToValueAtTime(0.0001, time + dur + 0.006);
    osc1.connect(gain1);
    gain1.connect(out);

    // Warm 250Hz housing knock
    const osc2 = audioContext.createOscillator();
    if (lifetime && !lifetime.ownSource(osc2)) return;
    const gain2 = audioContext.createGain();
    osc2.type = "sine";
    osc2.frequency.setValueAtTime(Math.max(40, frequency * 0.34 * pMult), time);
    osc2.frequency.exponentialRampToValueAtTime(Math.max(30, frequency * 0.24 * pMult), time + Math.max(0.008, decay));
    gain2.gain.setValueAtTime(0.0001, time);
    gain2.gain.linearRampToValueAtTime(volume * 0.72, time + Math.max(0.001, attack));
    gain2.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    osc2.connect(gain2);
    gain2.connect(out);

    // Tight high snap transient (5100Hz)
    const noise = audioContext.createBufferSource();
    if (lifetime && !lifetime.ownSource(noise)) return;
    const bp = audioContext.createBiquadFilter();
    const nGain = audioContext.createGain();
    noise.buffer = getSharedNoiseBuffer(audioContext);
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(Math.min(18000, filterFrequency * pMult), time);
    bp.Q.setValueAtTime(1.9, time);
    nGain.gain.setValueAtTime(0.0001, time);
    nGain.gain.linearRampToValueAtTime(volume * 0.58, time + 0.001);
    nGain.gain.exponentialRampToValueAtTime(0.0001, time + Math.min(0.016, dur * 0.65));
    noise.connect(bp);
    bp.connect(nGain);
    nGain.connect(out);

    osc1.start(time);
    osc2.start(time);
    noise.start(time);
    const stopAt = time + dur + 0.025;
    osc1.stop(stopAt);
    osc2.stop(stopAt);
    noise.stop(stopAt);
  },

  /**
   * Plays a synthesized mechanical wind-up double-ratchet crank (modeled after Crank1.mp3:
   * crisp metallic click at t=0 + second ratchet catch at t=+72ms).
   */
  playCrank1: (
    audioContext,
    time,
    {
      volume = 1.0,
      frequency = 1550,
      filterFrequency = 4400,
      attack = 0.001,
      decay = 0.022,
      sustain = 0.08,
      release = 0.022,
      pitchShift = 0,
    } = {},
    destination = null,
    lifetime = null
  ) => {
    if (lifetime && !lifetime.active) return;
    const pMult = getPitchMult(pitchShift);
    const out = destination || audioContext.destination;
    const hitDur = Math.max(0.014, attack + decay + release);
    const hits = [
      { offset: 0, gain: 0.92, fMul: 0.88, nMul: 0.92 },
      { offset: 0.072, gain: 0.82, fMul: 1.08, nMul: 1.1 },
    ];
    for (const h of hits) {
      const t = time + h.offset;
      const osc = audioContext.createOscillator();
      if (lifetime && !lifetime.ownSource(osc)) return;
      const oGain = audioContext.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(frequency * h.fMul * pMult, t);
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, frequency * 0.22 * pMult), t + Math.max(0.01, decay));
      oGain.gain.setValueAtTime(0.0001, t);
      oGain.gain.linearRampToValueAtTime(volume * h.gain * 0.65, t + Math.max(0.001, attack));
      oGain.gain.exponentialRampToValueAtTime(Math.max(0.0001, volume * Math.max(0.01, sustain) * 0.25), t + attack + decay);
      oGain.gain.exponentialRampToValueAtTime(0.0001, t + hitDur);
      osc.connect(oGain);
      oGain.connect(out);

      const noise = audioContext.createBufferSource();
      if (lifetime && !lifetime.ownSource(noise)) return;
      const bp = audioContext.createBiquadFilter();
      const nGain = audioContext.createGain();
      noise.buffer = getSharedNoiseBuffer(audioContext);
      bp.type = "bandpass";
      bp.frequency.setValueAtTime(Math.min(18000, filterFrequency * h.nMul * pMult), t);
      bp.Q.setValueAtTime(2.6, t);
      nGain.gain.setValueAtTime(0.0001, t);
      nGain.gain.linearRampToValueAtTime(volume * h.gain * 0.82, t + 0.0015);
      nGain.gain.exponentialRampToValueAtTime(0.0001, t + Math.min(0.024, hitDur * 0.8));
      noise.connect(bp);
      bp.connect(nGain);
      nGain.connect(out);

      osc.start(t);
      noise.start(t);
      const stopAt = t + hitDur + 0.02;
      osc.stop(stopAt);
      noise.stop(stopAt);
    }
  },

  /**
   * Plays a deeper synthesized mechanical double-ratchet crank (modeled after Crank2.mp3:
   * lower woody-metallic snap at t=0 + punchier second settle at t=+60ms).
   */
  playCrank2: (
    audioContext,
    time,
    {
      volume = 1.0,
      frequency = 950,
      filterFrequency = 3200,
      attack = 0.001,
      decay = 0.02,
      sustain = 0.08,
      release = 0.02,
      pitchShift = 0,
    } = {},
    destination = null,
    lifetime = null
  ) => {
    if (lifetime && !lifetime.active) return;
    const pMult = getPitchMult(pitchShift);
    const out = destination || audioContext.destination;
    const hitDur = Math.max(0.014, attack + decay + release);
    const hits = [
      { offset: 0, gain: 0.78, fMul: 1.15, nMul: 1.06 },
      { offset: 0.06, gain: 0.96, fMul: 0.82, nMul: 0.84 },
    ];
    for (const h of hits) {
      const t = time + h.offset;
      const osc = audioContext.createOscillator();
      if (lifetime && !lifetime.ownSource(osc)) return;
      const oGain = audioContext.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(frequency * h.fMul * pMult, t);
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, frequency * 0.28 * pMult), t + Math.max(0.01, decay));
      oGain.gain.setValueAtTime(0.0001, t);
      oGain.gain.linearRampToValueAtTime(volume * h.gain * 0.78, t + Math.max(0.001, attack));
      oGain.gain.exponentialRampToValueAtTime(Math.max(0.0001, volume * Math.max(0.01, sustain) * 0.28), t + attack + decay);
      oGain.gain.exponentialRampToValueAtTime(0.0001, t + hitDur);
      osc.connect(oGain);
      oGain.connect(out);

      const noise = audioContext.createBufferSource();
      if (lifetime && !lifetime.ownSource(noise)) return;
      const bp = audioContext.createBiquadFilter();
      const nGain = audioContext.createGain();
      noise.buffer = getSharedNoiseBuffer(audioContext);
      bp.type = "bandpass";
      bp.frequency.setValueAtTime(Math.min(18000, filterFrequency * h.nMul * pMult), t);
      bp.Q.setValueAtTime(2.0, t);
      nGain.gain.setValueAtTime(0.0001, t);
      nGain.gain.linearRampToValueAtTime(volume * h.gain * 0.64, t + 0.0015);
      nGain.gain.exponentialRampToValueAtTime(0.0001, t + Math.min(0.022, hitDur * 0.75));
      noise.connect(bp);
      bp.connect(nGain);
      nGain.connect(out);

      osc.start(t);
      noise.start(t);
      const stopAt = t + hitDur + 0.02;
      osc.stop(stopAt);
      noise.stop(stopAt);
    }
  },

  /**
   * Plays a synthesized kick drum sound.
   * A kick is a low-frequency sine wave with a rapid pitch and volume drop.
   * @param {AudioContext} audioContext - The global AudioContext.
   * @param {number} time - The time to schedule the sound to play.
   * @param {object} settings - The settings for the sound.
   * @param {AudioNode} destination - The destination node for the sound.
   */
  playKick: (
    audioContext,
    time,
    {
      volume = 1.0,
      startFrequency = 150,
      endFrequency = 50,
      attack = 0.01,
      decay = 0.1,
      sustain = 0.5,
      release = 0.2,
      pitchEnvelopeTime = 0.1,
      pitchShift = 0,
    } = {},
    destination = null,
    lifetime = null
  ) => {
    if (lifetime && !lifetime.active) return;
    const pMult = getPitchMult(pitchShift);
    const osc = audioContext.createOscillator();
    if (lifetime && !lifetime.ownSource(osc)) return;
    const gain = audioContext.createGain();

    osc.connect(gain);
    gain.connect(destination || audioContext.destination);

    // Set master volume
    gain.gain.setValueAtTime(0, time);
    gain.gain.linearRampToValueAtTime(volume, time + attack);
    gain.gain.linearRampToValueAtTime(volume * sustain, time + attack + decay);
    gain.gain.setValueAtTime(volume * sustain, time + attack + decay + release);
    gain.gain.linearRampToValueAtTime(0, time + attack + decay + release + 0.01);

    // Pitch Envelope (from startFrequency down to endFrequency)
    osc.frequency.setValueAtTime(startFrequency * pMult, time);
    osc.frequency.exponentialRampToValueAtTime(
      endFrequency * pMult,
      time + pitchEnvelopeTime
    );

    osc.start(time);
    osc.stop(time + attack + decay + release + 0.1);
  },

  /**
   * Plays a synthesized snare drum sound.
   * A snare is a mix of a tonal "thump" and a burst of filtered noise.
   * @param {AudioContext} audioContext - The global AudioContext.
   * @param {number} time - The time to schedule the sound to play.
   * @param {object} settings - The settings for the sound.
   * @param {AudioNode} destination - The destination node for the sound.
   */
  playSnare: (
    audioContext,
    time,
    {
      volume = 1.0,
      bodyFrequencyStart = 200,
      bodyFrequencyEnd = 100,
      attack = 0.01,
      decay = 0.1,
      sustain = 0.5,
      release = 0.2,
      noiseFilterFrequency = 1500,
      pitchShift = 0,
    } = {},
    destination = null,
    lifetime = null
  ) => {
    if (lifetime && !lifetime.active) return;
    const pMult = getPitchMult(pitchShift);
    const osc = audioContext.createOscillator();
    if (lifetime && !lifetime.ownSource(osc)) return;
    const gain = audioContext.createGain();
    const noise = audioContext.createBufferSource();
    if (lifetime && !lifetime.ownSource(noise)) return;
    const noiseFilter = audioContext.createBiquadFilter();
    const noiseGain = audioContext.createGain();

    const finalDestination = destination || audioContext.destination;

    // Configure the tonal part (the "body" of the snare)
    osc.type = "triangle";
    osc.frequency.setValueAtTime(bodyFrequencyStart * pMult, time);
    osc.frequency.exponentialRampToValueAtTime(bodyFrequencyEnd * pMult, time + 0.1);
    
    gain.gain.setValueAtTime(0, time);
    gain.gain.linearRampToValueAtTime(volume * 0.7, time + attack);
    gain.gain.linearRampToValueAtTime(volume * 0.7 * sustain, time + attack + decay);
    gain.gain.setValueAtTime(volume * 0.7 * sustain, time + attack + decay + release);
    gain.gain.linearRampToValueAtTime(0, time + attack + decay + release + 0.01);

    osc.connect(gain);
    gain.connect(finalDestination);

    // Configure the noise part (the "snap" of the snare)
    noise.buffer = getSharedNoiseBuffer(audioContext);

    noiseFilter.type = "highpass";
    noiseFilter.frequency.value = noiseFilterFrequency * pMult;

    noiseGain.gain.setValueAtTime(0, time);
    noiseGain.gain.linearRampToValueAtTime(volume * 0.8, time + attack);
    noiseGain.gain.linearRampToValueAtTime(volume * 0.8 * sustain, time + attack + decay);
    noiseGain.gain.setValueAtTime(volume * 0.8 * sustain, time + attack + decay + release);
    noiseGain.gain.linearRampToValueAtTime(0, time + attack + decay + release + 0.01);

    noise.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    noiseGain.connect(finalDestination);

    osc.start(time);
    noise.start(time);

    const stopTime = time + attack + decay + release + 0.1;
    osc.stop(stopTime);
    noise.stop(stopTime);
  },

  playHiHat: (
    audioContext,
    time,
    { volume = 1.0, filterFrequency = 7000, attack = 0.01, decay = 0.05, sustain = 0.1, release = 0.05, pitchShift = 0 } = {},
    destination = null,
    lifetime = null
  ) => {
    if (lifetime && !lifetime.active) return;
    const pMult = getPitchMult(pitchShift);
    const noise = audioContext.createBufferSource();
    if (lifetime && !lifetime.ownSource(noise)) return;
    const noiseFilter = audioContext.createBiquadFilter();
    const noiseGain = audioContext.createGain();

    noise.buffer = getSharedNoiseBuffer(audioContext);

    noiseFilter.type = "highpass";
    noiseFilter.frequency.value = filterFrequency * pMult;

    noiseGain.gain.setValueAtTime(0, time);
    noiseGain.gain.linearRampToValueAtTime(volume * 0.4, time + attack);
    noiseGain.gain.linearRampToValueAtTime(volume * 0.4 * sustain, time + attack + decay);
    noiseGain.gain.setValueAtTime(volume * 0.4 * sustain, time + attack + decay + release);
    noiseGain.gain.linearRampToValueAtTime(0, time + attack + decay + release + 0.01);

    noise.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    noiseGain.connect(destination || audioContext.destination);

    noise.start(time);
    noise.stop(time + attack + decay + release + 0.1);
  },

  playOpenHiHat: (
    audioContext,
    time,
    { volume = 1.0, filterFrequency = 6000, attack = 0.01, decay = 0.2, sustain = 0.1, release = 0.2, pitchShift = 0 } = {},
    destination = null,
    lifetime = null
  ) => {
    if (lifetime && !lifetime.active) return;
    const pMult = getPitchMult(pitchShift);
    const noise = audioContext.createBufferSource();
    if (lifetime && !lifetime.ownSource(noise)) return;
    const noiseFilter = audioContext.createBiquadFilter();
    const noiseGain = audioContext.createGain();

    noise.buffer = getSharedNoiseBuffer(audioContext);

    noiseFilter.type = "highpass";
    noiseFilter.frequency.value = filterFrequency * pMult;

    noiseGain.gain.setValueAtTime(0, time);
    noiseGain.gain.linearRampToValueAtTime(volume * 0.4, time + attack);
    noiseGain.gain.linearRampToValueAtTime(volume * 0.4 * sustain, time + attack + decay);
    noiseGain.gain.setValueAtTime(volume * 0.4 * sustain, time + attack + decay + release);
    noiseGain.gain.linearRampToValueAtTime(0, time + attack + decay + release + 0.01);

    noise.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    noiseGain.connect(destination || audioContext.destination);

    noise.start(time);
    noise.stop(time + attack + decay + release + 0.1);
  },

  /**
   * Plays a synthesized high tom drum sound.
   * @param {AudioContext} audioContext - The global AudioContext.
   * @param {number} time - The time to schedule the sound to play.
   * @param {object} settings - The settings for the sound.
   * @param {AudioNode} destination - The destination node for the sound.
   */
  playHiTom: (
    audioContext,
    time,
    { volume = 1.0, startFrequency = 300, endFrequency = 150, attack = 0.01, decay = 0.2, sustain = 0.1, release = 0.1, pitchShift = 0 } = {},
    destination = null,
    lifetime = null
  ) => {
    if (lifetime && !lifetime.active) return;
    const pMult = getPitchMult(pitchShift);
    const osc = audioContext.createOscillator();
    if (lifetime && !lifetime.ownSource(osc)) return;
    const gain = audioContext.createGain();

    osc.frequency.setValueAtTime(startFrequency * pMult, time);
    osc.frequency.exponentialRampToValueAtTime(endFrequency * pMult, time + 0.2);
    osc.type = "triangle";
    
    gain.gain.setValueAtTime(0, time);
    gain.gain.linearRampToValueAtTime(volume, time + attack);
    gain.gain.linearRampToValueAtTime(volume * sustain, time + attack + decay);
    gain.gain.setValueAtTime(volume * sustain, time + attack + decay + release);
    gain.gain.linearRampToValueAtTime(0, time + attack + decay + release + 0.01);

    osc.connect(gain);
    gain.connect(destination || audioContext.destination);

    osc.start(time);
    osc.stop(time + attack + decay + release + 0.1);
  },

  playMidTom: (
    audioContext,
    time,
    { volume = 1.0, startFrequency = 150, endFrequency = 80, attack = 0.01, decay = 0.3, sustain = 0.1, release = 0.1, pitchShift = 0 } = {},
    destination = null,
    lifetime = null
  ) => {
    if (lifetime && !lifetime.active) return;
    const pMult = getPitchMult(pitchShift);
    const osc = audioContext.createOscillator();
    if (lifetime && !lifetime.ownSource(osc)) return;
    const gain = audioContext.createGain();

    osc.frequency.setValueAtTime(startFrequency * pMult, time);
    osc.frequency.exponentialRampToValueAtTime(endFrequency * pMult, time + 0.25);
    osc.type = "triangle";
    
    gain.gain.setValueAtTime(0, time);
    gain.gain.linearRampToValueAtTime(volume, time + attack);
    gain.gain.linearRampToValueAtTime(volume * sustain, time + attack + decay);
    gain.gain.setValueAtTime(volume * sustain, time + attack + decay + release);
    gain.gain.linearRampToValueAtTime(0, time + attack + decay + release + 0.01);

    osc.connect(gain);
    gain.connect(destination || audioContext.destination);

    osc.start(time);
    osc.stop(time + attack + decay + release + 0.1);
  },

  playLowTom: (
    audioContext,
    time,
    { volume = 1.0, startFrequency = 100, endFrequency = 50, attack = 0.01, decay = 0.4, sustain = 0.1, release = 0.1, pitchShift = 0 } = {},
    destination = null,
    lifetime = null
  ) => {
    if (lifetime && !lifetime.active) return;
    const pMult = getPitchMult(pitchShift);
    const osc = audioContext.createOscillator();
    if (lifetime && !lifetime.ownSource(osc)) return;
    const gain = audioContext.createGain();

    osc.frequency.setValueAtTime(startFrequency * pMult, time);
    osc.frequency.exponentialRampToValueAtTime(endFrequency * pMult, time + 0.3);
    osc.type = "triangle";
    
    gain.gain.setValueAtTime(0, time);
    gain.gain.linearRampToValueAtTime(volume, time + attack);
    gain.gain.linearRampToValueAtTime(volume * sustain, time + attack + decay);
    gain.gain.setValueAtTime(volume * sustain, time + attack + decay + release);
    gain.gain.linearRampToValueAtTime(0, time + attack + decay + release + 0.01);

    osc.connect(gain);
    gain.connect(destination || audioContext.destination);

    osc.start(time);
    osc.stop(time + attack + decay + release + 0.1);
  },

  playClap: (
    audioContext,
    time,
    { volume = 1.0, filterFrequency = 1200, qValue = 15, attack = 0.01, decay = 0.1, sustain = 0.1, release = 0.1, pitchShift = 0 } = {},
    destination = null,
    lifetime = null
  ) => {
    if (lifetime && !lifetime.active) return;
    const pMult = getPitchMult(pitchShift);
    const noise = audioContext.createBufferSource();
    if (lifetime && !lifetime.ownSource(noise)) return;
    const noiseFilter = audioContext.createBiquadFilter();
    const noiseGain = audioContext.createGain();

    noise.buffer = getSharedNoiseBuffer(audioContext);

    noiseFilter.type = "bandpass";
    noiseFilter.frequency.value = filterFrequency * pMult;
    noiseFilter.Q.value = qValue;

    noiseGain.gain.setValueAtTime(0, time);
    noiseGain.gain.linearRampToValueAtTime(volume, time + attack);
    noiseGain.gain.linearRampToValueAtTime(volume * sustain, time + attack + decay);
    noiseGain.gain.setValueAtTime(volume * sustain, time + attack + decay + release);
    noiseGain.gain.linearRampToValueAtTime(0, time + attack + decay + release + 0.01);

    noise.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    noiseGain.connect(destination || audioContext.destination);

    noise.start(time);
    noise.stop(time + attack + decay + release + 0.1);
  },

  playClaves: (
    audioContext,
    time,
    { volume = 1.0, frequency = 2500, attack = 0.01, decay = 0.05, sustain = 0.1, release = 0.05, pitchShift = 0 } = {},
    destination = null,
    lifetime = null
  ) => {
    if (lifetime && !lifetime.active) return;
    const pMult = getPitchMult(pitchShift);
    const osc = audioContext.createOscillator();
    if (lifetime && !lifetime.ownSource(osc)) return;
    const gain = audioContext.createGain();

    osc.type = "sine";
    osc.frequency.setValueAtTime(frequency * pMult, time);

    gain.gain.setValueAtTime(0, time);
    gain.gain.linearRampToValueAtTime(volume, time + attack);
    gain.gain.linearRampToValueAtTime(volume * sustain, time + attack + decay);
    gain.gain.setValueAtTime(volume * sustain, time + attack + decay + release);
    gain.gain.linearRampToValueAtTime(0, time + attack + decay + release + 0.01);

    osc.connect(gain);
    gain.connect(destination || audioContext.destination);

    osc.start(time);
    osc.stop(time + attack + decay + release + 0.1);
  },

  playShaker: (
    audioContext,
    time,
    { volume = 1.0, filterFrequency = 6000, qValue = 5, attack = 0.01, decay = 0.1, sustain = 0.1, release = 0.1, pitchShift = 0 } = {},
    destination = null,
    lifetime = null
  ) => {
    if (lifetime && !lifetime.active) return;
    const pMult = getPitchMult(pitchShift);
    const noise = audioContext.createBufferSource();
    if (lifetime && !lifetime.ownSource(noise)) return;
    const noiseFilter = audioContext.createBiquadFilter();
    const noiseGain = audioContext.createGain();

    noise.buffer = getSharedNoiseBuffer(audioContext);

    noiseFilter.type = "bandpass";
    noiseFilter.frequency.value = filterFrequency * pMult;
    noiseFilter.Q.value = qValue;

    noiseGain.gain.setValueAtTime(0, time);
    noiseGain.gain.linearRampToValueAtTime(volume * 0.5, time + attack);
    noiseGain.gain.linearRampToValueAtTime(volume * 0.5 * sustain, time + attack + decay);
    noiseGain.gain.setValueAtTime(volume * 0.5 * sustain, time + attack + decay + release);
    noiseGain.gain.linearRampToValueAtTime(0, time + attack + decay + release + 0.01);

    noise.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    noiseGain.connect(destination || audioContext.destination);

    noise.start(time);
    noise.stop(time + attack + decay + release + 0.1);
  },

  /**
   * Plays a synthesized cymbal sound.
   * A cymbal is a complex, sustained burst of filtered noise with a long decay.
   * @param {AudioContext} audioContext - The global AudioContext.
   * @param {number} time - The time to schedule the sound to play.
   * @param {object} settings - The settings for the sound.
   * @param {AudioNode} destination - The destination node for the sound.
   */
  playCymbal: (
    audioContext,
    time,
    { volume = 1.0, filterFrequency = 8000, attack = 0.01, decay = 0.5, sustain = 0.1, release = 0.5, pitchShift = 0 } = {},
    destination = null,
    lifetime = null
  ) => {
    if (lifetime && !lifetime.active) return;
    const pMult = getPitchMult(pitchShift);
    const noise = audioContext.createBufferSource();
    if (lifetime && !lifetime.ownSource(noise)) return;
    const noiseFilter = audioContext.createBiquadFilter();
    const noiseGain = audioContext.createGain();

    noise.buffer = getSharedNoiseBuffer(audioContext);

    noiseFilter.type = "bandpass";
    noiseFilter.frequency.value = filterFrequency * pMult;
    noiseFilter.Q.value = 1;

    noiseGain.gain.setValueAtTime(0, time);
    noiseGain.gain.linearRampToValueAtTime(volume, time + attack);
    noiseGain.gain.linearRampToValueAtTime(volume * sustain, time + attack + decay);
    noiseGain.gain.setValueAtTime(volume * sustain, time + attack + decay + release);
    noiseGain.gain.linearRampToValueAtTime(0, time + attack + decay + release + 0.01);

    noise.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    noiseGain.connect(destination || audioContext.destination);

    noise.start(time);
    noise.stop(time + attack + decay + release + 0.1);
  },

  playCowbell: (
    audioContext,
    time,
    { volume = 1.0, frequency1 = 540, frequency2 = 800, attack = 0.01, decay = 0.1, sustain = 0.1, release = 0.1, pitchShift = 0 } = {},
    destination = null,
    lifetime = null
  ) => {
    if (lifetime && !lifetime.active) return;
    const pMult = getPitchMult(pitchShift);
    const osc1 = audioContext.createOscillator();
    if (lifetime && !lifetime.ownSource(osc1)) return;
    const osc2 = audioContext.createOscillator();
    if (lifetime && !lifetime.ownSource(osc2)) return;
    const gain = audioContext.createGain();

    osc1.type = "square";
    osc1.frequency.setValueAtTime(frequency1 * pMult, time);

    osc2.type = "square";
    osc2.frequency.setValueAtTime(frequency2 * pMult, time);

    gain.gain.setValueAtTime(0, time);
    gain.gain.linearRampToValueAtTime(volume, time + attack);
    gain.gain.linearRampToValueAtTime(volume * sustain, time + attack + decay);
    gain.gain.setValueAtTime(volume * sustain, time + attack + decay + release);
    gain.gain.linearRampToValueAtTime(0, time + attack + decay + release + 0.01);

    osc1.connect(gain);
    osc2.connect(gain);
    gain.connect(destination || audioContext.destination);

    osc1.start(time);
    osc2.start(time);

    const stopTime = time + attack + decay + release + 0.1;
    osc1.stop(stopTime);
    osc2.stop(stopTime);
  },

  playWoodblock: (
    audioContext,
    time,
    { volume = 1.0, frequency = 1000, attack = 0.01, decay = 0.05, sustain = 0.1, release = 0.05, pitchShift = 0 } = {},
    destination = null,
    lifetime = null
  ) => {
    if (lifetime && !lifetime.active) return;
    const pMult = getPitchMult(pitchShift);
    const osc = audioContext.createOscillator();
    if (lifetime && !lifetime.ownSource(osc)) return;
    const gain = audioContext.createGain();

    osc.type = "sine";
    osc.frequency.setValueAtTime(frequency * pMult, time);

    gain.gain.setValueAtTime(0, time);
    gain.gain.linearRampToValueAtTime(volume, time + attack);
    gain.gain.linearRampToValueAtTime(volume * sustain, time + attack + decay);
    gain.gain.setValueAtTime(volume * sustain, time + attack + decay + release);
    gain.gain.linearRampToValueAtTime(0, time + attack + decay + release + 0.01);

    osc.connect(gain);
    gain.connect(destination || audioContext.destination);

    osc.start(time);
    osc.stop(time + attack + decay + release + 0.1);
  },

  playTriangle: (
    audioContext,
    time,
    { volume = 1.0, frequency = 1200, attack = 0.01, decay = 0.2, sustain = 0.1, release = 0.2, pitchShift = 0 } = {},
    destination = null,
    lifetime = null
  ) => {
    if (lifetime && !lifetime.active) return;
    const pMult = getPitchMult(pitchShift);
    const osc = audioContext.createOscillator();
    if (lifetime && !lifetime.ownSource(osc)) return;
    const gain = audioContext.createGain();

    osc.type = "triangle";
    osc.frequency.setValueAtTime(frequency * pMult, time);

    gain.gain.setValueAtTime(0, time);
    gain.gain.linearRampToValueAtTime(volume, time + attack);
    gain.gain.linearRampToValueAtTime(volume * sustain, time + attack + decay);
    gain.gain.setValueAtTime(volume * sustain, time + attack + decay + release);
    gain.gain.linearRampToValueAtTime(0, time + attack + decay + release + 0.01);

    osc.connect(gain);
    gain.connect(destination || audioContext.destination);

    osc.start(time);
    osc.stop(time + attack + decay + release + 0.1);
  },

  playMaraca: (
    audioContext,
    time,
    { volume = 1.0, filterFrequency = 4000, attack = 0.01, decay = 0.05, sustain = 0.1, release = 0.05, pitchShift = 0 } = {},
    destination = null,
    lifetime = null
  ) => {
    if (lifetime && !lifetime.active) return;
    const pMult = getPitchMult(pitchShift);
    const noise = audioContext.createBufferSource();
    if (lifetime && !lifetime.ownSource(noise)) return;
    const noiseFilter = audioContext.createBiquadFilter();
    const noiseGain = audioContext.createGain();

    noise.buffer = getSharedNoiseBuffer(audioContext);

    noiseFilter.type = "highpass";
    noiseFilter.frequency.value = filterFrequency * pMult;

    noiseGain.gain.setValueAtTime(0, time);
    noiseGain.gain.linearRampToValueAtTime(volume, time + attack);
    noiseGain.gain.linearRampToValueAtTime(volume * sustain, time + attack + decay);
    noiseGain.gain.setValueAtTime(volume * sustain, time + attack + decay + release);
    noiseGain.gain.linearRampToValueAtTime(0, time + attack + decay + release + 0.01);

    noise.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    noiseGain.connect(destination || audioContext.destination);

    noise.start(time);
    noise.stop(time + attack + decay + release + 0.1);
  },

  playSine: (
    audioContext,
    time,
    { volume = 1.0, frequency = 440, attack = 0.01, decay = 0.1, sustain = 0.5, release = 0.2, pitchShift = 0 } = {},
    destination = null,
    lifetime = null
  ) => {
    if (lifetime && !lifetime.active) return;
    const pMult = getPitchMult(pitchShift);
    const osc = audioContext.createOscillator();
    if (lifetime && !lifetime.ownSource(osc)) return;
    const gain = audioContext.createGain();

    osc.type = "sine";
    osc.frequency.setValueAtTime(frequency * pMult, time);

    gain.gain.setValueAtTime(0, time);
    gain.gain.linearRampToValueAtTime(volume, time + attack);
    gain.gain.linearRampToValueAtTime(volume * sustain, time + attack + decay);
    gain.gain.setValueAtTime(volume * sustain, time + attack + decay + release);
    gain.gain.linearRampToValueAtTime(0, time + attack + decay + release + 0.01);

    osc.connect(gain);
    gain.connect(destination || audioContext.destination);

    osc.start(time);
    osc.stop(time + attack + decay + release + 0.1);
  },

  playSquare: (
    audioContext,
    time,
    { volume = 1.0, frequency = 440, attack = 0.01, decay = 0.1, sustain = 0.5, release = 0.2, pitchShift = 0 } = {},
    destination = null,
    lifetime = null
  ) => {
    if (lifetime && !lifetime.active) return;
    const pMult = getPitchMult(pitchShift);
    const osc = audioContext.createOscillator();
    if (lifetime && !lifetime.ownSource(osc)) return;
    const gain = audioContext.createGain();

    osc.type = "square";
    osc.frequency.setValueAtTime(frequency * pMult, time);

    gain.gain.setValueAtTime(0, time);
    gain.gain.linearRampToValueAtTime(volume, time + attack);
    gain.gain.linearRampToValueAtTime(volume * sustain, time + attack + decay);
    gain.gain.setValueAtTime(volume * sustain, time + attack + decay + release);
    gain.gain.linearRampToValueAtTime(0, time + attack + decay + release + 0.01);

    osc.connect(gain);
    gain.connect(destination || audioContext.destination);

    osc.start(time);
    osc.stop(time + attack + decay + release + 0.1);
  },

  playSawtooth: (
    audioContext,
    time,
    { volume = 1.0, frequency = 440, attack = 0.01, decay = 0.1, sustain = 0.5, release = 0.2, pitchShift = 0 } = {},
    destination = null,
    lifetime = null
  ) => {
    if (lifetime && !lifetime.active) return;
    const pMult = getPitchMult(pitchShift);
    const osc = audioContext.createOscillator();
    if (lifetime && !lifetime.ownSource(osc)) return;
    const gain = audioContext.createGain();

    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(frequency * pMult, time);

    gain.gain.setValueAtTime(0, time);
    gain.gain.linearRampToValueAtTime(volume, time + attack);
    gain.gain.linearRampToValueAtTime(volume * sustain, time + attack + decay);
    gain.gain.setValueAtTime(volume * sustain, time + attack + decay + release);
    gain.gain.linearRampToValueAtTime(0, time + attack + decay + release + 0.01);

    osc.connect(gain);
    gain.connect(destination || audioContext.destination);

    osc.start(time);
    osc.stop(time + attack + decay + release + 0.1);
  },

  playUltrasaw: (
    audioContext,
    time,
    { volume = 1.0, frequency = 440, attack = 0.01, decay = 0.2, sustain = 0.5, release = 0.2, detune = 15, pitchShift = 0 } = {},
    destination = null,
    lifetime = null
  ) => {
    if (lifetime && !lifetime.active) return;
    const pMult = getPitchMult(pitchShift);
    const gain = audioContext.createGain();
    gain.connect(destination || audioContext.destination);
    gain.gain.setValueAtTime(0, time);
    gain.gain.linearRampToValueAtTime(volume, time + attack);
    gain.gain.linearRampToValueAtTime(volume * sustain, time + attack + decay);
    gain.gain.setValueAtTime(volume * sustain, time + attack + decay + release);
    gain.gain.linearRampToValueAtTime(0, time + attack + decay + release + 0.01);

    const osc1 = audioContext.createOscillator();
    if (lifetime && !lifetime.ownSource(osc1)) return;
    osc1.type = "sawtooth";
    osc1.frequency.setValueAtTime(frequency * pMult, time);
    osc1.detune.setValueAtTime(-detune, time);
    osc1.connect(gain);
    osc1.start(time);
    osc1.stop(time + attack + decay + release + 0.1);

    const osc2 = audioContext.createOscillator();
    if (lifetime && !lifetime.ownSource(osc2)) return;
    osc2.type = "sawtooth";
    osc2.frequency.setValueAtTime(frequency * pMult, time);
    osc2.detune.setValueAtTime(detune, time);
    osc2.connect(gain);
    osc2.start(time);
    osc2.stop(time + attack + decay + release + 0.1);
  },

  /**
   * Plays a synthesized noise sound.
   * @param {AudioContext} audioContext - The global AudioContext.
   * @param {number} time - The time to schedule the sound to play.
   * @param {object} settings - The settings for the sound.
   * @param {AudioNode} destination - The destination node for the sound.
   */
  playNoise: (
    audioContext,
    time,
    { volume = 1.0, attack = 0.01, decay = 0.1, sustain = 0.1, release = 0.1 } = {},
    destination = null,
    lifetime = null
  ) => {
    if (lifetime && !lifetime.active) return;
    const noise = audioContext.createBufferSource();
    if (lifetime && !lifetime.ownSource(noise)) return;
    const noiseGain = audioContext.createGain();

    noise.buffer = getSharedNoiseBuffer(audioContext);

    noiseGain.gain.setValueAtTime(0, time);
    noiseGain.gain.linearRampToValueAtTime(volume, time + attack);
    noiseGain.gain.linearRampToValueAtTime(volume * sustain, time + attack + decay);
    noiseGain.gain.setValueAtTime(volume * sustain, time + attack + decay + release);
    noiseGain.gain.linearRampToValueAtTime(0, time + attack + decay + release + 0.01);

    noise.connect(noiseGain);
    noiseGain.connect(destination || audioContext.destination);

    noise.start(time);
    noise.stop(time + attack + decay + release + 0.1);
  },
};

export default SoundSynth;