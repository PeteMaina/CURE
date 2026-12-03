import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const chrome = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
].find((candidate) => candidate && fs.existsSync(candidate));
if (!chrome) throw new Error('Chrome or Edge is required for browser smoke tests.');

const profile = path.resolve('.taste-skill', `browser-smoke-${process.pid}`);
fs.mkdirSync(profile, { recursive: true });
const portFile = path.join(profile, 'DevToolsActivePort');
const child = spawn(chrome, [
  '--headless=new', `--user-data-dir=${profile}`, '--remote-debugging-port=0',
  '--no-first-run', '--no-default-browser-check', '--disable-extensions',
  '--disable-gpu', '--window-size=768,1000', 'about:blank',
], { stdio: 'ignore', windowsHide: true });

const stop = () => {
  if (child.exitCode !== null) return;
  try { execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' }); }
  catch { child.kill(); }
};

try {
  let port;
  for (let attempt = 0; attempt < 120 && !port; attempt += 1) {
    await sleep(100);
    try { port = Number(fs.readFileSync(portFile, 'utf8').split(/\r?\n/)[0]); } catch { /* starting */ }
  }
  if (!port) throw new Error('Browser did not expose a DevTools port.');
  const version = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
  const socket = new WebSocket(version.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', reject, { once: true });
  });
  let id = 0;
  const pending = new Map();
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
      pending.get(message.id)(message);
      pending.delete(message.id);
    }
  });
  const send = (method, params = {}, sessionId) => new Promise((resolve) => {
    const messageId = ++id;
    pending.set(messageId, resolve);
    socket.send(JSON.stringify({ id: messageId, method, params, sessionId }));
  });
  const { result: { targetId } } = await send('Target.createTarget', { url: 'about:blank' });
  const { result: { sessionId } } = await send('Target.attachToTarget', { targetId, flatten: true });
  const call = async (method, params = {}) => {
    const reply = await send(method, params, sessionId);
    if (reply.error) throw new Error(`${method}: ${reply.error.message}`);
    return reply.result;
  };
  const evaluate = async (expression) => {
    const result = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    return result.result.value;
  };
  const navigate = async (url) => {
    await call('Page.navigate', { url });
    await sleep(1200);
  };

  await call('Page.enable');
  await call('Runtime.enable');
  await call('Emulation.setDeviceMetricsOverride', { width: 768, height: 1000, deviceScaleFactor: 1, mobile: false });
  await navigate('http://localhost:3000/customers');

  const tablet = await evaluate(`(() => ({
    pageFits: document.documentElement.scrollWidth <= innerWidth,
    menuVisible: getComputedStyle(document.querySelector('.mobile-menu')).display !== 'none',
    sidebarHidden: getComputedStyle(document.querySelector('.sidebar')).transform !== 'none'
  }))()`);
  if (!tablet.pageFits || !tablet.menuVisible || !tablet.sidebarHidden) throw new Error(`Tablet shell failed: ${JSON.stringify(tablet)}`);

  await evaluate(`document.querySelector('.mobile-menu').click()`);
  if (!await evaluate(`document.querySelector('.sidebar').classList.contains('is-mobile-open')`)) throw new Error('Mobile navigation did not open.');
  await evaluate(`document.querySelector('.mobile-scrim').click()`);

  await evaluate(`document.querySelector('.global-search').click()`);
  await sleep(100);
  const search = await evaluate(`({ open: !!document.querySelector('.search-dialog'), focused: document.activeElement?.matches('.search-dialog input') })`);
  if (!search.open || !search.focused) throw new Error(`Search dialog focus failed: ${JSON.stringify(search)}`);
  await evaluate(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`);
  if (await evaluate(`!!document.querySelector('.search-dialog')`)) throw new Error('Escape did not close global search.');

  await evaluate(`[...document.querySelectorAll('button')].find((button) => button.textContent.includes('Create customer')).click()`);
  await sleep(100);
  const drawer = await evaluate(`({ open: !!document.querySelector('.form-drawer'), focusInside: document.querySelector('.form-drawer')?.contains(document.activeElement) })`);
  if (!drawer.open || !drawer.focusInside) throw new Error(`Customer form focus failed: ${JSON.stringify(drawer)}`);
  await evaluate(`document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
  if (await evaluate(`!!document.querySelector('.form-drawer')`)) throw new Error('Escape did not close the customer form.');

  await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await navigate('http://localhost:3000/pipeline');
  await sleep(2500);
  const mobile = await evaluate(`({ pageFits: document.documentElement.scrollWidth <= innerWidth, hasUnavailable: document.body.innerText.includes('Opportunity records are unavailable') })`);
  if (!mobile.pageFits || !mobile.hasUnavailable) throw new Error(`Mobile pipeline failed: ${JSON.stringify(mobile)}`);

  console.log(JSON.stringify({ tablet, search, drawer, mobile }, null, 2));
  socket.close();
} finally {
  stop();
}
