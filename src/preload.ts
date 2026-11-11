// oxlint-disable eslint-plugin-unicorn/no-empty-file
// See the Electron documentation for details on how to use preload scripts:
// https://www.electronjs.org/docs/latest/tutorial/process-model#preload-scripts
import { contextBridge, ipcRenderer } from 'electron';

const api = {
    getAppVersion: (): Promise<string> => ipcRenderer.invoke('app:get-version'),
};

contextBridge.exposeInMainWorld('api', api);

export type Api = typeof api;