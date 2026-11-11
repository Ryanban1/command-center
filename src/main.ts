import { app, ipcMain } from 'electron';
import started from 'electron-squirrel-startup';
import { createTrayAndPopover } from './main/popover';
import { clearCanvasSettings, getPublicSettings, saveCanvasSettings } from './main/settings';

// Handle creating/removing shortcuts on Windows when installing/uninstalling.
if (started) {
  app.quit();
}

function registerIpcHandlers() {
  ipcMain.handle('app:get-version', () => app.getVersion());

  ipcMain.handle('settings:get', () => getPublicSettings());

  ipcMain.handle('settings:save-canvas', (_event, canvasUrl: string, token: string) => {
    if (typeof canvasUrl !== 'string' || typeof token !== 'string' || !canvasUrl || !token) {
      throw new Error('Canvas URL and token are both required.');
    }
    saveCanvasSettings(canvasUrl, token);
    return getPublicSettings();
  });

  ipcMain.handle('settings:clear-canvas', () => {
    clearCanvasSettings();
    return getPublicSettings();
  });
}

app.whenReady().then(() => {
  registerIpcHandlers();
  createTrayAndPopover();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});