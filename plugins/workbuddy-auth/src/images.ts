/**
 * 请求图片准备：宿主的不变附件引用 → 一条 wire 可直接 base64 的请求版本。
 * Request-image preparation: the host's immutable attachment reference → one
 * request version a wire can base64 directly.
 *
 * 宿主只把**引用**放进消息（字节归附件服务所有），所以适配器在发请求前用
 * `AttachmentStore.readImageRequest` 换出确定性的请求字节。目标尺寸由本路由
 * 声明（`imageRequestTarget`），缩放与重编码由附件服务负责，适配器不碰像素。
 * 同一附件在一个请求内只准备一次：历史里重复出现的同一张图只付一次解码。
 * The host puts only a **reference** in a message (bytes belong to the
 * attachment service), so the adapter exchanges it for deterministic request
 * bytes via `AttachmentStore.readImageRequest` before sending. This route
 * declares the target (`imageRequestTarget`); scaling and re-encoding belong to
 * the attachment service, and the adapter never touches pixels. One attachment
 * is prepared once per request: the same image recurring in history pays for a
 * single decode.
 *
 * @module @veren/workbuddy-auth/images
 */
import type {
  AttachmentStore, ImageAttachmentRef, ImageRequestTarget, RequestImageAttachment,
} from '@deepseek-ai/dsh-attachment'
import type { ContentBlock, RequestMessage } from '@deepseek-ai/dsh-llm'

/** 请求版本按附件 id 索引。Request versions keyed by attachment id. */
export type RequestImages = ReadonlyMap<ImageAttachmentRef['attachmentId'], RequestImageAttachment>

/** 本路由的解码上限；尺寸另有像素预算，见 {@link WORKBUDDY_IMAGE_TARGET}。 */
/** This route's decode ceiling; dimensions carry their own pixel budget, see {@link WORKBUDDY_IMAGE_TARGET}. */
const MAX_REQUEST_IMAGE_BYTES = 1_048_576

/**
 * 上游视觉模型的每图请求目标：像素预算与每边上限。
 * The per-image request target of upstream vision models: a pixel budget and a
 * per-side ceiling.
 *
 * 视觉模型按图块计费与消耗上下文，原图直发会同时抬高费用与挤占窗口；上游
 * 未声明具体栅格，故取主流视觉输入的保守上限（1M 像素、每边 2048），小图
 * 不放大。
 * Vision models bill and consume context by tiles, so raw screenshots inflate
 * both cost and window pressure; the upstream publishes no specific grid, so
 * this takes the conservative mainstream-vision ceiling (1M pixels, 2048 per
 * side). Small images are never enlarged.
 */
const IMAGE_PIXEL_BUDGET = 1_048_576
const IMAGE_MAX_DIMENSION = 2048

/**
 * 按像素预算等比缩放的一对边（不放大）。
 * One side pair scaled proportionally into the pixel budget, never enlarged.
 * @param width - 源宽。Source width.
 * @param height - 源高。Source height.
 * @returns 缩进预算与每边上限后的尺寸。Dimensions within the budget and the per-side ceiling.
 */
function fitWithinBudget(width: number, height: number): { width: number; height: number } {
  const pixels = width * height
  const scale = pixels > IMAGE_PIXEL_BUDGET ? Math.sqrt(IMAGE_PIXEL_BUDGET / pixels) : 1
  const longEdge = Math.max(width, height) * scale
  const capped = longEdge > IMAGE_MAX_DIMENSION ? IMAGE_MAX_DIMENSION / longEdge : 1
  const factor = scale * capped
  if (factor >= 1) return { width, height }
  return {
    width: Math.max(1, Math.round(width * factor)),
    height: Math.max(1, Math.round(height * factor)),
  }
}

/**
 * 本路由为一张源图选择确定性请求目标（像素预算 → 每边上限 → 字节目标）。
 * Resolves the deterministic request target this route chooses for one source
 * image (pixel budget → per-side ceiling → byte target).
 * @param ref - 归一化附件的固有尺寸。Intrinsic dimensions of the normalized attachment.
 * @returns 完整请求尺寸与编码字节目标。Complete request dimensions and encoded-byte target.
 */
export function requestImageTarget(ref: ImageAttachmentRef): ImageRequestTarget {
  return { ...fitWithinBudget(ref.width, ref.height), maxBytes: MAX_REQUEST_IMAGE_BYTES }
}

/** 深度优先收集消息序列里仍然保留的图片引用（已卸载的block 不取字节）。 */
/** Collects the image references still retained in a message sequence, depth first (offloaded blocks fetch no bytes). */
function collectRefs(messages: readonly RequestMessage[]): ImageAttachmentRef[] {
  const refs = new Map<ImageAttachmentRef['attachmentId'], ImageAttachmentRef>()
  const visit = (blocks: readonly ContentBlock[]): void => {
    for (const block of blocks) {
      if (block.type !== 'image' || block.offloaded === true) continue
      refs.set(block.attachment.attachmentId, block.attachment)
    }
  }
  for (const message of messages) visit(message.content)
  return [...refs.values()]
}

/**
 * 为一次请求准备全部保留图片的请求版本。
 * Prepares the request version of every retained image for one request.
 * @param messages - 已完成文本投影的请求消息。Request messages already projected for text.
 * @param attachments - 宿主附件服务；缺失时无可准备（调用方保证只在有图时调用）。The host attachment service; absent means nothing to prepare (callers only invoke this when images exist).
 * @param signal - 请求取消。Request cancellation.
 * @returns 附件 id → 请求版本。Attachment id → request version.
 */
export async function prepareRequestImages(
  messages: readonly RequestMessage[],
  attachments: AttachmentStore,
  signal: AbortSignal,
): Promise<RequestImages> {
  const refs = collectRefs(messages)
  const prepared = await Promise.all(
    refs.map(ref => attachments.readImageRequest(ref, requestImageTarget(ref), signal)),
  )
  const versions = new Map<ImageAttachmentRef['attachmentId'], RequestImageAttachment>()
  for (const [index, ref] of refs.entries()) versions.set(ref.attachmentId, prepared[index] as RequestImageAttachment)
  return versions
}

/** 把请求版本展开成 wire 的 data URL（OpenAI 兼容体唯一的图片拼写）。 */
/** Expands one request version into a wire data URL (the only image spelling an OpenAI-compatible body has). */
export function imageDataUrl(version: Pick<RequestImageAttachment, 'mediaType' | 'data'>): string {
  return `data:${version.mediaType};base64,${Buffer.from(version.data).toString('base64')}`
}
