### 插件行为与核心机制

**dsh-power-saver** 用于解决 DeepSeek Harness (DSH) 在前台执行任务时 GPU 进程、Renderer 合成线程与 macOS `WindowServer` 持续高功耗的问题：

- **精准打击 4 处运行态高耗电渲染源**：
  1. **20 FPS APNG CSS `mask`（鲸鱼尾图标）**：原生每 50ms 失效一次主线程绘制、唤醒光栅化线程池重建零拷贝 `IOSurface`。插件通过稳定语义选择器切回 DSH 原生静态 SVG。
  2. **32 FPS 双 DOM `mask-image` 扫光（`TextShimmer`）**：消除每秒 32 次离屏遮罩合成，或降频至 5fps。
  3. **120Hz 多粒子 `mask: exclude` 跑马灯（`SessionPanelToggle`）**：停用顶部会话面板按钮在 1px 遮罩环内高频绕圈的多层径向渐变动画。
  4. **120Hz 三层旋转加载圈（`StateDot`）+ 40px 浮层模糊 + macOS 透明毛玻璃**：支持将 `StateDot` 降频至 8fps（帧率直降 15×）或完全静态，覆盖 `--dsw-menu-backdrop-filter` 禁用 40px 高斯模糊，并可选压平 macOS 侧栏透明毛玻璃。
- **零自身开销**：无 `setInterval` 轮询、无 `MutationObserver`、无 `requestAnimationFrame` 循环；仅靠单张动态 `<style>` 标签与被动 SSE 事件通道实现毫秒级即时切换。
- **哈希无关选择器**：规则基于 DSH 语义 `data-*` 属性与主题 CSS Token，不依赖构建哈希类名；已按 DSH desktop 0.4.0-rc.1 的 DOM 重新核对，仍依赖少量 DOM 结构，DSH 界面大改版后可能需要更新。
- **可靠保存**：配置写入串行化、先落盘后生效；保存失败时界面自动回滚，配置文件损坏时会备份为 `.corrupt-<时间戳>` 并记录日志。

---

### 预设档位

| 档位 | 说明 |
| :--- | :--- |
| **`eco`（节能平衡，默认）** | 关 APNG 鲸鱼尾、关扫光、关 120Hz 跑马灯、关 40px 模糊；`StateDot` 降频 8fps 保留动态感；保留 macOS 侧栏毛玻璃。 |
| **`ultra`（极致续航）** | 全部运行态动画静止 + 压平 macOS 侧栏毛玻璃 + 停用次要脉冲，最大化降低 GPU 与 `WindowServer` 功耗。 |
| **`off`（原生默认）** | 完全移除样式覆盖，恢复 DSH 原生渲染，方便实时对比活动监视器能耗。 |

---

### 快捷指令与设置页

- **设置页**：打开 **设置 → 插件 → 前台节能降耗** 对应的行配置入口，一键切换档位或逐项微调；配置保存后立即更新样式层，无需重启。点击“重新验证当前页面”可查看当前 DOM 中实际命中的优化项（没有对应元素的规则会显示“待对应元素出现”，不会计为已验证）。
- **Slash 命令**：在任意对话框输入（`/eco` 为完全等价的别名）：
  - `/power status`：查看当前档位与 7 项开关状态
  - `/power eco`：切换至节能平衡档位
  - `/power ultra`：切换至极致续航档位
  - `/power off`：恢复原生默认渲染
  - `/power toggle <whale|shimmer|glow|dot|blur|vibrancy|extra>`：切换单项优化

---

### 选项语义

布尔选项表示「这项优化是否开启」：`backdropBlur: true` = 关闭 40px 模糊，`sidebarVibrancy: true` = 压平侧栏毛玻璃，`extraAnimations: true` = 停止次要动画。
