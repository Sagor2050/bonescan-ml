import { describe, expect, test } from 'vitest'
import { openCardLimit, openCards, withChoice } from './fractureCards.ts'

describe('openCardLimit', () => {
  test('is about four on a 13-inch laptop', () => {
    // The model's size in a 1470 by 830 window.
    expect(openCardLimit(1084, 637)).toBe(4)
  })

  test('is fewer in a smaller window and more in a bigger one', () => {
    expect(openCardLimit(894, 527)).toBe(3)
    expect(openCardLimit(1534, 807)).toBe(5)
  })

  test('is limited by a narrow view as well as a short one', () => {
    expect(openCardLimit(500, 900)).toBe(2)
  })

  test('is always at least one', () => {
    expect(openCardLimit(100, 100)).toBe(1)
  })
})

describe('openCards', () => {
  const ids = ['a', 'b', 'c', 'd', 'e', 'f']

  test('opens the first cards up to the limit, and closes the rest', () => {
    expect([...openCards(ids, [], 4)]).toEqual(['a', 'b', 'c', 'd'])
    expect([...openCards(['a', 'b'], [], 4)]).toEqual(['a', 'b'])
  })

  test('opening one more closes the card opened longest ago', () => {
    const choices = withChoice([], 'f', true)
    expect([...openCards(ids, choices, 4)]).toEqual(['f', 'a', 'b', 'c'])
    const more = withChoice(choices, 'e', true)
    expect([...openCards(ids, more, 4)]).toEqual(['e', 'f', 'a', 'b'])
  })

  test('a card the patient closed stays closed, and opens no other', () => {
    const choices = withChoice([], 'a', false)
    expect([...openCards(ids, choices, 4)]).toEqual(['b', 'c', 'd'])
  })

  test('the latest choice for a card wins', () => {
    const choices = withChoice(withChoice([], 'a', false), 'a', true)
    expect(choices).toEqual([{ findingId: 'a', open: true }])
    expect(openCards(ids, choices, 4).has('a')).toBe(true)
  })

  test('a smaller limit closes the cards opened longest ago', () => {
    const choices = withChoice(withChoice([], 'e', true), 'f', true)
    expect([...openCards(ids, choices, 2)]).toEqual(['f', 'e'])
    expect([...openCards(ids, choices, 1)]).toEqual(['f'])
  })

  test('ignores choices for findings not shown', () => {
    const choices = withChoice([], 'gone', true)
    expect([...openCards(['a', 'b'], choices, 1)]).toEqual(['a'])
  })
})
