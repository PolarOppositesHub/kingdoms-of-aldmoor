import { clampZoom, preferStoredZoom } from './camera';

/** Device camera zoom. A small record, separate from the character roster. */
export const ZOOM_KEY = 'aldmoor-zoom';

export interface ZoomRecord {
  zoom: number;
  slotId: string | null;
}

export interface ZoomStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

let slotMemo: string | null | undefined;

export function setZoomSlot(id: string | null): void {
  slotMemo = id;
}

function slotFromRoster(storage: ZoomStore): string | null {
  try {
    const raw = storage.getItem('aldmoor-roster');
    if (!raw) return null;
    const file = JSON.parse(raw) as { activeId?: unknown };
    return typeof file.activeId === 'string' ? file.activeId : null;
  } catch {
    return null;
  }
}

export function currentZoomSlot(storage: ZoomStore | null = browserStore()): string | null {
  if (slotMemo === undefined) slotMemo = storage ? slotFromRoster(storage) : null;
  return slotMemo;
}

/** A stored zoom, or null when the text is missing or not a zoom. */
export function parseZoomRecord(raw: string | null): ZoomRecord | null {
  if (!raw) return null;
  const plain = Number(raw);
  if (raw.trim() !== '' && Number.isFinite(plain)) return { zoom: clampZoom(plain), slotId: null };
  try {
    const parsed = JSON.parse(raw) as { zoom?: unknown; slotId?: unknown };
    if (typeof parsed.zoom !== 'number' || !Number.isFinite(parsed.zoom)) return null;
    return {
      zoom: clampZoom(parsed.zoom),
      slotId: typeof parsed.slotId === 'string' ? parsed.slotId : null,
    };
  } catch {
    return null;
  }
}

export function serializeZoomRecord(zoom: number, slotId: string | null): string {
  return JSON.stringify({ zoom: clampZoom(zoom), slotId });
}

function browserStore(): ZoomStore | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function readCameraZoom(storage: ZoomStore | null = browserStore()): ZoomRecord | null {
  if (!storage) return null;
  try {
    return parseZoomRecord(storage.getItem(ZOOM_KEY));
  } catch {
    return null;
  }
}

export function writeCameraZoom(zoom: number, slotId: string | null, storage: ZoomStore | null = browserStore()): void {
  if (!storage) return;
  try {
    storage.setItem(ZOOM_KEY, serializeZoomRecord(zoom, slotId));
  } catch {
    /* private mode or a full disk */
  }
}

/** Apply the device record and the character zoom onto the live hero. */
export function adoptCameraZoom(state: { cameraZoom: number | null }, activeSlotId: string | null, storage: ZoomStore | null = browserStore()): void {
  const device = readCameraZoom(storage);
  state.cameraZoom = preferStoredZoom({
    characterZoom: state.cameraZoom,
    deviceZoom: device?.zoom ?? null,
    deviceSlotId: device?.slotId ?? null,
    activeSlotId,
  });
  setZoomSlot(activeSlotId);
}
