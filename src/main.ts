import { app, globalShortcut, ipcMain, shell } from 'electron';
import started from 'electron-squirrel-startup';
import { getDashboardData } from './main/dashboard';
import { createTrayAndPopover, setTrayCount, showPopover } from './main/popover';
import { checkNow, countNeedsAttention, startBackgroundChecks } from './main/reminders';
import { clearCanvasFeed, getCanvasUrl, getPublicSettings, saveCanvasFeed } from './main/settings';
import { addManualItem, deleteManualItem, setDone, updateManualItem, clearNotified } from './main/store';
import type { DashboardData } from './shared/types';
import { closeDb } from './main/db';
import {
  createApplication,
  deleteApplication,
  getApplication,
  listApplications,
  setApplicationStatus,
  updateApplication,
  setStatusDate,
  addTimelineEntry,
  deleteTimelineEntry,
  setStatusLabel,
} from './main/applications';
import { openTracker } from './main/tracker';
import { hideQuickAdd, registerQuickAddShortcut, showQuickAdd } from './main/quickAdd';

if (started) {
  app.quit();
}

function updateTrayCount(data: DashboardData) {
  setTrayCount(countNeedsAttention(data.items, new Date()));
}

async function refreshTrayCount() {
  updateTrayCount(await getDashboardData({ refetch: false }));
}

const reminderOptions = { onData: updateTrayCount, onNotificationClick: showPopover };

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

  ipcMain.handle('items:get', async () => {
    const data = await getDashboardData({ refetch: true });
    updateTrayCount(data);
    return data;
  });

  ipcMain.handle('items:set-done', async (_event, id: string, done: boolean) => {
    if (typeof id !== 'string' || typeof done !== 'boolean') {
      throw new Error('Invalid arguments to items:set-done.');
    }
    setDone(id, done);
    await refreshTrayCount();
  });

  ipcMain.handle('items:add-manual', async (_event, input: unknown) => {
    addManualItem(input);
    await refreshTrayCount();
  });

  ipcMain.handle('items:update-manual', async (_event, id: string, input: unknown) => {
    if (typeof id !== 'string') throw new Error('Invalid item ID.');
    updateManualItem(id, input);
    await refreshTrayCount();
  });

  ipcMain.handle('items:delete-manual', async (_event, id: string) => {
    if (typeof id !== 'string') throw new Error('Invalid item ID.');
    deleteManualItem(id);
    await refreshTrayCount();
  });

  ipcMain.handle('apps:list', () => listApplications());

  ipcMain.handle('apps:get', (_event, id: string) => {
    if (typeof id !== 'string') throw new Error('Invalid application ID.');
    return getApplication(id);
  });

  ipcMain.handle('apps:create', (_event, input: unknown) => createApplication(input));

  ipcMain.handle('apps:update', (_event, id: string, input: unknown) => {
    if (typeof id !== 'string') throw new Error('Invalid application ID.');
    updateApplication(id, input);
  });

  ipcMain.handle('apps:set-status', (_event, id: string, status: unknown) => {
    if (typeof id !== 'string') throw new Error('Invalid application ID.');
    setApplicationStatus(id, status);
  });

  ipcMain.handle('apps:set-status-date', (_event, historyId: unknown, date: unknown) => {
    setStatusDate(historyId, date);
  });
  ipcMain.handle('apps:add-timeline-entry', (_event, applicationId: unknown, input: unknown) => {
    addTimelineEntry(applicationId, input);
  });

  ipcMain.handle('apps:set-status-label', (_event, historyId: unknown, label: unknown) => {
    setStatusLabel(historyId, label);
  });

  ipcMain.handle('apps:delete-timeline-entry', (_event, historyId: unknown) => {
    deleteTimelineEntry(historyId);
  });
  ipcMain.handle('apps:delete', (_event, id: string) => {
    if (typeof id !== 'string') throw new Error('Invalid application ID.');
    deleteApplication(id);
  });

  ipcMain.handle('tracker:open', () => openTracker());

  ipcMain.handle('quick-add:close', () => hideQuickAdd());

  ipcMain.handle('links:open-job', (_event, url: string) => {
    if (typeof url === 'string' && /^https?:\/\//.test(url)) {
      return shell.openExternal(url);
    }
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
  createTrayAndPopover({
    onOpenTracker: openTracker,
    onQuickAdd: showQuickAdd,
    onTestReminder: () => checkNow(reminderOptions, true),
    onResetReminders: () => {
      clearNotified();
      checkNow(reminderOptions, true);
    },
  });
  startBackgroundChecks(reminderOptions);
  registerQuickAddShortcut();
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  closeDb();
});
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});