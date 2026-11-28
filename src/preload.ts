import { contextBridge, ipcRenderer } from 'electron';
import type { AiStatus, Application, ApplicationDetail, ApplicationInput, ApplicationStatus, DashboardData, ManualItemInput, PublicSettings, TimelineEntryInput, GoogleAccount, ClassifiedEmail, SyncResult, SuggestionEdits, Stats } from './shared/types';

const api = {
  getAppVersion: (): Promise<string> => ipcRenderer.invoke('app:get-version'),

  getSettings: (): Promise<PublicSettings> => ipcRenderer.invoke('settings:get'),
  saveCanvasFeed: (feedUrl: string): Promise<PublicSettings> =>
    ipcRenderer.invoke('settings:save-canvas-feed', feedUrl),
  clearCanvasFeed: (): Promise<PublicSettings> => ipcRenderer.invoke('settings:clear-canvas'),
  getItems: (): Promise<DashboardData> => ipcRenderer.invoke('items:get'),
  setDone: (id: string, done: boolean): Promise<void> => ipcRenderer.invoke('items:set-done', id, done),
  addManualItem: (input: ManualItemInput): Promise<void> => ipcRenderer.invoke('items:add-manual', input),
  updateManualItem: (id: string, input: ManualItemInput): Promise<void> =>
    ipcRenderer.invoke('items:update-manual', id, input),
  deleteManualItem: (id: string): Promise<void> => ipcRenderer.invoke('items:delete-manual', id),
  closeQuickAdd: (): Promise<void> => ipcRenderer.invoke('quick-add:close'),
  onQuickAddShown: (callback: (clipboardLink: string | null) => void): (() => void) => {
    const listener = (_event: unknown, link: string | null) => callback(link);
    ipcRenderer.on('quick-add:shown', listener);
    return () => ipcRenderer.removeListener('quick-add:shown', listener);
  },
  onTrackerSelect: (callback: (applicationId: string) => void): (() => void) => {
    const listener = (_event: unknown, id: string) => callback(id);
    ipcRenderer.on('tracker:select', listener);
    return () => ipcRenderer.removeListener('tracker:select', listener);
  },
  openTracker: (applicationId?: string): Promise<void> => ipcRenderer.invoke('tracker:open', applicationId),
  openJobLink: (url: string): Promise<void> => ipcRenderer.invoke('links:open-job', url),
  listApplications: (): Promise<Application[]> => ipcRenderer.invoke('apps:list'),
  getApplication: (id: string): Promise<ApplicationDetail | null> => ipcRenderer.invoke('apps:get', id),
  createApplication: (input: ApplicationInput): Promise<Application> => ipcRenderer.invoke('apps:create', input),
  updateApplication: (id: string, input: ApplicationInput): Promise<void> =>
    ipcRenderer.invoke('apps:update', id, input),
  setApplicationStatus: (id: string, status: ApplicationStatus): Promise<void> =>
    ipcRenderer.invoke('apps:set-status', id, status),
  setStatusDate: (historyId: number, date: string): Promise<void> =>
    ipcRenderer.invoke('apps:set-status-date', historyId, date),
    addTimelineEntry: (applicationId: string, input: TimelineEntryInput): Promise<void> =>
    ipcRenderer.invoke('apps:add-timeline-entry', applicationId, input),
  setStatusLabel: (historyId: number, label: string): Promise<void> =>
    ipcRenderer.invoke('apps:set-status-label', historyId, label),
  deleteTimelineEntry: (historyId: number): Promise<void> =>
    ipcRenderer.invoke('apps:delete-timeline-entry', historyId),
  deleteApplication: (id: string): Promise<void> => ipcRenderer.invoke('apps:delete', id),
  listGoogleAccounts: (): Promise<GoogleAccount[]> =>
    ipcRenderer.invoke('google:list-accounts'),
  connectGoogleAccount: (): Promise<GoogleAccount> =>
    ipcRenderer.invoke('google:connect'),
  disconnectGoogleAccount: (email: string): Promise<void> =>
    ipcRenderer.invoke('google:disconnect', email),
  syncGmail: (): Promise<SyncResult[]> => ipcRenderer.invoke('google:sync'),
  rescanGmail: (): Promise<SyncResult[]> => ipcRenderer.invoke('google:rescan'),
  getAiStatus: (): Promise<AiStatus> => ipcRenderer.invoke('ai:status'),
  runAi: (): Promise<number> => ipcRenderer.invoke('ai:run'),
  listFoundEmails: (): Promise<ClassifiedEmail[]> => ipcRenderer.invoke('google:list-emails'),
  listBlockedSenders: (): Promise<string[]> => ipcRenderer.invoke('google:list-blocked'),
  blockSender: (pattern: string): Promise<void> => ipcRenderer.invoke('google:block-sender', pattern),
  unblockSender: (pattern: string): Promise<void> => ipcRenderer.invoke('google:unblock-sender', pattern),
  listSuggestions: (): Promise<ClassifiedEmail[]> => ipcRenderer.invoke('suggestions:list'),
  acceptSuggestion: (account: string, id: string, edits?: SuggestionEdits): Promise<string> =>
    ipcRenderer.invoke('suggestions:accept', account, id, edits),
  dismissSuggestion: (account: string, id: string): Promise<void> =>
    ipcRenderer.invoke('suggestions:dismiss', account, id),
  openEmail: (account: string, threadId: string): Promise<void> =>
    ipcRenderer.invoke('links:open-email', account, threadId),
  openCanvasLink: (url: string): Promise<void> => ipcRenderer.invoke('links:open-canvas', url),
  onPopoverShown: (callback: () => void): (() => void) => {
    const listener = () => callback();
    ipcRenderer.on('popover:shown', listener);
    return () => ipcRenderer.removeListener('popover:shown', listener);
  },
  getStats: (): Promise<Stats> => ipcRenderer.invoke('stats:get'),
};

contextBridge.exposeInMainWorld('api', api);

export type Api = typeof api;