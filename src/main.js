// Nevada — proceso principal.
// Crea una ventana transparente por pantalla (clic a través, siempre encima),
// lee la posición de las ventanas del sistema y se la pasa al overlay,
// y monta el menú del icono ❄️ en la barra de menús / bandeja.
const {
  app, BrowserWindow, Tray, Menu, screen, nativeImage, powerMonitor,
} = require('electron');
const path = require('node:path');
const fs = require('node:fs');

const DEFAULTS = {
  enabled: true,
  intensity: 50,          // % de copos
  opacity: 100,           // % de opacidad
  accumulate: 'all',      // all | windows | ground | none
  mode: 'snow',           // snow | leaves | blossom
  melt: true,
  cursor: true,           // el cursor aparta la nieve
  decor: false,           // árbol con luces y trineo de Papá Noel
  showInScreenshots: false,
  openAtLogin: false,
};

const WINDOW_POLL_MS = 250;
const CURSOR_POLL_MS = 33;

let settings;
let tray;
let getWindows;
let paused = false;
const overlays = new Map(); // display.id -> { win, display }

// ---------- ajustes ----------
const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');

function loadSettings() {
  try {
    return { ...DEFAULTS, ...JSON.parse(fs.readFileSync(settingsFile(), 'utf8')) };
  } catch {
    return { ...DEFAULTS };
  }
}

function setSetting(key, value) {
  settings[key] = value;
  fs.mkdirSync(path.dirname(settingsFile()), { recursive: true });
  fs.writeFileSync(settingsFile(), JSON.stringify(settings, null, 2));

  if (key === 'enabled') value ? createOverlays() : destroyOverlays();
  if (key === 'showInScreenshots') {
    for (const { win } of overlays.values()) win.setContentProtection(!value);
  }
  if (key === 'openAtLogin') app.setLoginItemSettings({ openAtLogin: value });
  broadcastConfig();
  buildMenu();
}

// ---------- overlays ----------
function createOverlay(display) {
  const win = new BrowserWindow({
    ...display.bounds,
    transparent: true,
    frame: false,
    resizable: false,
    movable: false,
    focusable: false,
    skipTaskbar: true,
    hasShadow: false,
    enableLargerThanScreen: true,
    show: false,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      backgroundThrottling: false,
    },
  });
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.setIgnoreMouseEvents(true);
  win.setContentProtection(!settings.showInScreenshots); // no sale en capturas
  win.setBounds(display.bounds);
  win.loadFile(path.join(__dirname, 'overlay.html'));
  win.once('ready-to-show', () => {
    win.showInactive();
    sendConfig(win, display);
  });
  overlays.set(display.id, { win, display });
}

function createOverlays() {
  destroyOverlays();
  if (!settings.enabled) return;
  for (const display of screen.getAllDisplays()) createOverlay(display);
}

function destroyOverlays() {
  for (const { win } of overlays.values()) if (!win.isDestroyed()) win.destroy();
  overlays.clear();
}

function sendConfig(win, display) {
  if (win.isDestroyed()) return;
  win.webContents.send('config', {
    settings,
    bounds: display.bounds,
    workArea: display.workArea,
    primary: display.id === screen.getPrimaryDisplay().id, // el árbol, solo en la principal
  });
}

function broadcastConfig() {
  for (const { win, display } of overlays.values()) sendConfig(win, display);
}

function broadcast(channel, data) {
  for (const { win } of overlays.values()) {
    if (!win.isDestroyed()) win.webContents.send(channel, data);
  }
}

// ---------- ventanas del sistema ----------
let polling = false;
async function pollWindows() {
  if (polling || paused || !overlays.size) return;
  polling = true;
  try {
    const list = await getWindows.openWindows({
      accessibilityPermission: false,
      screenRecordingPermission: false,
    });
    // Orden de delante hacia atrás, en coordenadas de pantalla (DIP).
    const wins = [];
    for (const w of list) {
      if (w.owner?.processId === process.pid) continue;      // nuestras propias ventanas
      if (w.title === 'Program Manager') continue;            // escritorio de Windows
      let b = w.bounds;
      if (process.platform === 'win32') b = screen.screenToDipRect(null, b);
      if (b.width < 80 || b.height < 40) continue;
      wins.push({ id: w.id, x: b.x, y: b.y, w: b.width, h: b.height });
    }
    broadcast('windows', wins);
    if (process.env.NEVADA_DEBUG) console.log(`[nevada] ${wins.length} ventanas`);
  } catch (err) {
    // Si falla una lectura, seguimos con la siguiente.
    if (process.env.NEVADA_DEBUG) console.error('[nevada] error leyendo ventanas:', err.message);
  } finally {
    polling = false;
  }
}

function pollCursor() {
  if (paused || !overlays.size || !settings.cursor) return;
  broadcast('cursor', screen.getCursorScreenPoint());
}

function setPaused(value) {
  paused = value;
  broadcast('pause', value);
}

// ---------- menú ----------
function radio(label, key, options) {
  return {
    label,
    submenu: options.map(([value, text]) => ({
      label: text,
      type: 'radio',
      checked: settings[key] === value,
      click: () => setSetting(key, value),
    })),
  };
}

function check(label, key) {
  return { label, type: 'checkbox', checked: settings[key], click: (i) => setSetting(key, i.checked) };
}

function buildMenu() {
  const menu = Menu.buildFromTemplate([
    { label: settings.enabled ? 'Quitar la nieve' : 'Que nieve', click: () => setSetting('enabled', !settings.enabled) },
    { type: 'separator' },
    radio('Intensidad', 'intensity', [[15, '15 %'], [30, '30 %'], [50, '50 %'], [75, '75 %'], [100, '100 %']]),
    radio('Opacidad', 'opacity', [[30, '30 %'], [60, '60 %'], [100, '100 %']]),
    radio('Acumular', 'accumulate', [['all', 'En todo'], ['windows', 'Solo en ventanas'], ['ground', 'Solo abajo'], ['none', 'En ningún sitio']]),
    radio('Modo', 'mode', [['snow', 'Nieve'], ['leaves', 'Hojas de otoño'], ['blossom', 'Flor de cerezo']]),
    { label: 'Limpiar nieve', click: () => broadcast('command', 'clear') },
    { type: 'separator' },
    check('Derretir poco a poco', 'melt'),
    check('El cursor aparta la nieve', 'cursor'),
    check('Decoración navideña', 'decor'),
    check('Mostrar en capturas de pantalla', 'showInScreenshots'),
    check('Abrir al iniciar sesión', 'openAtLogin'),
    { type: 'separator' },
    { label: 'Salir', role: 'quit', accelerator: 'CmdOrCtrl+Q' },
  ]);
  tray.setContextMenu(menu);
}

function createTray() {
  const assets = path.join(__dirname, '..', 'assets');
  const icon = process.platform === 'darwin'
    ? nativeImage.createFromPath(path.join(assets, 'trayTemplate.png'))
    : nativeImage.createFromPath(path.join(assets, 'tray.png'));
  if (process.platform === 'darwin') icon.setTemplateImage(true);
  tray = new Tray(icon);
  tray.setToolTip('Nevada');
  // En Windows, clic izquierdo = activar/desactivar; clic derecho = menú.
  if (process.platform === 'win32') {
    tray.on('click', () => setSetting('enabled', !settings.enabled));
  }
  buildMenu();
}

// ---------- arranque ----------
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.whenReady().then(async () => {
    if (process.platform === 'darwin') app.dock?.hide();
    settings = loadSettings();
    getWindows = await import('get-windows');

    createTray();
    createOverlays();

    const rebuild = () => createOverlays();
    screen.on('display-added', rebuild);
    screen.on('display-removed', rebuild);
    screen.on('display-metrics-changed', rebuild);

    for (const ev of ['lock-screen', 'suspend']) powerMonitor.on(ev, () => setPaused(true));
    for (const ev of ['unlock-screen', 'resume']) powerMonitor.on(ev, () => setPaused(false));

    setInterval(pollWindows, WINDOW_POLL_MS);
    setInterval(pollCursor, CURSOR_POLL_MS);
  });

  app.on('window-all-closed', (e) => e.preventDefault()); // vive en la bandeja
}
