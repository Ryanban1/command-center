import { app, BrowserWindow } from 'electron';
import path from 'node:path';

let trackerWindow: BrowserWindow | null = null;

export function openTracker(applicationId?: string) {
    if (trackerWindow) {
        if (trackerWindow.isMinimized()) trackerWindow.restore();
        trackerWindow.focus();
        if (applicationId) trackerWindow.webContents.send('tracker:select', applicationId);
        return;
    }


    trackerWindow = new BrowserWindow({
        width: 1200,
        height: 760,
        minWidth: 940,
        minHeight: 520,
        title: 'Applications',
        show: false,
        ...(process.platform === 'darwin' && {
            titleBarStyle: 'hiddenInset' as const,
            trafficLightPosition: { x: 18, y: 20 },
        }),
        webPreferences: {
            preload: path.join(__dirname, 'preload.cjs'),
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
        },
    });

    if (MAIN_WINDOW_VITE_DEV_SERVER_URL) {
        trackerWindow.loadURL(`${MAIN_WINDOW_VITE_DEV_SERVER_URL}#tracker`);
    } else {
        trackerWindow.loadFile(path.join(__dirname, `../renderer/${MAIN_WINDOW_VITE_NAME}/index.html`), {
            hash: 'tracker',
        });
    }

    trackerWindow.webContents.setWindowOpenHandler(() => ({action: 'deny'}));
    trackerWindow.webContents.on('will-navigate', (event) => event.preventDefault());

    trackerWindow.once('ready-to-show', () => trackerWindow?.show());

    if (applicationId) {
        trackerWindow.webContents.once('did-finish-load', () =>
         trackerWindow?.webContents.send('tracker:select', applicationId),
        );
    }

    app.dock?.show();
    trackerWindow.on('closed', () => {
        trackerWindow = null;
        app.dock?.hide();
    });
}