import { BUILD_LABEL } from '../game/buildId';
import { formatPatchDate, latestPatchNote, PATCH_NOTES, type PatchNote } from '../content/patchNotes';

function escapeHtml(value: string): string {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

function bullets(note: PatchNote): string {
  return `<ul class="notes-bullets">${note.notes.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ul>`;
}

export function updateNoteMarkup(note: PatchNote, latest: boolean): string {
  const open = latest ? 'true' : 'false';
  const hidden = latest ? '' : ' hidden';
  const badge = latest ? '<span class="notes-latest">Latest</span>' : '';
  return `<article class="notes-entry${latest ? ' is-latest' : ''}" data-note="${escapeHtml(note.id)}">
    <button type="button" class="notes-fold" aria-expanded="${open}" aria-controls="notes-body-${escapeHtml(note.id)}">
      <span class="notes-fold-copy">
        <strong>${escapeHtml(note.label)}</strong>
        <small>${escapeHtml(note.version)} · ${escapeHtml(formatPatchDate(note.date))}</small>
      </span>
      ${badge}
      <span class="notes-caret" aria-hidden="true">${latest ? '▾' : '▸'}</span>
    </button>
    <div id="notes-body-${escapeHtml(note.id)}" class="notes-body"${hidden}>${bullets(note)}</div>
  </article>`;
}

/** Latest update first, then every older entry, newest first. */
export function updateNotesMarkup(notes: readonly PatchNote[] = PATCH_NOTES): string {
  const latest = latestPatchNote(notes);
  const past = notes.slice(1);
  const pastBlock = past.length
    ? `<h2 class="notes-past-head">Past updates</h2>${past.map((note) => updateNoteMarkup(note, false)).join('')}`
    : '';
  return `${updateNoteMarkup(latest, true)}${pastBlock}`;
}

/** Paint the latest update first, then every older entry, newest first. */
export function paintUpdateNotes(root: HTMLElement, notes: readonly PatchNote[] = PATCH_NOTES, buildLabel: string = BUILD_LABEL): void {
  const build = root.querySelector('#notes-build');
  if (build) build.textContent = buildLabel;
  const list = root.querySelector('#notes-list');
  if (list) list.innerHTML = updateNotesMarkup(notes);
}

export function setNoteOpen(entry: HTMLElement, open: boolean): void {
  const fold = entry.querySelector<HTMLButtonElement>('.notes-fold');
  const body = entry.querySelector<HTMLElement>('.notes-body');
  const caret = entry.querySelector('.notes-caret');
  if (!fold || !body) return;
  fold.setAttribute('aria-expanded', open ? 'true' : 'false');
  body.hidden = !open;
  if (caret) caret.textContent = open ? '▾' : '▸';
}

export function toggleNoteFold(target: EventTarget | null): boolean {
  const button = target instanceof Element ? target.closest<HTMLButtonElement>('.notes-fold') : null;
  const entry = button?.closest<HTMLElement>('.notes-entry');
  if (!button || !entry) return false;
  setNoteOpen(entry, button.getAttribute('aria-expanded') !== 'true');
  return true;
}
