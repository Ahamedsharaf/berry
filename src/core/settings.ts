// Application settings: defaults, schema-checked merge and persistence (atomic JSON).
import * as fs from 'node:fs';
import { atomicWrite } from './db';

export const DEFAULT_SETTINGS = {
  general: { language: 'en', startPage: 'home' as 'home' | 'last', openAtLogin: false, minimizeToTray: false, confirmDelete: true, weekStartsOn: 1 as 0 | 1, timeFormat: '24h' as '12h' | '24h' },
  appearance: { theme: 'system' as 'light' | 'dark' | 'system', accent: 'violet', density: 'comfortable' as 'comfortable' | 'compact', uiScale: 100, sidebarWidth: 248, sidebarCollapsed: false, rightPanel: true },
  workspace: { name: 'Personal', homeSections: ['capture', 'today', 'meetings', 'recent', 'pinned', 'deadlines'], hiddenSections: [] as string[], showGreeting: true },
  editor: { fontSize: 16, docWidth: 'normal' as 'narrow' | 'normal' | 'wide' | 'full', spellcheck: true, autoIcons: true, smartTypography: true, showWordCount: true, versionIntervalMin: 5, codeTheme: 'auto' },
  navigation: { restoreTabs: true, openInNewTab: false, showBreadcrumbs: true },
  shortcuts: { search: 'CmdOrCtrl+K', quickCapture: 'CmdOrCtrl+Shift+Space', lockVault: 'CmdOrCtrl+Shift+L', newPage: 'CmdOrCtrl+N', globalQuickCapture: true },
  meetings: { defaultDuration: 30, consentReminder: true, defaultTemplate: 'standard', autoCreateTasks: false },
  audio: { inputDeviceId: 'default', captureSystemAudio: false, format: 'audio/webm;codecs=opus', bitrate: 96000, noiseSuppression: true, echoCancellation: true },
  notifications: { enabled: true, reminders: true, meetings: true, backup: true, sound: false, snoozeMinutes: 10 },
  vault: { autoLockMinutes: 5, lockOnSessionLock: true, lockOnMinimize: false, clipboardClearSeconds: 20, showExpiryDays: 60, hideFieldsByDefault: true },
  storage: { trashRetentionDays: 30, versionRetentionCount: 100 },
  backup: { folder: '', schedule: 'daily' as 'off' | 'hourly' | 'daily' | 'weekly', onExit: true, encrypt: false, retention: 14, lastBackupAt: 0, lastBackupFile: '', lastError: '' },
  ai: { enabled: false, provider: 'openai', model: '', endpoint: '', includeVault: false, confirmBeforeSend: true },
  importExport: { defaultExportFormat: 'md' as 'md' | 'html' | 'pdf', includeAttachments: true },
  accessibility: { reducedMotion: false, highContrast: false, focusRings: true, largerTargets: false },
  advanced: { hardwareAcceleration: true, devTools: false, diagnostics: false },
  onboarding: { completed: false },
};
export type Settings = typeof DEFAULT_SETTINGS;

function merge(base: any, over: any): any {
  if (Array.isArray(base)) return Array.isArray(over) ? over : base;
  if (typeof base !== 'object' || base === null) return typeof over === typeof base ? over : base;
  const out: any = {}; for (const k of Object.keys(base)) out[k] = over && k in over ? merge(base[k], over[k]) : base[k]; return out;
}

export class SettingsStore {
  data: Settings; constructor(readonly file: string) { this.data = this.load(); }
  load(): Settings { try { return merge(DEFAULT_SETTINGS, JSON.parse(fs.readFileSync(this.file, 'utf8'))); } catch { return structuredClone(DEFAULT_SETTINGS); } }
  get() { return this.data; }
  /** Patch by section; unknown keys and wrong types are ignored. */
  set(patch: Partial<Record<keyof Settings, any>>) { this.data = merge(DEFAULT_SETTINGS, merge(this.data, patch)); atomicWrite(this.file, JSON.stringify(this.data, null, 2)); return this.data; }
  reset() { this.data = structuredClone(DEFAULT_SETTINGS); atomicWrite(this.file, JSON.stringify(this.data, null, 2)); return this.data; }
}
