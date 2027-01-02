/**
 * Slash commands for DeepSeek Harness (DSH) chat composer:
 * - /power [status|eco|ultra|off|toggle <option>]
 * - /eco — alias of /power with the same arguments
 * @module dsh-power-saver/lib/command
 */

import { countActiveOptimizations, nextValueForOption, OPTION_KEYS, PRESET_NAMES } from './config.js'
import { serviceOf } from './host.js'

const PRESET_LABEL = {
  eco: '节能平衡 (eco)',
  ultra: '极致续航 (ultra)',
  off: '原生默认 (off)',
  custom: '自定义 (custom)',
}

const OPTION_ALIASES = {
  whale: 'runningWhale',
  runningwhale: 'runningWhale',
  shimmer: 'textShimmer',
  textshimmer: 'textShimmer',
  glow: 'sessionGlow',
  sessionglow: 'sessionGlow',
  dot: 'stateDot',
  spinner: 'stateDot',
  statedot: 'stateDot',
  blur: 'backdropBlur',
  backdropblur: 'backdropBlur',
  vibrancy: 'sidebarVibrancy',
  sidebarvibrancy: 'sidebarVibrancy',
  extra: 'extraAnimations',
  extraanimations: 'extraAnimations',
  freeze: 'freezeAllAnimations',
  freezeall: 'freezeAllAnimations',
  all: 'freezeAllAnimations',
  animations: 'freezeAllAnimations',
}

function formatStatus(config, filePath) {
  const activeCount = countActiveOptimizations(config)
  const lines = [
    `🔋 前台节能降耗状态 (dsh-power-saver)`,
    `- 当前档位：${PRESET_LABEL[config.preset] ?? config.preset}（已配置 ${activeCount}/${OPTION_KEYS.length} 项优化）`,
    `- 鲸鱼尾 APNG 遮罩 (runningWhale)：${config.runningWhale === 'static' ? '✅ 静态 SVG（零光栅化）' : '⚪ 原生 20fps APNG'}`,
    `- 扫光文字 (textShimmer)：${config.textShimmer === 'off' ? '✅ 已关闭' : config.textShimmer === 'low-fps' ? '🟡 低帧 5fps' : '⚪ 原生 32fps'}`,
    `- 会话面板边框跑马灯 (sessionGlow)：${config.sessionGlow === 'off' ? '✅ 已关闭' : '⚪ 原生 120Hz'}`,
    `- 运行加载圈 (stateDot)：${config.stateDot === 'off' ? '✅ 全静态' : config.stateDot === 'low-fps' ? '🟡 降频 8fps' : '⚪ 原生 120Hz'}`,
    `- 40px 浮层高斯模糊 (backdropBlur)：${config.backdropBlur ? '✅ 已关闭' : '⚪ 原生开启'}`,
    `- macOS 侧栏毛玻璃压平 (sidebarVibrancy)：${config.sidebarVibrancy ? '✅ 已压平（纯色不透明）' : '⚪ 保留原生毛玻璃'}`,
    `- 次要脉冲与进度流 (extraAnimations)：${config.extraAnimations ? '✅ 已关闭' : '⚪ 原生开启'}`,
    `- 全量动画冻结 (freezeAllAnimations)：${config.freezeAllAnimations ? '✅ CSS 动画/过渡与首页 Canvas 已冻结' : '⚪ 未启用'}`,
    `- 配置文件：${filePath}`,
    ``,
    `💡 快捷切换：`,
    `- /power eco：节能平衡（推荐，关 APNG/扫光/跑马灯与 WAAPI/40px 模糊/新增次要脉冲，加载圈降频 8fps）`,
    `- /power ultra：极致续航（全部静态 + 全量动画冻结 + 压平 macOS 侧栏与浮层模糊）`,
    `- /power off：恢复 DSH 原生渲染（便于对比功耗）`,
    `- /power toggle <whale|shimmer|glow|dot|blur|vibrancy|extra|freeze>：切换单项`,
  ]
  return lines.join('\n')
}

/**
 * Register human-facing slash commands for the chat composer.
 * @param ctx - Cordis context.
 * @param store - power-saver config store.
 * @returns disposer unregistering the commands.
 */
export function registerCommands(ctx, store) {
  const commands = serviceOf(ctx, 'commands')
  if (!commands || typeof commands.register !== 'function') {
    return () => {}
  }

  const run = async (invocation) => {
    const rawInput = invocation?.rawInput?.trim() ?? ''
    const args = rawInput.split(/\s+/).filter(Boolean)
    const action = args[0]?.toLowerCase() ?? 'status'

    if (action === 'status') {
      return { kind: 'success', text: formatStatus(store.get(), store.filePath) }
    }

    if (PRESET_NAMES.includes(action)) {
      const next = await store.setPreset(action)
      return {
        kind: 'success',
        text: `✅ 已切换至 ${PRESET_LABEL[next.preset]}（已保存并广播；已连接页面会更新样式层，未连接页面在刷新或重连后应用）。\n\n${formatStatus(next, store.filePath)}`,
      }
    }

    if (action === 'toggle') {
      const rawKey = args[1]?.toLowerCase()
      const key = rawKey ? OPTION_ALIASES[rawKey] : undefined
      if (!key) {
        return {
          kind: 'error',
          text: '请指定要切换的优化项：whale | shimmer | glow | dot | blur | vibrancy | extra | freeze',
        }
      }
      const current = store.get()
      const nextVal = nextValueForOption(key, current[key])
      const next = await store.update({ [key]: nextVal })
      return {
        kind: 'success',
        text: `✅ 已将 ${key} 切换为 ${String(nextVal)}（当前档位：${PRESET_LABEL[next.preset]}，已保存并广播）。`,
      }
    }

    return {
      kind: 'error',
      text: `未知参数：${action}\n可用参数：status | eco | ultra | off | toggle <option>`,
    }
  }

  const handler = async (invocation) => {
    try {
      return await run(invocation)
    } catch (error) {
      return { kind: 'error', text: `❌ 保存失败，配置保持不变：${error?.message ?? String(error)}` }
    }
  }

  const unregPower = commands.register({
    definitionId: 'dsh-power-saver:power',
    name: 'power',
    description: '前台节能降耗管理：查看状态或切换 eco / ultra / off 节能档位',
    input: { hint: 'status | eco | ultra | off | toggle <option>' },
    handler,
  })

  const unregEco = commands.register({
    definitionId: 'dsh-power-saver:eco',
    name: 'eco',
    description: '/power 的别名：查看状态或切换 eco / ultra / off 节能档位',
    input: { hint: 'status | eco | ultra | off | toggle <option>' },
    handler,
  })

  return () => {
    unregPower?.()
    unregEco?.()
  }
}
