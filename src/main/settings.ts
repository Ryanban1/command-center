import { app, safeStorage } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type { PublicSettings } from '../shared/types';

const settingsPath = () => path.join(app.getPath('userData'), 'settings.json');
const feedPath = () => path.join(app.getPath('userData'), 'canvas-feed.bin');

interface StoredSettings {
  canvasUrl: string;
}

function readSettings(): StoredSettings {
  try {
    return JSON.parse(fs.readFileSync(settingsPath(), 'utf8'));
  } catch {
    return { canvasUrl: '' };
  }
}

export function getCanvasUrl(): string {
  return readSettings().canvasUrl;
}

export function getCanvasFeedUrl(): string | null {
  try {
    const encrypted = fs.readFileSync(feedPath());
    return safeStorage.decryptString(encrypted);
  } catch {
    return null;
  }
}

export function getPublicSettings(): PublicSettings {
  return {
    canvasUrl: getCanvasUrl(),
    hasCanvasFeed: fs.existsSync(feedPath()),
  };
}

export function saveCanvasFeed(feedUrl: string): void {
  if (!safeStorage.isEncryptionAvailable()) {
    throw new Error('Secure storage is not available on this system.');
  }

  let url: URL;
  try {
    url = new URL(feedUrl.trim());
  } catch {
    throw new Error("That doesn't look like a link. Copy the whole Calendar Feed link from Canvas.");
  }
  if (url.protocol !== 'https:' || !url.pathname.endsWith('.ics')) {
    throw new Error('Expected a Canvas Calendar Feed link (starts with https:// and ends in .ics).');
  }

  fs.mkdirSync(app.getPath('userData'), { recursive: true });
  fs.writeFileSync(settingsPath(), JSON.stringify({ canvasUrl: url.origin }, null, 2));
  fs.writeFileSync(feedPath(), safeStorage.encryptString(url.toString()));
}

export function clearCanvasFeed(): void {
  fs.rmSync(feedPath(), { force: true });
}