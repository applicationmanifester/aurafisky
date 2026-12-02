// src/services/UIService.ts
// UI service for managing toasts, loading overlays, panels, and user interactions

import { eventBus } from '../core/EventBus.ts';
import type { IUIService, Toast, Theme } from '../core/Application.ts';
import { TOAST_DURATION_MS } from '../core/Constants.ts';
import DOMPurify from 'dompurify';

interface ToastElement extends HTMLElement {
  _toastId: string;
  _timeoutId: ReturnType<typeof setTimeout>;
}

export class UIService implements IUIService {
  #toastContainer: HTMLElement | null = null;
  #loadingOverlay: HTMLElement | null = null;
  #loadingProgress: HTMLElement | null = null;
  #loadingMessage: HTMLElement | null = null;
  #errorBanner: HTMLElement | null = null;
  #errorMessage: HTMLElement | null = null;
  #errorRetryBtn: HTMLElement | null = null;
  #toastIdCounter = 0;
  #activeToasts = new Map<string, ToastElement>();

  constructor() {
    this.#initElements();
    this.#setupEventListeners();
  }

  #initElements(): void {
    this.#toastContainer = document.getElementById('toastContainer');
    this.#loadingOverlay = document.getElementById('loadingOverlay');
    this.#loadingProgress = document.getElementById('loadingProgress');
    this.#loadingMessage = document.getElementById('loadingMessage');
    this.#errorBanner = document.getElementById('errorBanner');
    this.#errorMessage = document.getElementById('errorMessage');
    this.#errorRetryBtn = document.getElementById('errorRetryBtn');

    // Create toast container if it doesn't exist
    if (!this.#toastContainer) {
      this.#toastContainer = document.createElement('div');
      this.#toastContainer.id = 'toastContainer';
      this.#toastContainer.className = 'fixed bottom-4 right-4 z-50 flex flex-col gap-2 pointer-events-none';
      document.body.appendChild(this.#toastContainer);
    }
  }

  #setupEventListeners(): void {
    // Listen for toast events from event bus
    eventBus.on('toast:show', (toast: Toast) => this.showToast(toast));
    eventBus.on('app:error', (data: { error: Error }) => this.showError(data.error.message));
  }

  // ────────────────── Toast ──────────────────

  showToast(toast: Toast): void {
    if (!this.#toastContainer) return;

    const id = toast.id || `toast_${++this.#toastIdCounter}`;
    const duration = toast.duration ?? TOAST_DURATION_MS;

    const toastEl = document.createElement('div');
    toastEl._toastId = id;
    toastEl.className = this.#getToastClasses(toast.type);
    toastEl.setAttribute('role', 'alert');
    toastEl.setAttribute('aria-live', 'polite');
    toastEl.innerHTML = `
      <div class="flex items-start gap-3">
        <div class="flex-shrink-0">
          ${this.#getToastIcon(toast.type)}
        </div>
        <div class="flex-1 min-w-0">
          <p class="text-sm font-medium text-gray-900 dark:text-gray-100">
            ${DOMPurify.sanitize(toast.message)}
          </p>
        </div>
        <button 
          class="flex-shrink-0 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors"
          aria-label="Dismiss"
        >
          <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/>
          </svg>
        </button>
      </div>
    `;

    // Add click handler for dismiss button
    const dismissBtn = toastEl.querySelector('button');
    dismissBtn?.addEventListener('click', () => this.dismissToast(id));

    // Add to container
    this.#toastContainer.appendChild(toastEl);
    this.#activeToasts.set(id, toastEl as ToastElement);

    // Auto-dismiss
    if (duration > 0) {
      (toastEl as ToastElement)._timeoutId = setTimeout(() => this.dismissToast(id), duration);
    }

    // Animate in
    requestAnimationFrame(() => {
      toastEl.classList.remove('opacity-0', 'translate-y-2');
      toastEl.classList.add('opacity-100', 'translate-y-0');
    });
  }

  dismissToast(id: string): void {
    const toastEl = this.#activeToasts.get(id);
    if (!toastEl) return;

    if (toastEl._timeoutId) {
      clearTimeout(toastEl._timeoutId);
    }

    toastEl.classList.remove('opacity-100', 'translate-y-0');
    toastEl.classList.add('opacity-0', 'translate-y-2', 'transition-all', 'duration-200');

    setTimeout(() => {
      toastEl.remove();
      this.#activeToasts.delete(id);
    }, 200);
  }

  #getToastClasses(type: Toast['type']): string {
    const base = 'pointer-events-auto flex items-center gap-3 p-4 rounded-xl shadow-lg border min-w-[280px] max-w-md opacity-0 translate-y-2 transition-all duration-300';
    
    switch (type) {
      case 'success':
        return `${base} bg-green-50 dark:bg-green-900/30 border-green-200 dark:border-green-800 text-green-800 dark:text-green-200`;
      case 'error':
        return `${base} bg-red-50 dark:bg-red-900/30 border-red-200 dark:border-red-800 text-red-800 dark:text-red-200`;
      case 'warning':
        return `${base} bg-yellow-50 dark:bg-yellow-900/30 border-yellow-200 dark:border-yellow-800 text-yellow-800 dark:text-yellow-200`;
      case 'info':
      default:
        return `${base} bg-blue-50 dark:bg-blue-900/30 border-blue-200 dark:border-blue-800 text-blue-800 dark:text-blue-200`;
    }
  }

  #getToastIcon(type: Toast['type']): string {
    switch (type) {
      case 'success':
        return `<svg class="w-5 h-5 text-green-500" fill="currentColor" viewBox="0 0 20 20"><path fill-rule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clip-rule="evenodd"/></svg>`;
      case 'error':
        return `<svg class="w-5 h-5 text-red-500" fill="currentColor" viewBox="0 0 20 20"><path fill-rule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clip-rule="evenodd"/></svg>`;
      case 'warning':
        return `<svg class="w-5 h-5 text-yellow-500" fill="currentColor" viewBox="0 0 20 20"><path fill-rule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clip-rule="evenodd"/></svg>`;
      case 'info':
      default:
        return `<svg class="w-5 h-5 text-blue-500" fill="currentColor" viewBox="0 0 20 20"><path fill-rule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z" clip-rule="evenodd"/></svg>`;
    }
  }

  // ────────────────── Loading Overlay ──────────────────

  showLoading(message?: string): void {
    if (this.#loadingOverlay) {
      this.#loadingOverlay.classList.remove('hidden');
      this.#loadingOverlay.setAttribute('aria-hidden', 'false');
    }
    if (message && this.#loadingMessage) {
      this.#loadingMessage.textContent = message;
    }
    if (this.#loadingProgress) {
      this.#loadingProgress.style.width = '0%';
    }
  }

  hideLoading(): void {
    if (this.#loadingOverlay) {
      this.#loadingOverlay.classList.add('hidden');
      this.#loadingOverlay.setAttribute('aria-hidden', 'true');
    }
  }

  setLoadingProgress(percent: number, message?: string): void {
    if (this.#loadingProgress) {
      this.#loadingProgress.style.width = `${Math.max(0, Math.min(100, percent))}%`;
    }
    if (message && this.#loadingMessage) {
      this.#loadingMessage.textContent = message;
    }
  }

  // ────────────────── Error Banner ──────────────────

  showError(message: string, retry?: () => void): void {
    if (this.#errorBanner && this.#errorMessage) {
      this.#errorMessage.textContent = message;
      this.#errorBanner.classList.remove('hidden');

      if (retry && this.#errorRetryBtn) {
        this.#errorRetryBtn.onclick = () => {
          this.hideError();
          retry();
        };
        this.#errorRetryBtn.classList.remove('hidden');
      } else if (this.#errorRetryBtn) {
        this.#errorRetryBtn.classList.add('hidden');
      }
    }
  }

  hideError(): void {
    if (this.#errorBanner) {
      this.#errorBanner.classList.add('hidden');
    }
  }

  // ────────────────── Confirm Dialog ──────────────────

  confirm(message: string): Promise<boolean> {
    return new Promise((resolve) => {
      const confirmed = window.confirm(message);
      resolve(confirmed);
    });
  }

  // ────────────────── Panels ──────────────────

  togglePanel(panelId: string, show?: boolean): void {
    const panel = document.getElementById(panelId);
    if (!panel) return;

    const shouldShow = show ?? panel.classList.contains('hidden');
    
    if (shouldShow) {
      panel.classList.remove('hidden');
      panel.setAttribute('aria-hidden', 'false');
    } else {
      panel.classList.add('hidden');
      panel.setAttribute('aria-hidden', 'true');
    }
  }

  // ────────────────── Theme & Language ──────────────────

  setTheme(theme: Theme): void {
    const html = document.documentElement;
    
    if (theme === 'dark' || (theme === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
      html.classList.add('dark');
    } else {
      html.classList.remove('dark');
    }

    localStorage.setItem('aurafisky_theme', theme);
    eventBus.emit('theme:change', theme);
  }

  setLanguage(lang: string): void {
    document.documentElement.lang = lang;
    localStorage.setItem('aurafisky_language', lang);
    eventBus.emit('language:change', lang);
  }

  // ────────────────── Utility ──────────────────

  getTheme(): Theme {
    const stored = localStorage.getItem('aurafisky_theme') as Theme;
    if (stored) return stored;
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }

  getLanguage(): string {
    return localStorage.getItem('aurafisky_language') || 'en';
  }
}

export const uiService = new UIService();
export default uiService;
