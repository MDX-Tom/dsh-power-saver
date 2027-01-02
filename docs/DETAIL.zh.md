### 插件行为与核心机制

**dsh-power-saver** 用于解决 DeepSeek Harness (DSH) 在前台执行任务时 GPU 进程、Renderer 合成线程与 macOS `WindowServer` 持续高功耗的问题：

- **精准打击运行态高耗电渲染源，并为新版提供全量兜底**：
  1. **20 FPS APNG CSS `mask`（鲸鱼尾图标）**：原生每 50ms 失效一次主线程绘制、唤醒光栅化线程池重建零拷贝 `IOSurface`。插件通过稳定语义选择器切回 DSH 原生静态 SVG。
  2. **32 FPS 双 DOM `mask-image` 扫光（`TextShimmer`）**：消除每秒 32 次离屏遮罩合成，或降频至 5fps。
  3. **120Hz 多粒子 `mask: exclude` 跑马灯（`SessionPanelToggle`）**：停用顶部会话面板按钮在 1px 遮罩环内高频绕圈的多层径向渐变动画。
  4. **120Hz 三层旋转加载圈（`StateDot`）+ 40px 浮层模糊 + macOS 透明毛玻璃**：支持将 `StateDot` 降频至 8fps（帧率直降 15×）或完全静态，覆盖 `--dsw-menu-backdrop-filter` 禁用 40px 高斯模糊，并可选压平 macOS 侧栏透明毛玻璃。
  5. **DSH 0.4 新增动效**：轮次轨道 `aria-busy="true"` 忙碌标记的 `dsh-turn-mark-busy` 无限脉冲、首页鱼 hover 摆动与点击触发的 `[data-home-whale]` Canvas rAF 绘制、发送/待处理状态与连接状态循环。`extraAnimations` 覆盖已知项，Ultra 额外启用 `freezeAllAnimations`：用零特异性 `:where()` 规则冻结页面内全部 CSS 动画/过渡、隐藏首页鲸鱼 Canvas，并强制所有元素 `backdrop-filter: none`，防止后续 DSH 升级新增 CSS 动效再次失控。
- **零轮询自身开销**：无 `setInterval` 轮询、无 `MutationObserver`、无 `requestAnimationFrame` 循环；仅靠单张动态 `<style>` 标签与被动 SSE 事件通道实现毫秒级即时切换。SSE 仅在断线时使用指数退避的 `setTimeout` 重连（1s 起、上限 30s，成功后重置），不会在 3 次错误后永久停摆。
- **真正暂停隐藏 WAAPI**：DSH 0.4 的 `SessionPanelToggle` 在轨道被 `display:none` 隐藏后仍在 `document.getAnimations()` 保留 4 个 `running` 的无限 Web Animation。Eco / Ultra 的 `sessionGlow=off` 时，插件用仅针对该隐藏轨道的 `Element.prototype.animate` / `Animation.prototype.play` 守卫暂停这些动画并阻止控制器再次 `play()`；切回 `native` 时恢复运行，卸载插件时还原原生原型方法。
- **哈希无关选择器**：规则基于 DSH 语义 `data-*` 属性与主题 CSS Token，不依赖构建哈希类名；已按 DSH desktop 0.4.0-rc.2 的 DOM 重新核对并在运行中页面验证，仍依赖少量 DOM 结构，DSH 界面大改版后可能需要更新。
- **可靠保存**：配置写入串行化、先落盘后生效；保存失败时界面自动回滚，配置文件损坏时会备份为 `.corrupt-<时间戳>` 并记录日志。

---

### 预设档位

| 档位 | 说明 |
| :--- | :--- |
| **`eco`（节能平衡，默认）** | 关 APNG 鲸鱼尾、关扫光、隐藏并暂停 120Hz 跑马灯底层的无限 WAAPI、关全元素模糊与 0.4 新增次要脉冲/Canvas；`StateDot` 降频 8fps 保留动态感；保留 macOS 侧栏毛玻璃。 |
| **`ultra`（极致续航）** | 全部已知运行态动画静止 + 全量 CSS 动画/过渡冻结 + 隐藏 0.4 首页鲸鱼 Canvas + 压平 macOS 侧栏毛玻璃 + 全元素关闭 backdrop blur + 停用次要脉冲，最大化降低 GPU 与 `WindowServer` 功耗。 |
| **`off`（原生默认）** | 完全移除样式覆盖，恢复 DSH 原生渲染，方便实时对比活动监视器能耗。 |

---

### 快捷指令与设置页

- **设置页**：打开 **设置 → 插件 → 前台节能降耗** 对应的行配置入口，一键切换档位或逐项微调；配置保存后立即更新样式层，无需重启。点击“重新验证当前页面”可查看当前 DOM 中实际命中的优化项（没有对应元素的规则会显示“待对应元素出现”，不会计为已验证）。
- **Slash 命令**：在任意对话框输入（`/eco` 为完全等价的别名）：
  - `/power status`：查看当前档位与 8 项开关状态
  - `/power eco`：切换至节能平衡档位
  - `/power ultra`：切换至极致续航档位
  - `/power off`：恢复原生默认渲染
  - `/power toggle <whale|shimmer|glow|dot|blur|vibrancy|extra|freeze>`：切换单项优化（`freeze` = `freezeAllAnimations`）

---

### 选项语义

布尔选项表示「这项优化是否开启」：`backdropBlur: true` = 关闭模糊，`sidebarVibrancy: true` = 压平侧栏毛玻璃，`extraAnimations: true` = 停止已知次要动画，`freezeAllAnimations: true` = 冻结所有 CSS 动画/过渡并隐藏首页鲸鱼 Canvas。旧配置若标注 `preset: "ultra"` 但缺少新字段，加载时会自动按 Ultra 补齐为 `true`；手动组合时 `freezeAllAnimations` 的冻结效果优先于低帧模式。
