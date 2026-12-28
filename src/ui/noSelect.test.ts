import { describe, expect, it } from 'vitest';
import { isSelectableTextTarget, SELECTABLE_TEXT } from './noSelect';

type FakeHost = {
  closest: (selector: string) => FakeHost | null;
  parentElement: FakeHost | null;
  parentNode: FakeHost | null;
  nodeType: number;
};

function host(match: string | null, parent: FakeHost | null = null): FakeHost {
  const node: FakeHost = {
    closest(selector: string) {
      return selector === SELECTABLE_TEXT && match ? node : null;
    },
    parentElement: parent,
    parentNode: parent,
    nodeType: 1,
  };
  return node;
}

describe('selectable text targets', () => {
  it('allows inputs, textareas, contenteditable, and marked containers', () => {
    expect(isSelectableTextTarget(host('input'))).toBe(true);
    expect(isSelectableTextTarget(host('textarea'))).toBe(true);
    expect(isSelectableTextTarget(host('[contenteditable="true"]'))).toBe(true);
    expect(isSelectableTextTarget(host('[data-allow-select]'))).toBe(true);
  });

  it('walks from a text node up to its parent field', () => {
    const field = host('textarea');
    const text = { parentElement: field, parentNode: field, nodeType: 3 };
    expect(isSelectableTextTarget(text)).toBe(true);
  });

  it('blocks HUD, inventory, canvas, and empty targets', () => {
    expect(isSelectableTextTarget(host(null))).toBe(false);
    expect(isSelectableTextTarget(null)).toBe(false);
    expect(isSelectableTextTarget({ nodeType: 1 })).toBe(false);
  });
});
