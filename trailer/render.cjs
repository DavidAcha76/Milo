// Renderiza trailer/milo-trailer.html a MP4 (1920x1080) cuadro a cuadro.
//
//   npm i --no-save playwright-core ffmpeg-static   (o NODE_PATH con esos módulos)
//   node trailer/audio.cjs            -> genera la banda sonora (WAV)
//   node trailer/render.cjs           -> trailer/milo-trailer.mp4
//   STILLS=12,30,45 node trailer/render.cjs   -> solo fotogramas PNG para revisar
//
// CHROME apunta a un chrome.exe; si falta, usa el Chromium de la caché de Playwright.
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { chromium } = require('playwright-core');
const ffmpeg = require('ffmpeg-static');

const ROOT = path.resolve(__dirname, '..');
const FPS = Number(process.env.FPS || 30);
const OUT = process.env.OUT || path.join(__dirname, 'milo-trailer.mp4');
const WAV = process.env.WAV || path.join(__dirname, 'build', 'milo-trailer.wav');
const STILLS = process.env.STILLS ? process.env.STILLS.split(',').map(Number) : null;
const STILLS_DIR = process.env.STILLS_DIR || path.join(__dirname, 'build', 'stills');

function findChrome() {
  if (process.env.CHROME) return process.env.CHROME;
  const base = path.join(os.homedir(), 'AppData', 'Local', 'ms-playwright');
  for (const d of fs.readdirSync(base).filter((n) => n.startsWith('chromium-')).sort().reverse()) {
    for (const sub of ['chrome-win64', 'chrome-win']) {
      const exe = path.join(base, d, sub, 'chrome.exe');
      if (fs.existsSync(exe)) return exe;
    }
  }
  throw new Error('No encontré Chromium. Definí CHROME con la ruta a chrome.exe.');
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.png': 'image/png' };
function serve() {
  const server = http.createServer((req, res) => {
    const file = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404); res.end(); return;
    }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

(async () => {
  const server = await serve();
  const browser = await chromium.launch({ executablePath: findChrome() });
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  await page.goto(`http://127.0.0.1:${server.address().port}/trailer/milo-trailer.html?render=1`);
  await page.evaluate(() => window.ready);
  const duration = await page.evaluate(() => window.DURATION);
  const frame = (t, type) => page.evaluate(([tt, ty]) => {
    window.renderAt(tt);
    return document.getElementById('c').toDataURL(ty, 0.94).split(',')[1];
  }, [t, type]);

  if (STILLS) {
    fs.mkdirSync(STILLS_DIR, { recursive: true });
    for (const t of STILLS) {
      const file = path.join(STILLS_DIR, `t${String(t).replace('.', '_')}.png`);
      fs.writeFileSync(file, Buffer.from(await frame(t, 'image/png'), 'base64'));
      console.log(file);
    }
  } else {
    if (!fs.existsSync(WAV)) throw new Error(`Falta la banda sonora en ${WAV}. Corré node trailer/audio.cjs.`);
    const ff = spawn(ffmpeg, [
      '-y', '-loglevel', 'error',
      '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-',
      '-i', WAV,
      '-map', '0:v', '-map', '1:a',
      '-c:v', 'libx264', '-preset', 'slow', '-crf', '21', '-maxrate', '7M', '-bufsize', '14M', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', OUT,
    ], { stdio: ['pipe', 'inherit', 'inherit'] });
    const done = new Promise((resolve, reject) => ff.on('close', (c) => (c === 0 ? resolve() : reject(new Error('ffmpeg salió con ' + c)))));
    const total = Math.round(duration * FPS);
    const t0 = Date.now();
    for (let i = 0; i < total; i++) {
      const buf = Buffer.from(await frame(i / FPS, 'image/jpeg'), 'base64');
      if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r));
      if (i % (FPS * 5) === 0) console.log(`cuadro ${i}/${total} · ${((Date.now() - t0) / 1000).toFixed(0)} s`);
    }
    ff.stdin.end();
    await done;
    console.log('Listo:', OUT);
  }
  await browser.close();
  server.close();
})().catch((e) => { console.error(e); process.exit(1); });
