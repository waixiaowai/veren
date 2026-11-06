/**
 * @veren/harness2 插件配置（AGENTS.md：插件必须用 schemastery 定义 config）。
 * 配置只声明「去哪读」与「页面默认分页」，绝不携带任何口径事实——
 * 口径（bench/substrate/mode/k/seed）一律来自运行根产物 config.json。
 *
 * @veren/harness2 plugin config (AGENTS: config must use schemastery).
 * Config declares only "where to read" and the default page size; it never
 * carries caliber facts — those come from the runs-root config.json.
 *
 * @module @veren/harness2/config
 */
import z from '@deepseek-ai/schemastery'

/** 归一化后的插件配置 / normalized plugin config. */
export interface Config {
  /** 运行根目录绝对路径（唯一事实来源）/ absolute runs-root path. */
  runsRoot: string
  /** 列表默认分页（1–200）/ default list page size (1–200). */
  defaultLimit: number
}

/** 配置 schema / config schema (schemastery). */
export const Config: z<Config> = z.object({
  runsRoot: z.string().default('').description('Absolute runs-root path; empty disables scanning / 运行根绝对路径，留空禁用扫描'),
  defaultLimit: z.number().min(1).max(200).default(50).description('Default page size for list queries / 列表查询默认分页'),
})
