# PROGRESS.md — 工程日志（上下文压缩锚点）

> 用途：对话上下文被压缩后，读本文件 + GOAL.md 即可无损恢复工作状态。
> 规则：每完成一个关键步骤/发现/决策，立即追加到对应小节。

## 当前状态
- 阶段：P0/P1/P2(K4)/P4(K3)/P6 已完成；P3（WebGL2 + 画笔 + 声音）未开始
- **样本验收（2026-11-22 终检）：三平台共 237 个真实公开作品，逐个体检，0 个未实现积木**
  - KN 15 个（14 个全脚本编译 + 1 个空脚本作品）
  - Kitten 3 31 个（31/31 全编译）
  - Kitten 4 191 个（188 个全编译 + 3 个空脚本作品）
  - 档位：能跑 42、近似 195、不支持 0；清单见 `dist/PLAYER-SAMPLES.md`
- 环境：Windows，Node v22.23.2，npm 10.9.8，git 2.56。工作目录 `D:\High-performance player`
- 技术栈：Vite + TypeScript，核心零运行时依赖；`src/` 分 core / formats / render / runtime / hosts，不拆 monorepo
- dev server：`http://127.0.0.1:4173`（`--host 127.0.0.1 --port 4173 --strictPort`）

## 关键事实（源码分析所得，勿重复逆向）

### KN `.bcmkn` 格式
- 纯 JSON。顶层：projectName, scenes, styles, stageSize{width,height}, variables, broadcasts, actors, audios, procedures, version, toolType, camera
- 六大字典：`scenes.scenesDict` / `actors.actorsDict` / `procedures.proceduresDict` / `variables.variablesDict` / `styles.stylesDict` / `broadcasts.broadcastsDict`
- 积木在 `owner.nekoBlockJsonList[]`（每根 = 一个脚本/hat）
- 积木节点 = Blockly 嵌套树 `{type, id, inputs{}, statements{}, next, fields{}, shadows, is_output, parent_id, shield}`
- 字面量块：math_number / text / multiline_text / broadcast_input；**shadow 陷阱**：`get_play_audio` 是「选声音」shadow，必须编译成音频 id 字面量，否则播两次
- 素材：`stylesDict[id].url` / `audiosDict[id].url` 指向 CDN；SVG 必须按内在尺寸栅格化（固定 512 会放大 4 倍，HateNeko 教训）

### K4 4.11 线上作品格式（`version:25`、`application_version:"4.11.x"`、`work_type:"KITTEN"`，**有 `size` 对象**）
- 积木不在 `actor.block_data_json`，而是按实体平铺在 `compile_result[].compiled_block_map`
- 每块是递归域块树：`params{输入槽→子块}` / `next_block`（语句链）/ `child_block`（语句序列，分支时为二维数组）/ `conditions`（分支条件）
- 过程定义在 `compile_result[].procedures`（key 即过程名，`child_block` 是过程体）
- 官方作品存在「调用块名 ≠ 定义名」的历史遗留（调用「高亮特效」、定义「高亮特效1」）→ 编译期降级为空操作并记 `missing_proc`

### K3 线上作品格式（`version:16`、`application_version:"3.7.29"`、`work_type:"KITTEN"`，**无 `size`，根级 `width/height`**）
- `theatre`（scenes / actors / styles）+ `matrix` + `models` + 根级 `width/height` + `compile_result[]`
- 与 K4 4.11 共用同一套域块解析器 `parseK4v411`：按「无 `size` 且有根级 width」判 K3，舞台尺寸取根级，platform 标 `k3`

### 官方地址
- KN 播放器 iframe：`https://kn.codemao.cn/player?workId={id}`
- K4 播放器：`https://player.codemao.cn/new/{id}`
- K3 旧版播放器：`https://player.codemao.cn/old/{id}`（PICKCAT 作品详情页的 iframe src 就是这个）
- **免登录作品源接口（K3 / K4 通用）**：`https://api-creation.codemao.cn/kitten/work/player/load/<id>` → `{name, preview, source_urls[], is_bcmc, ide_type}`
  - K3 源：`https://creation.codemao.cn/120/kitten/<base64>.bcmc`（**明文 JSON**，后缀 .bcmc 不加密）
  - K4 源：`creation.codemao.cn|creation.bcmcdn.com/445/kitten/<base64>.json`
  - `.../kitten/work/ide/load/<id>` 需登录 cookie（401），不用

### 架构决策（已定，勿反复）
- 执行：积木树 → 规范模型 → JS generator（yield 等待），按脚本懒编译；未实现积木走「整脚本降级/解释器回退」
- 双轨：运行时 `new Function` + 导出时预编译内联（CSP 沙箱零 eval）
- 渲染：P0 Canvas2D；P3 升级 WebGL2 图集批渲染 + 画笔脏矩形 + 字形图集；WebGPU 不做
- 语义：按平台 tick 率 / 调度顺序还原，渲染 rAF 解耦；支持 warp
- 声音 WebAudio；差分测试 = 无头浏览器同跑官方与自家，逐帧比对
- 积木规格自写脚本从官方 bundle 提取（HateNeko 的 block_catalog.json 267 条不可直接搬）

### 参考仓库（已克隆本地，注意协议）
- `reference/NekoC`（MIT，可借鉴，保留署名）
- `reference/HateNeko`（**无协议，只读思路，不抄代码**）

### 平台入口
- KN `kn.codemao.cn` / K4 `kitten4.codemao.cn` / K3 `kitten.codemao.cn`
- 禁区：海龟（python.codemao.cn）、BoxPlay、Moss

## 待解问题
- [ ] KN 官方 tick 率 / 调度顺序细节（读 NekoC docs/kn-r3-scheduling.md、kn-warp.md）
- [ ] K3 的 `get_2` 属性码表（1=x 2=y 3=方向 4=大小 5=造型名）只实测到 3，其余为推断，需官方差分校准
- [ ] 硬指标③ 20 作品逐帧差分未开始；官方基线通道未打通（KN bundle 已到位但脚本不触发）

## 在线作品策略（重要决策）
- `api-creation.codemao.cn/.../published-work-detail/{id}` 返回 422 签名失败；CDN 上的 `.bcmkn` 是加密内容
- 决策：**不破解官方加密/签名**；v1 输入以明文作品为主
- 免登录明文通道（合法公开接口）：`kitten/work/player/load/<id>` → `source_urls[0]`（K3/K4 明文）
- PICKCAT 有公开无签名接口：`/api/v1/external-works/codemao/{id}`（元数据，不含内容）

## P0 已完成
- Vite+TS 脚手架；`.bcmkn` 解析器（六字典 / 积木树 / shadow XML / 字面量 / 版本嗅探）；规范模型；Canvas2D 静态渲染（造型旋转中心对齐）；播放器 UI（拖放 + 报告面板 + 素材缺失统计）
- 验收：「我的作品」（562×900、6 角色、7 造型、15 脚本）渲染成功，素材缺失 0

## P1 已完成（交互链路）
五个关键 bug（均已实测修复）：
1. hat 语句体位置：部分 hat 把首条语句挂在 `next` 链，`parseScripts` 需回退 `hatBlock.next`
2. 脚本 id 冲突 → 唯一 id `${index}#${rawId}`
3. 字面量字段错位：官方偶发把文本塞进 `math_number.fields.TEXT` → 回退 TEXT/message/NUM
4. 阻塞式 prompt：World.askProvider 注入答案；`?auto=1&choice=N&input=S` 非阻塞
5. 字段名不一致：`math_arithmetic` 用 add/multiply/divide/subtract；`math_round` 用 round_down；`convert_type` 输入键是 text；`math_trig` 用角度制

覆盖积木（编译 + 解释双路径）：traverse_number / text_split / text_select / text_length / math_trig / 画笔族 / repeat_n_times / repeat_forever / warp / 坐标族 / change_variables / self_dialog / prev_next_style / clear_drawing。
渲染：画笔轨迹折线 + 对话气泡。
实测：5 个 KN 明文样本全跑通（demo 562×900 15 脚本；native-studio 正多边形；three_body 3 线程；stage_demo 造型切换；web-pen-stress 6FPS 待 P3）。

## P2 已完成（K4）
- `src/formats/k4.ts`：`parseK4v411` 域块树 → 规范 Block（literal / input / statement 归位），过程定义 → `Project.procedures`
- 旧导出格式（`block_data_json.blocks` + connections）同样支持
- 别名与降级：`self_change_scale_2` / `self_set_effect_2` / `self_change_effect_3` / `self_face_to` / `set_layer_with_pen` / `show_ranking` / `set_scene_transition` / 云变量族 / `get_3` / `get_current_costume` / `get_time` / `check_key` / `check_screen` / `wait_until` / `self_disappear` / `stop` / `create_stage_dialog` / `set_theatre_layer` / `show_hide_variable` / `bump` / `self_bounce_off_edge` / `set_costume` 等
- 调度器新增 `when` 每帧轮询（false→true 沿触发）
- **列表族命名差异**（`aliasListBlocks`，K3/K4 共用）：`lists_append`→`list_append`、`lists_insert_value`→`list_insert_value`、`lists_replace`→`replace_list_item`、`lists_length`→`list_length`、`lists_get_value`→`k3_list_value`、`lists_get`→`k3_list_ref`、`self_set_draggable`→`set_draggable`
- `listRef()` 按键回退（`list` / `VAR` / `LIST`），解析失败退化为空列表占位名，不再整脚本失败

## P3 未开始（短板已知）
- `web-pen-stress.bcmkn` 全量重绘 6 FPS；长轨迹/大舞台需增量绘制
- 文字渲染、声音（PlayPlayer 目前静音）、物理引擎族（`physics2_*` / `self_physics*`）仍是降级

## P4 已完成（K3）
- `bcmkn.ts` 的 `sniff()`：`work_type==='KITTEN'` 且有 `theatre` 时，无 `size` 且根级 `width>0` → `k3`，否则 `k4`
- `fixK3()`（k4.ts，仅改名不改结构）：`self_change_position`→坐标族、`self_next_style`→`next_style`、`self_move_specify`→`k3_move_to_sprite`、`controls_if_no_else`→`controls_if`、`lists_append`/`lists_insert_value`→KN 同名、`lists_get`/`lists_get_value`→`k3_list_ref`/`k3_list_value`、`get_2`→`k3_attr`、`self_out_of_boundary`→`k3_out_of_boundary`、`show_stage_dialog`→`create_stage_dialog`、`dispose`→`dispose_clone`、`mouse_click`→`mouse_down`、`self_on_tap`→`sprite_on_tap`
- `world.ts` 兼容层：`attrOf` / `outOfBoundary` / `listGetValue` / `showHudList` / `changeLayer` / `orderedActorIds` / `setStyleById` / `setVisibleByName`
- 交互实测：虚拟摇杆-冲啊坦克点击左下摇杆命中「虚拟摇杆」角色，剑客从坦克上消失，100 FPS，0 素材缺失

## P6 已完成（单文件导出）
- `tools/build-single.mjs`：Node 侧预编译 → 素材转 data URL → esbuild 打 IIFE → 函数字面量直写 HTML
- `dist/demo.html` 189.9KB（上限 2048KB）、15 脚本全预编译、7 素材全内联、0 缺失
- CSP：`default-src 'none'; img-src data: blob:; script-src 'unsafe-inline'; connect-src 'none'`，无 eval/new Function
- `file://` 双击打开正常（50 FPS），断网可玩

## 硬指标⑤ 已完成（导入即出四档体检）
- `src/core/audit.ts` + `#audit` 面板 + 四色徽章；`main.ts` 在 loadJson 时即时渲染
- 判定口径：**不支持**（命中禁区或 ≥50% 脚本无法编译）/ **近似**（部分脚本无法编译，或含已知降级积木）/ **未验证**（平台未实测或缺交互脚本）/ **能跑**（全部原生编译且无降级项）
- 坑：解析器静默丢弃未知块，只看模型会漏报 → 改为统计原始积木树（`countRawTypes`）

## PICKCAT 作品来源（唯一取样口径）
- 站点：`https://pickcat.dao3.fun/works`；接口前缀 `https://pickcat.dao3.fun/api/v1`
- `work-recommendations?sort=<s>&scope=<sc>&type=<TYPE>&limit=6`：**limit 只能 1–6**，`>6` / `page` / `offset` / `cursor` / `tagId` / `authorId` / `workId` 全部 400
- `GET /works/<uuid>` → 详情，含 `author.id`
- **`GET /users/<authorId>/works?limit=50` → 200，按作者拉全部作品**（扩样枢纽）
- `GET /topics?limit=50[&sort=hot|latest]`（`sort=new|top` 400）；帖子正文可挖作品 id，但 96 篇只多出 12 个
- `GET /tags` → 13 个标签；`/works`、`/search`、`/posts`、`/users`（列表）均 404
- 作品池落盘 `works/pickcat-all.json`（当前 KITTEN3 31 / KITTEN4 188）
- 抓取：`tools/k3-grab.mjs <id...>` → `works/k3-<id>.json`；`tools/k4-grab3.mjs <数量> <上限MB>` → `works/k4-<id>.json`（超上限记 `works/k4-skipped.txt`）
- 体检：`tools/batch-audit.mjs <文件...>`（`SHOT_WAIT` 控制截图等待，全量可用 900ms；单作品用 ≥5200ms 才能截到画面）

## 基准套件（未达标）
- `tools/make-bench.mjs` 生成 4 个基准：快排 20 万项 / fib(24) / 列表 20 万 / 字符串 20 万
- `tools/bench.mjs` 对比「编译」与「自家解释器」，指纹 = logs + 关键变量，两边一致才计入
- 数据（budgetMs=50）：快排 15.3× / fib24 11.4× / 列表 12.6× / 字符串 ~7.4×（未达 10×）
- 指纹：快排 `first=0|mid=100800|last=199936|n=200000|sum=300736`，fib24=46368，列表 `len=100000|first=0|last=99999|idx=0`，字符串 `total=2000000|tail=1600000|len=200000`
- 优化方向：`w.num/w.str` 包装开销、`w.getVar` 函数调用、`textLength` 的 `Array.from`；下一步常量折叠 / 直读变量 / ASCII 快路径
- 官方基线未取得（`reference/kn-bundle.js` 12MB 在本地，注入后脚本不触发，待查）

## 关键教训（防重蹈）
- `logic_compare` 的 OP 是 EQ/LT 等符号名，两条路径都要映射成 `===`/`<`
- `text_select` 是区间截取不是取单字符，官方 1 基
- 解释器递归每次调用必须新建 ctx，`ProcReturn` 要沿所有 `yield*` 链上传
- 基准必须用「日志 + 首元素指纹」核对，不能只看长度（曾因 `first=undefined` 掩盖 bug）
- JS 字符串里写 Windows 反斜杠路径会被当转义吞掉，统一用正斜杠
- `pages` 参数不许传 `page`；PowerShell here-string 里 mjs 数组括号要配对
- KN 的条件插槽用 `procedure_boolean` 布尔常量块，不做会整条脚本回退解释
- 编译期「能编过」不等于「跑得稳」：无出口递归要在 `invokeProc` 限深，否则 `RangeError` 直接打崩页面
- 体检截图等待要够长（远程素材慢），且截图超时不能写进档位判定（`batch-audit` 已用 try/catch 隔离）
- 单测扫描要分两条腿：`compile-scan`（Node 直编，快）与 `batch-audit`（浏览器实跑，真）；两者都过才算完

## 三平台全量终检（2026-11-22）
- 口径：`works/` 下真实公开作品全跑一遍导入体检，一作品一行落 `dist/audit-final-{a,b,c}.txt`，`tools/summarize.mjs` 去重合并成 `dist/PLAYER-SAMPLES.md`
- 批次：A = KN 15 + K3 31；B = K4 前 96；C = K4 后 95；`SHOT_WAIT=700`，总计 237 行、0 条 `ERR`
- 结果：KN 15（14 全编译 + 1 空脚本）、K3 31（31 全编译）、K4 191（188 全编译 + 3 空脚本），**仍有未实现积木 0**
- 档位：能跑 42（K4 37 / K3 4 / KN 1）、近似 195、不支持 0
- 编译侧另行复核：`tools/compile-scan.mjs` 走 Node 直编（不开浏览器）239 个文件 0 失败；`tools/opcode-scan.mjs` 盘点 168 种积木类型

## 本轮补齐（终检暴露的问题）
- `procedure_boolean`（KN 条件插槽的布尔常量块）编译缺失 → 导致「now」某脚本整条回退解释路径：已补
- KN 过程递归失控（`procedure boolean [回顾]` + 栈溢出把页面打崩）→ `world.invokeProc` 加 800 层深度上限，超限按脚本级错误中止，页面不再崩
- 调度器 hat 覆盖补全：`start_as_a_mirror`（镜像启动）、`self_listen_param`（老式带参广播）、`on_swipe`（画布拖动 ≥24px、800ms 内判方向）、`on_bump_actor`（逐帧包围盒相交、上升沿触发）
- 表达式补 `limit_length_text`（实为文本常量块）、`broadcast_input`（广播名影子，空串兜底）、`translate_result`（离线无翻译服务，返回空串）
- `math_function` 存在两个同名 `case`（后者永不执行）→ 合并为一个，编号 6 的「2 的 N 次方」并入 OP 分支

## 基准（硬指标②，2026-11-22 达标）
- 口径：同一作品同一初值，编译路径 vs 自家逐块解释器，只算两边最终状态一致的项（`tools/bench.mjs`）
- **实测：快排 20 万 17.9×、fib(24) 14.1×、列表 20 万 14.6×、字符串 20 万 13.0×，四项全部 ≥10×**
- 关键优化：
  1. 去掉 `invokeProc` 里给每次过程调用套的 generator 包装（fib 从 2.4× → 14×），改由过程体自身 `try/finally` 维护 `w.procDepth`
  2. `repeat_forever` / `repeat_forever_until` 的 `gate()` 从每轮一次改为每 256 轮一次（`performance.now()` 是紧密循环的主要开销）
  3. `textLength` / `textSelect` 改按 UTF-16 码元（官方 VM 跑 JS，用 `String#length` / `substring`），去掉 `Array.from` 与代理对正则
- 优化前（同一台机器）：快排 7.7× / fib 2.4× / 列表 14.8× / 字符串 8.4×

## 声音（P3 第一块完成）
- `src/runtime/audio.ts`：WebAudio 音效库，懒解码 + 并发声部 + 按 id 停止 + 剩余时长（供「播放并等待」）
- `play_audio` / `play_audio_2` / `play_audio_and_wait` / `stop_audio` / `stop_audio_2` / `stop_all_audios` 从 `editorOnly` 降级改为真实播放
- **K4/K3 解析器之前根本没读音频表**（`audios: new Map()` 写死）→ 现在从根级 `audio` 字典解析 id/name/url
- 实测（k4-309522498，13 个音效）：13/13 解码成功、0 缺失、`playAudio` 返回 0.99s、声部数 1、AudioContext running
- 体检口径：`play_audio` 族已移出「近似」列表

## 画笔（P3 第二块完成）
- 之前每帧重描全部轨迹点（`web-pen-stress` 一万段只有 6 FPS）
- 改成离屏画笔层：`world.ensurePenLayer()` 维护一块 `stage×dpr` 的 canvas，落点增量画线，`clearDrawing()` 清层，尺寸/dpr 变化按已有轨迹重放
- `runtimeRender` 优先一次 `drawImage(penLayer)`，没有层时仍回退逐条描（单文件导出等无 DOM 环境安全）
- 实测：一万段轨迹 **6 FPS → 34 FPS**，画面正确（绿色闭合曲线），画笔颜色/粗细/落笔抬笔均生效
- 体检口径调整：`self_set_pen_color` / `self_pen_down` / `self_pen_up` / `self_set_pen_size` 已真实绘制，移出「近似」；仍保留 `set_pen_layer` / `set_pen_path` / `image_stamp` / `set_fill_style` 等边缘项为近似

## 克隆 / 场景 / 重启 / 渐变 / 特效（P3 第三块完成，2026-11-22）
全量体检里最扎眼的是「降级」集中在少数几个其实能做实的积木上，逐个补掉：

- **克隆真正跑起来**：`mirror`（K3/K4/KN 共 1449 次）以前只生成一份静止副本，「当作为克隆启动」脚本永远不触发。现在 `World.onClone` 钩子把克隆体挂上 `start_as_a_mirror` 线程；本体不再误跑克隆脚本；克隆继承本体特效；`get_current_clone_index` 返回按角色递增的编号，`get_clone_num` 返回存活克隆数，`get_clone_index_property` 按官方 0..6 特效码表读克隆体属性；上限 300 个。
  实测 `k4-258573052`：5 秒 17 个克隆 → 点击后 90 个、0 报错；`k4-304244127`（春运列车）119 个角色 / 85 个克隆 / 100 FPS。
- **切换屏幕真的切换**：`switch_to_screen`（98 个作品）以前只记一个标志没人消费。现在 `main.ts` 在帧边界重建运行态并切到目标场景，全局变量与列表跨场景保留。
- **重新开始真的重启**：`restart`（72 个作品）→ `w.restart()` 设标志，帧边界重建世界与调度器。
- **渐变显隐**：`self_gradually_show_hide`（87 个作品）以前是瞬间显隐。现在按秒线性推进透明度（`appearGradually` + 每帧 `updateGradurals`），结束后同步 `visible`。
- **角色特效真的上屏**：渲染层以前完全不读特效表。现在 `effectStyle()` 把 0 颜色 / 1 透明度 / 2 亮度 / 6 灰度映射到 `hue-rotate` / `globalAlpha` / `brightness` / `grayscale`，克隆体一并继承。

口径同步：`mirror`、`switch_to_screen`、`restart`、`self_gradually_show_hide` 从「近似」移出（已做实）；物理 `physics2_*`、画笔层级、图像印章、文字特效仍算近似。

**终版全量体检（浏览器实跑 237 个作品，`dist/audit-fin5-{a,b,c}.txt`）**：能跑 **142** / 近似 95 / 未验证 0 / 不支持 0，未实现积木 0、编译失败 0、页面报错 0。对比上一版（59 / 178）提升 83 个作品。

## 未完成清单（对硬指标）
1. 三平台各 ≥5 真实公开作品：KN 15、K3 31、K4 191，合计 237 —— 已远超；终版 142 能跑 / 95 近似 / 0 未实现
2. 基准 ≥10×：✅（快排 16.4×、fib 12.9×、列表 13.4×、字符串 12.6×）
3. 20 作品逐帧差分 ≥95%：未开始（官方基线通道未打通）
4. 单文件 <2MB 断网 CSP：✅（199.3 KB，15 脚本 0 失败，7 素材 0 缺失）
5. 四档体检报告：✅
6. 物理引擎（`physics2_*`，33 个作品仍是近似）、画笔层级/图像印章、文字排版精度 —— 已知未对齐
7. WebGL2 批渲染未做，渲染仍是 Canvas2D
