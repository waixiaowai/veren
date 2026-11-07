/**
 * Install verification: equipment must stand for a real installed package, not a
 * free-form `artifact://` string. The registry resolves one install reference to
 * a package directory under a profile's `node_modules` and requires a readable
 * `package.json`; a missing package is a refusal, not a warning.
 *
 * 安装校验：装备必须代表真实已安装的包，而不是任意 `artifact://` 文本。注册表把安装引用解析到 profile
 * `node_modules` 下的包目录，并要求存在可读的 `package.json`；缺包是拒绝，不是警告。
 *
 * @module @veren/game-character/install
 */

import { existsSync } from 'node:fs'
import { join } from 'node:path'

/** The seam the character book uses to verify an install reference. 角色簿校验安装引用的接缝。 */
export interface InstallRegistry {
  /**
   * Whether one install reference resolves to an installed package.
   * @param installRef - a package name, optionally prefixed with `plugin:` or `package:`.
   * @returns true when the package is installed.
   */
  isInstalled(installRef: string): boolean
}

/** Strip the optional prefix and reject an empty package name. 去掉可选前缀并拒绝空包名。 */
export function packageNameOf(installRef: string): string {
  const trimmed = installRef.trim()
  const name = trimmed.startsWith('plugin:')
    ? trimmed.slice('plugin:'.length)
    : trimmed.startsWith('package:') ? trimmed.slice('package:'.length) : trimmed
  return name.trim()
}

/** A registry over one profile's `node_modules` directory. 建在一个 profile `node_modules` 目录上的注册表。 */
export class LocalInstallRegistry implements InstallRegistry {
  /**
   * @param root - the profile's node_modules directory.
   */
  constructor(readonly root: string) {}

  /** Whether one reference names an installed package. 某个引用是否指向已安装的包。 */
  isInstalled(installRef: string): boolean {
    const name = packageNameOf(installRef)
    if (name === '' || name.includes('..') || name.startsWith('/') || name.includes('\\')) return false
    return existsSync(join(this.root, name, 'package.json'))
  }
}
