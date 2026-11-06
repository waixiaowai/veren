/**
 * CLI entry for the UT trial pack: seed the stable node's economy database and
 * print the URLs + record sheet the facilitator needs.
 *
 * Run it with the Web host stopped (one writer is simpler to reason about), then
 * start the host again and hand the tester the printed URLs. The pack is also
 * written as JSON next to the database so a scripted sheet can read it.
 *
 * UT 试跑包的命令行入口：向稳定节点的经济库播种，并打印主持者需要的 URL 与记录表。
 *
 * 建议在 Web 宿主停止时运行（单写者更容易推理），然后重新启动宿主，把打印出的 URL 交给测试者。试跑包也会以
 * JSON 写到数据库旁边，供脚本化记录表读取。
 *
 * @module @veren/economy/scripts/seed-trial
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { DataSource } from '@veren/orm'
import * as ormPlugin from '@veren/orm/cordis'
import '@veren/orm/driver/sqlite'
import { ECONOMY_ENTITIES } from '@veren/economy-store'
import EconomyService from '@veren/economy'
import { packIsUsable, seedTrial } from './trial-seed.mjs'

/** The database the stable node's economy service opens. 稳定节点经济服务打开的数据库。 */
const databaseFile = process.argv[2] ?? join(process.env.DSH_HOME ?? process.cwd(), 'economy.sqlite')

/**
 * The pack file next to the database, reused across reruns.
 * @param file - the database file.
 * @returns the pack path.
 */
function packPathOf(file) {
  return join(dirname(file), 'usability-trial-pack.json')
}

/**
 * Read the previous pack when the file exists and parses.
 * @param file - the database file.
 * @returns the pack, or undefined when there is none.
 */
export function readPack(file) {
  const path = packPathOf(file)
  if (!existsSync(path)) return undefined
  try {
    return JSON.parse(readFileSync(path, 'utf8'))
  } catch {
    return undefined
  }
}

/**
 * Wait for one plugin fiber to settle.
 * @param fiber - the plugin fiber.
 */
async function settle(fiber) {
  await fiber.await()
}

/** Compose the service over the given database, seed it, then release everything. 在给定库上组合服务、播种、释放。 */
async function main() {
  const source = new DataSource({
    type: 'sqlite', filename: databaseFile, entities: [...ECONOMY_ENTITIES], synchronize: true,
  })
  await source.initialize()
  const ctx = new Context()
  const ormFiber = ctx.plugin(ormPlugin, { dataSource: source, autoInitialize: false })
  await settle(ormFiber)
  const economyFiber = ctx.plugin(EconomyService, { autoSync: true })
  try {
    await settle(economyFiber)
    const previous = readPack(databaseFile)
    let pack
    let reused = false
    if (previous !== undefined && process.argv.includes('--fresh') === false && await packIsUsable(ctx.economy, previous)) {
      pack = previous
      reused = true
    } else {
      pack = await seedTrial(ctx.economy)
      writeFileSync(packPathOf(databaseFile), `${JSON.stringify(pack, null, 2)}\n`, 'utf8')
    }
    process.stdout.write(reused
      ? `trial pack reused: ${packPathOf(databaseFile)}\n`
      : `trial pack written: ${packPathOf(databaseFile)}\n`)
    process.stdout.write(`\nParticipants / 参与者\n`)
    for (const [name, value] of Object.entries(pack.parties)) {
      process.stdout.write(`  ${name}: personId=${value.personId} controllerId=${value.controllerId}\n`)
    }
    process.stdout.write(`\nPages (open in the Web GUI) / 页面（在 Web GUI 打开）\n`)
    for (const [name, url] of Object.entries(pack.urls)) process.stdout.write(`  ${name}: ${url}\n`)
    process.stdout.write(`\nQuests: open=${pack.quests.open} claimed=${pack.quests.claimed}\n`)
    process.stdout.write(`Listing: ${String(pack.listingId)}\nDraft craft: ${String(pack.draftCraftId)}\n`)
    process.stdout.write(`\nRecord sheet template: docs/economy/usability-trial.md\n`)
  } finally {
    await economyFiber.dispose()
    await ormFiber.dispose()
    await source.destroy()
  }
}

main().catch(error => {
  process.stderr.write(`seed-trial failed: ${error instanceof Error ? error.message : String(error)}\n`)
  process.exitCode = 1
})
