/** Build stamp shown in Settings and, when asked, on the screen. */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * `v0.9.0 · 222bebb · Dec 14`. A missing git sha still leaves the version and the date.
 * The date is UTC so a runner's timezone does not change the stamp.
 */
export function formatBuildLabel(version: string, sha: string | null | undefined, date: Date): string {
  const bare = version.trim().replace(/^v/i, '') || '0.0.0';
  const versionText = `v${bare}`;
  const month = MONTHS[date.getUTCMonth()] ?? 'Jan';
  const day = `${month} ${date.getUTCDate()}`;
  const short = (sha ?? '').trim().toLowerCase();
  if (/^[0-9a-f]{7,40}$/.test(short)) return `${versionText} · ${short.slice(0, 7)} · ${day}`;
  return `${versionText} · ${day}`;
}
