const { app, BrowserWindow, ipcMain, screen, globalShortcut } = require('electron');
const fs = require('fs');
const path = require('path');
const { uIOhook, UiohookKey } = require('uiohook-napi');

const names = {};
for (const [n, code] of Object.entries(UiohookKey)) names[code] = n.toLowerCase();

app.whenReady().then(() => {
  const area = screen.getPrimaryDisplay().workArea;
  const win = new BrowserWindow({
    width: 360, height: 305,
    x: area.x + area.width - 380, y: area.y + area.height - 315,
    transparent: true, frame: false, resizable: false, alwaysOnTop: true,
    hasShadow: false,
    minimizable: false, skipTaskbar: true, type: 'toolbar',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), backgroundThrottling: false }
  });
  win.loadFile('index.html');

  const { Menu } = require('electron');
  const menu = Menu.buildFromTemplate([{ label: 'Close', click: () => app.quit() }]);
  const bukaMenu = e => {
    e.preventDefault();
    global.menuBuka = true;
    menu.popup({ window: win, callback: () => { global.menuBuka = false; } });
  };
  win.on('system-context-menu', bukaMenu);
  win.webContents.on('context-menu', bukaMenu);

  const send = (type, value) => { if (!win.isDestroyed()) win.webContents.send('input', type, value); };

  ipcMain.handle('model', () => fs.readFileSync(path.join(__dirname, 'model/HoshimiMiyabi_0.1.1.vrm')));
  uIOhook.on('keydown', e => send('down', names[e.keycode] || 'other'));
  uIOhook.on('keyup', e => send('up', names[e.keycode] || 'other'));
  uIOhook.on('mousedown', () => send('click', true));
  uIOhook.on('mouseup', () => send('click', false));

  let disembunyikan = false, klikTaskbar = 0;
  win.setAlwaysOnTop(true, 'screen-saver');

  // catat klik kiri di taskbar (di luar area kerja layar)
  uIOhook.on('mouseup', e => {
    if (e.button !== 1) return;
    const p = screen.getCursorScreenPoint();
    const a = screen.getDisplayNearestPoint(p).workArea;
    if (p.x < a.x || p.x >= a.x + a.width || p.y < a.y || p.y >= a.y + a.height) {
      klikTaskbar = Date.now();
    }
  });
  // minimize hanya diterima kalau baru saja klik taskbar
  win.on('minimize', () => setTimeout(() => {
    if (Date.now() - klikTaskbar < 800) disembunyikan = true;
    else win.restore();
  }, 100));
  win.on('restore', () => { disembunyikan = false; });
  const jaga = setInterval(() => {
    if (win.isDestroyed() || disembunyikan) return;
    if (win.isMinimized()) win.restore();
    win.moveTop();
  }, 500);
  win.on('closed', () => clearInterval(jaga));

  uIOhook.start();

  // posisi kursor dikirim hanya saat berubah
  let last = '';
  setInterval(() => {
    const p = screen.getCursorScreenPoint();
    const b = screen.getDisplayNearestPoint(p).bounds;
    const v = { x: (p.x - b.x) / b.width, y: (p.y - b.y) / b.height };
    const key = v.x.toFixed(3) + v.y.toFixed(3);
    if (key !== last) { last = key; send('mouse', v); }
  }, 33);

  globalShortcut.register('CommandOrControl+Shift+Q', () => app.quit());
});
app.on('will-quit', () => { uIOhook.stop(); globalShortcut.unregisterAll(); });
app.on('window-all-closed', () => app.quit());
