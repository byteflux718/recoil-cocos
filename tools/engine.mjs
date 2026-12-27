// 注意 view（畫面大小）屬於 ui 模組，不能關。
// 產生 settings/v2/packages/engine.json：只留 2D 需要的引擎模組，其他全部關掉，檔案才小。
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const on = ['base', 'gfx-webgl', '2d', 'ui', 'affine-transform', 'legacy-pipeline', 'mask', 'graphics', 'tween', 'particle-2d'];
const all = [
  'base', 'gfx-webgl', 'gfx-webgl2', 'gfx-webgpu', 'animation', 'skeletal-animation', '3d', 'meshopt', '2d', 'sorting-2d', 'xr', 'rich-text', 'mask', 'graphics',
  'ui-skew', 'affine-transform', 'ui', 'particle', 'physics', 'physics-ammo', 'physics-cannon', 'physics-physx', 'physics-builtin', 'physics-2d', 'physics-2d-box2d',
  'physics-2d-box2d-wasm', 'physics-2d-builtin', 'physics-2d-box2d-jsb', 'intersection-2d', 'primitive', 'profiler', 'occlusion-query', 'geometry-renderer',
  'debug-renderer', 'particle-2d', 'audio', 'video', 'webview', 'tween', 'websocket', 'websocket-server', 'terrain', 'light-probe', 'tiled-map', 'vendor-google',
  'spine', 'spine-3.8', 'spine-4.2', 'dragon-bones', 'marionette', 'procedural-animation', 'custom-pipeline-post-process', 'render-pipeline', 'custom-pipeline', 'legacy-pipeline',
];
const cache = Object.fromEntries(all.map((k) => [k, { _value: on.includes(k) || k === 'render-pipeline' }]));
Object.assign(cache.physics, { _option: 'physics-ammo' });
Object.assign(cache['physics-2d'], { _option: 'physics-2d-box2d' });
Object.assign(cache['render-pipeline'], { _option: 'legacy-pipeline' });
Object.assign(cache.spine, { _option: 'spine-3.8' });
const file = join(dirname(fileURLToPath(import.meta.url)), '../settings/v2/packages/engine.json');
writeFileSync(file, `${JSON.stringify({
  __version__: '1.0.12',
  modules: {
    configs: { defaultConfig: { name: 'default', cache, flags: {}, includeModules: on, noDeprecatedFeatures: { value: false, version: '' } } },
    globalConfigKey: 'defaultConfig', graphics: { pipeline: 'legacy-pipeline' },
  },
  macroConfig: { ENABLE_TRANSPARENT_CANVAS: false },
}, null, 2)}\n`);
