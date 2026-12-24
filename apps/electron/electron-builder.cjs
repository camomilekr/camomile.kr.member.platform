const { existsSync } = require('node:fs');
const path = require('node:path');
const { productionRendererUrl } = require('./dist/renderer-url.js');

const envPath = path.join(__dirname, '.env.production');
if (existsSync(envPath)) process.loadEnvFile(envPath);

module.exports = {
  appId: 'kr.camomile.memberplatform',
  productName: 'Camomile',
  directories: { output: 'release' },
  files: ['dist/**/*.js', 'package.json'],
  asar: true,
  npmRebuild: false,
  extraMetadata: {
    rendererUrl: productionRendererUrl(process.env.ELECTRON_RENDERER_URL),
  },
  artifactName: 'Camomile-${version}-${os}-${arch}.${ext}',
  mac: {
    category: 'public.app-category.productivity',
    target: [
      { target: 'dmg', arch: ['arm64', 'x64'] },
      { target: 'zip', arch: ['arm64', 'x64'] },
    ],
  },
  win: { target: [{ target: 'nsis', arch: ['x64'] }] },
  nsis: { oneClick: false, allowToChangeInstallationDirectory: true },
};
