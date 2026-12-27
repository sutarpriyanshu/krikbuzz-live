import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/** Tells the service worker which files to store. Of the fonts, only the letters the app uses. The 3D stadium is large and of use only online. */
function offlineFiles(): Plugin {
  return {
    name: 'offline-files',
    apply: 'build',
    enforce: 'post',
    generateBundle(_, bundle) {
      const built = Object.keys(bundle).filter((name) => /^assets\/.*(\.js|\.css|bricolage-grotesque-latin-wdth-normal-[^.]*\.woff2)$/.test(name) && !/^assets\/(Stage|GroundView|open)-/.test(name));
      const files = ['/', '/theme.js', '/manifest.webmanifest', '/icons/logo-192.png', ...built.map((name) => `/${name}`)];
      const worker = bundle['sw.js'];
      const page = bundle['index.html'];
      if (worker?.type !== 'chunk' || page?.type !== 'asset') this.error('The service worker or the page was not built.');
      // Any change gives a new version, and browsers then store the new files.
      const version = createHash('sha256').update(files.join() + worker.code + page.source).digest('hex').slice(0, 12);
      worker.code = worker.code.replace('self.__FILES__', () => JSON.stringify(files)).replace('self.__VERSION__', () => JSON.stringify(version));
      if (worker.code.includes('self.__')) this.error('The service worker did not get its file list.');
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), offlineFiles()],
  // The phone keeps score with the same rules as the server.
  resolve: {
    alias: {
      '@cricket': fileURLToPath(new URL('../server/src/cricket', import.meta.url)),
      '@news': fileURLToPath(new URL('../server/src/news', import.meta.url)),
      '@realCricket': fileURLToPath(new URL('../server/src/realCricket', import.meta.url)),
      '@superLeague': fileURLToPath(new URL('../server/src/superLeague', import.meta.url)),
      '@leagues': fileURLToPath(new URL('../server/src/leagues', import.meta.url)),
    },
  },
  build: {
    rollupOptions: {
      input: { index: 'index.html', sw: 'src/sw/sw.ts' },
      output: { entryFileNames: ({ name }) => (name === 'sw' ? 'sw.js' : 'assets/[name]-[hash].js') },
    },
  },
  server: { proxy: { '/api': 'http://localhost:3000', '/ws': { target: 'ws://localhost:3000', ws: true } } },
});
