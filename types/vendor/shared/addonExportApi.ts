// vendored from ONEGAYI/vsidian@f588c4f9af089d8c4bbc92a27720903dc4c4cdb9 — src/shared/addonExportApi.ts
// 类型快照：由 scripts/vendorSdkTypes.mjs 自动生成——仅保留类型声明与被
// 类型引用的常量，值级导出（校验函数、运行时数据）已剥离。不要手改；
// re-vendor：npm run vendor:sdk（升级锚定提交改脚本 DEFAULT_COMMIT 后重跑）。

import type { AddonReferenceRead } from './rendererReferences'
import type { AddonExecutionJob, AddonExecutionResult } from './rendererExecution'

export interface AddonExportConvertersContextApi {
  readonly supportsPreflight?: true
  register(declaration: AddonExportConverterDeclaration): { dispose(): void }
}

export interface AddonExportConverterDeclaration {
  readonly id: string
  readonly title: string
  readonly kind: 'embed-file' | 'code-fence'
  readonly languages?: readonly string[]
  /** 仅供 embed-file：小写、带点的文件后缀，可包含多段（如 '.excalidraw.md'）。 */
  readonly extensions?: readonly string[]
  matches?(target: AddonExportEmbedTarget): boolean
  readonly formats: readonly AddonExportFormat[]
  /** 仅供 code-fence；选择加入 Markdown 与 PDF 的批量预检。 */
  preflight?(request: AddonExportPreflightRequest, signal: AbortSignal): AddonExportNeeds | Promise<AddonExportNeeds>
  createSession(signal: AbortSignal): Promise<AddonExportConverterSession> | AddonExportConverterSession
}

/** 同一扩展宿主中的导出转换提供者契约。 */
export type AddonExportFormat = 'svg' | 'png'

export interface AddonExportEmbedTarget {
  readonly kind: 'embed-file'
  readonly fsPath: string
  readonly relPath: string
  readonly ext: string
  readonly text: string
  /** 平台已知类型提示（例如 'excalidraw'）。 */
  readonly detectedKind?: string
}

export interface AddonExportPreflightRequest {
  readonly target: AddonExportCodeFenceTarget
  readonly format: AddonExportFormat
  readonly theme: AddonExportTheme
  readonly location: AddonExportLocation
}

/** 只声明本图需要的引用原文和 setup.tools 登记的程序名，不在预检时读文件或运行工具。 */
export interface AddonExportNeeds {
  readonly reads?: readonly string[]
  readonly tools?: readonly string[]
}

export interface AddonExportConverterSession {
  convert(request: AddonExportConvertRequest, signal: AbortSignal): Promise<AddonExportConvertResult>
  dispose(): void | Promise<void>
}

export type AddonExportTheme = 'light' | 'dark'

export interface AddonExportCodeFenceTarget {
  readonly kind: 'code-fence'
  readonly language: string
  readonly info: string
  readonly source: string
  readonly notePath: string
}

/** 对应本次导出固定输入中的一个围栏。from 为原笔记 LF 全文中的 UTF-16 偏移。 */
export interface AddonExportLocation {
  readonly purpose: 'markdown' | 'pdf'
  readonly version: string | number
  readonly from: number
}

export interface AddonExportConvertRequest {
  readonly target: AddonExportTarget
  readonly format: AddonExportFormat
  readonly theme: AddonExportTheme
  /** 仅选择加入预检的围栏转换器收到。 */
  readonly location?: AddonExportLocation
  readonly output?: AddonExportOutput
}

export type AddonExportConvertResult =
  | { readonly ok: true; readonly format: AddonExportFormat; readonly bytes: Uint8Array; readonly alt?: string }
  | { readonly ok: false; readonly reason: string }

export type AddonExportTarget = AddonExportEmbedTarget | AddonExportCodeFenceTarget

/** 只在此次 convert 返回前有效；使用宿主核定的实际来源，不会触发逐图授权。 */
export interface AddonExportOutput {
  read(reference: string): Promise<AddonReferenceRead>
  run(job: AddonExecutionJob): Promise<AddonExecutionResult>
}
