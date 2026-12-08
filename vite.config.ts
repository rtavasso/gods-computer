import { defineConfig } from 'vitest/config';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { execSync } from 'node:child_process';
import { resolve } from 'node:path';

function buildId(): string {
  const sha = process.env.GITHUB_SHA?.slice(0, 7);
  if (sha) return sha;
  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  } catch {
    return 'dev';
  }
}

// base './' so the same build works on GitHub Pages (a sub-path), a claude.ai
// artifact, or wrapped later in Capacitor/Electron/Tauri.
export default defineConfig({
  base: './',
  plugins: [svelte()],
  define: {
    __BUILD__: JSON.stringify(buildId()),
  },
  build: {
    target: 'es2022',
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        computer: resolve(import.meta.dirname, 'computer.html'),
        gallery: resolve(import.meta.dirname, 'gallery.html'),
        play: resolve(import.meta.dirname, 'play.html'),
        economy: resolve(import.meta.dirname, 'economy.html'),
        toy: resolve(import.meta.dirname, 'toy.html'),
        field: resolve(import.meta.dirname, 'field.html'),
        opening: resolve(import.meta.dirname, 'opening.html'),
        room: resolve(import.meta.dirname, 'room.html'),
        birds: resolve(import.meta.dirname, 'birds.html'),
      },
    },
  },
  // Component tests mount Svelte in happy-dom, which needs Svelte's browser build.
  resolve: process.env.VITEST ? { conditions: ['browser'] } : undefined,
  test: {
    include: ['tests/unit/**/*.test.ts', 'tests/property/**/*.test.ts', 'tests/universes/**/*.test.ts', 'tests/ui/**/*.test.ts'],
    environment: 'node',
  },
});
