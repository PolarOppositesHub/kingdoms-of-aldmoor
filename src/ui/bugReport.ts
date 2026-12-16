/**
 * Bug reports go out through FormSubmit's AJAX endpoint.
 * The address is the only configuration. There is no backend and no secret.
 * The first report sends FormSubmit an activation mail, which the owner's
 * assistant confirms. Screenshots and recordings ride along as multipart
 * attachments when the player adds them. Text-only reports stay JSON, which
 * is the path that already delivers.
 */

import { BUILD_LABEL } from '../game/buildId';

export const BUG_REPORT_EMAIL = 'sq2csjf8+aldmoor@mail.grokbot.com';
export const BUG_REPORT_ENDPOINT = `https://formsubmit.co/ajax/${encodeURIComponent(BUG_REPORT_EMAIL)}`;
export const GAME_BUILD = BUILD_LABEL;
/** FormSubmit's own ceiling is 10 MB. Leave room for the text fields. */
export const BUG_FILE_LIMIT = 4;
export const BUG_BYTE_LIMIT = 8 * 1024 * 1024;

export type BugStatus = 'idle' | 'sending' | 'sent' | 'failed';

const errors: string[] = [];
let installed = false;
let status: BugStatus = 'idle';
let note = '';
let attachments: File[] = [];

export function bugStatus(): { status: BugStatus; note: string } {
  return { status, note };
}

export function setBugStatus(next: BugStatus, text = ''): void {
  status = next;
  note = text;
}

export function bugAttachments(): File[] {
  return attachments;
}

export function setBugAttachments(files: File[]): void {
  attachments = files.slice(0, BUG_FILE_LIMIT + 1);
}

export function clearBugAttachments(): void {
  attachments = [];
}

export function bugFileError(files: { size: number }[]): string | null {
  if (files.length > BUG_FILE_LIMIT) return `Attach up to ${BUG_FILE_LIMIT} screenshots or recordings.`;
  const total = files.reduce((sum, file) => sum + (Number.isFinite(file.size) ? file.size : 0), 0);
  if (total > BUG_BYTE_LIMIT) return 'Those files are over 8 MB. Keep the set smaller and try again.';
  return null;
}

export function recentErrors(): string[] {
  return errors.slice(-8);
}

export function installErrorCapture(): void {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  window.addEventListener('error', (event) => {
    pushError(event.message || 'Script error');
  });
  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason instanceof Error ? event.reason.message : String(event.reason ?? 'Unhandled rejection');
    pushError(reason);
  });
  const original = console.error.bind(console);
  console.error = (...args: unknown[]) => {
    pushError(args.map((part) => (part instanceof Error ? part.message : String(part))).join(' '));
    original(...args);
  };
}

function pushError(text: string): void {
  const line = text.replace(/\s+/g, ' ').trim().slice(0, 240);
  if (!line) return;
  errors.push(line);
  if (errors.length > 12) errors.shift();
}

export interface BugContext {
  description: string;
  zoneId: string;
  x: number;
  y: number;
  gm: string;
  character: string;
  level: number;
  race: string;
  classes: string;
  abilities: string;
  orientation: string;
  screen: string;
  dpr: string;
  layoutLocked: string;
  layout: string;
  easyMode: string;
  autoAttack: string;
  target: string;
  pet: string;
  files?: File[];
}

/** Flat fields for the inbox. No password, no reporter name, no reporter email. */
export function bugReportRecord(context: BugContext): Record<string, string> {
  return {
    _subject: `Aldmoor bug (build ${GAME_BUILD})`,
    _template: 'table',
    _captcha: 'false',
    description: context.description.trim(),
    build: GAME_BUILD,
    device: typeof navigator === 'undefined' ? '' : navigator.userAgent,
    viewport: typeof window === 'undefined' ? '' : `${window.innerWidth}x${window.innerHeight}`,
    zone: context.zoneId,
    coordinates: `${Math.round(context.x)},${Math.round(context.y)}`,
    gm: context.gm,
    errors: recentErrors().join(' | ') || 'none',
    character: context.character,
    level: String(context.level),
    race: context.race,
    classes: context.classes,
    abilities: context.abilities,
    orientation: context.orientation,
    screen: context.screen,
    dpr: context.dpr,
    layoutLocked: context.layoutLocked,
    layout: context.layout,
    easyMode: context.easyMode,
    autoAttack: context.autoAttack,
    target: context.target,
    pet: context.pet,
  };
}

export async function sendBugReport(context: BugContext): Promise<void> {
  const description = context.description.trim();
  if (description.length < 8) {
    setBugStatus('failed', 'Describe what went wrong, in a sentence or two.');
    return;
  }
  const files = context.files ?? [];
  const fileError = bugFileError(files);
  if (fileError) {
    setBugStatus('failed', fileError);
    return;
  }
  setBugStatus('sending', 'Sending…');
  const record = bugReportRecord({ ...context, description });
  try {
    const response = files.length ? await postFiles(record, files) : await postJson(record);
    if (!response.ok) {
      setBugStatus('failed', 'The report did not send. Try again in a moment.');
      return;
    }
    clearBugAttachments();
    setBugStatus('sent', 'Sent. Thank you. If this is the first report, FormSubmit still has to activate the inbox.');
  } catch {
    setBugStatus('failed', 'The report did not send. Check the connection and try again.');
  }
}

async function postJson(record: Record<string, string>): Promise<Response> {
  return fetch(BUG_REPORT_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(record),
  });
}

/** Multipart so screenshots and recordings arrive in the same inbox. The JSON body cannot carry files. */
async function postFiles(record: Record<string, string>, files: File[]): Promise<Response> {
  const body = new FormData();
  for (const [key, value] of Object.entries(record)) body.append(key, value);
  for (const file of files) body.append('attachment', file, file.name);
  return fetch(BUG_REPORT_ENDPOINT, {
    method: 'POST',
    headers: { Accept: 'application/json' },
    body,
  });
}
