import { app, ipcMain, shell } from 'electron';
import started from 'electron-squirrel-startup';
import { fetchAssignments } from './main/canvas';
import { createTrayAndPopover } from './main/popover';
import { clearCanvasFeed, getCanvasUrl, getPublicSettings, saveCanvasFeed } from './main/settings';
import { getCompletedIds, setDone } from './main/store';
import type { DashboardItem, FetchResult } from './shared/types';

if (started) {
  app.quit();
}

function registerIpcHandlers() {
  ipcMain.handle('app:get-version', () => app.getVersion());

  ipcMain.handle('settings:get', () => getPublicSettings());

  ipcMain.handle('settings:save-canvas-feed', (_event, feedUrl: string) => {
    if (typeof feedUrl !== 'string' || !feedUrl) {
      throw new Error('A calendar feed link is required.');
    }
    saveCanvasFeed(feedUrl);
    return getPublicSettings();
  });

  ipcMain.handle('settings:clear-canvas', () => {
    clearCanvasFeed();
    return getPublicSettings();
  });

  ipcMain.handle('items:get', async (): Promise<FetchResult<DashboardItem>> => {
    const result = await fetchAssignments(7, 7);
    if (!result.ok) return result;

    const completed = getCompletedIds();
    return {
      ...result,
      items: result.items.map((a) => ({ ...a, done: completed.has(a.id) })),
    };
  });

  ipcMain.handle('items:set-done', (_event, id: string, done: boolean) => {
    if (typeof id !== 'string' || typeof done !== 'boolean') {
      throw new Error('Invalid arguments to items:set-done.');
    }
    setDone(id, done);
  });

  ipcMain.handle('links:open-canvas', (_event, url: string) => {
    const canvasUrl = getCanvasUrl();
    if (typeof url === 'string' && canvasUrl && url.startsWith(`${canvasUrl}/`)) {
      return shell.openExternal(url);
    }
  });
}

app.whenReady().then(() => {
  registerIpcHandlers();
  createTrayAndPopover();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});