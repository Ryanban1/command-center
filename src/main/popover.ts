import { app, BrowserWindow, Menu, Tray, screen } from 'electron';
import path from 'node:path';
import { QUICK_ADD_SHORTCUT } from './quickAdd';
import { trayIcon } from './trayIcon';

const WIDTH = 360;
const HEIGHT = 520;

let tray: Tray | null = null;
let popover: BrowserWindow | null = null;

function createPopoverWindow(): BrowserWindow {
    const win = new BrowserWindow({
        width: WIDTH,
        height: HEIGHT,
        show: false,
        frame: false,
        resizable: false,
        movable: false,
        fullscreenable: false,
        skipTaskbar: true,
        webPreferences: {
            preload: path.join(__dirname, 'preload.cjs'),
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
        },
    });

    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });

    if (MAIN_WINDOW_VITE_DEV_SERVER_URL) {
        win.loadURL(MAIN_WINDOW_VITE_DEV_SERVER_URL);
    } else {
        win.loadFile(path.join(__dirname, `../renderer/${MAIN_WINDOW_VITE_NAME}/index.html`));
    }
    
    win.on('blur', () => {
        if (!win.webContents.isDevToolsOpened()) win.hide();
    });

    return win;
}

function positionUnderTray(win: BrowserWindow, trayRef: Tray) {
    const trayBounds = trayRef.getBounds();
    const display = screen.getDisplayNearestPoint({ x: trayBounds.x, y: trayBounds.y });
    const area = display.workArea;

    let x = Math.round(trayBounds.x + trayBounds.width / 2 - WIDTH / 2);
    x = Math.max(area.x + 8, Math.min(x, area.x + area.width - WIDTH - 8));
    const y = Math.round(trayBounds.y + trayBounds.height + 4);

    win.setPosition(x, y, false);
}
export function showPopover() {
  if (!popover || !tray) return;
  positionUnderTray(popover, tray);
  popover.show();
  popover.focus();
  popover.webContents.send('popover:shown');
}

function togglePopover() {
  if (popover?.isVisible()) popover.hide();
  else showPopover();
}

export function setTrayCount(count: number) {
  // The plane icon stays; the count sits beside it only when something's due.
  tray?.setTitle(count > 0 ? ` ${count}` : '');
}

export function createTrayAndPopover(options: { onOpenTracker: () => void; onTestReminder: () => void; onResetReminders: () => void; onQuickAdd: () => void; }) {
  popover = createPopoverWindow();

  tray = new Tray(trayIcon());
  tray.setToolTip('Command Center');

  tray.on('click', togglePopover);

  // Right-click menu
  const contextMenu = Menu.buildFromTemplate([
    { label: 'Open Application Tracker', click: options.onOpenTracker },
    { label: 'Quick Add Application', accelerator: QUICK_ADD_SHORTCUT, click: options.onQuickAdd },
    { type: 'separator'},
    {
      label: 'Open at Login',
      type: 'checkbox',
      checked: app.getLoginItemSettings().openAtLogin,
      enabled: app.isPackaged,
      click: (item) => app.setLoginItemSettings({ openAtLogin: item.checked }),
    },
    { type: 'separator' },
    { label: 'Check Reminders Now', click: options.onTestReminder },
    { label: 'Reset Reminders', click: options.onResetReminders },
    {
      label: 'Open DevTools',
      click: () => popover?.webContents.openDevTools({ mode: 'detach' }),
    },
    { type: 'separator' },
    { label: 'Quit Command Center', role: 'quit' },
  ]);
  tray.on('right-click', () => tray?.popUpContextMenu(contextMenu));

  app.dock?.hide();
}