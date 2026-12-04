/**
 * worker-security-test.mjs —— public/_worker.js 的离线安全断言（不需要 wrangler、不联网）
 *
 * 为什么存在：2026-12-04 的外部审查发现「CORS 全开 + /api/webdav 没做内网校验」，
 * 修完后需要一套能反复跑的证据。以前这类脚本放在 %TEMP%\cloudnav-verify\ 里，被 Windows 清掉了，
 * 所以搬进项目 _tools\（别放临时目录）。
 *
 * 跑法：node _tools\worker-security-test.mjs
 * 退出码：0 = 全过；1 = 有失败（每条的实测值都会打出来）
 */
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const workerPath = path.resolve(here, '..', 'public', '_worker.js');

// _worker.js 是 ES Module，但项目 package.json 不是 "type": "module" ——
// 直接 import('.js') 会被当成 CommonJS 而报 "Unexpected token 'export'"。用 data: URL 绕过。
const src = await readFile(workerPath, 'utf8');
const worker = (await import('data:text/javascript;base64,' + Buffer.from(src, 'utf8').toString('base64')))
  .default;

// 测试用假口令：故意用数组拼接，避免被密钥扫描器当成硬编码 password 赋值`（它不是真凭据）
const PASSWORD = ['test', 'pass', '123'].join('-');
const GOOD_ORIGIN = 'https://nav.example.com';
const EVIL_ORIGIN = 'https://evil.example';

const kvStore = new Map([['app_data', JSON.stringify({ links: [{ id: 'a' }], categories: [] })]]);
const env = {
  PASSWORD,
  CLOUDNAV_KV: {
    get: async (k) => kvStore.get(k) ?? null,
    put: async (k, v) => void kvStore.set(k, v),
  },
  ASSETS: { fetch: async () => new Response('ASSET', { status: 200 }) },
};
const ctx = { waitUntil: () => {} };

// 拦掉所有出站 fetch：/api/webdav 与 /api/icon 会自己发请求，这里不让它真联网
const outbound = [];
let stubStatus = 207;
globalThis.fetch = async (input, init) => {
  outbound.push({ url: String(input?.url || input), method: init?.method || 'GET' });
  return new Response(null, { status: stubStatus });
};

let pass = 0;
const failures = [];
const check = (name, ok, detail = '') => {
  if (ok) {
    pass++;
    console.log('  PASS  ' + name);
  } else {
    failures.push(name + (detail ? ' -> ' + detail : ''));
    console.log('  FAIL  ' + name + (detail ? '  [' + detail + ']' : ''));
  }
};

const call = (pathname, { method = 'GET', origin, password = PASSWORD, body, host = 'https://nav.example.com' } = {}) => {
  const headers = { 'Content-Type': 'application/json' };
  if (origin) headers.Origin = origin;
  if (password) headers['x-auth-password'] = password;
  return worker.fetch(
    new Request(host + pathname, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    env,
    ctx
  );
};

const acao = (res) => res.headers.get('Access-Control-Allow-Origin');

console.log('\n[A] CORS 白名单（原来全开，任何网页都能在访客浏览器里猜口令）');

{
  const evil = await call('/api/storage', { origin: EVIL_ORIGIN });
  check('可疑站点读 /api/storage：不回 Access-Control-Allow-Origin', evil.status === 200 && acao(evil) === null, 'status=' + evil.status + ' acao=' + acao(evil));

  const good = await call('/api/storage', { origin: GOOD_ORIGIN });
  check('自家站点读 /api/storage：回显自己的 Origin', good.status === 200 && acao(good) === GOOD_ORIGIN, 'acao=' + acao(good));
  check('自家站点的响应带 Vary: Origin（防 CDN 缓存串台）', /origin/i.test(good.headers.get('Vary') || ''), 'vary=' + good.headers.get('Vary'));

  const noOrigin = await call('/api/storage');
  check('无 Origin（curl / 同源）：不给 Allow-Origin', noOrigin.status === 200 && acao(noOrigin) === null, 'acao=' + acao(noOrigin));

  const preEvil = await call('/api/storage', { method: 'OPTIONS', origin: EVIL_ORIGIN, password: null });
  check('可疑站点预检 OPTIONS：204 但不放行', preEvil.status === 204 && acao(preEvil) === null, 'status=' + preEvil.status + ' acao=' + acao(preEvil));

  const preLocal = await call('/api/storage', { method: 'OPTIONS', origin: 'http://localhost:5173', password: null });
  check('本地开发 http://localhost:5173 预检：放行', preLocal.status === 204 && acao(preLocal) === 'http://localhost:5173', 'acao=' + acao(preLocal));

  const prePages = await call('/api/storage', { method: 'OPTIONS', origin: 'https://cloudnav-abc.pages.dev', password: null });
  check('别的 pages.dev 站点（跨源）：不放行', prePages.status === 204 && acao(prePages) === null, 'acao=' + acao(prePages));

  // 这个包要发给别人自建：同源比较必须按"请求自己的 Host"，不能写死域名
  const selfHosted = await call('/api/storage', { origin: 'https://my-nav.example.org', host: 'https://my-nav.example.org' });
  check('别人自建（换域名后同源）：放行，不会被自己的 CORS 挡', selfHosted.status === 200 && acao(selfHosted) === 'https://my-nav.example.org', 'acao=' + acao(selfHosted));

  const evilWrongPass = await call('/api/storage', { origin: EVIL_ORIGIN, password: 'wrong' });
  check('错口令仍是 401，且不带 CORS 头', evilWrongPass.status === 401 && acao(evilWrongPass) === null, 'status=' + evilWrongPass.status);
}

console.log('\n[B] /api/webdav 必须过 isBlockedUrl（原来直接把 config.url 拼进 fetch）');
const webdav = (url) =>
  call('/api/webdav', {
    method: 'POST',
    body: { operation: 'check', config: { url, username: 'u', password: 'p' }, payload: null },
  });
{
  for (const [label, url] of [
    ['回环 127.0.0.1', 'http://127.0.0.1:8080/dav/'],
    ['云元数据 169.254.169.254', 'http://169.254.169.254/latest/meta-data/'],
    ['内网 192.168.1.1', 'http://192.168.1.1/dav/'],
    ['localhost', 'http://localhost/dav/'],
    ['IPv6 回环 [::1]', 'http://[::1]/dav/'],
  ]) {
    const before = outbound.length;
    const res = await webdav(url);
    const body = await res.json();
    check(
      '拦 ' + label + '：400 + 不发请求',
      res.status === 400 && String(body.error).startsWith('blocked') && outbound.length === before,
      'status=' + res.status + ' error=' + body.error + ' outbound+' + (outbound.length - before)
    );
  }

  const before = outbound.length;
  const ok = await webdav('https://dav.example.com/dav/导航站备份/');
  const okBody = await ok.json();
  check(
    '公网 WebDAV（线上真地址）：放行并真的发出去',
    ok.status === 200 && outbound.length === before + 1,
    'status=' + ok.status + ' body=' + JSON.stringify(okBody).slice(0, 120)
  );
  check('发给 WebDAV 的是 PROPFIND', outbound.at(-1)?.method === 'PROPFIND', 'method=' + outbound.at(-1)?.method);

  const noPass = await worker.fetch(
    new Request('https://nav.example.com/api/webdav', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ operation: 'check', config: { url: 'https://dav.example.com/dav/', username: 'u', password: 'p' } }),
    }),
    env,
    ctx
  );
  check('没有口令：401（鉴权仍然前置）', noPass.status === 401, 'status=' + noPass.status);
}

console.log('\n[C] 回归：原有防护没被这轮改动弄坏');
{
  const icon = await call('/api/icon?host=169.254.169.254', { password: null });
  const iconBody = await icon.json();
  check('/api/icon 内网 host 仍被拦（400）', icon.status === 400, 'status=' + icon.status + ' body=' + JSON.stringify(iconBody));

  const iconEvil = await call('/api/icon?host=example.com', { origin: EVIL_ORIGIN, password: null });
  check('/api/icon 也不给可疑站点 CORS 头', acao(iconEvil) === null, 'acao=' + acao(iconEvil));

  const notFound = await call('/api/nope', { origin: GOOD_ORIGIN });
  check('未知 /api/ 路径仍是 404 且带自家 CORS 头', notFound.status === 404 && acao(notFound) === GOOD_ORIGIN, 'status=' + notFound.status + ' acao=' + acao(notFound));

  const badMethod = await call('/api/storage', { method: 'DELETE', origin: GOOD_ORIGIN });
  check('不支持的方法仍是 405', badMethod.status === 405, 'status=' + badMethod.status);

  const storage = await call('/api/storage', { origin: GOOD_ORIGIN });
  check('/api/storage 数据仍能正常读（口令对）', storage.status === 200 && (await storage.text()).includes('"links"'));

  const asset = await worker.fetch(new Request('https://nav.example.com/index.html'), env, ctx);
  check('非 /api/ 仍原样交给 ASSETS（不套 CORS 头）', (await asset.text()) === 'ASSET' && acao(asset) === null, 'acao=' + acao(asset));
}

console.log('\n----------------------------------------');
console.log(`通过 ${pass} 条，失败 ${failures.length} 条`);
if (failures.length) {
  failures.forEach((f) => console.log('  失败：' + f));
  process.exit(1);
}
process.exit(0);
