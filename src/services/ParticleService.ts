// src/services/ParticleService.ts
// Canvas-based weather particle effects (rain, snow, wind, storm)

import { eventBus } from '../core/EventBus.ts';
import type { IParticleService } from '../core/Application.ts';
import { WEATHER_GRADIENTS } from '../core/Constants.ts';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  opacity: number;
  type: 'rain' | 'snow' | 'wind' | 'storm';
  life: number;
  maxLife: number;
}

export class ParticleService implements IParticleService {
  #canvas: HTMLCanvasElement | null = null;
  #ctx: CanvasRenderingContext2D | null = null;
  #particles: Particle[] = [];
  #animationId: number | null = null;
  #currentEffect: 'none' | 'rain' | 'snow' | 'wind' | 'storm' = 'none';
  #weatherCode = 0;
  #intensity = 0;
  #lightningFlash = 0;
  #lastTime = 0;
  #width = 0;
  #height = 0;
  #resizeObserver: ResizeObserver | null = null;

  constructor() {
    eventBus.on('weather:update', (data: any) => {
      if (data.current) {
        this.updateWeather(data.current.weathercode, this.#calculateIntensity(data));
      }
    });
  }

  init(canvas: HTMLCanvasElement): void {
    this.#canvas = canvas;
    this.#ctx = canvas.getContext('2d');
    
    if (!this.#ctx) {
      console.error('Failed to get canvas context');
      return;
    }

    this.#resize();
    
    this.#resizeObserver = new ResizeObserver(() => this.#resize());
    this.#resizeObserver.observe(canvas);

    // Start animation loop
    this.#animate(0);
  }

  #resize(): void {
    if (!this.#canvas) return;
    const rect = this.#canvas.getBoundingClientRect();
    this.#width = rect.width;
    this.#height = rect.height;
    this.#canvas.width = this.#width * window.devicePixelRatio;
    this.#canvas.height = this.#height * window.devicePixelRatio;
    this.#ctx?.scale(window.devicePixelRatio, window.devicePixelRatio);
  }

  setEffect(type: 'none' | 'rain' | 'snow' | 'wind' | 'storm'): void {
    this.#currentEffect = type;
    if (type === 'none') {
      this.#particles = [];
    }
    eventBus.emit('particles:toggle', type);
  }

  updateWeather(code: number, intensity: number): void {
    this.#weatherCode = code;
    this.#intensity = Math.max(0, Math.min(1, intensity));

    // Auto-set effect based on weather code
    if (this.#currentEffect === 'none') {
      const effect = this.#getEffectForCode(code);
      if (effect !== 'none') {
        this.setEffect(effect);
      }
    }
  }

  #getEffectForCode(code: number): 'none' | 'rain' | 'snow' | 'wind' | 'storm' {
    if (code >= 95) return 'storm';
    if (code >= 85 || (code >= 71 && code <= 77)) return 'snow';
    if (code >= 51 && code <= 67) return 'rain';
    if (code >= 80 && code <= 82) return 'rain';
    if (code === 45 || code === 48) return 'wind'; // Fog
    return 'none';
  }

  #calculateIntensity(data: any): number {
    // Calculate intensity based on precipitation, wind, etc.
    const precip = data.current?.precipitation || 0;
    const wind = data.current?.windspeed || 0;
    const precipProb = data.hourly?.precipitation_probability?.[0] || 0;
    
    return Math.min(1, (precip / 10) * 0.5 + (wind / 50) * 0.3 + (precipProb / 100) * 0.2);
  }

  #animate(time: number): void {
    if (this.#isDestroyed) return;

    const dt = (time - this.#lastTime) / 1000; // seconds
    this.#lastTime = time;

    this.#update(dt);
    this.#render();

    this.#animationId = requestAnimationFrame((t) => this.#animate(t));
  }

  #update(dt: number): void {
    if (!this.#ctx || this.#currentEffect === 'none') return;

    // Spawn new particles
    this.#spawnParticles();

    // Update existing particles
    for (let i = this.#particles.length - 1; i >= 0; i--) {
      const p = this.#particles[i];
      p.life -= dt;
      p.x += p.vx * dt * 60;
      p.y += p.vy * dt * 60;
      p.opacity = p.life / p.maxLife;

      // Remove dead particles
      if (p.life <= 0 || p.y > this.#height + 50 || p.x < -50 || p.x > this.#width + 50) {
        this.#particles.splice(i, 1);
      }
    }

    // Lightning flash for storm
    if (this.#currentEffect === 'storm' && Math.random() < 0.001 * this.#intensity) {
      this.#lightningFlash = 1;
    }
    this.#lightningFlash *= 0.95;
  }

  #spawnParticles(): void {
    if (!this.#ctx || this.#currentEffect === 'none') return;

    const spawnRate = this.#getSpawnRate();
    const count = Math.floor(spawnRate * this.#intensity);

    for (let i = 0; i < count; i++) {
      const particle = this.#createParticle();
      if (particle) this.#particles.push(particle);
    }

    // Limit particle count for performance
    if (this.#particles.length > 500) {
      this.#particles = this.#particles.slice(-500);
    }
  }

  #getSpawnRate(): number {
    switch (this.#currentEffect) {
      case 'rain': return 30;
      case 'snow': return 15;
      case 'wind': return 10;
      case 'storm': return 40;
      default: return 0;
    }
  }

  #createParticle(): Particle | null {
    const x = Math.random() * (this.#width + 100) - 50;
    const y = -10;

    switch (this.#currentEffect) {
      case 'rain':
        return {
          x,
          y,
          vx: (Math.random() - 0.5) * 20,
          vy: 200 + Math.random() * 300,
          size: 1 + Math.random() * 2,
          opacity: 0.3 + Math.random() * 0.4,
          type: 'rain',
          life: 1 + Math.random() * 2,
          maxLife: 1 + Math.random() * 2,
        };

      case 'snow':
        return {
          x,
          y,
          vx: (Math.random() - 0.5) * 30,
          vy: 20 + Math.random() * 50,
          size: 2 + Math.random() * 3,
          opacity: 0.5 + Math.random() * 0.5,
          type: 'snow',
          life: 5 + Math.random() * 10,
          maxLife: 5 + Math.random() * 10,
        };

      case 'wind':
        return {
          x,
          y: Math.random() * this.#height,
          vx: 100 + Math.random() * 200,
          vy: (Math.random() - 0.5) * 20,
          size: 1 + Math.random() * 2,
          opacity: 0.2 + Math.random() * 0.3,
          type: 'wind',
          life: 2 + Math.random() * 3,
          maxLife: 2 + Math.random() * 3,
        };

      case 'storm':
        return {
          x,
          y,
          vx: (Math.random() - 0.5) * 50,
          vy: 300 + Math.random() * 200,
          size: 1 + Math.random() * 2,
          opacity: 0.4 + Math.random() * 0.4,
          type: 'storm',
          life: 0.5 + Math.random() * 1.5,
          maxLife: 0.5 + Math.random() * 1.5,
        };
    }
    return null;
  }

  #render(): void {
    if (!this.#ctx || !this.#canvas) return;

    // Clear canvas
    this.#ctx.clearRect(0, 0, this.#width, this.#height);

    // Lightning flash
    if (this.#lightningFlash > 0.1) {
      this.#ctx.fillStyle = `rgba(255, 255, 255, ${this.#lightningFlash * 0.3})`;
      this.#ctx.fillRect(0, 0, this.#width, this.#height);
    }

    // Render particles
    for (const p of this.#particles) {
      this.#ctx.globalAlpha = p.opacity;
      
      switch (p.type) {
        case 'rain':
          this.#ctx.strokeStyle = `rgba(100, 150, 255, ${p.opacity})`;
          this.#ctx.lineWidth = p.size;
          this.#ctx.lineCap = 'round';
          this.#ctx.beginPath();
          this.#ctx.moveTo(p.x, p.y);
          this.#ctx.lineTo(p.x - p.vx * 0.1, p.y - p.vy * 0.1);
          this.#ctx.stroke();
          break;

        case 'snow':
          this.#ctx.fillStyle = `rgba(255, 255, 255, ${p.opacity})`;
          this.#ctx.beginPath();
          this.#ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          this.#ctx.fill();
          break;

        case 'wind':
          this.#ctx.strokeStyle = `rgba(200, 220, 255, ${p.opacity})`;
          this.#ctx.lineWidth = 1;
          this.#ctx.beginPath();
          this.#ctx.moveTo(p.x, p.y);
          this.#ctx.lineTo(p.x - 20, p.y);
          this.#ctx.stroke();
          break;

        case 'storm':
          this.#ctx.strokeStyle = `rgba(150, 180, 255, ${p.opacity})`;
          this.#ctx.lineWidth = p.size;
          this.#ctx.lineCap = 'round';
          this.#ctx.beginPath();
          this.#ctx.moveTo(p.x, p.y);
          this.#ctx.lineTo(p.x - p.vx * 0.05, p.y - p.vy * 0.05);
          this.#ctx.stroke();
          break;
      }
    }

    this.#ctx.globalAlpha = 1;
  }

  #isDestroyed = false;

  destroy(): void {
    this.#isDestroyed = true;
    if (this.#animationId) {
      cancelAnimationFrame(this.#animationId);
    }
    if (this.#resizeObserver && this.#canvas) {
      this.#resizeObserver.unobserve(this.#canvas);
    }
    this.#particles = [];
    this.#canvas = null;
    this.#ctx = null;
  }
}

export const particleService = new ParticleService();
export default particleService;
