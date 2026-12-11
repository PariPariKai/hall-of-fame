'use strict';
// Трекинг лица NVIDIA для масок на вебку (masks.html).
// Берём трекер NVIDIA Broadcast из VTube Studio (бесплатное DLC): ExpressionApp.exe сам открывает камеру
// и шлёт по UDP на 127.0.0.1:9140 JSON: exp — 53 выражения (моргание, взгляд, рот, улыбка, брови),
// rot — поворот головы (кватернион), pos — положение (см), pts — 126 точек лица в пикселях кадра, cnf — уверенность.
// Команды трекеру — UDP на порт 9160: quit, calibrate (в ответ один пакет с cal/scl — нейтральное лицо).
// Мост запускает трекер, пока открыта хоть одна страница масок, и раздаёт кадры по SSE: GET /api/face/events.
// Порт 9140 тот же, что слушает VTube Studio: вместе с трекером NVIDIA внутри VTS не работает.

const fs = require('fs');
const path = require('path');
const dgram = require('dgram');
const {spawn, execFile} = require('child_process');

const DATA_PORT = 9140, CMD_PORT = 9160;
const STOP_DELAY = 15000;            // трекер гасим через 15 с после ухода последней страницы
const N_EXP = 53;

module.exports = function createFace({log, readJSON, writeJSON, DATA, getConfig}) {
  const CAL_FILE = path.join(DATA, 'face-calibration.json');
  const clients = new Set();
  let proc = null, sock = null, stopTimer = null, status = 'off', detail = '', lastFrame = 0, fps = 0, frames = 0;
  let calWait = null;

  const cfg = () => ({camera: 'OBS Virtual Camera', res: '1920x1080', fps: 60, vtsDir: '', ...(getConfig() || {})});

  // ---------- где лежит трекер ----------
  function trackerDir() {
    const c = cfg();
    const roots = [];
    if (c.vtsDir) roots.push(c.vtsDir);
    const libs = ['C:/Program Files (x86)/Steam', 'C:/Program Files/Steam'];
    for (const d of 'CDEFGH') libs.push(`${d}:/Steam`, `${d}:/SteamLibrary`, `${d}:/Games/Steam`, `${d}:/Games/SteamLibrary`);
    for (const lib of libs) roots.push(path.join(lib, 'steamapps/common/VTube Studio'));
    for (const r of roots) {
      const dir = path.join(r, 'VTube Studio_Data/StreamingAssets/MXTracker/v2');
      if (fs.existsSync(path.join(dir, 'ExpressionApp.exe'))) return {dir, vts: r};
    }
    return null;
  }

  // Калибровка: своя (кнопка «Нейтральное лицо») или из VTube Studio
  function calibration(vts) {
    const own = readJSON(CAL_FILE, null);
    if (Array.isArray(own?.cal) && own.cal.length === N_EXP) return own.cal;
    const v = readJSON(path.join(vts, 'VTube Studio_Data/StreamingAssets/Config/webcam_calibration_mx.json'), null);
    if (Array.isArray(v?.blendshapeCalibration) && v.blendshapeCalibration.length === N_EXP) return v.blendshapeCalibration;
    return null;
  }

  // Камеры и их режимы: трекер сам перечисляет устройства DirectShow (--print_caps)
  function listCameras(dir) {
    return new Promise(resolve => {
      execFile(path.join(dir, 'ExpressionApp.exe'), ['--print_caps=True', '--show=False'], {cwd: dir, timeout: 20000, windowsHide: true}, (err, out) => {
        const m = String(out || '').match(/\[\s*\{[\s\S]*\}\s*\]/);
        try { resolve(m ? JSON.parse(m[0]) : []); } catch (_) { resolve([]); }
      });
    });
  }
  function pickCamera(cams) {
    const c = cfg();
    const want = String(c.camera ?? '').toLowerCase();
    const cam = (/^\d+$/.test(want) ? cams.find(d => d.id === Number(want)) : cams.find(d => String(d.name).toLowerCase().includes(want))) || null;
    if (!cam) return null;
    const [w, h] = String(c.res).split(/x/i).map(Number);
    const caps = cam.caps || [];
    const fit = caps.filter(k => k.maxCX === w && k.maxCY === h);
    // MJPEG (400) быстрее всего, дальше NV12 (201), остальное
    const rank = k => (k.format === 400 ? 3 : k.format === 201 ? 2 : 1) * 1000 - k.minInterval / 1000;
    const cap = (fit.length ? fit : caps).sort((a, b) => rank(b) - rank(a))[0];
    return {id: cam.id, name: cam.name, cap: cap ? cap.id : null, w: cap ? cap.maxCX : w, h: cap ? cap.maxCY : h,
      fps: cap ? Math.min(c.fps, Math.round(1e7 / cap.minInterval)) : c.fps};
  }

  // ---------- рассылка ----------
  function setStatus(s, d = '') {
    if (s === status && d === detail) return;
    status = s; detail = d;
    if (s !== 'on') log('Лицо NVIDIA:', s, d);
    send('status', {status, detail});
  }
  function send(event, obj) {
    const data = `event: ${event}\ndata: ${JSON.stringify(obj)}\n\n`;
    for (const res of clients) res.write(data);
  }
  setInterval(() => {
    for (const res of clients) res.write(': ping\n\n');
    if (status === 'on' && Date.now() - lastFrame > 3000) setStatus('noface', 'Данные не идут: лица не видно или камера отвалилась');
  }, 1000).unref();
  setInterval(() => { fps = frames; frames = 0; }, 1000).unref();

  // ---------- запуск и остановка ----------
  async function start() {
    if (proc || status === 'starting') return;
    const t = trackerDir();
    if (!t) return setStatus('notfound', 'Не нашёл трекер NVIDIA в папке VTube Studio');
    setStatus('starting', 'Запускаю трекер NVIDIA');
    sock = dgram.createSocket('udp4');
    sock.on('message', onPacket);
    const ok = await new Promise(resolve => {
      sock.once('error', err => resolve(err));
      sock.bind(DATA_PORT, '127.0.0.1', () => resolve(true));
    });
    if (ok !== true) {
      try { sock.close(); } catch (_) { /* уже закрыт */ }
      sock = null;
      return setStatus('busy', 'Порт 9140 занят: похоже, в VTube Studio включён трекер NVIDIA');
    }
    sock.on('error', err => log('Лицо NVIDIA, UDP:', err.message));
    const cams = await listCameras(t.dir);
    if (!clients.size) return stop();
    const cam = pickCamera(cams);
    if (!cam) {
      stop();
      return setStatus('nocamera', `Камера «${cfg().camera}» не найдена. Есть: ${cams.map(d => d.name).join(', ') || 'ничего'}`);
    }
    const cal = calibration(t.vts);
    const args = ['--show=False', '--landmarks=True', '--model_path=.\\models', `--cam_res=${cam.w}x${cam.h}`, '--expr_mode=2',
      `--camera=${cam.id}`, `--cam_fps=${cam.fps}`, '--fps_limit=60', '--use_opencl=False', '--cam_api=0', '--pose_mode=2',
      '--face_model=face_model2.nvf', '--render_model=face_model2.nvf', '--filter=55'];
    if (cam.cap != null) args.push(`--camera_cap=${cam.cap}`);
    if (cal) args.push('--expr_calibration=' + cal.map(v => Number(v).toFixed(6)).join(';'));
    log(`Лицо NVIDIA: запускаю трекер, камера «${cam.name}» ${cam.w}×${cam.h} @ ${cam.fps}`);
    proc = spawn(path.join(t.dir, 'ExpressionApp.exe'), args, {cwd: t.dir, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe']});
    let buf = '';
    proc.stdout.on('data', chunk => {
      buf += chunk; const lines = buf.split(/\r?\n/); buf = lines.pop();
      for (const line of lines) {
        if (/Camera might be in use/i.test(line)) setStatus('camerabusy', `Камеру «${cam.name}» держит другая программа`);
        else if (/error/i.test(line)) log('Лицо NVIDIA:', line.trim());
      }
    });
    proc.stderr.on('data', () => { /* OpenGL и прочий шум */ });
    proc.on('exit', code => {
      proc = null;
      if (status !== 'off') setStatus(status === 'camerabusy' ? 'camerabusy' : 'stopped', `Трекер закрылся (код ${code})`);
      closeSock();
    });
    camInfo = cam;
  }
  let camInfo = null;

  function closeSock() { if (sock) { try { sock.close(); } catch (_) { /* уже */ } sock = null; } }
  function command(cmd) {
    const s = dgram.createSocket('udp4');
    s.send(Buffer.from(cmd), CMD_PORT, '127.0.0.1', () => s.close());
  }
  function stop() {
    clearTimeout(stopTimer); stopTimer = null;
    if (proc) {
      const p = proc;
      try { command('quit'); } catch (_) { /* не страшно */ }
      setTimeout(() => { try { p.kill(); } catch (_) { /* уже закрыт */ } }, 1500);
    }
    proc = null; closeSock(); camInfo = null;
    setStatus('off');
  }
  process.on('exit', () => { if (proc) try { proc.kill(); } catch (_) { /* выходим */ } });

  // ---------- приём кадров ----------
  function onPacket(msg) {
    let j;
    try { j = JSON.parse(msg.toString('utf8').replace(/[\0\s]+$/, '')); } catch (_) { return; }
    if (Array.isArray(j.cal) && j.cal.length === N_EXP && calWait) { calWait(j.cal); calWait = null; }
    if (!Array.isArray(j.exp) || j.exp.length !== N_EXP) return;
    lastFrame = Date.now(); frames++;
    if (status !== 'on') setStatus('on', camInfo ? camInfo.name : '');
    if (!clients.size) return;
    const r3 = v => Math.round(v * 1000) / 1000;
    send('face', {t: lastFrame, exp: j.exp.map(r3), rot: (j.rot || []).map(r3), pos: (j.pos || []).map(v => Math.round(v * 10) / 10),
      pts: j.pts || [], cnf: Math.round(j.cnf || 0), fps});
  }

  // ---------- HTTP ----------
  // Страница сама показывает картинку с камеры (cam= — её название). Если трекер настроен на ту же физическую камеру,
  // кто-то из них её не получит: такой странице трекер не запускаем. Виртуальную камеру (OBS Virtual Camera) делить можно.
  function sameCamera(pageCam) {
    const a = String(pageCam || '').toLowerCase().replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/, '').trim();
    const b = String(cfg().camera || '').toLowerCase().trim();
    if (!a || !b || /^\d+$/.test(b) || /virtual/.test(a)) return false;
    return a.includes(b) || b.includes(a);
  }

  async function handle(req, res, route, cors, url) {
    const json = (code, body) => { res.writeHead(code, {...cors, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store'}); res.end(JSON.stringify(body)); };
    if (route === 'GET /api/face/events') {
      res.writeHead(200, {...cors, 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', Connection: 'keep-alive'});
      const pageCam = url?.searchParams.get('cam');
      if (sameCamera(pageCam)) {
        res.write(`retry: 30000\nevent: status\ndata: ${JSON.stringify({status: 'samecam', detail: `Трекер NVIDIA настроен на ту же камеру «${cfg().camera}», что и страница. Нужна виртуальная камера OBS для обоих.`})}\n\n`);
        const ping = setInterval(() => res.write(': ping\n\n'), 20000);
        req.on('close', () => clearInterval(ping));
        return;
      }
      res.write(`retry: 3000\nevent: status\ndata: ${JSON.stringify({status, detail})}\n\n`);
      clients.add(res);
      clearTimeout(stopTimer); stopTimer = null;
      start().catch(err => setStatus('error', err.message));
      req.on('close', () => {
        clients.delete(res);
        if (!clients.size && !stopTimer) stopTimer = setTimeout(stop, STOP_DELAY);
      });
      return;
    }
    if (route === 'GET /api/face') return json(200, {status, detail, fps, camera: camInfo, clients: clients.size});
    if (route === 'POST /api/face/calibrate') {
      if (req.headers['x-pain-bridge'] !== '1') return json(403, {error: 'Forbidden'});
      if (!proc || status !== 'on') return json(409, {error: 'Трекер не видит лицо'});
      const cal = await new Promise(resolve => {
        calWait = resolve; command('calibrate');
        setTimeout(() => { if (calWait === resolve) { calWait = null; resolve(null); } }, 4000);
      });
      if (!cal) return json(500, {error: 'Трекер не ответил на калибровку'});
      try { writeJSON(CAL_FILE, {cal, savedAt: Date.now()}); } catch (err) { log('Лицо NVIDIA: не сохранил калибровку:', err.message); }
      log('Лицо NVIDIA: новая калибровка нейтрального лица сохранена.');
      return json(200, {ok: true});
    }
    return json(404, {error: 'Not found'});
  }

  return {handle};
};
