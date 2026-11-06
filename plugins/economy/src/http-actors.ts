/**
 * The economy's HTTP actor seam: who is calling, and what they may read.
 *
 * The browser must never be trusted to name somebody else's wallet. The default
 * resolver reads the deployment's identity headers; a host with a real session
 * framework replaces it with one that reads the session cookie. Either way the
 * handlers ask this seam — not the request body — who the caller is, and a
 * private read of another person is refused.
 *
 * 经济的 HTTP 执行者接缝：谁在调用，以及能读什么。
 *
 * 浏览器绝不能被信任去点名别人的钱包。默认解析器读取部署的身份请求头；有真实会话框架的宿主会换成读会话
 * cookie 的实现。无论哪种，处理器都问这个接缝——而不是请求体——调用方是谁，并且读取他人的私有数据会被拒绝。
 *
 * @module @veren/economy/http-actors
 */

import { economyError } from '@veren/economy-domain'
import type { Party } from '@veren/economy-domain'

/** One resolved caller. 一个已解析的调用方。 */
export interface Caller {
  readonly personId: string
  readonly controllerId: string
}

/** Resolves one caller from request headers, or `undefined` when anonymous. 从请求头解析调用方；匿名时返回 undefined。 */
export type ActorResolver = (headers: Readonly<Record<string, string>>) => Caller | undefined

/** The identity headers the default resolver reads. 默认解析器读取的身份请求头。 */
export const ACTOR_HEADER = 'x-economy-actor'
/** The controller header the default resolver reads. 默认解析器读取的控制主体请求头。 */
export const CONTROLLER_HEADER = 'x-economy-controller'

/**
 * The default resolver: explicit identity headers, for a trusted local deployment.
 * @param headers - the request headers, lower-cased.
 * @returns the caller, or `undefined` when either header is missing.
 */
export const headerActorResolver: ActorResolver = headers => {
  const personId = headers[ACTOR_HEADER]
  const controllerId = headers[CONTROLLER_HEADER]
  if (personId === undefined || personId === '' || controllerId === undefined || controllerId === '') return undefined
  return { personId, controllerId }
}

/** A directory of callers that can be replaced by a host with real sessions. 可被真实会话宿主替换的调用方目录。 */
export class ActorDirectory {
  /** The active resolver. 当前解析器。 */
  private resolver: ActorResolver

  /**
   * @param resolver - the initial resolver; the header resolver by default.
   */
  constructor(resolver: ActorResolver = headerActorResolver) {
    this.resolver = resolver
  }

  /**
   * Replace the resolver, for a host that authenticates differently.
   * @param resolver - the new resolver.
   */
  replace(resolver: ActorResolver): void {
    this.resolver = resolver
  }

  /**
   * Resolve the caller of one request.
   * @param headers - the request headers, lower-cased.
   * @returns the caller.
   * @throws EconomyError `ECON_FORBIDDEN` when the request carries no identity.
   */
  require(headers: Readonly<Record<string, string>>): Caller {
    const caller = this.resolver(headers)
    if (caller === undefined) throw economyError('identityRequired', 'the request carries no identity', {})
    return caller
  }

  /**
   * Resolve the caller and refuse a request that names another person's private data.
   * @param headers - the request headers.
   * @param personId - the person the request is about.
   * @returns the caller.
   * @throws EconomyError `ECON_FORBIDDEN` when the person is not the caller.
   */
  requireSelf(headers: Readonly<Record<string, string>>, personId: string): Caller {
    const caller = this.require(headers)
    if (caller.personId !== personId) {
      throw economyError('forbidden', 'the request names another person', { personId: caller.personId as never })
    }
    return caller
  }
}

/**
 * Build the domain party of one caller.
 * @param caller - the resolved caller.
 * @returns the party money and permission rules read.
 */
export function partyOf(caller: Caller): Party {
  return { personId: caller.personId as Party['personId'], controllerId: caller.controllerId as Party['controllerId'] }
}
