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
  const send = (type, value) => { if (!win.isDestroyed()) win.webContents.send('input', type, value); };

  ipcMain.handle('model', () => fs.readFileSync(path.join(__dirname, 'model/HoshimiMiyabi.vrm')));
  uIOhook.on('keydown', e => send('down', names[e.keycode] || 'other'));
  uIOhook.on('keyup', e => send('up', names[e.keycode] || 'other'));
  uIOhook.on('mousedown', () => send('click', true));
  uIOhook.on('mouseup', () => send('click', false));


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
