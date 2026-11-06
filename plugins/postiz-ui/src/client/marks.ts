/**
 * How the four post states and the five channel states are shown.
 *
 * The state names come straight from the host's rows — the panel never invents a
 * second vocabulary — and each one maps to exactly two things: a locale key for
 * the badge text and a shared `StateDot` semantic for the colour. Keeping both
 * mappings in one file means adding a state without its copy or its dot is a
 * compile error, not a row that renders its raw enum.
 *
 * 四个发布状态与五个渠道状态如何呈现。
 *
 * 状态名直接来自宿主的行——面板从不发明第二套词汇——每一个只映射两件事：徽标文案的 locale
 * 键，以及共享 `StateDot` 的颜色语义。两个映射放在同一文件里，因此新增一个状态却漏了文案或圆点
 * 会是编译错误，而不是渲染出原始枚举值。
 *
 * @module @veren/postiz-ui/client/marks
 */

import type { StateDotState } from '@deepseek-ai/dsh-client-ui-primitives'
import type { PostizPanelKey } from './locales.ts'
import type { ChannelState, PostState } from './types.ts'

/**
 * Reject a state the union does not have.
 *
 * Every mapper below ends here, so a new member of `PostState` or `ChannelState`
 * breaks the build instead of falling through to a blank badge.
 * @param value - the value that should have been unreachable.
 * @returns never; the call always throws.
 */
function assertNever(value: never): never {
  throw new Error(`unhandled state: ${String(value)}`)
}

/**
 * The locale key of one post state's badge.
 * @param state - the row's state.
 * @returns the dictionary key naming it.
 */
export function postStateKey(state: PostState): PostizPanelKey {
  switch (state) {
    case 'DRAFT': return 'stateDraft'
    case 'QUEUE': return 'stateQueue'
    case 'PUBLISHED': return 'statePublished'
    case 'ERROR': return 'stateError'
    default: return assertNever(state)
  }
}

/**
 * The shared dot semantic of one post state.
 * @param state - the row's state.
 * @returns the dot to render beside the badge.
 */
export function postDot(state: PostState): StateDotState {
  switch (state) {
    case 'DRAFT': return 'idle'
    case 'QUEUE': return 'ongoing'
    case 'PUBLISHED': return 'done'
    case 'ERROR': return 'error'
    default: return assertNever(state)
  }
}

/**
 * The locale key of one channel state's badge.
 * @param state - the channel's state.
 * @returns the dictionary key naming it.
 */
export function channelStateKey(state: ChannelState): PostizPanelKey {
  switch (state) {
    case 'ACTIVE': return 'channelStateActive'
    case 'REFRESH_NEEDED': return 'channelStateRefreshNeeded'
    case 'DISABLED': return 'channelStateDisabled'
    case 'IN_BETWEEN_STEPS': return 'channelStateInBetweenSteps'
    case 'DELETED': return 'channelStateDeleted'
    default: return assertNever(state)
  }
}

/**
 * The shared dot semantic of one channel state.
 * @param state - the channel's state.
 * @returns the dot to render beside the badge.
 */
export function channelDot(state: ChannelState): StateDotState {
  switch (state) {
    case 'ACTIVE': return 'done'
    case 'REFRESH_NEEDED': return 'warning'
    case 'DISABLED': return 'idle'
    case 'IN_BETWEEN_STEPS': return 'ongoing'
    case 'DELETED': return 'error'
    default: return assertNever(state)
  }
}
