import './style.css';
import { installErrorCapture } from './ui/bugReport';
import { shouldOfferUpdate } from './game/swUpdate';
import { syncBuildChip } from './ui/buildChip';
import { installNoSelect } from './ui/noSelect';

installErrorCapture();
installNoSelect();
import { bindLabelFit } from './ui/fitButtons';
import { FILL_KEY, fillFromStored, isWideLayout, sideColumnWidth } from './ui/fill';
import { createGame } from './game/createGame';
import { controls } from './game/controls';
import { onGameReady } from './game/WorldScene';
import { mountCreate } from './ui/create';
import { mountHud } from './ui/hud';
import { mountTitle } from './ui/title';
import { commitZone } from './sim/state';
import { beginNewSlot, listSlots, loadRoster, requestPersistentStorage, restoreSave, writeSave } from './game/storage';
import { applyGmPowers, enableGm, readGmOn, readGmPowers } from './sim/gm';
import { adoptCameraZoom } from './game/zoomStore';
import { validateCharacterName } from './sim/names';
import type { CharacterSave } from './sim/save';
import { applyHourQuery } from './sim/worldClock';
import { applySiegeQuery } from './sim/siege';

bindLabelFit();

const app = document.querySelector<HTMLElement>('#app');
const mapSlot = document.querySelector<HTMLElement>('#map-slot');
const gate = document.querySelector<HTMLElement>('#gate');
const enter = document.querySelector<HTMLButtonElement>('#enter');
if (!app || !mapSlot || !gate || !enter) throw new Error('missing shell');

function applyLayout(): void {
  const fill = document.documentElement.dataset.fill === '1';
  const viewport = window.visualViewport;
  const layoutHeight = window.innerHeight;
  const height = Math.round(viewport?.height ?? layoutHeight);
  const width = Math.round(Math.max(viewport?.width ?? 0, window.innerWidth, document.documentElement.clientWidth));
  const offsetTop = viewport?.offsetTop ?? 0;
  const keyboard = Math.max(0, Math.round(layoutHeight - height - offsetTop));
  // Keep the playfield on the visible viewport. A later mismatch between the
  // large layout height and the visible height left a strip of world the HUD
  // could not enter.
  document.documentElement.style.height = `${height}px`;
  document.body.style.height = `${height}px`;
  app!.style.top = '0px';
  app!.style.left = '0px';
  app!.style.width = `${width}px`;
  app!.style.height = `${height}px`;
  document.documentElement.style.setProperty('--play-h', `${height}px`);
  document.documentElement.style.setProperty('--vv-top', `${Math.round(offsetTop)}px`);
  document.documentElement.style.setProperty('--vv-height', `${height}px`);
  document.documentElement.style.setProperty('--keyboard', `${keyboard}px`);
  if (window.scrollX !== 0 || window.scrollY !== 0) window.scrollTo(0, 0);
  const wide = isWideLayout(width, height);
  app!.dataset.layout = wide ? 'wide' : 'portrait';
  document.documentElement.style.setProperty('--side', `${sideColumnWidth(width, height, fill)}px`);
  syncBuildChip();
}

try {
  document.documentElement.dataset.fill = fillFromStored(localStorage.getItem(FILL_KEY)) ? '1' : '0';
} catch {
  document.documentElement.dataset.fill = '1';
}

applyLayout();
window.addEventListener('resize', applyLayout);
window.visualViewport?.addEventListener('resize', applyLayout);
window.visualViewport?.addEventListener('scroll', applyLayout);
gate?.addEventListener('focusin', (event) => {
  const field = event.target;
  if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) return;
  const reveal = () => field.scrollIntoView({ block: 'center', inline: 'nearest' });
  window.setTimeout(reveal, 60);
  window.setTimeout(reveal, 320);
});

const held = new Set<string>();
function syncKeys(): void {
  const down = (key: string) => held.has(key);
  controls.keyX = (down('d') || down('arrowright') ? 1 : 0) - (down('a') || down('arrowleft') ? 1 : 0);
  controls.keyY = (down('s') || down('arrowdown') ? 1 : 0) - (down('w') || down('arrowup') ? 1 : 0);
}

window.addEventListener('keydown', (event) => {
  const field = event.target;
  if (field instanceof HTMLElement && field.closest('input, textarea, select')) return;
  const key = event.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) event.preventDefault();
  if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)) {
    held.add(key);
    syncKeys();
    return;
  }
  if (event.repeat) return;
  if (key === 'f') controls.queue.push({ type: 'toggleAutoAttack' });
  else if (key === 'e') controls.queue.push({ type: 'interact' });
  else if (key >= '1' && key <= '5') {
    const id = apiRef ? apiRef.getState().loadout[Number(key) - 1] : undefined;
    if (id) controls.queue.push({ type: 'ability', id });
  }
  else if (key === 'b') controls.queue.push({ type: 'openBook' });
  else if (key === 'm') controls.queue.push({ type: 'openMaps' });
  else if (key === 'i') controls.queue.push({ type: 'openPack' });
  else if (key === 'tab') {
    event.preventDefault();
    controls.queue.push({ type: 'cycleTarget' });
  } else if (key === 'escape') controls.queue.push({ type: 'close' });
});
window.addEventListener('keyup', (event) => {
  held.delete(event.key.toLowerCase());
  syncKeys();
});
window.addEventListener('blur', () => {
  held.clear();
  controls.padX = 0;
  controls.padY = 0;
  controls.keyX = 0;
  controls.keyY = 0;
});

let started = false;
let apiRef: import('./game/api').GameApi | null = null;
requestPersistentStorage();
onGameReady((api) => {
  apiRef = api;
  mountHud(api);
  const creator = mountCreate(api);
  const enterWorld = (save: CharacterSave) => {
    if (started) return;
    started = true;
    void api.whenZonesReady().then(() => {
      const zoneId = save.gmSnapshot?.zoneId ?? save.zoneId;
      const dest = !save.relocated && api.zones[zoneId] ? api.zones[zoneId] : api.zones.hoffender ?? api.map;
      const note = restoreSave(api.getState(), api.content, dest, save);
      applyHourQuery(api.getState(), window.location.search);
      applySiegeQuery(api.getState(), window.location.search);
      if (readGmOn()) {
        enableGm(api.getState(), api.content);
        applyGmPowers(api.getState(), readGmPowers());
      }
      adoptCameraZoom(api.getState(), loadRoster().activeId);
      if (dest.zoneId !== 'hoffender') {
        const player = api.getState().actors.find((actor) => actor.id === 'player');
        if (player) commitZone(api.getState(), api.content, dest, player.x, player.y);
      }
      api.audio.unlock();
      api.setRunning(true);
      gate.hidden = true;
      if (note) {
        const toast = document.getElementById('toast');
        if (toast) {
          toast.textContent = note;
          toast.hidden = false;
        }
      }
      writeSave(api.getState());
    }).catch((error) => {
      started = false;
      console.error(error);
    });
  };
  mountTitle(api, {
    play: enterWorld,
    openCreate: () => beginNewSlot(),
  });
  document.addEventListener('click', (event) => {
    if (!apiRef) return;
    const button = (event.target as HTMLElement | null)?.closest('button');
    if (!button) return;
    if (button.classList.contains('atk') || button.classList.contains('spell') || button.classList.contains('drag-handle') || button.classList.contains('resize-handle')) return;
    apiRef.audio.unlock();
    apiRef.audio.play('ui');
  });
  const begin = () => {
    if (started) return;
    const hero = creator.read();
    const taken = listSlots().map((slot) => slot.save.name);
    const verdict = validateCharacterName(hero.name, taken);
    if (!verdict.ok) return;
    started = true;
    void api.whenZonesReady().then(() => {
      creator.save();
      beginNewSlot();
      api.push({ type: 'createHero', raceId: hero.raceId, classId: hero.classId, bonus: hero.bonus, sex: hero.sex, name: verdict.name });
      applyHourQuery(api.getState(), window.location.search);
      applySiegeQuery(api.getState(), window.location.search);
      if (readGmOn()) {
        const powers = readGmPowers();
        api.push({ type: 'gmOn' });
        api.push({ type: 'gmPowers', ...powers });
      }
      api.audio.unlock();
      api.setRunning(true);
      gate.hidden = true;
      window.setTimeout(() => writeSave(api.getState()), 400);
    }).catch((error) => {
      started = false;
      console.error(error);
    });
  };
  enter.addEventListener('click', begin);
  let savedAt = 0;
  const autosave = () => {
    if (!started || !apiRef) return;
    const now = Date.now();
    if (now - savedAt < 8000) return;
    savedAt = now;
    writeSave(apiRef.getState());
  };
  window.setInterval(autosave, 8000);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && started && apiRef) writeSave(apiRef.getState());
  });
  window.addEventListener('pagehide', () => {
    if (started && apiRef) writeSave(apiRef.getState());
  });
  window.addEventListener('aldmoor-leave', () => {
    if (!started || !apiRef) return;
    writeSave(apiRef.getState());
    window.location.reload();
  });
});

enter.disabled = true;
const game = createGame(mapSlot);

function fitMap(): void {
  if (!game.canvas) return;
  const rect = mapSlot!.getBoundingClientRect();
  const width = Math.max(2, Math.round(rect.width));
  const height = Math.max(2, Math.round(rect.height));
  if (game.scale.width === width && game.scale.height === height) return;
  game.scale.setParentSize(width, height);
}

new ResizeObserver(() => fitMap()).observe(mapSlot);
window.addEventListener('resize', () => requestAnimationFrame(fitMap));
requestAnimationFrame(fitMap);

const updateToast = document.getElementById('update-toast');
updateToast?.addEventListener('click', () => window.location.reload());

function offerUpdate(): void {
  if (!updateToast) return;
  updateToast.hidden = false;
}

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    const hadController = Boolean(navigator.serviceWorker.controller);
    navigator.serviceWorker
      .register(`${import.meta.env.BASE_URL}sw.js`, { updateViaCache: 'none' })
      .then((registration) => {
        const watch = (worker: ServiceWorker | null) => {
          if (!worker) return;
          worker.addEventListener('statechange', () => {
            if (shouldOfferUpdate(hadController, worker.state)) offerUpdate();
          });
        };
        watch(registration.installing);
        registration.addEventListener('updatefound', () => watch(registration.installing));
        document.addEventListener('visibilitychange', () => {
          if (!document.hidden) registration.update().catch(() => undefined);
        });
      })
      .catch(() => undefined);
  });
}
