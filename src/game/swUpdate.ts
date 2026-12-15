/**
 * A new service worker is worth a reload toast only when this page was already
 * controlled. The first install also reaches "installed", and that is not an update.
 */
export function shouldOfferUpdate(hadController: boolean, workerState: string): boolean {
  return hadController && (workerState === 'installed' || workerState === 'activated');
}
