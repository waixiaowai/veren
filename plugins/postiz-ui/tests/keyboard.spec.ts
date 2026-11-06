/**
 * The keyboard grammar.
 *
 * SYS-16 asks that the whole path be walkable by keyboard, which starts with the key
 * map being unambiguous: arrows move, Enter opens, Escape always closes, and the two
 * mnemonics do not fire while a reader is typing in a field.
 *
 * 键盘语法。
 *
 * SYS-16 要求整条路径可用键盘走通，而这始于一张不含歧义的键位表：方向键移动、Enter 打开、Escape 永远
 * 关闭，两个助记键在读者于字段中打字时不会触发。
 */

import { describe, expect, it } from 'vitest'
import { clampIndex, intentOfKey } from '../src/client/keyboard.ts'

describe('intentOfKey / 键位映射', () => {
  it('moves down and up', () => {
    expect(intentOfKey({ key: 'ArrowDown' })).toEqual({ kind: 'move', delta: 1 })
    expect(intentOfKey({ key: 'ArrowUp' })).toEqual({ kind: 'move', delta: -1 })
  })

  it('opens on Enter and closes on Escape', () => {
    expect(intentOfKey({ key: 'Enter' })).toEqual({ kind: 'open' })
    expect(intentOfKey({ key: 'Escape' })).toEqual({ kind: 'close' })
  })

  it('opens the two dialogs from their mnemonics, in either case', () => {
    expect(intentOfKey({ key: 'r' })).toEqual({ kind: 'reschedule' })
    expect(intentOfKey({ key: 'R' })).toEqual({ kind: 'reschedule' })
    expect(intentOfKey({ key: 'n' })).toEqual({ kind: 'new' })
    expect(intentOfKey({ key: 'N' })).toEqual({ kind: 'new' })
  })

  it('ignores keys it does not own', () => {
    expect(intentOfKey({ key: 'x' })).toBeUndefined()
    expect(intentOfKey({ key: 'Tab' })).toBeUndefined()
  })

  it('leaves ordinary typing to the field it lands in', () => {
    expect(intentOfKey({ key: 'r', tagName: 'TEXTAREA' })).toBeUndefined()
    expect(intentOfKey({ key: 'ArrowDown', tagName: 'INPUT' })).toBeUndefined()
    expect(intentOfKey({ key: 'n', tagName: 'SELECT' })).toBeUndefined()
  })

  it('still closes from inside a field', () => {
    expect(intentOfKey({ key: 'Escape', tagName: 'INPUT' })).toEqual({ kind: 'close' })
  })
})

describe('clampIndex / 索引夹取', () => {
  it('keeps the index inside the list', () => {
    expect(clampIndex(-3, 5)).toBe(0)
    expect(clampIndex(9, 5)).toBe(4)
    expect(clampIndex(2, 5)).toBe(2)
  })

  it('answers zero for an empty list', () => {
    expect(clampIndex(4, 0)).toBe(0)
  })
})
