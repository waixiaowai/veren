/**
 * Economy attach timing: the runner starts before the character service exists, so the
 * wiring must wait for `gameCharacter` instead of giving up once. These cases boot the
 * runner without a character, prove it only logs waiting, then let the service appear and
 * prove the wiring attaches, installs the license seams and refreshes drafts.
 *
 * 经济接线时机：运行器先于角色服务启动，因此接线必须等 `gameCharacter` 出现，而不是一次失败就放弃。这些用例
 * 先不带角色启动运行器，证明它只记等待；再让服务出现，证明接线完成、license 接缝装上并刷新了草稿。
 *
 * @module @veren/game-runner/tests/economy-attach
 */

import { afterEach, describe, expect, it } from 'vitest'
import { licenseSeamsOf } from '../src/license-scope.ts'
import { bootHost, FakeCharacterService, FakeLoaderService, wait } from './host.ts'

afterEach(() => {
  /* The seams are process-wide once attached; every case clears them. 接缝装上后是进程级的；每例都清掉。 */
  void import('../src/license-scope.ts').then(module => { module.installLicenseSeams(undefined) })
})

describe('economy attach timing', () => {
  it('waits for gameCharacter and attaches once it appears', async () => {
    const host = await bootHost({ withoutCharacter: true, withoutLicenseSeams: true })
    try {
      expect(host.state.refreshCalls).toBe(0)
      expect(licenseSeamsOf()).toBeUndefined()

      await host.ctx.plugin(FakeLoaderService).await()
      await host.ctx.plugin(FakeCharacterService, host.state).await()
      await wait(30)

      expect(host.state.refreshCalls).toBeGreaterThan(0)
      expect(host.state.factsPort).toBeDefined()
      expect(lockSeamsInstalled()).toBe(true)
    } finally {
      await host.cleanup()
    }
  })

  it('does not crash while gameCharacter never appears', async () => {
    const host = await bootHost({ withoutCharacter: true, withoutLicenseSeams: true })
    try {
      await wait(20)
      expect(host.state.refreshCalls).toBe(0)
      expect(licenseSeamsOf()).toBeUndefined()
    } finally {
      await host.cleanup()
    }
  })

  it('still attaches when the draft refresh refuses, containing the failure', async () => {
    const host = await bootHost({ withoutCharacter: true, withoutLicenseSeams: true })
    try {
      host.state.refreshFails = true
      await host.ctx.plugin(FakeLoaderService).await()
      await host.ctx.plugin(FakeCharacterService, host.state).await()
      await wait(30)
      expect(host.state.refreshCalls).toBeGreaterThan(0)
      expect(lockSeamsInstalled()).toBe(true)
    } finally {
      await host.cleanup()
    }
  })
})

/** Whether the license seams are installed right now. 当前是否已安装 license 接缝。 */
function lockSeamsInstalled(): boolean {
  return licenseSeamsOf() !== undefined
}
