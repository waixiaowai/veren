/** @jsxRuntime automatic @jsxImportSource @veren/prompt-core */
/**
 * 页面公共框架：标题、用途、本页工具、主体状态与四态说明。
 *
 * 正文是打开时刻的静态框——数据随后以一条消息送达（首屏读取由组件体的 effect
 * 发起）；框架从不留白，也从不假装已经拿到数据。
 * The shared page frame: title, purpose, this page's tools, the actor state and
 * the four-state note.
 *
 * The body is the open-time static frame — data follows as one message (the
 * body's effect starts the first-screen read); the frame is never blank and never
 * pretends the data already arrived.
 * @module @veren/economy-app/page-frame
 */
import type { ElementInput } from '@veren/prompt-core'
import type { Actor } from '@veren/economy'
import { externalName } from './runtime.ts'
import type { LocalToolName } from './tools.ts'

/** 页面框架的入参 / the page frame's props */
export interface PageFrameProps {
  /** 页面标题 / the page title */
  readonly title: string
  /** 一句话用途 / the one-line purpose */
  readonly summary: string
  /** 本页挂载的本地工具名 / the local tool names this page mounts */
  readonly tools: readonly LocalToolName[]
  /** 页面特定的注意事项 / page-specific notes */
  readonly notes: readonly string[]
  /** 页面会话提供的主体 / the actor the page session supplied */
  readonly actor: Actor | undefined
  /** 本页是否必须有主体（缺主体 = 整页 unavailable）/ whether this page needs an actor (absent = the page is unavailable) */
  readonly requiresActor: boolean
}

/** 主体状态行 / the actor-state line */
function actorLine(actor: Actor | undefined, requiresActor: boolean): string {
  if (actor !== undefined) {
    return `已收到主体 ${actor.personId}（控制主体 ${actor.controllerId}）——写工具只能替这个人动钱，主体不是工具参数。`
      + ` / acting person ${actor.personId}; writes only ever move this person's money.`
  }
  if (requiresActor) {
    return '此页未收到主体（URL 缺少 personId/controllerId）：本页整页如实显示 unavailable，不会编造任何数据——请从带主体参数的入口打开。'
      + ' / no actor on this page: it honestly renders unavailable and invents nothing.'
  }
  return '本页未收到主体（URL 缺少 personId/controllerId）：读面按公开事实读取，写工具会以 ECON_FORBIDDEN 拒绝。'
    + ' / no actor: reads stay public, writes refuse with ECON_FORBIDDEN.'
}

/** 页面框架组件 / the page frame component */
export function PageFrame(props: PageFrameProps): ElementInput {
  return (
    <>
      <h1>{props.title}</h1>
      <p>{props.summary}</p>
      <h2>本页工具 / Page tools</h2>
      <ul>
        {props.tools.map(local => <li key={local}><code>{externalName(local)}</code></li>)}
      </ul>
      <h2>行为主体 / Acting person</h2>
      <p>{actorLine(props.actor, props.requiresActor)}</p>
      <h2>四态说明 / Four states</h2>
      <ul>
        <li>ready：数据随后以一条消息送达，正文是打开时刻的静态框。</li>
        <li>no data：尚无数据——写明创建入口，不把空当成正常。</li>
        <li>filter matched nothing：筛选无结果——与"尚无数据"分开说，清除筛选可重试。</li>
        <li>unavailable / failed：本区暂不可用或读取失败——原因作为文本给出，其它区照常可读。</li>
      </ul>
      <blockquote>{props.notes.join('；')}</blockquote>
    </>
  )
}
