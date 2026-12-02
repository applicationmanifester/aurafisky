// src/services/AudioService.ts
// Web Audio API weather soundscapes

import { eventBus } from '../core/EventBus.ts';
import type { IAudioService } from '../core/Application.ts';

interface AudioNodeRef {
  source: AudioBufferSourceNode | null;
  gain: GainNode;
  filter?: BiquadFilterNode;
  loop: boolean;
}

export class AudioService implements IAudioService {
  #audioContext: AudioContext | null = null;
  #nodes: Map<string, AudioNodeRef> = new Map();
  #masterGain: GainNode | null = null;
  #volume = 0.5;
  #activeType: string | null = null;
  #noiseBuffer: AudioBuffer | null = null;
  #initialized = false;

  constructor() {
    eventBus.on('audio:play', (data: { type: string }) => this.play(data.type));
    eventBus.on('audio:stop', () => this.stop());
    eventBus.on('audio:volume', (data: { volume: number }) => this.setVolume(data.volume));
  }

  init(): void {
    if (this.#initialized) return;
    
    try {
      this.#audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();
      this.#masterGain = this.#audioContext.createGain();
      this.#masterGain.gain.value = this.#volume;
      this.#masterGain.connect(this.#audioContext.destination);
      this.#initialized = true;
      
      // Generate noise buffer for rain/wind sounds
      this.#generateNoiseBuffer();
      
      // Resume on user interaction (browser autoplay policy)
      const resumeAudio = () => {
        if (this.#audioContext?.state === 'suspended') {
          this.#audioContext.resume();
        }
        document.removeEventListener('click', resumeAudio);
        document.removeEventListener('keydown', resumeAudio);
      };
      document.addEventListener('click', resumeAudio, { once: true });
      document.addEventListener('keydown', resumeAudio, { once: true });
    } catch (err) {
      console.warn('Web Audio API not supported:', err);
    }
  }

  #generateNoiseBuffer(): void {
    if (!this.#audioContext) return;
    
    const length = this.#audioContext.sampleRate * 5; // 5 seconds
    const buffer = this.#audioContext.createBuffer(1, length, this.#audioContext.sampleRate);
    const data = buffer.getChannelData(0);
    
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    
    // Apply gentle low-pass filter to make it more natural
    // This is done by smoothing adjacent samples
    for (let i = 1; i < length - 1; i++) {
      data[i] = (data[i - 1] + data[i] + data[i + 1]) / 3;
    }
    
    this.#noiseBuffer = buffer;
  }

  play(type: 'rain' | 'thunder' | 'wind' | 'birds' | 'none'): void {
    if (!this.#audioContext || !this.#masterGain) return;
    
    // Stop current sound if different
    if (this.#activeType && this.#activeType !== type) {
      this.stop();
    }
    
    if (type === 'none') {
      this.stop();
      return;
    }
    
    this.#activeType = type;
    
    switch (type) {
      case 'rain':
        this.#playRain();
        break;
      case 'thunder':
        this.#playThunder();
        break;
      case 'wind':
        this.#playWind();
        break;
      case 'birds':
        this.#playBirds();
        break;
    }
  }

  #playRain(): void {
    if (!this.#audioContext || !this.#noiseBuffer || !this.#masterGain) return;
    
    const source = this.#audioContext.createBufferSource();
    source.buffer = this.#noiseBuffer;
    source.loop = true;
    
    const gain = this.#audioContext.createGain();
    gain.gain.value = 0.3;
    
    const filter = this.#audioContext.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 800;
    filter.Q.value = 1;
    
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.#masterGain);
    
    source.start();
    
    this.#nodes.set('rain', { source, gain, filter, loop: true });
  }

  #playThunder(): void {
    if (!this.#audioContext || !this.#masterGain) return;
    
    // Thunder is occasional, not continuous
    const playThunderClap = () => {
      if (this.#activeType !== 'thunder') return;
      
      const source = this.#audioContext!.createBufferSource();
      source.buffer = this.#createThunderBuffer();
      source.loop = false;
      
      const gain = this.#audioContext!.createGain();
      gain.gain.value = 0.4;
      
      const filter = this.#audioContext!.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 200;
      
      source.connect(filter);
      filter.connect(gain);
      gain.connect(this.#masterGain!);
      
      source.start();
      source.onended = () => {
        // Schedule next thunder clap (10-30 seconds)
        setTimeout(playThunderClap, 10000 + Math.random() * 20000);
      };
    };
    
    playThunderClap();
  }

  #createThunderBuffer(): AudioBuffer {
    if (!this.#audioContext) throw new Error('AudioContext not initialized');
    
    const length = this.#audioContext.sampleRate * 3; // 3 seconds
    const buffer = this.#audioContext.createBuffer(1, length, this.#audioContext.sampleRate);
    const data = buffer.getChannelData(0);
    
    // Generate thunder-like sound: loud crack followed by rumble
    for (let i = 0; i < length; i++) {
      const t = i / this.#audioContext!.sampleRate;
      
      if (t < 0.1) {
        // Initial crack
        data[i] = (Math.random() * 2 - 1) * Math.exp(-t * 50);
      } else {
        // Rumble
        data[i] = (Math.random() * 2 - 1) * Math.exp(-t * 2) * 0.3;
      }
    }
    
    return buffer;
  }

  #playWind(): void {
    if (!this.#audioContext || !this.#noiseBuffer || !this.#masterGain) return;
    
    const source = this.#audioContext.createBufferSource();
    source.buffer = this.#noiseBuffer;
    source.loop = true;
    
    const gain = this.#audioContext.createGain();
    gain.gain.value = 0.2;
    
    const filter = this.#audioContext.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 400;
    filter.Q.value = 0.5;
    
    // Add subtle modulation for wind gusts
    const lfo = this.#audioContext.createOscillator();
    lfo.frequency.value = 0.1; // Very slow
    const lfoGain = this.#audioContext.createGain();
    lfoGain.gain.value = 0.3;
    lfo.connect(lfoGain);
    lfoGain.connect(gain.gain);
    lfo.start();
    
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.#masterGain);
    
    source.start();
    
    this.#nodes.set('wind', { source, gain, filter, loop: true });
  }

  #playBirds(): void {
    if (!this.#audioContext || !this.#masterGain) return;
    
    // Birds are occasional chirps, not continuous
    const playBirdChirp = () => {
      if (this.#activeType !== 'birds') return;
      
      const source = this.#audioContext!.createBufferSource();
      source.buffer = this.#createBirdBuffer();
      source.loop = false;
      
      const gain = this.#audioContext!.createGain();
      gain.gain.value = 0.3;
      
      source.connect(gain);
      gain.connect(this.#masterGain!);
      
      source.start();
      source.onended = () => {
        // Schedule next chirp (5-15 seconds)
        setTimeout(playBirdChirp, 5000 + Math.random() * 10000);
      };
    };
    
    playBirdChirp();
  }

  #createBirdBuffer(): AudioBuffer {
    if (!this.#audioContext) throw new Error('AudioContext not initialized');
    
    const length = this.#audioContext.sampleRate * 0.5; // 0.5 seconds
    const buffer = this.#audioContext.createBuffer(1, length, this.#audioContext.sampleRate);
    const data = buffer.getChannelData(0);
    
    for (let i = 0; i < length; i++) {
      const t = i / this.#audioContext!.sampleRate;
      // Simple chirp: frequency sweep
      const freq = 2000 + Math.sin(t * 50) * 1000;
      data[i] = Math.sin(2 * Math.PI * freq * t) * Math.exp(-t * 8) * 0.5;
    }
    
    return buffer;
  }

  stop(): void {
    for (const [key, node] of this.#nodes) {
      if (node.source) {
        try {
          node.source.stop();
        } catch {}
      }
    }
    this.#nodes.clear();
    this.#activeType = null;
  }

  setVolume(volume: number): void {
    this.#volume = Math.max(0, Math.min(1, volume));
    if (this.#masterGain) {
      this.#masterGain.gain.value = this.#volume;
    }
  }

  getVolume(): number {
    return this.#volume;
  }

  destroy(): void {
    this.stop();
    if (this.#audioContext) {
      this.#audioContext.close();
      this.#audioContext = null;
    }
    this.#masterGain = null;
    this.#initialized = false;
  }
}

export const audioService = new AudioService();
export default audioService;
