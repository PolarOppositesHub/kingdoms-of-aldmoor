import type { GameState, SimEvent } from './types';

/** Combat log lines kept in memory. The HUD scrolls this buffer. */
export const LOG_LIMIT = 80;

export type Emit = (event: SimEvent) => void;

export function pushLog(state: GameState, text: string): void {
  state.log.push(text);
  if (state.log.length > LOG_LIMIT) state.log.shift();
}

export function collect(state: GameState, run: (emit: Emit) => void): SimEvent[] {
  const events: SimEvent[] = [];
  const emit: Emit = (event) => {
    events.push(event);
    if (event.type === 'log') pushLog(state, event.text);
  };
  run(emit);
  state.events = events;
  return events;
}
