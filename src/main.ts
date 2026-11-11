import { app, ipcMain } from 'electron';
import started from 'electron-squirrel-startup';
import { createTrayAndPopover } from './main/popover';

// Handle creating/removing shortcuts on Windows when installing/uninstalling.
if (started) {
  app.quit();
}

app.whenReady().then(() => {
  ipcMain.handle('app:get-version', () => app.getVersion());
  createTrayAndPopover();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});