// vendored from ONEGAYI/vsidian@f588c4f9af089d8c4bbc92a27720903dc4c4cdb9 — src/shared/rendererExecution.ts
// 类型快照：由 scripts/vendorSdkTypes.mjs 自动生成——仅保留类型声明与被
// 类型引用的常量，值级导出（校验函数、运行时数据）已剥离。不要手改；
// re-vendor：npm run vendor:sdk（升级锚定提交改脚本 DEFAULT_COMMIT 后重跑）。

import type { AddonReferenceFailure, AddonRendererSource } from './rendererReferences'

/** 由组件宿主在 setup 时固定。不从工作区设置、围栏或页面接收命令行。 */
export interface AddonProgramProfile {
  readonly args: readonly string[]
  /** 相对于程序目录的安装文件白名单，使用 /。最多上行两级，不能越过安装根。 */
  readonly runtime?: readonly string[]
  /** 工具自有的搜索路径变量。值相对于私有安装副本根，. 表示副本根；不能改系统环境。 */
  readonly runtimePaths?: Readonly<Record<string, readonly string[]>>
  /** 仅 Windows：兼容会枚举程序所在盘符各级祖先的工具。临时别名由宿主分配。 */
  readonly windowsRuntimeAlias?: true
}

export interface AddonExecutionJob {
  /** 初始输入供各步骤共用。reference 仍按来源和读取授权逐项核验。 */
  readonly inputs: readonly AddonExecutionInput[]
  readonly steps: readonly AddonExecutionStep[]
  /** 每个程序的时限，默认 30 秒，上限 60 秒。 */
  readonly timeoutMs?: number
}

export type AddonExecutionResult = { diagnostics: readonly AddonExecutionDiagnostic[] } & (
  | { status: 'ok'; outputs: readonly { name: string; bytes: Uint8Array }[]; engineKey?: string }
  | { status: AddonExecutionFailure; tool?: string; reference?: string }
)

export interface AddonRendererExecution {
  /** 静默检查各程序的路径、身份与已有授权，不启动程序。 */
  query(source: AddonRendererSource, tools: readonly string[]): Promise<AddonExecutionQuery>
  /** 不给 event 则始终静默。申请须在当前挂载内的可信点击/确认键回调中同步发起。 */
  run(source: AddonRendererSource, job: AddonExecutionJob, options?: {
    event?: Event; signal?: AbortSignal
  }): Promise<AddonExecutionResult>
}

export type AddonExecutionInput = { readonly name: string } & (
  | { readonly text: string }
  | { readonly bytes: Uint8Array }
  | { readonly reference: string }
)

export interface AddonExecutionStep {
  /** setup.tools.register 登记的名称，不是路径。 */
  readonly tool: string
  /** 本步允许交给后续工具及调用者的顶层文件。 */
  readonly outputs: readonly string[]
}

export type AddonExecutionFailure = AddonReferenceFailure | 'restricted' | 'unconfigured' | 'unavailable'
  | 'timeout' | 'cancelled' | 'error' | 'limit' | 'missing-output'

/** engineKey 是已获持久授权的程序链分区。缓存命中前仍须重新查询，并验证全部文件依赖。 */
export type AddonExecutionQuery = { status: 'allowed'; engineKey?: string } | { status: AddonExecutionFailure; tool?: string }

export interface AddonExecutionDiagnostic {
  tool: string
  exitCode?: number
  stdout: string
  stderr: string
}
