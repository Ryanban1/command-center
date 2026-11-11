import { app, ipcMain, shell } from 'electron';
import started from 'electron-squirrel-startup';
import { fetchAssignments } from './main/canvas';
import { createTrayAndPopover } from './main/popover';
import { clearCanvasFeed, getCanvasUrl, getPublicSettings, saveCanvasFeed } from './main/settings';
import { 
  addManualItem,
  deleteManualItem,
  getCompletedIds, 
  getManualItems,
  setDone,
  updateManualItem, 
} from './main/store';
import type { DashboardData, DashboardItem } from './shared/types';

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

  ipcMain.handle('items:get', async (): Promise<DashboardData> => {
    const canvas = await fetchAssignments(7, 7);
    const completed = getCompletedIds();

    const canvasItems: DashboardItem[] = canvas.ok
      ? canvas.items.map((a) => ({ ...a, source: 'canvas', done: completed.has(a.id) }))
      : [];
    const manualItems: DashboardItem[] = getManualItems().map((m) => ({
      ...m,
      url: null,
      source: 'manual',
      done: completed.has(m.id),
    }));

    return {
      items: [...canvasItems, ...manualItems].sort((a, b) => a.dueAt.localeCompare(b.dueAt)),
      canvasError: canvas.ok ? null : canvas.error,
      fetchedAt: new Date().toISOString(),
    };
  });

  ipcMain.handle('items:set-done', (_event, id: string, done: boolean) => {
    if (typeof id !== 'string' || typeof done !== 'boolean') {
      throw new Error('Invalid arguments to items:set-done.');
    }
    setDone(id, done);
  });

  ipcMain.handle('items:add-manual', (_event, input: unknown) => {
    addManualItem(input);
  });

  ipcMain.handle('items:update-manual', (_event, id: string, input: unknown) => {
    if (typeof id !== 'string') throw new Error('Invalid item ID.');
    updateManualItem(id, input);
  });

  ipcMain.handle('items:delete-manual', (_event, id: string) => {
    if (typeof id !== 'string') throw new Error('Invalid item ID.');
    deleteManualItem(id);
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