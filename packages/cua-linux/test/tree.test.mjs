import assert from 'node:assert/strict'
import { test } from 'node:test'
import { renderAccessibilityTree } from '../lib/tree.js'

test('renders structured accessibility text, values, and actions', () => {
  const tree = renderAccessibilityTree([
    {
      index: 3,
      depth: 1,
      role: 'text',
      name: 'Qt test input',
      text: { character_count: 10, caret_offset: 10, content: 'qt-initial', truncated: false, selections: [] },
      states: ['editable', 'focused'],
      actions: [{ index: 0, name: 'Set Focus', description: 'Sets the focus', keybinding: '' }],
      supports_editable_text: true,
    },
    {
      index: 4,
      depth: 1,
      role: 'slider',
      name: 'Volume',
      value: { current: 42.5, minimum: 0, maximum: 100, minimum_increment: 1, text: null },
      states: [],
      actions: [],
    },
    {
      index: 5,
      depth: 1,
      role: 'label',
      name: 'Status',
      text: { character_count: 120, content: 'Saved changes', truncated: true, selections: [] },
      states: [],
      actions: [],
    },
  ])
  assert.match(tree, /\[e3\] text "Qt test input" text="qt-initial" states=\[editable,focused\] actions=\[Set Focus\] editable/)
  assert.match(tree, /\[e4\] slider "Volume" value="42.5"/)
  assert.match(tree, /\[e5\] label "Status" text="Saved changes…"/)
  assert.doesNotMatch(tree, /\[object Object\]/)
})

test('renders primitive text shapes and prefers human-readable value text', () => {
  const tree = renderAccessibilityTree([
    { index: 0, depth: 0, role: 'label', name: 'Title', text: 'plain text', states: [], actions: ['click'] },
    {
      index: 1,
      depth: 0,
      role: 'entry',
      name: 'Mark',
      text: { character_count: 5, content: 'saved', truncated: false },
      value: { current: 1, minimum: 0, maximum: 2, minimum_increment: 1, text: 'One' },
      states: [],
      actions: [],
    },
  ])
  assert.match(tree, /\[e0\] label "Title" text="plain text" actions=\[click\]/)
  assert.match(tree, /\[e1\] entry "Mark" text="saved" value="One"/)
})
