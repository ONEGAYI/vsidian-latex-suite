// vendored from ONEGAYI/vsidian@f588c4f9af089d8c4bbc92a27720903dc4c4cdb9 — src/shared/addonCallouts.ts
// 类型快照：由 scripts/vendorSdkTypes.mjs 自动生成——仅保留类型声明与被
// 类型引用的常量，值级导出（校验函数、运行时数据）已剥离。不要手改；
// re-vendor：npm run vendor:sdk（升级锚定提交改脚本 DEFAULT_COMMIT 后重跑）。

export interface AddonCalloutsFacet {
  register(declaration: AddonCalloutDeclaration): AddonCalloutRegistration
}

export interface AddonCalloutDeclaration {
  readonly id: string
  /** 十六进制 CSS 色、0–255 RGB 三元组或 var(--变量名)。 */
  readonly color: string
  /** 随包 Lucide 标识或 SVG 字符串（在显示处净化）。 */
  readonly icon: string
  readonly aliases?: readonly string[]
  readonly nameZh?: string
}

export type AddonCalloutRegistration =
  | { readonly ok: true; dispose(): void }
  | { readonly ok: false; readonly reason: 'invalid-declaration' | 'reserved-name' | 'duplicate-id' | 'alias-conflict' | 'released' }
