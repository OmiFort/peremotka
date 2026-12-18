import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const assetDir = new URL('./public/assets-pack/', import.meta.url);
const manifest = new URL('manifest.txt', assetDir);
const virtual = 'virtual:peremotka-assets';

export default defineConfig({
  base: '/peremotka/',
  plugins: [react(), tailwind(), {
    name: 'peremotka-asset-manifest',
    resolveId: id => id === virtual ? `\0${virtual}` : undefined,
    load(id) {
      if (id !== `\0${virtual}`) return;
      this.addWatchFile(fileURLToPath(manifest));
      const entries = readFileSync(manifest, 'utf8').split(/\r?\n/).flatMap(line => {
        const match = /^\s*([a-z0-9._-]+\.(?:png|mp4))\s*:\s*(.*)$/i.exec(line);
        return match && existsSync(new URL(match[1], assetDir)) ? [{ file: match[1], description: match[2] }] : [];
      });
      return `export default ${JSON.stringify(entries)};`;
    },
  }],
});
