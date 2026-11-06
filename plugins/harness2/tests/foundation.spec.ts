/**
 * 基础层单测：命名空间解析、纯函数工具、配置 schema、结构化错误、内存产物源。
 * Foundation specs: namespace parsing, pure helpers, config schema, structured
 * errors, and the in-memory artifact source.
 *
 * 不依赖三个域实现，可独立并发通过（"单独跑才过的 spec 是缺陷"）。
 * Independent of the three domain implementations, safe under concurrent runs.
 *
 * @module @veren/harness2/tests/foundation
 */
import { describe, expect, it } from 'vitest'
import { Config } from '../src/config.ts'
import { Harness2Error, compareNeedsTwoUnits, runsRootNotConfigured } from '../src/errors.ts'
import {
  assertNever, byString, camelize, camelizeKeys, fnv1a, mean, parseJson,
  parseNamespace, round2, toMode, toTaskSlug,
} from '../src/util.ts'
import { DiskArtifactSource } from '../src/artifact-source.ts'
import { memorySource } from './helpers/memory-source.ts'
import type { TaskId } from '../src/types.ts'

describe('parseNamespace | 命名空间解析', () => {
  it('parses bench/substrate/mode/k/seed/tag | 解析全部维度', () => {
    expect(parseNamespace('lab-oc-agg2-s7-nightly')).toEqual({
      bench: 'lab', substrate: 'oc', subset: null, mode: 'agg', k: 2, seed: 7, tag: 'nightly',
    })
  })

  it('parses a bare namespace without seed or tag | 无种子无标签', () => {
    expect(parseNamespace('jb-cx-seq1')).toEqual({
      bench: 'jb', substrate: 'cx', subset: null, mode: 'seq', k: 1, seed: null, tag: '',
    })
  })

  it('rejects an invalid mode token | 拒绝非法 mode', () => {
    expect(parseNamespace('lab-oc-xxx2')).toBeNull()
    expect(parseNamespace('lab-oc-agg0')).toBeNull()
  })

  it('rejects unknown bench/substrate | 拒绝未知基准/执行器', () => {
    expect(parseNamespace('xx-oc-agg2')).toBeNull()
    expect(parseNamespace('lab-zz-agg2')).toBeNull()
  })
})

describe('pure helpers | 纯函数', () => {
  it('round2 keeps two decimals | 两位小数', () => {
    expect(round2(62.345)).toBe(62.35)
    expect(round2(12.4)).toBe(12.4)
  })

  it('mean returns null for an empty group | 空组返回 null（不补零）', () => {
    expect(mean([])).toBeNull()
    expect(mean([1, 2, 3])).toBe(2)
  })

  it('camelize / camelizeKeys convert only snake_case | 只转 snake_case', () => {
    expect(camelize('chosen_run_id')).toBe('chosenRunId')
    expect(camelizeKeys<{ chosenRunId: number }>({ chosen_run_id: 3 })).toEqual({ chosenRunId: 3 })
  })

  it('toTaskSlug folds slashes into double underscores | 折叠斜杠', () => {
    expect(toTaskSlug('dom/task' as TaskId)).toBe('dom__task')
  })

  it('parseJson rejects arrays and bad text | 拒绝数组与坏文本', () => {
    expect(parseJson('{"a":1}')).toEqual({ a: 1 })
    expect(parseJson('[1,2]')).toBeNull()
    expect(parseJson('{oops')).toBeNull()
  })

  it('toMode fails loud on unknown mode | 非法 mode 抛错', () => {
    expect(() => toMode('nope')).toThrow()
    expect(toMode('agg')).toBe('agg')
  })

  it('fnv1a is deterministic and order-sensitive | 指纹确定性且顺序敏感', () => {
    expect(fnv1a('abc')).toBe(fnv1a('abc'))
    expect(fnv1a('abc')).not.toBe(fnv1a('cba'))
  })

  it('byString is a stable comparator | 稳定比较器', () => {
    expect(['b', 'a', 'c'].sort(byString)).toEqual(['a', 'b', 'c'])
  })

  it('assertNever throws for an impossible value | 闭集收尾抛错', () => {
    expect(() => assertNever('impossible' as never)).toThrow()
  })
})

describe('Config schema | 配置 schema', () => {
  it('applies defaults for an empty config | 空配置套默认值', () => {
    const config = Config({} as never)
    expect(config.runsRoot).toBe('')
    expect(config.defaultLimit).toBe(50)
  })

  it('clamps an out-of-range page size | 越界分页被拒', () => {
    expect(() => Config({ runsRoot: '/x', defaultLimit: 500 } as never)).toThrow()
  })
})

describe('structured errors | 结构化错误', () => {
  it('carries a stable code and machine-readable fields | 稳定 code + 字段', () => {
    const error = compareNeedsTwoUnits()
    expect(error).toBeInstanceOf(Harness2Error)
    expect(error.code).toBe('COMPARE_NEEDS_TWO_UNITS')
    expect(error.name).toBe('Harness2Error')
  })

  it('runsRootNotConfigured fails loud | 未配置运行根 fail loud', () => {
    expect(runsRootNotConfigured().code).toBe('RUNS_ROOT_NOT_CONFIGURED')
  })
})

describe('ArtifactSource | 产物源', () => {
  it('memory source lists, reads and detects dirs | 内存源列表/读取/目录探测', async () => {
    const source = memorySource()
      .putJson('lab-oc-agg2/task-a/summary.json', { status: 'ok' })
      .put('lab-oc-agg2/task-a/.adapt_complete', '{}')
    expect((await source.listFiles()).map(f => f.path)).toEqual([
      'lab-oc-agg2/task-a/.adapt_complete',
      'lab-oc-agg2/task-a/summary.json',
    ])
    expect(await source.readText('lab-oc-agg2/task-a/summary.json')).toContain('"ok"')
    expect(await source.exists('lab-oc-agg2/task-a')).toBe(true)
    expect(await source.listDir('lab-oc-agg2/task-a')).toEqual(['.adapt_complete', 'summary.json'])
  })

  it('disk source exposes a stable root | 磁盘源暴露稳定 root', () => {
    expect(new DiskArtifactSource('/tmp/runs').root).toBe('/tmp/runs')
  })
})
