// vendored from ONEGAYI/vsidian@f588c4f9af089d8c4bbc92a27720903dc4c4cdb9 — src/shared/addonTools.ts
// 类型快照：由 scripts/vendorSdkTypes.mjs 自动生成——仅保留类型声明与被
// 类型引用的常量，值级导出（校验函数、运行时数据）已剥离。不要手改；
// re-vendor：npm run vendor:sdk（升级锚定提交改脚本 DEFAULT_COMMIT 后重跑）。

import type { AddonProgramProfile } from './rendererExecution'

/** #801 只报告路径状态，不是程序的执行许可。 */
export interface AddonToolState {
  readonly tool: string
  readonly host: string
  readonly remote: boolean
  readonly status: 'unconfigured' | 'available' | 'unavailable' | 'changed'
  /** 保存过的完整路径。程序不再可用时保留，方便更正。 */
  readonly path?: string
  /** 路径已核验，但登记的某项运行文件缺失或不可用；只报告清单中的相对名称。 */
  readonly missingRuntime?: string
}

/** 宿主的 setup 代次内有效。手动停用不影响配置；不接受工作区路径、参数或命令行。 */
export interface AddonToolManager {
  /** 不带目录和扩展名的程序名；重复、非法或代次已释放时拒绝。 */
  register(tool: string, profile?: AddonProgramProfile): boolean
  /** 按已核验的执行机程序路径补充相对安装文件。保存、检查时 refresh 为 true。
   * 与固定项合并后共用路径、数量和大小限制；结果以及文件身份参与授权。 */
  registerDynamic?(tool: string, profile: AddonProgramProfile,
    resolveRuntime: (path: string, refresh: boolean) => Promise<readonly string[]>): boolean
  /** 复核本宿主已保存的路径和登记的运行文件。未登记或已释放时返回 undefined。 */
  check(tool: string): Promise<AddonToolState | undefined>
  /** 设置页保存或重新检测后通知。 */
  onChanged(listener: (state: AddonToolState) => void): { dispose(): void }
}
