// vendored from ONEGAYI/vsidian@f588c4f9af089d8c4bbc92a27720903dc4c4cdb9 — src/shared/addonSettingsContextApi.ts
// 类型快照：由 scripts/vendorSdkTypes.mjs 自动生成——仅保留类型声明与被
// 类型引用的常量，值级导出（校验函数、运行时数据）已剥离。不要手改；
// re-vendor：npm run vendor:sdk（升级锚定提交改脚本 DEFAULT_COMMIT 后重跑）。

import type { AddonLocalizedText } from './addonSettings'

/** 仅编辑器页。由用户操作触发；目标限定本组件已注册的定义或分组。 */
export interface AddonSettingsNavigationFacet {
  /** true 仅表示已发送；宿主仍会复核代次和目标，成功定位后才显示提示。 */
  open(target: AddonSettingsLocateTarget, toast?: AddonSettingsToast): boolean
}

/** 设置页上下文面（仅设置页提供；编辑器页为 undefined） */
export interface AddonSettingsContextFacet {
  /** 当前作用域快照（拉取式——重复读取同代次内一致，页面级当前值） */
  scopeState(): AddonSettingsScopeSnapshot
  /** 订阅作用域/工作区状态变化；返回退订函数（重复退订无害） */
  onScopeChange(listener: (state: AddonSettingsScopeSnapshot) => void): () => void
  /** 当前未消费的定位目标（null = 无挂起目标） */
  locateTarget(): AddonSettingsLocateTarget | null
  /** 订阅定位目标交付：订阅时如有挂起目标先回放一次（补投），此后每次
   *  交付（含 null 清除）通知；返回退订函数（重复退订无害） */
  onLocateTarget(listener: (target: AddonSettingsLocateTarget | null) => void): () => void
  /** #792 自绘页切好页签、挂好控件后传回原目标对象与本页元素。平台展开
   *  details、滚动、高亮并按需提示；非当前、重复或不可见的落点返回 false。 */
  revealTarget?(target: AddonSettingsLocateTarget, element: HTMLElement): boolean
}

/** 作用域快照：当前生效的作用范围标签 + 工作区在场状态 */
export interface AddonSettingsScopeSnapshot {
  /** 平台作用域标签的当前选中值（user = 用户默认层；workspace = 当前工作区层） */
  readonly scope: 'user' | 'workspace'
  /** 宿主是否打开了工作区（false 时工作区层不可用——组件据此呈现明确状态） */
  readonly hasWorkspace: boolean
}

/** 搜索定位目标（全局设置搜索命中定义/分组后交给自绘页的落点） */
export interface AddonSettingsLocateTarget {
  /** def = 设置定义键；group = 设置分组键（与平台注册的 keys 同空间） */
  readonly kind: 'def' | 'group'
  readonly key: string
}

/** 组件自有文案，按目标设置页的生效语言选值。 */
export interface AddonSettingsToast {
  readonly severity: 'neutral' | 'warning' | 'error'
  readonly text: AddonLocalizedText
}
