<h1 align="center">🔋 dsh-power-saver</h1>

<p align="center">
  DeepSeek Harness (DSH) 前台节能降耗插件 — 精准消除任务运行期 GPU / 光栅化 / WindowServer 异常高耗电
</p>

<p align="center">
  <img alt="DSH Plugin" src="https://img.shields.io/badge/DSH-Plugin-4c6ef5?style=flat-square" />
  <img alt="Node.js 22+" src="https://img.shields.io/badge/Node.js-22%2B-339933?style=flat-square&logo=node.js&logoColor=white" />
  <img alt="Cordis" src="https://img.shields.io/badge/Cordis-Ready-blueviolet?style=flat-square" />
  <a href="LICENSE"><img alt="MIT License" src="https://img.shields.io/badge/License-MIT-yellow?style=flat-square" /></a>
</p>

<p align="center">
  <strong>简体中文</strong> · <a href="README_EN.md">English</a>
</p>

> [!IMPORTANT]
> **本插件不改动 macOS 系统全局辅助功能设置，也不修改 DSH 安装包，以零轮询、哈希无关的纯 CSS 样式层精准切断前台运行任务时的 GPU 与 `WindowServer` 高能耗。**
>
> 在 Apple Silicon + 120Hz ProMotion 广色域屏幕上，无需把 DSH 切到后台，即可在前台挂机跑长任务时显著降低发热与掉电速度。

---

## 插件用途

在 macOS（尤其是配备 120Hz ProMotion Liquid Retina XDR 显示屏的 MacBook Pro）上使用 DeepSeek Harness 桌面端时，用户普遍会遇到一个典型现象：**窗口放在前台且正在跑任务时耗电飙升，一旦切到后台或任务结束立刻恢复正常**。

通过 `ps -M` / `sample` 实时采样与对 Electron 渲染管线的剖析发现（以下数字为作者本机 Apple Silicon + 120Hz ProMotion 环境下的单机观测值，不同机型、DSH 版本与负载会有差异，仅供参考），任务后端（`dsh-desktop-host`）CPU 占用不足 **0.5%**，真正吃电的是**仅在任务运行期或前台可见时挂载的前端渲染特效与全窗透明毛玻璃的叠加**：

1. **20 FPS APNG 作为 CSS `mask`（`RunningWhaleTail`）**：60 帧、50ms/帧的 `running-whale@2x.png` 作为 alpha mask，Chromium 无法将其完全下沉到合成线程，每 50ms 触发一次主线程失效 → 唤醒 8 个光栅化工作线程重建零拷贝 `IOSurface` → `CrGpuMain` 持续执行 `CA::Transaction::commit()` 与 Display P3 ColorSync ICC 校验。
2. **32 FPS 双 DOM + `mask-image` 扫光（`TextShimmer`）**：运行状态栏与每个运行中的工具行/思考行复制整段文本并叠加移动的渐变 mask，迫使 GPU 每秒执行 32 次离屏遮罩合成。
3. **120Hz 多粒子 `mask: exclude` 跑马灯（`SessionPanelToggle`）**：只要有任务运行，顶部会话面板按钮在 1px 遮罩环内生成一串重叠径向渐变圆珠，通过 Web Animations 按显示器满帧率（120Hz）持续绕圈。
4. **120Hz 三层旋转加载圈（`StateDot`）+ 整窗 `vibrancy` 毛玻璃 + 40px `backdrop-filter`**：每个 `ongoing` 加载圈包含 3 层 `will-change: transform` 120Hz 无限动画；而左侧栏位于透明 macOS `vibrancy: "sidebar"` 之上，浮层卡片又叠加了 `blur(40px) saturate(150%)`，导致 GPU 进程（25%–31% CPU）、Renderer `Compositor`（10%+ CPU）与 `WindowServer` 持续高频唤醒。
5. **DSH 0.4 新增的前台持续动画**：多轮会话右侧的轮次轨道忙碌标记（`aria-busy="true"` 的 `dsh-turn-mark-busy` 无限透明度脉冲）、首页标题鱼 hover 摆动与点击触发的 `[data-home-whale]` Canvas `requestAnimationFrame` 绘制、输入框 `pending/sending` 脉冲/旋转、连接状态点循环等。它们不在旧版 7 项按名字匹配的规则内，因此即使选择 Ultra，前台仍可能持续提交合成帧、后台暂停后才恢复。

### 方案对比

| 评估维度 | 原生 DSH 前台跑任务 | 修改 macOS 全局「减弱动态效果」 | dsh-power-saver (本插件) |
| :--- | :--- | :--- | :--- |
| **前台跑任务 GPU / 合成开销** | 持续 25%–31% GPU CPU + 高频 IOSurface 校验 | 显著下降 | **显著下降，可按需选择平衡或极致档位** |
| **对其他 App 的影响** | 无 | 全局关闭系统动画，影响所有桌面应用 | **仅作用于 DeepSeek Harness，零全局副作用** |
| **视觉可定制性** | 无内置节能开关 | 一刀切全部静止 | **三档预设 + 8 项独立开关，支持 8fps 低帧加载圈** |
| **切换速度** | — | 需进入系统设置 | **设置页 & `/power` 指令保存后立即更新样式层，无需重启（实际命中由当前页面元素决定）** |
| **插件自身开销** | — | 无 | **零 `setInterval`、零 `MutationObserver`、零 `rAF`** |

---

## 效果一览

- 🔋 **精准止血**：一刀切掉 APNG mask 重光栅化与 120Hz 离屏遮罩合成，保留完整交互体验。
- 🎚️ **分档可控**：`eco`（节能平衡，保留 8fps 加载圈与侧栏毛玻璃，但同样停用 0.4 新增次要脉冲并暂停隐藏 WAAPI 灯带）、`ultra`（极致续航，全静态 + 全量动画冻结 + 压平毛玻璃/模糊）、`off`（一键恢复原生便于对比功耗）。
- ⚡ **零重启热切换**：在 **设置 → 插件 → 前台节能降耗** 的配置页（DSH 0.4 的插件行配置入口）或任意对话框键入 `/power` 立即生效，通过被动 SSE 同步，无任何后台轮询；断线时按 1s→2s→4s…最多 30s 指数退避自动重连。
- 🛡️ **兼容性**：适配与验证目标为 DSH desktop `0.4.0-rc.2`（`engines.dsh: ^0.4.0-rc.2`）。宿主代码保留 Cordis 4 根上下文与 owner-only 路由鉴权的兼容处理；更早 DSH 版本不受 `engines.dsh` 支持且未回归验证。0.4.0-rc.2 的 DOM 锚点已对照安装源码核对，并在运行中的页面用探针验证：`StateDot`、全元素模糊覆盖、macOS 侧栏压平与全量动画冻结均实际命中；当时页面 `getAnimations()` 无任何运行中动画。设置页仍保留“重新验证当前页面”按钮，只把实际命中 computed style 的项目计入“已验证”。

<table>
  <thead>
    <tr>
      <th align="center">🎛️ 交互式快捷面板（<code>/power</code>）</th>
      <th align="center">📊 实时切换与状态回显（0.4 新界面）</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td align="center" width="50%">
        <img src="https://raw.githubusercontent.com/MDX-Tom/dsh-power-saver/main/assets/power-popup-demo.png" width="100%" alt="/power 原生交互选择面板" />
      </td>
      <td align="center" width="50%">
        <img src="https://raw.githubusercontent.com/MDX-Tom/dsh-power-saver/main/assets/power-command-demo.jpg" width="100%" alt="/power 斜杠指令与极致续航状态回显" />
      </td>
    </tr>
    <tr>
      <td align="center">
        <sub><b>空白新会话与已有对话均可用</b>：输入 <code>/power</code> 回车呼出原生选择面板，支持键盘筛选、一键切换三档预设与 8 项开关（关闭毛玻璃时自动保持纯色不透明，绝不透字）</sub>
      </td>
      <td align="center">
        <sub><b>零重启更新样式层</b>：支持 <code>/power status | eco | ultra | off | toggle &lt;option&gt;</code>，回显当前档位与 8 项配置状态，并在设置页验证当前页面实际命中的项目</sub>
      </td>
    </tr>
  </tbody>
</table>

### 8 项可控优化一览

| 优化项 (`key`) | 原生行为 | 本插件可选模式 | 节能收益 |
| :--- | :--- | :--- | :--- |
| **鲸鱼尾图标 (`runningWhale`)** | 20fps APNG CSS `mask` | `static`（原生静态 SVG）/ `native` | 消除每 50ms 主线程失效、光栅化线程池唤醒与 IOSurface 重建 |
| **扫光文字 (`textShimmer`)** | 32fps 双 DOM + `mask-image` | `off` / `low-fps`（5fps）/ `native` | 消除每秒 32 次 GPU 离屏遮罩合成 |
| **会话面板边框 (`sessionGlow`)** | 120Hz 多圆珠 `mask: exclude` | `off` / `native` | 停止 120Hz 离屏遮罩环 Web Animations 合成 |
| **运行加载圈 (`stateDot`)** | 3 层 120Hz `will-change: transform` | `off` / `low-fps`（8fps）/ `native` | 帧率直降 15×（120Hz → 8fps）或完全静止 |
| **浮层高斯模糊 (`backdropBlur`)** | `blur(40px) saturate(150%)` | `true`（**关闭**模糊）/ `false`（保留原生） | 避免 `TodoPanel` / `GoalBar` / `QueueDock` 叠在流式内容上重算 40px 模糊 |
| **侧栏毛玻璃 (`sidebarVibrancy`)** | 透明窗口透出 `vibrancy: sidebar` | `true`（纯色压平）/ `false` | 降低 `WindowServer` 与原生 `NSVisualEffectView` 联带合成开销 |
| **次要脉冲 (`extraAnimations`)** | 时间线进度流 / 0.4 轮次轨道忙碌脉冲 / 发送旋转 / 第三方脉冲 / 首页鲸鱼 Canvas | `true`（关闭）/ `false` | 同步抑制次要、新版及第三方插件触发重绘的已知无限动画 |
| **全量动画冻结 (`freezeAllAnimations`)** | Ultra 兜底：所有 CSS 动画/过渡 + 首页鲸鱼 Canvas | `true`（冻结）/ `false` | 零特异性 `:where()` 通配规则拦截当前与后续版本新增的 CSS 动效；探测以 `getAnimations()` 实际无可见运行中动画为准 |

---

## 架构与技术原理

```mermaid
flowchart LR
    User["用户操作<br/>Settings UI / /power 命令"] --> Host["Host 服务<br/>lib/store.js (~/.dsh/power-saver.json)"]
    Host -- "被动 SSE 推送<br/>(零轮询)" --> Client["Browser Client<br/>lib/client.js"]
    Cache["localStorage 缓存<br/>首帧零闪烁注入"] -. 启动即生效 .-> Client
    Client --> Style["单张动态 style 标签<br/>稳定 data-* / CSS Token 规则"]
    Style --> GPU["释放光栅化线程 / IOSurface<br/>GPU 与 WindowServer 回归静默"]
```

### 核心实现机制

1. **哈希无关的语义选择器**：
   - `RunningWhaleTail`：`[data-chat-running] span[aria-hidden="true"]:has(> svg)` — 隐藏 APNG `mask` 层并展示内置静态 `<svg>` 回退。
   - `TextShimmer`：`[data-shimmer] > span[aria-hidden="true"][inert]` — 隐藏或降频双份扫光装饰层。
   - `SessionPanelToggle`：`[data-session-panel-toggle] span[aria-hidden="true"] > span[data-active]` — 隐藏遮罩环使内部 Web Animations 脱离合成器调度。
   - `StateDot`：`[data-state="ongoing"][aria-hidden="true"]` 与 `[data-side="left"|"right"]` — 使用 `steps(12, end)` 保持 1.5s 周期不变（与 `OngoingLoaderClock` 零冲突）同时将帧率从 120Hz 压到 8fps，或在 `off` 模式下彻底释放 `will-change: transform`。
   - `Backdrop Blur` & `Vibrancy`：覆写 `--dsw-menu-backdrop-filter`、`--dsw-mask-blur` 与 `--dsh-sidebar-fullscreen-fill` 等 DSH 内部主题变量（不是 `Theme.listTokens` 的公开 token，后续版本可能变动）。
   - DSH 0.4 新源：`[aria-busy="true"]::before` 停用轮次轨道忙碌脉冲；`[data-home-whale]` 与 `[data-sending] *` 覆盖 Canvas 装饰和发送旋转；Ultra 额外启用 `:where(html body *, *::before, *::after)` 的 `animation/transition: none !important` 全量兜底。
   - 隐藏 WAAPI 守卫：`sessionGlow=off` 时，除 CSS `display:none` 外，还会暂停 DSH 0.4 灯带控制器在隐藏轨道内创建的 4 个无限 `Animation`，并拦截后续 `play()`；切回原生或卸载插件时完整恢复。
2. **零后台开销的实时同步**：
   - 宿主侧仅在配置变更时原子写入 `~/.dsh/power-saver.json` 并通过 `GET /power-saver/events`（SSE）推送；无定时任务、无文件轮询。
   - 前端首次加载先同步读取 `localStorage` 缓存立刻注入 `<style id="dsh-power-saver-style">`，再做一次初始拉取并保持被动 SSE 监听；连接失败不会在 3 次后永久停摆，而是用仅断线时存在的指数退避定时器重连，重连成功自动重新拉取配置；卸载插件时通过 `ctx.effect` 自动清理样式标签、重连定时器与连接。
3. **DSH 0.3 / Cordis 4 原生安全规范**：
   - 根上下文通过 `ctx[Symbol.for('cordis.root')]` 解析（避免 Cordis 4 读取 `ctx.root` 报错）。
   - 所有 HTTP 路由均实现 owner 鉴权（校验第 3 参数 `peer?.principal?.kind === 'owner'`；旧宿主不传 peer 时只接受本机回环地址请求），写操作要求 `content-type: application/json` 以阻断跨站表单提交。
4. **单一事实来源与一致性**：
   - `lib/config.js` + `lib/css.js` 是唯一实现，`lib/client.js` 内嵌的是由 `npm run sync:client` 生成的副本，测试与 CI 会校验二者一致。
   - 配置写入串行化，先落盘再生效；写入失败时内存、磁盘与前端保持原状态，前端的乐观更新会自动回滚。配置文件损坏时会被改名为 `power-saver.json.corrupt-<时间戳>` 并记录日志，而不是被静默覆盖。

> [!NOTE]
> 布尔选项表示「这项优化是否开启」：`backdropBlur: true` = 关闭 40px 模糊，`sidebarVibrancy: true` = 压平侧栏毛玻璃，`extraAnimations: true` = 停止次要动画。为兼容已有的 `power-saver.json`，字段名保持不变。

---

## 安装与使用

### 方式一：从 npm 安装（推荐）

```bash
dsh plugin add dsh-power-saver
# 或者通过 pnpm
pnpm add dsh-power-saver
```

### 方式二：通过 Git URL 安装

```bash
dsh plugin --profile desktop add https://github.com/MDX-Tom/dsh-power-saver.git
```

### 方式三：从本地源码链接安装（开发调试）

在 DeepSeek Harness 所在配置 Profile 目录（例如 `~/.dsh/profiles/desktop`）中链接本插件：

```bash
# 1. 链接到本地目录
cd ~/.dsh/profiles/desktop
pnpm add "link:/path/to/dsh-power-saver"

# 2. 将 "dsh-power-saver" 加入 package.json 的 dsh.profile.bundles 数组

# 3. 重启 DeepSeek Harness
```

---

## 控制方式

1. **图形设置页（推荐）**：
   打开 DeepSeek Harness **设置 → 插件 → 前台节能降耗**，可一键切换 `节能平衡 (Eco)` / `极致续航 (Ultra)` / `原生默认 (Off)`，或逐项微调 8 个开关，点击即生效。
2. **对话内 Slash 命令（新对话与已有对话均可用）**：
   在任意聊天输入框（含空白新对话 Hero 页）输入 `/power`（`/eco` 是完全等价的别名，参数相同）：
   - 直接点选 `/power` 或敲 `/power` 回车：弹出 DSH 原生交互选择框，方向键即可一键切换档位或单项开关
   - `/power status`：查看当前档位、8 项优化状态与配置文件路径（新对话页自动在输入框上方弹出回显卡片）
   - `/power eco`：切换至节能平衡模式（默认）
   - `/power ultra`：切换至极致续航模式（全静态 + 压平侧栏毛玻璃）
   - `/power off`：恢复原生渲染（方便打开活动监视器对比前后的 GPU / 能耗差异）
   - `/power toggle <whale|shimmer|glow|dot|blur|vibrancy|extra|freeze>`：切换单项优化（`freeze` 即全量动画冻结）

---

## 运行自动化测试

本插件使用 Node.js 原生 `node:test`，零第三方依赖：

```bash
cd dsh-power-saver
npm test
# 修改 lib/config.js 或 lib/css.js 后，同步前端内嵌副本：
npm run sync:client
```

版本变更见 [CHANGELOG.md](CHANGELOG.md)。

---

## License

[MIT](LICENSE)
