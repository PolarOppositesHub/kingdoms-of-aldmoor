/**
 * Bug reports go out through FormSubmit's AJAX endpoint.
 * The address is the only configuration. There is no backend and no secret.
 * The first report sends FormSubmit an activation mail, which the owner's
 * assistant confirms.
 */

import { BUILD_LABEL } from '../game/buildId';

export const BUG_REPORT_EMAIL = 'sq2csjf8+aldmoor@mail.grokbot.com';
export const BUG_REPORT_ENDPOINT = `https://formsubmit.co/ajax/${encodeURIComponent(BUG_REPORT_EMAIL)}`;
export const GAME_BUILD = BUILD_LABEL;

export type BugStatus = 'idle' | 'sending' | 'sent' | 'failed';

const errors: string[] = [];
let installed = false;
let status: BugStatus = 'idle';
let note = '';

export function bugStatus(): { status: BugStatus; note: string } {
  return { status, note };
}

export function setBugStatus(next: BugStatus, text = ''): void {
  status = next;
  note = text;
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
}

export async function sendBugReport(context: BugContext): Promise<void> {
  const description = context.description.trim();
  if (description.length < 8) {
    setBugStatus('failed', 'Describe what went wrong, in a sentence or two.');
    return;
  }
  setBugStatus('sending', 'Sending…');
  const payload = {
    _subject: `Aldmoor bug (build ${GAME_BUILD})`,
    _template: 'table',
    _captcha: 'false',
    description,
    build: GAME_BUILD,
    device: typeof navigator === 'undefined' ? '' : navigator.userAgent,
    viewport: typeof window === 'undefined' ? '' : `${window.innerWidth}x${window.innerHeight}`,
    zone: context.zoneId,
    coordinates: `${Math.round(context.x)},${Math.round(context.y)}`,
    gm: context.gm,
    errors: recentErrors().join(' | ') || 'none',
  };
  try {
    const response = await fetch(BUG_REPORT_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      setBugStatus('failed', 'The report did not send. Try again in a moment.');
      return;
    }
    setBugStatus('sent', 'Sent. Thank you. If this is the first report, FormSubmit still has to activate the inbox.');
  } catch {
    setBugStatus('failed', 'The report did not send. Check the connection and try again.');
  }
}
