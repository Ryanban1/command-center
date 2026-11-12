import { BrowserWindow, clipboard, globalShortcut, screen } from 'electron';
import path from 'node:path';

export const QUICK_ADD_SHORTCUT = 'CommandOrControl+Shift+J';

const WIDTH = 440;
const HEIGHT = 300;

let quickAddWindow: BrowserWindow | null = null;

let placedAt: { x: number; y: number } | null = null;
let draggedTo: { x: number; y: number } | null = null;

function createQuickAddWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: WIDTH,
    height: HEIGHT,
    show: false,
    frame: false,
    resizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });

  if (MAIN_WINDOW_VITE_DEV_SERVER_URL) {
    win.loadURL(`${MAIN_WINDOW_VITE_DEV_SERVER_URL}#quick-add`);
  } else {
    win.loadFile(path.join(__dirname, `../renderer/${MAIN_WINDOW_VITE_NAME}/index.html`), { hash: 'quick-add' });
  }

  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event) => event.preventDefault());

  win.on('blur', () => {
    if (!win.webContents.isDevToolsOpened()) hideQuickAdd();
  });
  win.on('closed', () => {
    quickAddWindow = null;
  });

  return win;
}

async function clipboardLink(): Promise<string | null> {
  const text = (await clipboard.readText()).trim();
  return /^https?:\/\/\S+$/.test(text) ? text : null;
}

function isOnScreen(point: { x: number; y: number }): boolean {
  return screen
    .getAllDisplays()
    .some(({ workArea: a }) => point.x >= a.x && point.x < a.x + a.width && point.y >= a.y && point.y < a.y + a.height);
}

export async function showQuickAdd() {
  quickAddWindow ??= createQuickAddWindow();
  const win = quickAddWindow;

  if (draggedTo && isOnScreen(draggedTo)) {
    placedAt = draggedTo;
  } else {
    const { workArea } = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    placedAt = {
      x: Math.round(workArea.x + (workArea.width - WIDTH) / 2),
      y: Math.round(workArea.y + workArea.height * 0.2),
    };
  }
  win.setPosition(placedAt.x, placedAt.y);

  const link = await clipboardLink();
  const send = () => win.webContents.send('quick-add:shown', link);
  if (win.webContents.isLoading()) win.webContents.once('did-finish-load', send);
  else send();

  win.show();
  win.focus();
}

export function hideQuickAdd() {
  if (!quickAddWindow) return;
  const [x, y] = quickAddWindow.getPosition();
  if (placedAt && (x !== placedAt.x || y !== placedAt.y)) draggedTo = { x, y };
  quickAddWindow.hide();
}

function toggleQuickAdd() {
  if (quickAddWindow?.isVisible()) hideQuickAdd();
  else showQuickAdd();
}

export function registerQuickAddShortcut(): boolean {
  const ok = globalShortcut.register(QUICK_ADD_SHORTCUT, toggleQuickAdd);
  if (!ok) console.warn(`Couldn't register ${QUICK_ADD_SHORTCUT}; another app may be using it.`);
  return ok;
}