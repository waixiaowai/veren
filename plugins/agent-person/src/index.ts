/**
 * @veren/agent-person - the agent-person host plugin.
 * @veren/agent-person - 智能体"人"宿主插件。
 *
 * Persists persons and session bindings in dsh storage domains, binds every
 * created agent to one person before its first turn through the awaited
 * `agent/created` serial event, and injects the identity into the rendered
 * system prompt. It never writes session events and never touches the
 * SessionHeader, so a stock reader always accepts the logs it takes part in.
 * 在 dsh 存储域持久化人与会话绑定；经被 await 的 `agent/created` serial 事件在首回合前
 * 把每个新建 agent 绑到一个人，并把身份注入渲染出的系统提示词。不写会话事件、不动
 * SessionHeader，因此官方 reader 始终接受它参与的日志。
 */

import type { Context } from '@deepseek-ai/cordis';
import z from '@deepseek-ai/schemastery';
import { AgentPersonService, AgentPersonServiceToken } from './service.js';
// 类型-only：拉取 dsh 各面的 declaration merging（ctx.storageDomain、ctx.systemPrompt、ctx.agents）。
// type-only: pull the declaration merges of the dsh faces (storageDomain, systemPrompt, agents).
import type {} from '@deepseek-ai/dsh-storage-domain';
import type {} from '@deepseek-ai/dsh-system-prompt';

export { AgentPersonToken, AgentPersonError, AGENT_PERSON_SERVICE, PERSON_OWNER_PREFIX, personOwnerRef } from './protocol.js';
export type { AgentPerson, AgentPersonId, AgentPersonView, AgentPersonInput, AgentPersonPatch, AgentSessionBinding } from './protocol.js';
export { AgentPersonService, AgentPersonServiceToken } from './service.js';
export type { AgentPersonConfig } from './service.js';
export { personDomain, bindingDomain, PERSON_DOMAIN_NAME, BINDING_DOMAIN_NAME, PERSON_TABLE_NAME, BINDING_TABLE_NAME } from './domain.js';

/** 服务令牌：兼作插件显示名。 The service token, doubling as the display name. */
export { AgentPersonServiceToken as name };

/** 硬依赖只有 storageDomain；agents/agentPresets 经 ctx.get 读（可选增强）。 */
export const inject = ['storageDomain'] as const;

/** 本插件提供 AgentPerson 服务。 This plugin provides the AgentPerson service. */
export const provide = [AgentPersonServiceToken] as const;

/** 归一化配置。 The normalized plugin config. */
export interface Config {
  /** 会话未指名人时是否按策略自动绑定。 Whether policy binding runs when a session names no person. */
  autoBind: boolean;
  /** 职业无默认人时的兜底人 id。 The fallback person id when the profession has no default. */
  defaultPerson: string | undefined;
  /** 故事是否进提示词。 Whether the story enters the prompt. */
  injectStory: boolean;
  /** 年龄是否进提示词；默认 false（年龄只进资料页）。 Whether age enters the prompt; default false (profile-only). */
  injectAge: boolean;
  /** 头像 URL 最大长度。 The avatar URL max length. */
  avatarMaxChars: number;
  /** 故事最大字符数。 The story max chars. */
  storyMaxChars: number;
}

/** 配置 schema。 The config schema. */
export const Config: z<Config> = z.object({
  autoBind: z.boolean().default(true),
  defaultPerson: z.string(),
  injectStory: z.boolean().default(true),
  injectAge: z.boolean().default(false),
  avatarMaxChars: z.number().default(2048),
  storyMaxChars: z.number().default(4000),
});

/**
 * 装配：以配置实例化服务。所有注册（域、事件、注入面）都在服务内部走 ctx.effect，
 * 卸载随 fiber 逆序清理。
 * Apply: instantiate the service with the config. Every registration (domains,
 * event, prompt face) rides ctx.effect inside the service and tears down with
 * the fiber in reverse order.
 */
export const apply = async (ctx: Context, config: Config): Promise<void> => {
  // await 服务 fiber：[Service.init] 打开存储域是异步的，不 await 的话插件装完时
  // 服务可能还没就绪。await the service fiber: [Service.init] opens the storage
  // domains asynchronously, so the plugin would otherwise settle before readiness.
  await ctx.plugin(AgentPersonService, {
    autoBind: config.autoBind,
    defaultPerson: config.defaultPerson === undefined || config.defaultPerson.trim() === '' ? undefined : config.defaultPerson.trim(),
    injectStory: config.injectStory,
    injectAge: config.injectAge,
  });
};
