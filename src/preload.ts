import { contextBridge, ipcRenderer } from 'electron';
import type { AssignmentsResult, PublicSettings } from './shared/types';

const api = {
  getAppVersion: (): Promise<string> => ipcRenderer.invoke('app:get-version'),

  getSettings: (): Promise<PublicSettings> => ipcRenderer.invoke('settings:get'),
  saveCanvasFeed: (feedUrl: string): Promise<PublicSettings> =>
    ipcRenderer.invoke('settings:save-canvas-feed', feedUrl),
  clearCanvasFeed: (): Promise<PublicSettings> => ipcRenderer.invoke('settings:clear-canvas'),
  getAssignments: (): Promise<AssignmentsResult> => ipcRenderer.invoke('canvas:get-assignments'),
  openCanvasLink: (url: string): Promise<void> => ipcRenderer.invoke('links:open-canvas', url),
  onPopoverShown: (callback: () => void): (() => void) => {
    const listener = () => callback();
    ipcRenderer.on('popover:shown', listener);
    return () => ipcRenderer.removeListener('popover:shown', listener);
  },
};

contextBridge.exposeInMainWorld('api', api);

export type Api = typeof api;