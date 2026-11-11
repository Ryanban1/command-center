import { app, ipcMain } from 'electron';
import started from 'electron-squirrel-startup';
import { fetchUpcomingAssignments } from './main/canvas';
import { createTrayAndPopover } from './main/popover';
import { clearCanvasFeed, getPublicSettings, saveCanvasFeed } from './main/settings';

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

  ipcMain.handle('canvas:get-assignments', () => fetchUpcomingAssignments(7));
}

app.whenReady().then(() => {
  registerIpcHandlers();
  createTrayAndPopover();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});