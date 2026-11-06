/**
 * The agent-person storage domains: persons and session bindings.
 * agent-person 的存储域：人与会话绑定。
 *
 * Two domains because their growth curves differ: a deployment holds dozens of
 * small person records, while bindings accumulate one row per session and are
 * individually disposable.
 * 拆两个域是因为增长曲线不同：人只有几十条小记录；绑定每次会话一行、长期累积。
 */

import { z } from 'zod';
import { defineDomain, domainTable } from '@deepseek-ai/dsh-storage-domain';
import type { AgentPersonView, AgentSessionBinding } from './protocol.js';

/** Zod schema of the durable person record. 人记录的 zod schema。 */
export const personSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(120),
  nickname: z.string().max(120).optional(),
  /** Profile-only; never enters the prompt. 仅资料页；不进提示词。 */
  age: z.number().int().min(0).max(150).optional(),
  /** URL only; http/https is enforced at the service layer. 仅 URL；协议白名单在服务层校验。 */
  avatarUrl: z.string().max(2048).optional(),
  story: z.string().max(4000).optional(),
  professions: z.array(z.string().min(1)).min(1),
  primaryProfession: z.string().min(1),
  departedAt: z.number().int().optional(),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
}) satisfies z.ZodType<Omit<AgentPersonView, 'id'> & { id: string }>;

/** Zod schema of the durable session-binding record. 会话绑定记录的 zod schema。 */
export const bindingSchema = z.object({
  sessionId: z.string().min(1),
  personId: z.string().min(1),
  professionId: z.string().min(1),
  source: z.enum(['explicit', 'policy']),
  boundAt: z.number().int(),
}) satisfies z.ZodType<Omit<AgentSessionBinding, 'personId'> & { personId: string; boundAt: number }>;

/**
 * The persons domain. Malformed records reject opening the domain (the
 * default `invalidRecords` policy): a silently dropped person is an invisible
 * identity change.
 * 人的存储域。坏记录默认拒绝打开域：悄悄丢一个人等于悄悄换了个身份。
 *
 * Domain and table names must match UNIT_NAME_RE, hence the underscores.
 * 域名与表名必须匹配 UNIT_NAME_RE，故用下划线。
 */
export const personDomain = defineDomain({
  name: 'agent_person',
  version: 1,
  tables: { persons: domainTable<string, z.infer<typeof personSchema>>(personSchema) },
});

/** The per-record bindings domain: one row per session, individually disposable. 每记录绑定域：一会话一行，可单独丢弃。 */
export const bindingDomain = defineDomain({
  name: 'agent_person_binding',
  version: 1,
  layout: 'per-record',
  tables: { bindings: domainTable<string, z.infer<typeof bindingSchema>>(bindingSchema) },
});

/** The person-domain name, for cross-plugin reads. 人员域名，供跨插件读取。 */
export const PERSON_DOMAIN_NAME = personDomain.name;

/** The binding-domain name, for cross-plugin reads. 绑定域名，供跨插件读取。 */
export const BINDING_DOMAIN_NAME = bindingDomain.name;

/** The table name holding persons. 存人的表名。 */
export const PERSON_TABLE_NAME = 'persons';

/** The table name holding bindings. 存绑定的表名。 */
export const BINDING_TABLE_NAME = 'bindings';
