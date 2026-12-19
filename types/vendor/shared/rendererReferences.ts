// vendored from ONEGAYI/vsidian@f588c4f9af089d8c4bbc92a27720903dc4c4cdb9 — src/shared/rendererReferences.ts
// 类型快照：由 scripts/vendorSdkTypes.mjs 自动生成——仅保留类型声明与被
// 类型引用的常量，值级导出（校验函数、运行时数据）已剥离。不要手改；
// re-vendor：npm run vendor:sdk（升级锚定提交改脚本 DEFAULT_COMMIT 后重跑）。

/** 平台签发的围栏实例句柄。仅原对象可用；不序列化、不可跨组件或跨挂载复用。 */
export interface AddonRendererSource {
  /** 本次挂载或取图的局部标识，不是可长期复用的缓存键。 */
  readonly id: string
}

/** 查询与读取共用的状态；只有已核准的读取能返回文件内容。 */
export type AddonReferenceFailure =
  | 'no-source' | 'expired' | 'permission-required' | 'denied' | 'not-found' | 'inaccessible' | 'too-large'

export type AddonReferenceRead = { status: 'allowed'; bytes: Uint8Array } | { status: AddonReferenceFailure }

/** 引用为执行宿主路径原文，不接受 URL。宿主确定来源、组件和可用范围。 */
export interface AddonRendererReferences {
  /** 静默检查；缺少越界授权时不探测目标。 */
  query(source: AddonRendererSource, reference: string): Promise<AddonReferenceQuery>
  /** 只用现有授权读取，不弹窗。 */
  read(source: AddonRendererSource, reference: string): Promise<AddonReferenceRead>
  /** 仅从本次挂载内的可信点击或确认按键同步调用。宿主确认后读取本次内容。 */
  request(source: AddonRendererSource, reference: string, event: Event): Promise<AddonReferenceRead>
  /** 挂载退场、换代或撤权时失效。失效后不可再复用已缓存的结果。 */
  onDidInvalidate(source: AddonRendererSource, listener: () => void): { dispose(): void }
  /** 在挂载中成功读取后，按引用原文订阅一项可持续访问的依赖。退场自动释放。 */
  watch?(source: AddonRendererSource, reference: string, listener: (change: AddonRendererDependencyChange) => void): { dispose(): void }
  /** 同一执行宿主、组件和来源笔记的稳定缓存分区。无有效来源返回 undefined；分区不代表读取许可。 */
  cachePartition?(source: AddonRendererSource): Promise<string | undefined>
}

export type AddonReferenceQuery = { status: 'allowed' } | { status: AddonReferenceFailure }

/** 屏外先作废结果；回到视口时以 visible: true 补送最近一次状态。恢复可读也属于 changed。 */
export interface AddonRendererDependencyChange {
  readonly kind: 'changed' | 'deleted' | 'inaccessible'
  readonly visible: boolean
}
