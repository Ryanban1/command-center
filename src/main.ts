import { app, globalShortcut, ipcMain, shell } from 'electron';
import started from 'electron-squirrel-startup';
import { getDashboardData } from './main/dashboard';
import { createTrayAndPopover, setTrayCount, showPopover } from './main/popover';
import { checkNow, countNeedsAttention, startBackgroundChecks } from './main/reminders';
import { clearCanvasFeed, getCanvasUrl, getPublicSettings, saveCanvasFeed } from './main/settings';
import { addManualItem, deleteManualItem, setDone, updateManualItem, clearNotified } from './main/store';
import type { DashboardData } from './shared/types';
import { closeDb } from './main/db';
import { createApplication, deleteApplication, getApplication, listApplications, setApplicationStatus, updateApplication, setStatusDate, addTimelineEntry, deleteTimelineEntry, setStatusLabel, } from './main/applications';
import { openTracker } from './main/tracker';
import { hideQuickAdd, registerQuickAddShortcut, showQuickAdd } from './main/quickAdd';
import { connectAccount, disconnectAccount, listAccounts } from './main/google';
import { blockSender, listBlockedSenders, startEmailSync, syncAllAccounts, unblockSender, rescanAllAccounts, runAiOnFoundEmails } from './main/gmailSync';
import { getAiStatus } from './main/ai';
import { acceptSuggestion, dismissSuggestion, listEmailsWithSuggestions, listSuggestions } from './main/suggestions';
import { getStats } from './main/stats';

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

  function handleTrackerChange(channel: string, change: (...args: unknown[]) => unknown) {
    ipcMain.handle(channel, async (_event, ...args: unknown[]) => {
      const result = change(...args);
      await refreshTrayCount();
      return result;
    });
  }

  const requireId = (id: unknown): string => {
    if (typeof id !== 'string') throw new Error('Invalid application ID.');
    return id;
  };

  ipcMain.handle('apps:list', () => listApplications());
  ipcMain.handle('stats:get', () => getStats());
  ipcMain.handle('apps:get', (_event, id: unknown) => getApplication(requireId(id)));

  handleTrackerChange('apps:create', (input) => createApplication(input));
  handleTrackerChange('apps:update', (id, input) => updateApplication(requireId(id), input));
  handleTrackerChange('apps:set-status', (id, status) => setApplicationStatus(requireId(id), status));
  handleTrackerChange('apps:set-status-date', (historyId, date) => setStatusDate(historyId, date));
  handleTrackerChange('apps:add-timeline-entry', (id, input) => addTimelineEntry(id, input));
  handleTrackerChange('apps:set-status-label', (historyId, label) => setStatusLabel(historyId, label));
  handleTrackerChange('apps:delete-timeline-entry', (historyId) => deleteTimelineEntry(historyId));
  handleTrackerChange('apps:delete', (id) => deleteApplication(requireId(id)));
  ipcMain.handle('suggestions:list', () => listSuggestions());
  handleTrackerChange('suggestions:accept', (account, id, edits) => acceptSuggestion(account, id, edits));
  ipcMain.handle('suggestions:dismiss', (_event, account: unknown, id: unknown) => dismissSuggestion(account, id));

  ipcMain.handle('tracker:open', (_event, applicationId: unknown) =>
    openTracker(typeof applicationId === 'string' ? applicationId : undefined),
  );

  ipcMain.handle('google:list-accounts', () => listAccounts());
  ipcMain.handle('google:connect', () => connectAccount());
  ipcMain.handle('google:disconnect', (_event, email: unknown) => {
    if (typeof email !== 'string') throw new Error('Invalid account.');
    return disconnectAccount(email);
  });
  ipcMain.handle('google:sync', () => syncAllAccounts());
  ipcMain.handle('google:rescan', () => rescanAllAccounts());
  ipcMain.handle('ai:status', () => getAiStatus());
  ipcMain.handle('ai:run', () => runAiOnFoundEmails());
  ipcMain.handle('google:list-emails', () => listEmailsWithSuggestions());
  ipcMain.handle('google:list-blocked', () => listBlockedSenders());
  ipcMain.handle('google:block-sender', (_event, pattern: unknown) => blockSender(pattern));
  ipcMain.handle('google:unblock-sender', (_event, pattern: unknown) => unblockSender(pattern));

  ipcMain.handle('quick-add:close', () => hideQuickAdd());
  
  ipcMain.handle('links:open-email', (_event, account: unknown, threadId: unknown) => {
    const connected = listAccounts().some((a) => a.email === account);
    if (!connected || typeof account !== 'string' || typeof threadId !== 'string' || !/^[0-9a-f]+$/i.test(threadId)) {
      return;
    }
    return shell.openExternal(`https://mail.google.com/mail/u/?authuser=${encodeURIComponent(account)}#all/${threadId}`);
  });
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
  startEmailSync();
  registerQuickAddShortcut();
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  closeDb();
});
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});