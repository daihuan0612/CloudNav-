/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  // 扫描范围：把可能带 class 的源码都包含进来（原来靠 CDN 在浏览器里运行时扫描 DOM，
  // 改成构建时扫描后，漏掉哪个文件，那个文件的样式就会失效）。
  content: [
    './index.html',
    './index.tsx',
    './App.tsx',
    './types.ts',
    './components/**/*.{ts,tsx}',
    './services/**/*.{ts,tsx}',
    './utils/**/*.{ts,tsx}',
  ],
  theme: {
    extend: {
      // ─────────────────────────────────────────────────────────────
      // 视觉改版（2026-12-07 落地）：A 骨架 + B 皮肤（暖白 / 墨绿 / 衬线标题）
      //
      // 做法：把配色重映射到 CSS 变量。变量值在 index.css 里定义。
      //
      // 两族角色不同，策略也不同：
      //   · blue / indigo / purple / violet —— 永远是"强调色"，明暗两套含义一致，
      //     所以整族映射到墨绿，并用 CSS 变量随模式翻转（浅色=墨绿，暗色=提亮的绿）。
      //   · slate —— 同一个色号在明暗两套里含义一致（面 / 边框 / 次级字），
      //     所以给一套静态的暖中性梯子，不需要翻转。
      //
      // 值写成 rgb(var(--x) / <alpha-value>) 形式，Tailwind 的 /50 这类透明度修饰符才能用。
      // ─────────────────────────────────────────────────────────────
      colors: {
        // 墨绿强调族（替原来的 blue）。随模式翻转，变量在 index.css。
        blue: {
          50: 'rgb(var(--accent-50) / <alpha-value>)',
          100: 'rgb(var(--accent-100) / <alpha-value>)',
          200: 'rgb(var(--accent-200) / <alpha-value>)',
          300: 'rgb(var(--accent-300) / <alpha-value>)',
          400: 'rgb(var(--accent-400) / <alpha-value>)',
          500: 'rgb(var(--accent-500) / <alpha-value>)',
          600: 'rgb(var(--accent-600) / <alpha-value>)',
          700: 'rgb(var(--accent-700) / <alpha-value>)',
          800: 'rgb(var(--accent-800) / <alpha-value>)',
          900: 'rgb(var(--accent-900) / <alpha-value>)',
        },
        // 靛 / 紫 / 紫罗兰：原本只用于渐变和几处文字，
        // 现在全部并进墨绿族，避免站里出现第二种彩色。
        indigo: {
          50: 'rgb(var(--accent-50) / <alpha-value>)',
          100: 'rgb(var(--accent-100) / <alpha-value>)',
          200: 'rgb(var(--accent-200) / <alpha-value>)',
          300: 'rgb(var(--accent-300) / <alpha-value>)',
          400: 'rgb(var(--accent-400) / <alpha-value>)',
          500: 'rgb(var(--accent-500) / <alpha-value>)',
          600: 'rgb(var(--accent-600) / <alpha-value>)',
          700: 'rgb(var(--accent-700) / <alpha-value>)',
          800: 'rgb(var(--accent-800) / <alpha-value>)',
          900: 'rgb(var(--accent-900) / <alpha-value>)',
        },
        purple: {
          50: 'rgb(var(--accent-50) / <alpha-value>)',
          100: 'rgb(var(--accent-100) / <alpha-value>)',
          200: 'rgb(var(--accent-200) / <alpha-value>)',
          300: 'rgb(var(--accent-300) / <alpha-value>)',
          400: 'rgb(var(--accent-400) / <alpha-value>)',
          500: 'rgb(var(--accent-500) / <alpha-value>)',
          600: 'rgb(var(--accent-600) / <alpha-value>)',
          700: 'rgb(var(--accent-700) / <alpha-value>)',
          800: 'rgb(var(--accent-800) / <alpha-value>)',
          900: 'rgb(var(--accent-900) / <alpha-value>)',
        },
        violet: {
          500: 'rgb(var(--accent-500) / <alpha-value>)',
        },
        // 暖中性族（替原来的 slate）。静态梯子，明暗通用。
        slate: {
          50: 'rgb(var(--surface-50) / <alpha-value>)',
          100: 'rgb(var(--surface-100) / <alpha-value>)',
          200: 'rgb(var(--surface-200) / <alpha-value>)',
          300: 'rgb(var(--surface-300) / <alpha-value>)',
          400: 'rgb(var(--surface-400) / <alpha-value>)',
          500: 'rgb(var(--surface-500) / <alpha-value>)',
          600: 'rgb(var(--surface-600) / <alpha-value>)',
          700: 'rgb(var(--surface-700) / <alpha-value>)',
          800: 'rgb(var(--surface-800) / <alpha-value>)',
          900: 'rgb(var(--surface-900) / <alpha-value>)',
          950: 'rgb(var(--surface-950) / <alpha-value>)',
        },
        gray: {
          50: 'rgb(var(--surface-50) / <alpha-value>)',
        },
        primary: 'rgb(var(--accent-600) / <alpha-value>)',
        secondary: 'rgb(var(--surface-500) / <alpha-value>)',
        dark: 'rgb(var(--surface-900) / <alpha-value>)',
        /* 注意：这里原来有个 card 颜色别名（= --surface-800）。它和 boxShadow.card 撞名：
           两者都会生成 .shadow-card，颜色那条排在后面赢下来，卡片阴影因此变成不透明的深灰
           （2026-12-07 运行时实测 rgb(25,28,33) 0px 1px 2px 0px，本该是极浅的暖灰）。
           全站没有任何 bg-card / text-card 用法，所以直接删掉，让 .shadow-card 只表示阴影尺寸。 */
      },
      // 衬线标题：品牌名、大标题问候语、分类标题
      fontFamily: {
        serif: ['Georgia', '"Songti SC"', '"SimSun"', '"Noto Serif SC"', 'serif'],
      },
      // 圆角：卡片 10px / 图标 9px / 侧栏项 8px（只有搜索框和按钮是胶囊）
      borderRadius: {
        card: '10px',
        ico: '9px',
        item: '8px',
      },
      boxShadow: {
        // 原 glow 是蓝紫色发光边 —— 改成墨绿的极轻描边
        glow: '0 0 0 1px rgba(44, 74, 56, .12), 0 6px 18px -8px rgba(44, 74, 56, .18)',
        card: '0 1px 2px 0 rgba(80, 70, 50, .05)',
      },
    },
  },
  plugins: [],
};
