/**
 * The entity layer is a contract with the data dictionary, so these specs check
 * it the way a reader would: every table the design names exists, the idempotency
 * uniques are really declared, and names follow the portable convention.
 *
 * 实体层是与数据字典的契约，因此这些用例像读者那样检查它：设计点名的每张表都存在、
 * 幂等唯一约束真的被声明、命名符合可移植约定。
 */

import { describe, expect, it } from 'vitest'
import { ECONOMY_ENTITIES, ECONOMY_TABLES } from '../src/index.ts'

/** The tables the design and this package agree on. 设计与本包一致的物理表。 */
const EXPECTED_TABLES = [
  'economy_accounts', 'economy_approvals', 'economy_baselines', 'economy_candidates', 'economy_connectors',
  'economy_consumptions', 'economy_crafts', 'economy_deliveries', 'economy_entries', 'economy_explorations',
  'economy_holds', 'economy_licenses', 'economy_listings', 'economy_negotiations', 'economy_niches',
  'economy_orders', 'economy_parameters', 'economy_quests', 'economy_reputation', 'economy_settlements',
  'economy_trials', 'economy_transactions', 'economy_usage', 'economy_versions', 'economy_allowances',
  'economy_session_bindings',
  'economy_operator_reads',
].sort()

/**
 * Read one entity's declared unique constraints.
 * @param name - the entity name.
 * @returns the declared uniques as sorted column lists.
 */
function uniquesOf(name: string): readonly string[] {
  const schema = ECONOMY_ENTITIES.find(candidate => candidate.name === name)
  if (schema === undefined) throw new Error(`entity ${name} missing`)
  const uniques = schema.options.uniques ?? schema.options.indices ?? []
  return uniques.filter(entry => entry.unique === true).map(entry => [...entry.columns].sort().join(','))
}

describe('table coverage', () => {
  it('declares every table the design names', () => {
    expect([...ECONOMY_TABLES].sort()).toEqual(EXPECTED_TABLES)
  })

  it('never declares an identity table, because other packages own those', () => {
    for (const foreign of ['users', 'agent_person', 'accounts', 'persons', 'sessions']) {
      expect(ECONOMY_TABLES).not.toContain(foreign)
    }
  })

  it('gives every entity a stable name and a portable table name', () => {
    for (const schema of ECONOMY_ENTITIES) {
      expect(schema.name).toMatch(/^[A-Z][A-Za-z]+$/u)
      expect(schema.tableName).toMatch(/^[a-z][a-z_]+$/u)
    }
    expect(new Set(ECONOMY_ENTITIES.map(schema => schema.name)).size).toBe(ECONOMY_ENTITIES.length)
  })
})

describe('idempotency uniques', () => {
  it('makes money movements, quests, orders, crafts and approvals unique by business key', () => {
    expect(uniquesOf('EconomyTransaction')).toContain('business_key')
    expect(uniquesOf('EconomyQuest')).toContain('idempotency_key')
    expect(uniquesOf('EconomyOrder')).toContain('idempotency_key')
    expect(uniquesOf('EconomyCraft')).toContain('idempotency_key')
    expect(uniquesOf('EconomyApproval')).toContain('action_key')
    expect(uniquesOf('EconomyConsumption')).toContain('execution_id')
  })

  it('makes the final settlement and the delivery one per quest', () => {
    expect(uniquesOf('EconomySettlement')).toEqual(['quest_id'])
    expect(uniquesOf('EconomyDelivery')).toEqual(['quest_id'])
  })

  it('makes one license per order line and one account per owner', () => {
    expect(uniquesOf('EconomyLicense')).toContain('order_id,version_id')
    expect(uniquesOf('EconomyAccount')).toContain('owner_id,owner_kind')
  })
})
