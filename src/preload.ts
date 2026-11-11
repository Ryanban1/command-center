// oxlint-disable eslint-plugin-unicorn/no-empty-file
// See the Electron documentation for details on how to use preload scripts:
// https://www.electronjs.org/docs/latest/tutorial/process-model#preload-scripts
import { contextBridge, ipcRenderer } from 'electron';
import type { PublicSettings } from './shared/types';

const api = {
    getAppVersion: (): Promise<string> => ipcRenderer.invoke('app:get-version'),

    getSettings: (): Promise<PublicSettings> => ipcRenderer.invoke('settings:get'),
    saveCanvasSettings: (canvasUrl: string, token: string): Promise<PublicSettings> =>
        ipcRenderer.invoke('settings:save-canvas', canvasUrl, token),
    clearCanvasSettings: (): Promise<PublicSettings> => ipcRenderer.invoke('settings:clear-canvas'),
};

contextBridge.exposeInMainWorld('api', api);

export type Api = typeof api;