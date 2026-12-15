import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vitest/config';
import { formatBuildLabel } from './src/game/buildLabel';

function gitSha(): string {
  try {
    return execFileSync('git', ['rev-parse', '--short=7', 'HEAD'], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  } catch {
    return '';
  }
}

function buildLabel(): string {
  let version = '0.0.0';
  try {
    const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version?: string };
    if (pkg.version) version = pkg.version;
  } catch {
    version = '0.0.0';
  }
  return formatBuildLabel(version, gitSha(), new Date());
}

/** Stamp the copied service worker so each deploy changes its bytes and its cache name. */
function stampServiceWorker(label: string): Plugin {
  return {
    name: 'aldmoor-build',
    apply: 'build',
    closeBundle() {
      const file = new URL('./dist/sw.js', import.meta.url);
      try {
        const text = readFileSync(file, 'utf8');
        writeFileSync(file, text.replaceAll('__ALDM_BUILD__', label));
      } catch {
        /* dev server does not emit dist */
      }
    },
  };
}

const ALDM_BUILD = buildLabel();

// Relative base so the same build works on GitHub project pages and locally.
export default defineConfig({
  base: './',
  define: {
    __ALDM_BUILD__: JSON.stringify(ALDM_BUILD),
  },
  plugins: [stampServiceWorker(ALDM_BUILD)],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
