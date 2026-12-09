
import React, { useState, useEffect, useMemo } from 'react';
import { X, Sparkles, Loader2, Pin, AlertTriangle, Wand2, Image as ImageIcon } from 'lucide-react';
import { LinkItem, Category, AIConfig } from '../types';
import { getFaviconUrl, getIconProxyUrl, iconCandidates } from '../utils/favicon';
import { generateLinkDescription, suggestCategory } from '../services/geminiService';

interface LinkModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (link: Omit<LinkItem, 'id' | 'createdAt'>) => void;
  categories: Category[];
  existingLinks?: LinkItem[];
  initialData?: LinkItem;
  /** 预填值（浏览器插件「一键保存」/ ?add_url= 用）：只填内容，**仍然是新增模式**。
   *  以前把它塞进 initialData 里传，于是弹窗标题写着"编辑链接"、还跳过了查重。 */
  prefillData?: Partial<LinkItem>;
  aiConfig: AIConfig;
}

const LinkModal: React.FC<LinkModalProps> = ({ isOpen, onClose, onSave, categories, existingLinks, initialData, prefillData, aiConfig }) => {
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [iconUrl, setIconUrl] = useState('');
  const [description, setDescription] = useState('');
  const [categoryId, setCategoryId] = useState(categories[0]?.id || 'common');
  const [pinned, setPinned] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  
  // New State for Icon Auto-fetch
  const [autoFetchIcon, setAutoFetchIcon] = useState(true);
  
  const [duplicateWarning, setDuplicateWarning] = useState('');
  // 预览加载失败 → 明确告诉用户"这个地址抓不出来"，而不是默默地什么都不显示
  const [previewFailed, setPreviewFailed] = useState(false);

  useEffect(() => {
    if (isOpen) {
      if (initialData) {
        setTitle(initialData.title);
        setUrl(initialData.url);
        setIconUrl(initialData.icon || '');
        setDescription(initialData.description || '');
        setCategoryId(initialData.categoryId);
        setPinned(initialData.pinned || false);
        // Default to true even for edits, allowing user to opt-out manually
        setAutoFetchIcon(true);
      } else {
        // 预填（插件 / ?add_url= 走这条）：只把值填进去，仍然是"新增"模式
        setTitle(prefillData?.title || '');
        setUrl(prefillData?.url || '');
        setIconUrl(prefillData?.icon || '');
        setDescription(prefillData?.description || '');
        setCategoryId(prefillData?.categoryId || categories[0]?.id || 'common');
        setPinned(false);
        setAutoFetchIcon(true);
      }
      setDuplicateWarning('');
    }
  }, [isOpen, initialData, prefillData, categories]);

  /**
   * 预览显示的就是"卡片上真正会显示的那张图"，而且**顺着整条降级链走**：
   * 一张失败就换下一张，全部失败才提示。
   * 以前预览只拿一个地址（先是输入框原值、后来是链首）：那份地址常是"某站的 /favicon.ico"，
   * 很多站那个文件根本不存在（真图标在 /icon.png，得读首页声明才拿得到），于是明明卡片能显示，
   * 弹窗里却报"抓不到"，用户一脸问号（2026-12-07 实例：xst.us.ci）。
   */
  const iconChain = useMemo(() => iconCandidates(url, iconUrl), [url, iconUrl]);
  const [chainIdx, setChainIdx] = useState(0);
  useEffect(() => { setChainIdx(0); setPreviewFailed(false); }, [iconChain]);
  const previewSrc = iconChain[chainIdx] || '';

  // Logic to fetch icon
  const fetchIconFromUrl = (targetUrl: string) => {
      if (!targetUrl) return;
      try {
        // 粘贴来的地址常带尾随空格/换行：不先 trim 会拼出带空格的 URL，取图标必失败
        const cleaned = targetUrl.trim();
        let normalizedUrl = cleaned;
        if (!cleaned.startsWith('http')) {
            normalizedUrl = 'https://' + cleaned;
        }
        
        // 走自家的图标代理（服务端抓 + 解析 <link rel=icon> + 7 天边缘缓存），拿到的是真·高清图标。
        // 以前这里直接拼 /favicon.ico：很多站那个地址是 404 / 返回 HTML / 只有 16px，
        // 存下来就成了"模糊图标"，看着像没刷新。代理抓不到时仍保留 /favicon.ico 作兜底。
        const normalized = new URL(normalizedUrl, 'https://placeholder.invalid');
        const proxied = getIconProxyUrl(normalized.toString());
        const newIcon = proxied || getFaviconUrl(normalizedUrl);
        
        setIconUrl(newIcon);
      } catch (e) {
          // invalid url
      }
  };

  const handleUrlBlur = () => {
      if (!url) return;
      
      const cleanedUrl = url.trim();
      // 全是空白：清空并返回，别拼成一个没 host 的 "https://"
      if (!cleanedUrl) {
          setUrl('');
          return;
      }
      let normalizedUrl = cleanedUrl;
      if (!cleanedUrl.startsWith('http')) {
          normalizedUrl = 'https://' + cleanedUrl;
          setUrl(normalizedUrl);
      } else if (cleanedUrl !== url) {
          // 只多了首尾空白：就地清掉，别把它存进书签
          setUrl(cleanedUrl);
      }

      // 1. Check Duplicate
      if (existingLinks && !initialData) {
          const exists = existingLinks.some(l => {
              const u1 = l.url.replace(/\/$/, '').toLowerCase();
              const u2 = normalizedUrl.replace(/\/$/, '').toLowerCase();
              return u1 === u2;
          });
          if (exists) {
              setDuplicateWarning('注意：该链接已存在！');
          } else {
              setDuplicateWarning('');
          }
      }

      // 2. Auto fetch icon if enabled
      if (autoFetchIcon) {
          fetchIconFromUrl(normalizedUrl);
      }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    // 图标地址补协议：手填 `www.xx.com/a.png` 这种没有 scheme 的，
    // 存进去会被当成相对路径解析到本站 → 404 → 看着就是"填了没用"。
    let finalIcon = (iconUrl || '').trim();
    if (finalIcon && !/^(https?:|data:|\/)/i.test(finalIcon)) {
      finalIcon = 'https://' + finalIcon;
    }
    onSave({ title, url, description, categoryId, pinned, icon: finalIcon });
    onClose();
  };

  const handleAIAssist = async () => {
    if (!url || !title) return;
    if (!aiConfig.apiKey) {
        alert("请先点击侧边栏左下角设置图标配置 AI API Key");
        return;
    }

    setIsGenerating(true);
    try {
        const descPromise = generateLinkDescription(title, url, aiConfig);
        const catPromise = suggestCategory(title, url, categories, aiConfig);
        const [desc, cat] = await Promise.all([descPromise, catPromise]);
        
        if (desc) setDescription(desc);
        // AI 返回的可能是带引号/空白的 id，也可能是分类名、甚至它自己编的 id。
        // 以前不做校验直接 setCategoryId → 存进一个不存在的分类，书签在界面上就"消失"了。
        const cleanCat = (cat || '').replace(/^[\s'"`]+|[\s'"`]+$/g, '');
        if (cleanCat && categories.some(c => c.id === cleanCat)) {
            setCategoryId(cleanCat);
        }
    } catch (e) {
        console.error("AI Assist failed", e);
    } finally {
        setIsGenerating(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
      <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-md overflow-hidden border border-slate-200 dark:border-slate-700 max-h-[90vh] overflow-y-auto">
        <div className="flex justify-between items-center p-4 border-b border-slate-200 dark:border-slate-700">
          <h3 className="text-lg font-semibold dark:text-white">
            {initialData ? '编辑链接' : '添加新链接'}
          </h3>
          <button onClick={onClose} className="p-1 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-full transition-colors">
            <X className="w-5 h-5 dark:text-slate-400" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-4 space-y-4">
          
          {/* URL Input */}
          <div>
            <label className="block text-sm font-medium mb-1 dark:text-slate-300">URL 链接</label>
            <div className="relative">
                <input
                    type="url"
                    required
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    onBlur={handleUrlBlur}
                    className={`w-full p-2 rounded-lg border ${duplicateWarning ? 'border-amber-500 focus:ring-amber-500' : 'border-slate-300 dark:border-slate-600 focus:ring-blue-500'} dark:bg-slate-700 dark:text-white focus:ring-2 outline-none transition-all`}
                    placeholder="https://..."
                />
                {duplicateWarning && (
                    <div className="absolute right-2 top-2 text-amber-500 animate-pulse" title={duplicateWarning}>
                        <AlertTriangle size={20} />
                    </div>
                )}
            </div>
            {duplicateWarning && <p className="text-xs text-amber-500 mt-1">{duplicateWarning}</p>}
          </div>

          {/* Title Input */}
          <div>
            <label className="block text-sm font-medium mb-1 dark:text-slate-300">标题</label>
            <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full p-2 rounded-lg border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none transition-all"
                placeholder="网站名称"
            />
          </div>

          {/* Icon Section - Redesigned */}
          <div>
             <label className="block text-sm font-medium mb-1 dark:text-slate-300">图标 URL</label>
             <div className="flex gap-2">
                 {/* Preview */}
                 <div className="shrink-0 w-10 h-10 rounded-lg border border-slate-200 dark:border-slate-600 bg-slate-50 dark:bg-slate-700 flex items-center justify-center overflow-hidden">
                    {previewSrc ? (
                         <img 
                            src={previewSrc} 
                            className="w-full h-full object-contain"
                            onError={() => {
                                // 这张不行就换链上的下一张；走完整条链才认定"抓不到"
                                if (chainIdx + 1 < iconChain.length) setChainIdx(chainIdx + 1);
                                else setPreviewFailed(true);
                            }}
                            onLoad={() => setPreviewFailed(false)}
                         />
                    ) : (
                        <ImageIcon size={18} className="text-slate-400"/>
                    )}
                 </div>
                 
                 {/* Input */}
                 <input 
                    type="text"
                    value={iconUrl}
                    onChange={(e) => setIconUrl(e.target.value)}
                    className="flex-1 p-2 text-sm rounded-lg border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                    placeholder="https://example.com/icon.png"
                 />

                 {/* Button */}
                 <button
                    type="button"
                    onClick={() => fetchIconFromUrl(url)}
                    className="btn-primary px-3 py-2 rounded-item text-sm font-medium flex items-center gap-1 whitespace-nowrap transition-colors"
                 >
                    <Wand2 size={14} /> 获取图标
                 </button>
             </div>
             
             {/* Checkbox */}
             {/* 说明：字段里是本站代理地址时容易误会成"原站地址被截断了"，明确说清它是什么、指向哪 */}
             {(() => {
                const hostMatch = /^\/api\/icon\?host=([^&]+)/.exec(iconUrl || '');
                const urlMatch = /^\/api\/icon\?url=([^&]+)/.exec(iconUrl || '');
                const target = hostMatch ? decodeURIComponent(hostMatch[1]) : '';
                const rawTarget = urlMatch ? decodeURIComponent(urlMatch[1]) : '';
                if (!target && !rawTarget) return null;
                return (
                   <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                     这是本项目的图标代理地址（不是原站地址、也没有被截断）：服务端去
                     <code className="mx-1 px-1 rounded bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300">{target || rawTarget}</code>
                     取图标并缓存 7 天，国内网络下比直接填原站地址更稳。想换成别的图，直接把这个字段改成任意图片直链即可。
                   </p>
                );
             })()}
             {iconUrl && previewFailed && (
                <p className="mt-1 text-xs text-amber-600 dark:text-amber-400">
                    这个图标地址取不到图，站点自己的图标也没找到。手填地址请确认它是个能直接打开的图片链接
                    （很多站的 /favicon.ico 其实是 404，真图标在 /icon.png 之类的位置）；想用站点自己的图标，点右边「获取图标」。
                </p>
             )}
             <div className="mt-2 flex items-center gap-2">
                <input 
                    type="checkbox" 
                    id="autoFetch"
                    checked={autoFetchIcon}
                    onChange={(e) => setAutoFetchIcon(e.target.checked)}
                    className="rounded text-blue-600 focus:ring-blue-500 w-4 h-4"
                />
                <label htmlFor="autoFetch" className="text-sm text-slate-600 dark:text-slate-400 cursor-pointer select-none">
                    自动获取 URL 链接的图标
                </label>
             </div>
          </div>

          {/* Description & Category */}
          <div className="grid grid-cols-1 gap-4">
              <div>
                <div className="flex justify-between items-center mb-1">
                    <label className="block text-sm font-medium dark:text-slate-300">描述 (选填)</label>
                    {(title && url) && (
                        <button
                            type="button"
                            onClick={handleAIAssist}
                            disabled={isGenerating}
                            className="text-xs flex items-center gap-1 text-purple-600 dark:text-purple-400 hover:text-purple-700 dark:hover:text-purple-300 transition-colors"
                        >
                            {isGenerating ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />}
                            AI 自动填写
                        </button>
                    )}
                </div>
                <textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full p-2 rounded-lg border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none transition-all h-20 resize-none"
                  placeholder="简短描述..."
                />
              </div>

              <div className="flex gap-4">
                <div className="flex-1">
                    <label className="block text-sm font-medium mb-1 dark:text-slate-300">分类</label>
                    <select
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    className="w-full p-2 rounded-lg border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none transition-all"
                    >
                    {categories.map(cat => (
                        <option key={cat.id} value={cat.id}>{cat.name}</option>
                    ))}
                    </select>
                </div>
                <div className="flex items-end pb-1">
                    <button
                        type="button"
                        onClick={() => setPinned(!pinned)}
                        className={`flex items-center gap-2 px-4 py-2.5 rounded-lg border transition-all h-[42px] ${
                            pinned 
                            ? 'bg-blue-100 border-blue-200 text-blue-600 dark:bg-blue-900/40 dark:border-blue-800 dark:text-blue-300' 
                            : 'bg-slate-50 border-slate-200 text-slate-500 dark:bg-slate-700 dark:border-slate-600 dark:text-slate-400'
                        }`}
                    >
                        <Pin size={16} className={pinned ? "fill-current" : ""} />
                        <span className="text-sm font-medium">置顶</span>
                    </button>
                </div>
              </div>
          </div>

          <div className="pt-2">
            <button
              type="submit"
              className="btn-primary w-full font-medium py-2 px-4 rounded-full transition-colors"
            >
              保存链接
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default LinkModal;
