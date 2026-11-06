/**
 * Interaction tables: likes, favourites, follows, feeds and check-ins.
 *
 * Each one carries the unique constraint that gives the design its idempotency
 * (architecture key decision 4): likes and favourites are one row per member per subject,
 * follows one row per direction, feed entries one row per member per item, and a check-in
 * one row per member. Those constraints — not application-level "check then write" — are
 * what makes a retried request safe.
 *
 * 互动表：点赞、收藏、关注、信息流与签到。
 *
 * 每张表都带着为设计提供幂等性的唯一约束（架构关键决策 4）：点赞与收藏每成员每对象一行，关注每方向一行，信息流
 * 每成员每条目一行，签到每成员一行。正是这些约束——而不是应用层的「先查再写」——让重试的请求安全。
 *
 * @module @veren/forum-store/interaction-records
 */

import { EntitySchema } from '@veren/orm'
import { createdColumn, stateColumn, unique } from './columns.ts'

/** One member's attitude toward one subject. 一名成员对一个对象的态度。 */
export interface LikeEntity {
  id: string
  member_id: string
  entity_type: string
  entity_id: string
  create_time: number
}

/** The `likes` table; one like per member per subject. `likes` 表；每成员每对象一个赞。 */
export const LikeSchema = new EntitySchema<LikeEntity>({
  name: 'Like',
  tableName: 'likes',
  columns: {
    id: { type: 'varchar', length: 96, primary: true },
    member_id: { type: 'varchar', length: 64 },
    entity_type: { type: 'varchar', length: 32 },
    entity_id: { type: 'varchar', length: 64 },
    create_time: createdColumn(),
  },
  indices: [unique('forum_likes_uq', ['member_id', 'entity_type', 'entity_id'])],
})

/** One member's private bookmark. 一名成员的私人收藏。 */
export interface FavoriteEntity {
  id: string
  member_id: string
  entity_type: string
  entity_id: string
  create_time: number
}

/** The `favorites` table; one bookmark per member per subject. `favorites` 表；每成员每对象一个收藏。 */
export const FavoriteSchema = new EntitySchema<FavoriteEntity>({
  name: 'Favorite',
  tableName: 'favorites',
  columns: {
    id: { type: 'varchar', length: 96, primary: true },
    member_id: { type: 'varchar', length: 64 },
    entity_type: { type: 'varchar', length: 32 },
    entity_id: { type: 'varchar', length: 64 },
    create_time: createdColumn(),
  },
  indices: [unique('forum_favorites_uq', ['member_id', 'entity_type', 'entity_id'])],
})

/** A follow relationship, one direction per row. 关注关系，每行一个方向。 */
export interface FollowEntity {
  id: string
  follower_id: string
  target_id: string
  /** `0` none, `1` one-way, `2` mutual. `0` 无，`1` 单向，`2` 互关。 */
  status: number
  create_time: number
}

/** The `follows` table; one direction per pair. `follows` 表；每对一个方向。 */
export const FollowSchema = new EntitySchema<FollowEntity>({
  name: 'Follow',
  tableName: 'follows',
  columns: {
    id: { type: 'varchar', length: 96, primary: true },
    follower_id: { type: 'varchar', length: 64 },
    target_id: { type: 'varchar', length: 64 },
    status: stateColumn('0 无 / 1 单向 / 2 互关'),
    create_time: createdColumn(),
  },
  indices: [unique('forum_follows_uq', ['follower_id', 'target_id'])],
})

/** One entry of a follower's feed; a projection, rebuildable from topics. 关注者信息流的一条；是投影，可从话题重建。 */
export interface FeedEntity {
  id: string
  member_id: string
  data_id: string
  data_type: string
  author_id: string
  create_time: number
}

/** The `feeds` table; one entry per member per item. `feeds` 表；每成员每条目一行。 */
export const FeedSchema = new EntitySchema<FeedEntity>({
  name: 'Feed',
  tableName: 'feeds',
  columns: {
    id: { type: 'varchar', length: 96, primary: true },
    member_id: { type: 'varchar', length: 64 },
    data_id: { type: 'varchar', length: 64 },
    data_type: { type: 'varchar', length: 32 },
    author_id: { type: 'varchar', length: 64 },
    create_time: createdColumn(),
  },
  indices: [unique('forum_feeds_uq', ['member_id', 'data_id', 'data_type'])],
})

/** One member's check-in record, of which there is only ever one. 成员的签到记录，任何时候只有一条。 */
export interface CheckInEntity {
  id: string
  member_id: string
  /** `yyyyMMdd`. yyyyMMdd。 */
  latest_day_name: string
  consecutive_days: number
  update_time: number
}

/** The `check_ins` table; one row per member. `check_ins` 表；每成员一行。 */
export const CheckInSchema = new EntitySchema<CheckInEntity>({
  name: 'CheckIn',
  tableName: 'check_ins',
  columns: {
    id: { type: 'varchar', length: 64, primary: true },
    member_id: { type: 'varchar', length: 64 },
    latest_day_name: { type: 'varchar', length: 8, default: '' },
    consecutive_days: { type: 'integer', default: 0 },
    update_time: { type: 'bigint', default: 0 },
  },
  indices: [unique('forum_check_ins_uq', ['member_id'])],
})
