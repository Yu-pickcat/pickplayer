# PickPlayer

高性能积木作品播放器（MIT）。一套引擎，跑 Kitten N / Kitten 4 / Kitten 3 三个平台的作品，不需要登录、不需要联网 CDN。

- 积木树 → 规范模型 → JS 代码生成（`yield` 表达等待），按脚本懒编译；未实现的积木整脚本回退解释器
- 导出时预编译内联，CSP 沙箱零 `eval`
- 渲染 Canvas2D，画笔走离屏层增量绘制

## 指标

| 项目 | 结果 |
| --- | --- |
| 样本全量体检 | 237 个真实公开作品：能跑 142 / 近似 95 / 未验证 0 / 不支持 0，未实现积木 0，编译失败 0，页面报错 0 |
| 性能基准 | 快排 20 万 16.4×、fib(24) 12.9×、列表 20 万 13.4×、字符串 20 万 12.6×（对比官方同口径） |
| 单文件 | `dist/demo.html` 199.3 KB，`file://` 双击 100 FPS，素材缺失 0 |
| PICKCAT 站内验收 | 36 个真实作品全开：Kitten 4 18/18、Kitten 3 18/18，报错 0 |

## 快速开始

### 1. 单文件离线版

下载 `demo.html`，双击即可，断网也能玩。拖入 `.bcmkn / .bcm / .json` 作品文件就播放。

### 2. 按作品打开（PICKCAT / 编程猫作品）

源站源码接口只放行 `Origin=https://player.codemao.cn`，浏览器直连会 403，所以本地起一个小转发服务：

```bash
node tools/serve.mjs 8787
```

然后访问：

```
http://127.0.0.1:8787/?work=<作品页整条链接或作品 uuid>
```

例：

```
http://127.0.0.1:8787/?work=01a1e472-e59b-7187-86bd-911036810704
```

支持两种作品标识：源站作品 ID（如 `234387891`），或 PICKCAT 作品页链接 / uuid（服务会自动换成源站 ID）。免登录。

### 3. 在 PICKCAT 页内直接替换官方播放器（可选，需要装扩展）

`ext/` 是一个 MV3 扩展：识别 PICKCAT 作品页里的官方播放器 iframe（`player.codemao.cn/new|old/<id>`），换成 PickPlayer 自己的播放页，并把作品源码喂进去。

安装：`chrome://extensions` → 打开开发者模式 → 加载已解压的扩展程序 → 选 `ext/` 目录。

## 开发

```bash
npm install
npm run dev            # http://127.0.0.1:4173
npx vite build         # 产物在 dist/
node tools/serve.mjs   # 起播放服务
```

体检 / 基准 / 打包：

```bash
node tools/compile-scan.mjs          # 编译扫描
node tools/audit-node.mjs            # Node 口径全量体检
node tools/batch-audit.mjs <sample>  # 浏览器实跑并截图
node tools/summarize.mjs             # 汇总四档
node tools/bench.mjs                 # 四项性能基准
node tools/build-single.mjs public/samples/demo.bcmkn demo.html
node tools/pickcat-audit.mjs KITTEN4 18
node tools/pickcat-report.mjs         # → dist/PICKCAT-ACCEPTANCE.md
```

## 说明

- 样本全部是真实公开作品，仓库不含作品源码文件（只保留工具与脚本）。
- 参考了 NekoC（MIT）的部分播放器思路，保留其署名；不抄任何其它同类项目代码。

## 许可

MIT
