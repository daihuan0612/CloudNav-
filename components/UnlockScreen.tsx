import React, { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { DEFAULT_SITE_TITLE } from '../types';

interface UnlockScreenProps {
  onUnlocked: (password: string) => void;
  /** 站点名：来自设置里的「导航栏标题」。解锁前读不到云端数据，只能用本地缓存（App 传进来）。 */
  siteTitle?: string;
}

/**
 * 解锁界面：站点名 + 密码框 + 解锁按钮。
 * 站点名跟着「设置 → 网站设置 → 导航栏标题」走；从来没设置过时用 DEFAULT_SITE_TITLE。
 * 密码通过 /api/verify 校验（与后端 PASSWORD 比对）。
 */
export default function UnlockScreen({ onUnlocked, siteTitle }: UnlockScreenProps) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const title = (siteTitle || '').trim() || DEFAULT_SITE_TITLE;

  const submit = async () => {
    if (!password || loading) return;
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      if (res.ok) {
        onUnlocked(password);
      } else if (res.status === 429) {
        setError('尝试次数过多，请 1 分钟后再试');
      } else {
        setError('密码错误');
      }
    } catch (e) {
      setError('验证服务不可用');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-slate-50 dark:bg-slate-900">
      <div className="w-full max-w-[320px]">
        <div className="mb-7 text-center">
          <h1 className="font-serif text-[22px] leading-snug break-words text-slate-900 dark:text-slate-100">
            {title}
          </h1>
          <div className="mx-auto mt-3 h-[3px] w-10 rounded-full bg-blue-600 dark:bg-blue-400" />
        </div>
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && submit()}
          placeholder="密码"
          autoFocus
          className="w-full px-4 py-3 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-card text-sm text-slate-700 dark:text-slate-200 placeholder-slate-400 outline-none transition-colors duration-200 focus:border-blue-500 dark:focus:border-blue-400 focus:ring-2 focus:ring-blue-500/25"
        />
        <button
          onClick={submit}
          disabled={loading || !password}
          className="btn-primary mt-3 w-full flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed px-4 py-3 rounded-full text-sm font-medium transition-colors duration-200"
        >
          {loading ? <Loader2 size={16} className="animate-spin" /> : '解锁'}
        </button>
        {error && (
          <p className="mt-3 text-xs text-red-500 text-center">{error}</p>
        )}
      </div>
    </div>
  );
}
