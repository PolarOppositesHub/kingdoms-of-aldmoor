/**
 * Keep play chrome from highlighting, while text boxes stay selectable.
 * Inventory and ability drags use pointer events, so blocking native
 * selectstart/dragstart does not replace those gestures.
 */

export const SELECTABLE_TEXT = 'input, textarea, [contenteditable="true"], [data-allow-select]';

type ClosestHost = {
  closest?: (selector: string) => unknown;
  parentElement?: ClosestHost | null;
  parentNode?: ClosestHost | null;
  nodeType?: number;
};

function asElement(target: EventTarget | ClosestHost | null): ClosestHost | null {
  if (!target || typeof target !== 'object') return null;
  const node = target as ClosestHost;
  if (typeof node.closest === 'function') return node;
  if (node.parentElement) return node.parentElement;
  if (node.nodeType === 3 && node.parentNode) return node.parentNode;
  return null;
}

/** True when a selectstart/dragstart landed in a text box or an explicit selectable container. */
export function isSelectableTextTarget(target: EventTarget | ClosestHost | null): boolean {
  const el = asElement(target);
  if (!el || typeof el.closest !== 'function') return false;
  return Boolean(el.closest(SELECTABLE_TEXT));
}

function guardNativeSelect(event: Event): void {
  if (isSelectableTextTarget(event.target)) return;
  event.preventDefault();
}

let installed = false;

/** Block stray browser selection and image-drag ghosts outside text boxes. */
export function installNoSelect(root: Document | HTMLElement = document): void {
  if (installed && root === document) return;
  if (root === document) installed = true;
  root.addEventListener('selectstart', guardNativeSelect);
  root.addEventListener('dragstart', guardNativeSelect);
}
