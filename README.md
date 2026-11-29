# anming.parallaxis.cn

桉铭 / Anming_cat 的个人主页。原生 HTML + CSS + 一点点 JS，无框架、无构建步骤。

## 结构

```text
index.html            页面结构与文案
assets/css/style.css  设计 token、网格、组件、动效
assets/js/main.js     主题、视差、粒子、进场、光标、复制
assets/js/piano.js    右边的钢琴书签 + 抽屉键盘（含采样缓存）
assets/piano/         C3 - C7 五个 ogg 采样（约 0.9MB，首次打开时下载并缓存）
assets/font/          Urbanist（27.8KB）+ Lekton（9.2/9.4KB）+ Material Symbols 子集（5.8KB）
assets/img/           图标、分享图
favicon.ico           /favicon.ico 兜底（部分浏览器 / 爬虫直接要这个）
CNAME                 GitHub Pages 自定义域名
LICENSE               MIT
```

## 改内容

- **文案**：全部在 `index.html` 里，中文直接改。
- **作品**：现在是 6 个 GitHub 仓库卡片，整块可点。一张卡长这样：

```html
<li class="work" data-reveal>
  <a class="work__link" href="https://github.com/Anming1379/ALambda-Midi"
     target="_blank" rel="noopener">
    <div class="work__cover">
      <span class="work__dots" aria-hidden="true"></span>
      <span class="work__mark">01</span>          <!-- 左上编号 -->
      <span class="work__glyph" aria-hidden="true">M</span>  <!-- 右下描边大字 -->
      <span class="work__kind">C# · MIDI PLAYER</span>       <!-- 左下小字 -->
    </div>
    <div class="work__info">
      <span class="work__row"><span class="work__year">2026</span>
        <i class="icon icon--out work__arrow" aria-hidden="true"></i></span>
      <span class="work__title">ALambda Midi</span>
      <span class="work__desc">一句话介绍。</span>
    </div>
  </a>
</li>
```

  封面是纯 CSS 生成的：点阵纹理 + 右下角一个描边大写字母，想换成真实截图，
  在 `.work__cover` 里放 `<img>` 即可，字号和位置都不影响。
  卡片的颜色跟着 03 区块的 `--accent`（墨绿）走。
- **介绍章节**：搜 `chapter__ph`，把里面的占位三件套（`chapter__ph-label` /
  `chapter__dots` / `chapter__num`）换成一张图：

```html
<div class="chapter__ph">
  <img src="assets/img/story-01.jpg" alt="章节配图" width="1200" height="900" loading="lazy" />
</div>
```

  每章的颜色由 `article` 上的 `style="--accent:var(--c2)"` 控制，
  `--c1`～`--c4` 随便换。要加章节，复制一整段 `<article class="chapter">`
  即可，`nth-child(even)` 会自动把它镜像到另一边。
- **02 第二章的网易云播放器**：`index.html` 搜 `chapter__music`。播放器自带
  流式布局，iframe 直接 `width: 100%` 铺满这一栏，不缩放不裁切，高 360；
  高度要在 CSS 的 `height` 和 `src` 里的 `height=` 两处一起改（否则会被玩家
  自己的列表裁掉）。暗色下会压到 0.88 亮度。换歌单改 `src` 里的 `id`。
- **钢琴**：屏幕右边那个竖着的小书签，点了把键盘拉出来（`index.html` 搜
  `piano-tab`）。动画不是整块面板横着推过去，而是书签从屏幕右沿一路拉到键盘
  左边，键盘就在它右边那条 `clip-path` 边上一点点"揭开"——页面内容不动，
  只有露出来的那条缝在往左移，书签正好咬住这条缝（两个 transition 同一个
  `--piano-dur` / `--piano-ease`，所以任何一帧都对得上）。整套逻辑在
  `assets/js/piano.js`：

```text
音色        assets/piano/C3.ogg ... C7.ogg 五个采样
移调        其余音按最近的 C 用 playbackRate 变调，不额外占体积
显示        一次两个八度（14 白键 + 10 黑键），窗口默认 C4–B5，可 0–7
尺寸        桌面面板宽 720（白键约 49 × 190），窄屏 --piano-w 走 100vw - 43px
键位        绝对映射：Z 永远是 C4，跟当前窗口无关，看不见的键照样发声
            下排 Z S X D C V G B H N J M , L . ; /  →  C4 - E5
            上排 Q 2 W 3 E R 5 T 6 Y 7 U I 9 O 0 P  →  C5 - E6，再接 [ = ] \ 到 A6
开合        书签滑到键盘左沿，键盘沿 clip-path 左边线揭开；收起时反过来
按键        按下 0 秒点亮（.pkey::before 叠一层紫），松开 0.22s 渐隐
踏板        按住空格或 Shift 延音，也可以点 SUSTAIN 锁定
换八度      - / +、Ctrl + ← →、Ctrl + ↑ ↓、Shift + ← →；只移动窗口不改键位，
            整排琴键会从"来的方向"滑进来（260ms，WAAPI）
缓存        首次打开下载并写进 Cache Storage（anming-piano-v1），之后走缓存；
            缓存解不开就删掉那一份静默重下，不会卡住
关闭        Esc、×，或再点一次书签
```

  换音色：往 `assets/piano/` 里放新的 `C?.ogg` 即可，或者改 `piano.js` 顶部的
  `SAMPLE_NOTES` / `SAMPLE_FILES` 两张表（键是 MIDI 号，值是文件名）。
  `CACHE_NAME` 一改就等于整批重新下载。
  音量、混响在 `ensureCtx()` 里（`master.gain` 和 `wet.gain`）；
  松键的余音在 `releaseVoice()` 里（`setTargetAtTime` 的时间常数 0.24）。
- **可点击的高亮文字**：给 `<a>` 加 `class="hl-link"`，默认取区块色做
  文字 + 下半截一道荧光笔，悬停整块点亮并出现右上箭头：

```html
在 <a class="hl-link" href="https://github.com/Anming1379" target="_blank"
  rel="noopener">Github</a>，桉还用 AI 开发了很多程序。
```

  它用 `--accent` 取色，也能局部覆盖：`style="--hl: var(--c3)"`。
- **头像**：`index.html` 里搜 `qlogo`，链接里的 `s=160` / `s=640` 就是尺寸，
  改成 `s=100` 或 `s=40` 更省流量。
- **颜色**：只改 `style.css` 第 1 节的 token。亮色在 `:root`，暗色在
  `[data-theme="dark"]`。四个区块各用一个色，不混用：

```text
01 关于  --c1  #6b4bff  紫
02 介绍  --c2  #d81b60  玫红
03 作品  --c4  #1f6f5c  墨绿
04 联系  --c3  #e58a00  橙黄
```

  小号彩色文字会自动往墨色压一点保证可读；背景粒子和最上面的进度条
  也会跟着当前区块换色。
- **字体**：英文用 Urbanist（变量字体，latin 27.8KB），等宽部分（编号、日期、
  SCROLL、页脚）用 Lekton（400/700），中文回落到系统字体（PingFang SC /
  Microsoft YaHei），图标用 Material Symbols 子集。全部自托管。
  Urbanist 与 Lekton 均为 SIL OFL，见 `assets/font/OFL-Urbanist.txt` 与
  `assets/font/OFL-Lekton.txt`。

## 主题

默认跟随系统。页面上没有切换按钮，快捷键：

```text
Shift + A      切换（不会被浏览器抢，钢琴打开时也能用）
T              切换（钢琴打开时让给琴键）
Ctrl + Alt + T 切换（带圆形擦除的中心在左上角）
```

选择会被 `localStorage` 记住；没有手动选过时，切换系统主题会跟着变。
切换时用 View Transitions 做圆形擦除，不支持的浏览器直接瞬切。

## 部署

纯静态，把整个目录丢上去即可。

**GitHub Pages**

1. 推到仓库（根目录就是这个文件夹）。
2. Settings → Pages → Source 选 `Deploy from a branch`，分支 `main` / 根目录。
3. `CNAME` 已经写好 `anming.parallaxis.cn`；在域名商处加 CNAME 记录指向
   `Anming1379.github.io`，再勾选 Enforce HTTPS。

**Cloudflare Pages**

1. 连接同一个仓库，Build command 留空，Build output directory 填 `/`。
2. 自定义域名填 `anming.parallaxis.cn`，DNS 交给 Cloudflare 自动加记录。

Cloudflare 会忽略 `CNAME` 文件，这是正常的。

## 说明

- 图标：Material Symbols 子集（12 个字形，5.8KB）负责界面图标；
  QQ / 微信 / GitHub / B站 用**内联品牌 SVG**（不依赖字体，肯定能加载）。
  联系行颜色取各软件品牌色，在 `:root` 的 `--brand-*` 里改：

```text
--brand-mail    #7c3aed  邮箱紫
--brand-qq      #12b7f5  QQ 蓝
--brand-gh      #181717  GitHub 黑（暗色自动转白）
--brand-wechat  #07c160  微信绿
--brand-bili    #fb7299  B站粉
```

- 所有图标、字体、脚本都在本地，没有任何外部请求。
  （实测 `fonts.loli.net` 的 `icon_names` 子集是坏的，字体里没有图标字形；
  官方中国节点 `fonts.gstatic.cn` 正常，子集就是从这里取的。）
- 页面里所有装饰小方块（导航标志、区块标签、头像角标、章节编号、标签、
  图片占位角标、页脚、光标）都是**四角星**，图形是 CSS `--star` 里的内联 SVG，
  用 `mask` 裁出来的，颜色直接沿用原来的 `background`，所以换色不用改图形。
- 背景粒子用 Canvas 手绘，三层小方块：对齐 46px 网格的 2–3px 细点（纸面纹理）、
  约 50 颗 2–4px 的中层、约 20 颗 3–6px 的近层。每颗都有各自的明暗呼吸
  （4–8 秒一轮）和缓慢漂移，滚动速度 5%–14% / 22%–52% / 70%–100% 分层。
  **不响应鼠标**，只跟滚动和区块颜色。数量按屏幕面积自动增减，
  标签页切走时暂停。
- 系统滚动条隐藏（`scrollbar-width: none`），滚动位置靠顶部 2px 进度条指示。
- 点击页面会在最上层画一个几何涟漪：外扩方框 + 四角短线 + 中心十字，
  外加 3–5 颗向四周飞散的小方块（方向、距离 40–140px、大小、延迟都随机），
  整体尺寸每次随机浮动 ±15%，颜色跟随当前区块，约 0.6 秒消失。
- 鼠标浮到头像上，角标和方框会随机换成玫红 / 橙黄 / 墨绿中的一个，移开复原。
- 动效全部尊重 `prefers-reduced-motion`（开启后粒子、视差、点击涟漪、自定义光标全部停用）。
- 触屏设备自动关闭自定义光标和鼠标视差，只保留滚动视差。
- 自定义光标的星星在指针离开窗口、窗口失焦、标签页切走时会淡出（`.is-away`），
  别让它僵在屏幕边上；指针移进网易云那个 iframe 也一样收起来——父页面收不到
  iframe 里的 pointermove，不收就会卡在 iframe 边上（靠 `relatedTarget` 为空的
  `pointerout` 判断）。
- 代码 MIT 协议；图标字体为 Apache License 2.0（见 `assets/font/LICENSE.txt`），Urbanist 与 Lekton 为 SIL OFL（见 `assets/font/OFL-Urbanist.txt`、`assets/font/OFL-Lekton.txt`）。
