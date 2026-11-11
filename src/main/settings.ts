import { app, safeStorage } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type { PublicSettings } from '../shared/types';

const settingsPath = () => path.join(app.getPath('userData'), 'settings.json');
const tokenPath = () => path.join(app.getPath('userData'), 'canvas-token.bin');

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

export function getCanvasToken(): string | null {
    try {
        const encrypted = fs.readFileSync(tokenPath());
        return safeStorage.decryptString(encrypted);
    } catch {
        return null;
    }
}

export function getPublicSettings(): PublicSettings {
    return {
        canvasUrl: getCanvasUrl(),
        hasCanvasToken: fs.existsSync(tokenPath()),
    };
}

export function saveCanvasSettings(canvasUrl: string, token: string): void {
    if (!safeStorage.isEncryptionAvailable()) {
        throw new Error('Secure storage is not available on this system.');
    }

    let url = canvasUrl.trim().replace(/\/+$/, '');
    if (!/^https?:\/\//.test(url)) url = `https://${url}`;

    fs.mkdirSync(app.getPath('userData'), { recursive: true });
    fs.writeFileSync(settingsPath(), JSON.stringify({ canvasUrl: url }, null, 2));
    fs.writeFileSync(tokenPath(), safeStorage.encryptString(token.trim()));
}

export function clearCanvasSettings(): void {
    fs.rmSync(tokenPath(), { force: true });
}

