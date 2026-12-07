/**
 * 用 CDP 驱动真实 Chrome，验证 Studio 界面。
 *
 * 为什么不用 Playwright：这个项目刻意保持依赖精简，只为一次回归测试引入
 * 完整浏览器自动化栈（含数百 MB 浏览器下载）不划算。Node 22 自带 WebSocket，
 * 直接说 CDP 足够覆盖我们关心的三件事——页面能加载、音频真的就绪、界面真的更新。
 *
 * 用法：node scripts/browser-check.mjs
 */

import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CHROME_CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
];

/**
 * 找到可用的 Chrome/Chromium。
 *
 * 优先读 `MUSICKIT_CHROME`：CI 或特殊环境里浏览器装在非标准位置时，
 * 显式指定比继续堆候选路径可靠。
 */
export function findBrowser() {
  const explicit = process.env['MUSICKIT_CHROME'];
  if (explicit && existsSync(explicit)) return explicit;

  return CHROME_CANDIDATES.find((path) => existsSync(path));
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** 极简 CDP 客户端：够用即可，不做通用封装。 */
export class CdpSession {
  constructor(socket) {
    this.socket = socket;
    this.nextId = 1;
    this.pending = new Map();
    socket.addEventListener('message', (event) => {
      const message = JSON.parse(event.data);
      const entry = this.pending.get(message.id);
      if (!entry) return;
      this.pending.delete(message.id);
      if (message.error) entry.reject(new Error(message.error.message));
      else entry.resolve(message.result);
    });
  }

  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }

  /**
   * 在页面里执行一段表达式并取回结果。
   *
   * `awaitPromise` 让页面里的 Promise 可以被等待，避免用轮询拼凑时序。
   */
  async evaluate(expression, { awaitPromise = true } = {}) {
    const result = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise,
      returnByValue: true,
      userGesture: true,
    });
    if (result.exceptionDetails) {
      throw new Error(
        `页面内异常：${result.exceptionDetails.exception?.description ?? result.exceptionDetails.text}`,
      );
    }
    return result.result.value;
  }
}

/** 启动一个有调试端口的 Chrome，返回会话与清理函数。 */
export async function launchBrowser(port) {
  const executable = findBrowser();
  if (!executable) throw new Error('找不到 Chrome/Chromium 可执行文件');

  const userDataDir = mkdtempSync(join(tmpdir(), 'musickit-browser-'));
  const child = spawn(
    executable,
    [
      '--headless=new',
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${userDataDir}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-gpu',
      '--disable-dev-shm-usage',
      '--no-sandbox',
      // 让 <audio> 在没有用户手势时也能加载并开始播放
      '--autoplay-policy=no-user-gesture-required',
      '--mute-audio',
      'about:blank',
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] },
  );

  // 收集输出：浏览器起不来时，错误信息是唯一的线索
  let browserOutput = '';
  child.stdout?.on('data', (chunk) => {
    browserOutput += chunk.toString();
  });
  child.stderr?.on('data', (chunk) => {
    browserOutput += chunk.toString();
  });

  // 等调试端口起来。CI 上的机器冷启动 Chrome 可能超过 15 秒。
  let targets;
  for (let attempt = 0; attempt < 240; attempt++) {
    if (child.exitCode !== null) break;
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/list`);
      targets = await response.json();
      if (targets.length > 0) break;
    } catch {
      // 还没起来
    }
    await sleep(250);
  }

  if (!targets?.length) {
    child.kill();
    rmSync(userDataDir, { recursive: true, force: true });
    throw new Error(
      `Chrome 调试端口 ${port} 未就绪（exitCode=${child.exitCode}）。输出：\n` +
        (browserOutput.trim().split('\n').slice(-10).join('\n') || '(无输出)'),
    );
  }

  const page = targets.find((t) => t.type === 'page') ?? targets[0];
  const socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', () => reject(new Error('CDP 连接失败')), { once: true });
  });

  const session = new CdpSession(socket);
  await session.send('Runtime.enable');
  await session.send('Page.enable');

  return {
    session,
    async close() {
      try {
        socket.close();
      } catch {
        // 已关闭
      }
      child.kill();
      await sleep(300);
      rmSync(userDataDir, { recursive: true, force: true });
    },
  };
}
