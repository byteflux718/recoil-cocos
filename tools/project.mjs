// 產生主場景和每個素材的 .meta。平常這些由 Cocos 編輯器負責；這裡沒有編輯器，所以自己寫。
// 場景只放 Canvas、攝影機和一個腳本元件，其他節點都由程式建立。
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compress, uuidOf } from './ids.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const assets = join(root, 'assets');
const write = (file, data) => {
  const text = `${JSON.stringify(data, null, 2)}\n`;
  if (!existsSync(file) || readFileSync(file, 'utf8') !== text) writeFileSync(file, text);
};

// ---------- 場景 ----------
const UI = 33554432;
const id = (n) => ({ __id__: n });
const v3 = (x = 0, y = 0, z = 0) => ({ __type__: 'cc.Vec3', x, y, z });
const v4 = (x, y, z, w) => ({ __type__: 'cc.Vec4', x, y, z, w });
const color = (r, g, b, a = 255) => ({ __type__: 'cc.Color', r, g, b, a });
const node = (name, parent, children, components, pos) => ({
  __type__: 'cc.Node', _name: name, _objFlags: 0, __editorExtras__: {}, _parent: id(parent), _children: children.map(id), _active: true,
  _components: components.map(id), _prefab: null, _lpos: pos, _lrot: { __type__: 'cc.Quat', x: 0, y: 0, z: 0, w: 1 }, _lscale: v3(1, 1, 1),
  _mobility: 0, _layer: UI, _euler: v3(), _id: uuidOf(`scene/${name}`),
});
const part = (type, at, more) => ({ __type__: type, _name: '', _objFlags: 0, __editorExtras__: {}, node: id(at), _enabled: true, __prefab: null, ...more, _id: '' });
const W = 390;
const H = 844;
const scene = uuidOf('main.scene');
write(join(assets, 'main.scene'), [
  { __type__: 'cc.SceneAsset', _name: 'main', _objFlags: 0, __editorExtras__: {}, _native: '', scene: id(1) },
  { __type__: 'cc.Scene', _name: 'main', _objFlags: 0, __editorExtras__: {}, _parent: null, _children: [id(2)], _active: true, _components: [], _prefab: null,
    _lpos: v3(), _lrot: { __type__: 'cc.Quat', x: 0, y: 0, z: 0, w: 1 }, _lscale: v3(1, 1, 1), _mobility: 0, _layer: 1073741824, _euler: v3(),
    autoReleaseAssets: false, _globals: id(8), _id: scene },
  node('Canvas', 1, [3], [5, 6, 7], v3(W / 2, H / 2)),
  node('Camera', 2, [], [4], v3(0, 0, 1000)),
  part('cc.Camera', 3, {
    _projection: 0, _priority: 0, _fov: 45, _fovAxis: 0, _orthoHeight: H / 2, _near: 0, _far: 2000, _color: color(24, 16, 56), _depth: 1, _stencil: 0, _clearFlags: 7,
    _rect: { __type__: 'cc.Rect', x: 0, y: 0, width: 1, height: 1 }, _aperture: 19, _shutter: 7, _iso: 0, _screenScale: 1, _visibility: UI | 1073741824, _targetTexture: null,
  }),
  part('cc.UITransform', 2, { _contentSize: { __type__: 'cc.Size', width: W, height: H }, _anchorPoint: { __type__: 'cc.Vec2', x: 0.5, y: 0.5 } }),
  part('cc.Canvas', 2, { _cameraComponent: id(4), _alignCanvasWithScreen: true }),
  part(compress(uuidOf('scripts/Main.ts')), 2, {}),
  { __type__: 'cc.SceneGlobals', ambient: id(9), shadows: id(11), _skybox: id(10), fog: null, octree: null },
  { __type__: 'cc.AmbientInfo', _skyColorHDR: v4(0, 0, 0, 0.52), _skyColor: v4(0, 0, 0, 0.52), _skyIllumHDR: 20000, _skyIllum: 20000, _groundAlbedoHDR: v4(0, 0, 0, 0),
    _groundAlbedo: v4(0, 0, 0, 0), _skyColorLDR: v4(0.2, 0.5, 0.8, 1), _skyIllumLDR: 20000, _groundAlbedoLDR: v4(0.2, 0.2, 0.2, 1) },
  { __type__: 'cc.SkyboxInfo', _envLightingType: 0, _envmapHDR: null, _envmap: null, _envmapLDR: null, _diffuseMapHDR: null, _diffuseMapLDR: null, _enabled: false, _useHDR: true },
  { __type__: 'cc.ShadowsInfo', _enabled: false, _shadowColor: color(76, 76, 76), _normal: v3(0, 1, 0), _distance: 0 },
]);

// ---------- .meta ----------
const meta = {
  '.scene': (u) => ({ ver: '1.1.50', importer: 'scene', imported: true, uuid: u, files: ['.json'], subMetas: {}, userData: {} }),
  '.ts': (u) => ({ ver: '4.0.24', importer: 'typescript', imported: true, uuid: u, files: [], subMetas: {}, userData: {} }),
  // 子項目（貼圖、SpriteFrame）留給匯入時自己補
  '.png': (u) => ({ ver: '1.0.27', importer: 'image', imported: true, uuid: u, files: ['.json', '.png'], subMetas: {}, userData: { type: 'sprite-frame', hasAlpha: true, fixAlphaTransparencyArtifacts: true } }),
  dir: (u, path) => ({ ver: '1.2.0', importer: 'directory', imported: true, uuid: u, files: [], subMetas: {}, userData: path === 'resources' ? { isBundle: true, bundleName: 'resources', priority: 8 } : {} }),
};
let count = 0;
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const file = join(dir, name);
    const folder = statSync(file).isDirectory();
    if (folder) walk(file);
    const make = folder ? meta.dir : meta[extname(name)];
    if (!make) continue;
    const path = relative(assets, file).replaceAll('\\', '/');
    write(`${file}.meta`, make(uuidOf(path), path));
    count++;
  }
})(assets);
console.log(`場景 ${scene}，${count} 個 .meta`);
