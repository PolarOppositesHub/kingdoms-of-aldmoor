/// <reference types="vite/client" />

/** Version, short git sha, and build date. Vite replaces this. */
declare const __ALDM_BUILD__: string;

declare module '*town-folk.mjs' {
  export const TOWN_FOLK: {
    id: string;
    name: string;
    title: string;
    race: string;
    sprite: string;
    talk: string;
    barks: string[];
    town: string;
  }[];
}
