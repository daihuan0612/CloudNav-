// 站点图标(favicon)工具 —— 国内网络可用，且尽量拿到"真图标"
//
// 降级链（按顺序，任何一跳失败/不是图片就换下一跳）：
//   ① 数据里存的 icon（data: 内嵌图 / 用户自己填的图 —— 直接可用）
//   ② 自己的 worker 图标代理 /api/icon?host=xxx
//      —— 服务端先试 /favicon.ico，不是图片就抓首页 HTML 解析 <link rel="icon">，
//         拿到真图标（用户自己那批站把图标放在 /icon.png、/pwa.png、/favicon.svg，
//         而 /favicon.ico 是 404 或返回 HTML，只有服务端解析才拿得到），
//         并且结果进 Cloudflare 边缘缓存 7 天 —— 这就是"没变化就用缓存"。
//   ③ 站点直抓 https://<host>/favicon.ico
//   ④ favicon.im 第三方兜底
//   ⑤ 老数据里的第三方地址（faviconextractor / gstatic）放最后兜一下
//   ⑥ 全失败 → 隐藏图片，露出卡片自带的"首字母"占位
//
// 为什么不再把第三方放前面（2026-10-13 实测）：favicon.im 1~3.2 秒、
// faviconextractor 3.4~10.3 秒且有的直接 404、gstatic 在国内连不上（10.7 秒失败）；
// 再叠加浏览器每域名 6 个并发，136 张图要排队好几分钟，表现就是"图标几乎都看不到"。

const normalizeUrl = (url: string): URL | null => {
  try {
    const u = (url || '').trim();
    return new URL(u.startsWith('http') ? u : 'https://' + u);
  } catch {
    return null;
  }
};

const hostOf = (url: string): string => {
  const u = normalizeUrl(url);
  return u ? u.hostname : '';
};

/** 第三方图标服务：慢/被墙，不作为首选（老数据里有 40+ 条这种） */
const THIRD_PARTY_ICON_HOSTS = [
  'faviconextractor.com',
  'favicon.im',
  'gstatic.com',
  'google.com',
  'googleapis.com',
];

export const isThirdPartyIcon = (src: string): boolean => {
  if (!src || src.startsWith('data:')) return false;
  try {
    const h = new URL(src, 'https://placeholder.invalid').hostname.toLowerCase();
    return THIRD_PARTY_ICON_HOSTS.some((d) => h === d || h.endsWith('.' + d));
  } catch {
    return false;
  }
};

/** 自己的图标代理地址（服务端抓 + 解析真图标 + 边缘缓存 7 天） */
export const getIconProxyUrl = (url: string): string => {
  const h = hostOf(url);
  return h ? `/api/icon?host=${encodeURIComponent(h)}` : '';
};

/** 生成图标 URL（站点直出 favicon.ico）—— 新增链接时"猜图标"用 */
export const getFaviconUrl = (url: string): string => {
  const h = hostOf(url);
  return h ? `https://${h}/favicon.ico` : '';
};

/** 是不是"站点自己的 /favicon.ico"（那种地址很多站是 404 / 返回 HTML / 只有 16px，交给代理去抓真图） */
const isPlainFaviconIco = (stored: string, host: string): boolean => {
  if (!stored || stored.startsWith('data:') || !host) return false;
  try {
    const u = new URL(stored, 'https://placeholder.invalid');
    return u.hostname === host && /\/favicon\.ico$/i.test(u.pathname);
  } catch {
    return false;
  }
};

/**
 * 用户自己填的绝对图标地址 → 转成服务端抓取地址。
 *
 * 为什么必须走服务端：用户自建站常把图标放在 `http://`（页面是 https，浏览器会按
 * 混合内容直接拦掉），或者开了防盗链（Referer 不对就 403），或者证书有问题。
 * 浏览器直连一律失败，表现就是「我在编辑里填了图标地址，可是它不显示」。
 * 交给 worker 抓完再同源返回，这些坑都没了。
 */
const customIconProxy = (stored: string): string => {
  if (!stored || stored.startsWith('data:') || stored.startsWith('/')) return '';
  try {
    const u = new URL(stored);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    return `/api/icon?url=${encodeURIComponent(u.toString())}`;
  } catch {
    return '';
  }
};

/**
 * 一张图标的完整降级链（顺序 = 优先级），`getInitialIconSrc` 取第一个，
 * `handleIconError` 顺着往下走。
 *
 *   ① 数据里的 data: 内嵌图（用户上传/生成的，最稳）
 *   ② 用户自己填的地址：先服务端代理抓 → 再直连（绕混合内容 / 防盗链）
 *   ③ 站点自己的 /favicon.ico、第三方小图 ⇒ 跳过，直接走④（它们本来就是糊的根源）
 *   ④ 自家图标代理 /api/icon?host=（解析 <link rel=icon> + 边缘缓存 7 天）
 *   ⑤ 站点直连 /favicon.ico
 *   ⑥ favicon.im 第三方兜底
 */
export const iconCandidates = (linkUrl: string, storedIcon?: string): string[] => {
  const out: string[] = [];
  const push = (u?: string) => { if (u && !out.includes(u)) out.push(u); };
  const stored = (storedIcon || '').trim();
  const host = hostOf(linkUrl);

  if (stored.startsWith('data:')) {
    push(stored);
  } else if (stored && !isThirdPartyIcon(stored) && !isPlainFaviconIco(stored, host)) {
    push(customIconProxy(stored));
    push(stored);
    // 用户填的是「某个站的 /favicon.ico」，但那个地址常常根本不存在
    // （2026-12-07 实例：xst.us.ci 的 /favicon.ico 是 404 HTML，真图标在 /icon.png，
    //  只有读首页的 <link rel=icon> 才拿得到）⇒ 顺手把"按这个站找图标"也排进去，
    //  抓不到就自动落到它，用户不用知道 /favicon.ico 与 /icon.png 的区别。
    try {
      const u = new URL(stored);
      if (/\/favicon\.ico$/i.test(u.pathname) && u.hostname !== host) {
        push(getIconProxyUrl('https://' + u.hostname + '/'));
      }
    } catch {
      // stored 不是合法绝对地址（理论上进不来），忽略
    }
  }

  push(getIconProxyUrl(linkUrl));
  if (host) {
    push(`https://${host}/favicon.ico`);
    push(`https://favicon.im/${host}`);
  }
  return out;
};

/** 统一的"起始图标地址" = 降级链第一项 */
export const getInitialIconSrc = (linkUrl: string, storedIcon?: string): string => {
  return iconCandidates(linkUrl, storedIcon)[0] || '';
};

/** 把 src 和候选地址都转成绝对 URL 再比（src 可能是 /api/icon?... 这种相对路径） */
const sameUrl = (a: string, b: string): boolean => {
  try {
    const base = typeof location !== 'undefined' ? location.origin : 'https://placeholder.invalid';
    return new URL(a, base).href === new URL(b, base).href;
  } catch {
    return a === b;
  }
};

/** 走到最后一跳了：藏掉图片，露出首字母 */
const showFallbackChar = (img: HTMLImageElement, fallbackText?: string) => {
  img.style.display = 'none';
  const parent = img.parentElement;
  // 没图标 ⇒ 底块要回来（首字母得有个底才好看）
  parent?.classList.remove('has-favicon');
  if (!fallbackText) return;
  if (parent && !parent.querySelector('.favicon-fallback-char')) {
    const span = document.createElement('span');
    span.className = 'favicon-fallback-char';
    span.style.cssText = 'font-weight:bold;font-size:inherit;';
    span.textContent = fallbackText.charAt(0).toUpperCase();
    parent.appendChild(span);
  }
};

/**
 * <img onLoad> 处理器：favicon.im 抓不到真图时会返回它自家的**通用占位图**（固定 150×150），
 * 那还不如显示卡片自己的首字母 ⇒ 认出这种占位就当"没图标"处理。
 * （实测 2026-10-13：真图是 192×192 / 512×512 / 1024×1024 这类，占位一律 150×150。）
 */
export const handleIconLoad = (e: { currentTarget: HTMLImageElement }, fallbackText?: string) => {
  const img = e.currentTarget;
  const src = img.getAttribute('src') || '';
  if (src.includes('favicon.im/') && img.naturalWidth === 150 && img.naturalHeight === 150) {
    showFallbackChar(img, fallbackText);
    return;
  }
  // 真图加载成功 ⇒ 给容器打标记，让 CSS 把底块（浅绿方块）去掉。
  // 原因：有些站图标是圆形 / 带透明留白，铺在底色上会露出四个角，很难看。
  img.parentElement?.classList.add('has-favicon');
};

/**
 * <img onError> 处理器：顺着降级链往下走，走完就露出首字母。
 * 入参用结构化类型（不写 React.SyntheticEvent），避免 .ts 文件里引用 React 命名空间报 TS2503。
 *
 * 第 4 个参数 `storedIcon` 必须传（就是 link.icon）：
 * 用户自己填的图标地址在链的最前面，不传的话它一旦失败就会被当成"没有自定义图标"，
 * 直接跳到站点代理 —— 表现就是「我填了图标地址，可它不显示，还是原来那个」。
 */
export const handleIconError = (
  e: { currentTarget: HTMLImageElement },
  url: string,
  fallbackText?: string,
  storedIcon?: string
) => {
  const img = e.currentTarget;
  const src = img.getAttribute('src') || '';
  const chain = iconCandidates(url, storedIcon);
  const at = chain.findIndex((c) => sameUrl(c, src));
  const next = at === -1 ? chain[0] : chain[at + 1];

  if (next) {
    img.src = next;
    return;
  }
  showFallbackChar(img, fallbackText);
};
