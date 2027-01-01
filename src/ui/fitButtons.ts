/**
 * Apply the shared label fit to every button, and scale the pet, action,
 * and hotbar controls to the window that holds them. Refits on resize,
 * orientation change, and font load.
 */
import { fitActionSize, ACTION_GAP } from './actionScale';
import { iconSvg } from './buttonIcons';
import { clearBoxOfExclusion } from './exclusionZone';
import { fitLabel, iconKey, MIN_LABEL_FONT_PX, type FitResult } from './labelFit';

const RICH = '.book-row, .inspect-name, .quest-fold-toggle, .pick-grid button, .roster-list button';
const SKIP = '.drag-handle, .resize-handle, .sheet-backdrop, .dir, .sheet-x, .pop-x, .corner-btn, .lock-btn, .barter-drop, .qty-ctl button, .notes-fold';
const STRUCTURED = '.menu-word, .sit-label, .slot-name, .slot-frame > small';

let scheduled = 0;
let fitting = false;
let bound = false;
let changes: MutationObserver | null = null;

function watchMutations(): void {
  changes?.observe(document.documentElement, { childList: true, subtree: true, characterData: true });
}

function liveInset(): { top: number; right: number; bottom: number; left: number } {
  const read = (name: string) => {
    const value = parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name));
    return Number.isFinite(value) ? value : 0;
  };
  return { top: read('--sat'), right: read('--sar'), bottom: read('--sab'), left: read('--sal') };
}

function shown(el: HTMLElement): boolean {
  if (el.closest('[hidden]')) return false;
  const style = getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden') return false;
  const rect = el.getBoundingClientRect();
  return rect.width > 1 && rect.height > 1;
}

export function scaleReflowWindow(el: HTMLElement, id: string): void {
  if (id !== 'pet' && id !== 'util' && id !== 'hotbar-a') return;
  const host =
    id === 'pet'
      ? el.querySelector<HTMLElement>('.pet-commands')
      : id === 'hotbar-a'
        ? el.querySelector<HTMLElement>('.iron-slots')
        : (el.querySelector<HTMLElement>(':scope > .hud-scale') ?? el);
  if (!host) return;
  const buttons = [...host.querySelectorAll<HTMLButtonElement>('button')].filter((button) => {
    if (button.hidden || button.classList.contains('drag-handle') || button.classList.contains('resize-handle')) return false;
    const style = getComputedStyle(button);
    return style.display !== 'none' && style.visibility !== 'hidden';
  });
  if (!buttons.length) return;
  const style = getComputedStyle(host);
  const padX = (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0);
  const padY = (parseFloat(style.paddingTop) || 0) + (parseFloat(style.paddingBottom) || 0);
  const gap = parseFloat(style.columnGap || style.gap) || ACTION_GAP;
  const availW = host.clientWidth - padX;
  const availH = host.clientHeight - padY;
  if (availW < 8 || availH < 8) return;
  const short = Math.min(window.innerWidth, window.innerHeight);
  const long = Math.max(window.innerWidth, window.innerHeight);
  const compact = short <= 500 || (window.innerHeight >= window.innerWidth && window.innerWidth <= 640) || (short >= 740 && short <= 840 && long <= 900);
  const grid = fitActionSize(availW, availH, buttons.length, { gap, cap: compact ? 44 : undefined });
  host.style.setProperty('--action-size', `${grid.size}px`);
  host.dataset.actionSize = String(grid.size);
  host.dataset.actionFit = grid.fits ? '1' : '0';
}

function scaleAll(): void {
  for (const el of document.querySelectorAll<HTMLElement>('[data-hud]')) {
    const id = el.dataset.hud;
    if (id) scaleReflowWindow(el, id);
  }
}

function contentBox(button: HTMLElement): { width: number; height: number; fontPx: number; lineHeight: number } {
  const style = getComputedStyle(button);
  const padX = (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0);
  const padY = (parseFloat(style.paddingTop) || 0) + (parseFloat(style.paddingBottom) || 0);
  const fontPx = parseFloat(button.dataset.fitBase || '') || parseFloat(style.fontSize) || 16;
  if (!button.dataset.fitBase) button.dataset.fitBase = String(Math.round(fontPx));
  const line = parseFloat(style.lineHeight);
  const lineHeight = Number.isFinite(line) && line > 0 ? Math.max(1, line / fontPx) : 1.15;
  return {
    width: Math.max(0, button.clientWidth - padX),
    height: Math.max(0, button.clientHeight - padY),
    fontPx,
    lineHeight,
  };
}

function measurer(button: HTMLElement): (text: string, fontPx: number) => number {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const style = getComputedStyle(button);
  let zoom = 1;
  let node: HTMLElement | null = button;
  while (node) {
    const value = parseFloat(getComputedStyle(node).zoom || '1');
    if (Number.isFinite(value) && value > 0) zoom *= value;
    node = node.parentElement;
  }
  const spacing = parseFloat(style.letterSpacing);
  return (text, fontPx) => {
    if (!ctx) return text.length * fontPx * 0.55;
    ctx.font = `${style.fontStyle} ${style.fontWeight} ${fontPx}px ${style.fontFamily}`;
    const width = ctx.measureText(text).width;
    const extra = Number.isFinite(spacing) ? spacing * Math.max(0, text.length - 1) : 0;
    return (width + extra) * (zoom || 1);
  };
}

function captionRoom(button: HTMLButtonElement): boolean {
  if (button.closest('.pet-commands, .util-row, .iron-slots, .hotbar, .spell, .sit-dock, .menu-row')) return false;
  return Boolean(button.closest('.sheet-body, .game-menu-card, .title-menu, .roster-actions, .settings, .row-actions, .trade'));
}

function rawText(button: HTMLButtonElement): string {
  const structured = button.querySelector<HTMLElement>(STRUCTURED);
  if (structured) return (structured.dataset.full || structured.textContent || '').replace(/\s+/g, ' ').trim();
  const label = button.querySelector<HTMLElement>(':scope > .fit-label');
  if (label && button.dataset.fitLabel) return button.dataset.fitLabel;
  const parts: string[] = [];
  for (const node of button.childNodes) {
    if (node instanceof HTMLElement && (node.classList.contains('fit-probe') || node.classList.contains('fit-icon') || node.getAttribute('aria-hidden') === 'true')) continue;
    const text = node.textContent?.replace(/\s+/g, ' ').trim();
    if (text) parts.push(text);
  }
  return parts.join(' ').trim();
}

function overflows(el: HTMLElement): boolean {
  return el.scrollWidth > el.clientWidth + 0.5 || el.scrollHeight > el.clientHeight + 0.5;
}

function paintOwned(button: HTMLButtonElement, result: FitResult): void {
  button.classList.add('fit-owned');
  button.dataset.fitMode = result.mode;
  button.style.fontSize = `${result.fontPx}px`;
  button.replaceChildren();
  if (result.mode === 'icon' || result.mode === 'caption') {
    const icon = document.createElement('span');
    icon.className = 'fit-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.innerHTML = iconSvg(result.icon ?? iconKey(result.label));
    button.append(icon);
  }
  if (result.mode !== 'icon') {
    const label = document.createElement('span');
    label.className = 'fit-label';
    label.textContent = result.text;
    label.style.whiteSpace = result.wrap ? 'normal' : 'nowrap';
    label.dataset.shown = result.text;
    button.append(label);
  }
  button.dataset.fitShown = result.text;
}

function paintStructured(button: HTMLButtonElement, node: HTMLElement, result: FitResult): void {
  button.dataset.fitMode = result.mode;
  if (result.mode === 'icon' || result.mode === 'caption') {
    node.hidden = true;
    button.dataset.fitShown = '';
    return;
  }
  node.hidden = false;
  node.textContent = result.text;
  node.style.fontSize = `${result.fontPx}px`;
  node.style.whiteSpace = result.wrap ? 'normal' : 'nowrap';
  button.dataset.fitShown = result.text;
}

function rememberAria(button: HTMLButtonElement, label: string): void {
  const aria = button.getAttribute('aria-label');
  if (!aria || button.dataset.fitAria === '1') {
    button.setAttribute('aria-label', label);
    button.dataset.fitAria = '1';
  }
  if (button.dataset.fitMode === 'full') {
    if (button.dataset.fitTitle === '1') button.removeAttribute('title');
    delete button.dataset.fitTitle;
    return;
  }
  button.title = label;
  button.dataset.fitTitle = '1';
}

function applyResult(button: HTMLButtonElement, label: string, result: FitResult, structured: HTMLElement | null): void {
  const signature = `${result.mode}|${result.text}|${result.fontPx}|${result.wrap ? 1 : 0}|${result.icon ?? ''}|${label}`;
  if (button.dataset.fitSig === signature) return;
  button.dataset.fitLabel = label;
  button.dataset.fitSig = signature;
  if (structured) paintStructured(button, structured, result);
  else paintOwned(button, result);
  rememberAria(button, label);
}

export function applyButton(button: HTMLButtonElement): void {
  if (!shown(button) || button.matches(SKIP) || button.closest(SKIP)) return;
  if (button.matches(RICH) || button.closest('.pick-grid, .roster-list')) {
    fitRich(button);
    return;
  }
  const structured = button.querySelector<HTMLElement>(STRUCTURED);
  const owned = button.querySelector(':scope > .fit-label, :scope > .fit-icon');
  if (button.classList.contains('fit-owned') && !owned) delete button.dataset.fitSig;
  let label = structured?.dataset.full || button.dataset.fitLabel || '';
  const visible = rawText(button);
  const shownText = button.dataset.fitShown ?? '';
  if (!structured && visible && label && visible !== shownText && visible !== label && !owned) label = visible;
  else if (!label) label = visible;
  if (!label) return;
  button.dataset.fitLabel = label;
  const box = contentBox(structured ?? button);
  const widthKey = String(Math.round((structured ?? button).clientWidth));
  const keepText = button.dataset.fitKeep === 'text' || Boolean(button.closest('.settings, .theme-swatch'));
  let result: FitResult;
  if (!keepText && button.dataset.fitForce === 'icon' && button.dataset.fitForceW === widthKey) {
    result = { mode: 'icon', text: '', fontPx: MIN_LABEL_FONT_PX, label, icon: iconKey(label), wrap: false };
  } else {
    const slotCaption = Boolean(structured?.matches('.slot-frame > small'));
    result = fitLabel(
      label,
      { ...box, captionRoom: captionRoom(button) && !structured, minFont: slotCaption ? 8 : MIN_LABEL_FONT_PX },
      measurer(button),
    );
  }
  if (keepText && result.mode === 'icon') {
    result = { mode: 'shrink', text: label, fontPx: MIN_LABEL_FONT_PX, label, wrap: true };
  }
  applyResult(button, label, result, structured);
  const target = button.querySelector<HTMLElement>('.fit-label') ?? structured ?? button;
  if (!keepText && result.mode !== 'icon' && shown(target) && (overflows(target) || overflows(button))) {
    const forced: FitResult = { mode: 'icon', text: '', fontPx: MIN_LABEL_FONT_PX, label, icon: iconKey(label), wrap: false };
    button.dataset.fitForce = 'icon';
    button.dataset.fitForceW = widthKey;
    delete button.dataset.fitSig;
    applyResult(button, label, forced, structured);
    return;
  }
  if (result.mode !== 'icon') delete button.dataset.fitForce;
}

function fitRich(button: HTMLButtonElement): void {
  button.classList.add('fit-rich');
  if (!button.dataset.fitBase) button.dataset.fitBase = String(parseFloat(getComputedStyle(button).fontSize) || 16);
  const base = Math.max(MIN_LABEL_FONT_PX, parseFloat(button.dataset.fitBase) || 16);
  const tooBig = () => overflows(button);
  button.style.fontSize = `${base}px`;
  if (!tooBig()) {
    button.dataset.fitMode = 'full';
    return;
  }
  for (let size = Math.floor(base) - 1; size >= MIN_LABEL_FONT_PX; size -= 1) {
    button.style.fontSize = `${size}px`;
    if (!tooBig()) {
      button.dataset.fitMode = 'shrink';
      return;
    }
  }
  button.style.fontSize = `${MIN_LABEL_FONT_PX}px`;
  button.dataset.fitMode = 'shrink';
}

export function refitLabelsNow(): void {
  changes?.disconnect();
  try {
    scaleAll();
    for (const button of document.querySelectorAll<HTMLButtonElement>('button')) applyButton(button);
  } finally {
    if (bound) watchMutations();
  }
}

export function scheduleLabelFit(): void {
  if (typeof requestAnimationFrame !== 'function') {
    refitLabelsNow();
    return;
  }
  cancelAnimationFrame(scheduled);
  scheduled = requestAnimationFrame(() => {
    if (fitting) return;
    fitting = true;
    try {
      refitLabelsNow();
    } finally {
      fitting = false;
    }
  });
}

/** Remember the full label and refit. Safe to call every frame when the words have not changed. */
export function setButtonLabel(button: HTMLButtonElement, label: string): void {
  const next = label.trim();
  if (button.dataset.fitLabel === next && button.dataset.fitSig && button.dataset.fitShown !== undefined) return;
  button.dataset.fitLabel = next;
  delete button.dataset.fitSig;
  delete button.dataset.fitForce;
  applyButton(button);
}

/** Source text for a span inside a button (sit, menu, slot name). */
export function rememberLabel(node: HTMLElement, label: string): void {
  if (node.dataset.full === label) return;
  node.dataset.full = label;
  node.textContent = label;
  const button = node.closest('button');
  if (button instanceof HTMLButtonElement) {
    delete button.dataset.fitSig;
    delete button.dataset.fitForce;
    button.dataset.fitLabel = label;
    applyButton(button);
  }
}

function ensureTip(): HTMLElement {
  let tip = document.getElementById('fit-tip');
  if (!tip) {
    tip = document.createElement('div');
    tip.id = 'fit-tip';
    tip.setAttribute('role', 'tooltip');
    tip.hidden = true;
    document.body.appendChild(tip);
  }
  return tip;
}

function placeTip(button: HTMLButtonElement, label: string): void {
  const tip = ensureTip();
  tip.textContent = label;
  tip.hidden = false;
  const rect = button.getBoundingClientRect();
  const width = Math.min(240, Math.max(80, window.innerWidth - 16));
  tip.style.width = `${width}px`;
  const box = tip.getBoundingClientRect();
  const placed = clearBoxOfExclusion(
    {
      x: Math.max(8, Math.min(window.innerWidth - width - 8, rect.left + rect.width / 2 - width / 2)),
      y: Math.max(8, rect.top - box.height - 8),
      w: width,
      h: box.height || 32,
    },
    window.innerWidth,
    window.innerHeight,
    liveInset(),
  );
  tip.style.left = `${Math.round(placed.x)}px`;
  tip.style.top = `${Math.round(placed.y)}px`;
}

function bindHint(): void {
  let timer = 0;
  const hide = () => {
    window.clearTimeout(timer);
    const tip = document.getElementById('fit-tip');
    if (tip) tip.hidden = true;
  };
  document.addEventListener(
    'pointerdown',
    (event) => {
      const button = (event.target as HTMLElement | null)?.closest('button');
      hide();
      if (!(button instanceof HTMLButtonElement)) return;
      const mode = button.dataset.fitMode;
      if (mode !== 'icon' && mode !== 'caption' && mode !== 'short') return;
      const label = button.dataset.fitLabel || button.getAttribute('aria-label') || '';
      if (!label) return;
      timer = window.setTimeout(() => placeTip(button, label), 450);
    },
    true,
  );
  document.addEventListener('pointerup', hide, true);
  document.addEventListener('pointercancel', hide, true);
  document.addEventListener('pointermove', (event) => {
    if ((event as PointerEvent).pressure === 0 && event.buttons === 0) return;
  });
  window.addEventListener('scroll', hide, true);
}

export function bindLabelFit(): void {
  if (bound || typeof document === 'undefined') return;
  bound = true;
  bindHint();
  const kick = () => scheduleLabelFit();
  window.addEventListener('resize', kick);
  window.addEventListener('orientationchange', kick);
  window.visualViewport?.addEventListener('resize', kick);
  window.visualViewport?.addEventListener('scroll', kick);
  screen.orientation?.addEventListener?.('change', kick);
  document.fonts?.ready.then(kick).catch(() => undefined);
  document.fonts?.addEventListener?.('loadingdone', kick);
  changes = new MutationObserver(() => kick());
  watchMutations();
  const boxes = new ResizeObserver(() => kick());
  const watch = () => {
    for (const el of document.querySelectorAll<HTMLElement>('[data-hud], [data-sheet], .pet-commands, .util-row, .iron-slots, .title-menu, .game-menu-card')) {
      boxes.observe(el);
    }
  };
  watch();
  kick();
}
