import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

function smokeyPwaBuildStampPlugin(appBuildId, buildTime) {
  let outDir = 'dist';

  return {
    name: 'smokey-pwa-build-stamp',
    configResolved(resolved) {
      outDir = resolved.build?.outDir || 'dist';
    },
    closeBundle() {
      const targetDir = path.resolve(process.cwd(), outDir);
      if (!fs.existsSync(targetDir)) return;

      const versionFile = path.join(targetDir, 'version.json');
      fs.writeFileSync(
        versionFile,
        JSON.stringify({ version: appBuildId, buildTime, app: 'smokey-react' }, null, 2) + '\n',
        'utf8'
      );

      const swFile = path.join(targetDir, 'sw.js');
      if (fs.existsSync(swFile)) {
        const raw = fs.readFileSync(swFile, 'utf8');
        const stamped = raw.replace(/__SW_CACHE_VERSION__/g, `smokeyhut-pwa-${appBuildId}`);
        fs.writeFileSync(swFile, stamped, 'utf8');
      }
    },
  };
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const redesignMode = env.REDESIGN_MODE === 'true' || env.VITE_REDESIGN_MODE === 'true';
  const now = new Date();
  const appBuildId = `${now.toISOString().slice(0, 10).replace(/-/g, '.')}-${now.getTime().toString(36)}`;
  const buildTime = now.toISOString();

  return {
    plugins: [react(), tailwindcss(), smokeyPwaBuildStampPlugin(appBuildId, buildTime)],
    define: {
      __APP_BUILD_ID__: JSON.stringify(appBuildId),
      __REDESIGN_MODE__: JSON.stringify(redesignMode),
      'import.meta.env.REDESIGN_MODE': JSON.stringify(env.REDESIGN_MODE ?? ''),
      'import.meta.env.VITE_REDESIGN_MODE': JSON.stringify(
        env.VITE_REDESIGN_MODE ?? (redesignMode ? 'true' : '')
      ),
    },
    build: {
      chunkSizeWarningLimit: 1600,
    },
  };
});
