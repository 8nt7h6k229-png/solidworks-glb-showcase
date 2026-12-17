import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const DEFAULT_MODEL_URL = './組合件.glb';
const requestedModel = new URLSearchParams(location.search).get('model');
const isSafeModelName = name => Boolean(name && /^.+\.glb$/i.test(name) && !/[\\/]/.test(name) && name !== '.' && name !== '..');
const defaultNameEncoded = DEFAULT_MODEL_URL.replace(/^\.\//, '');
let defaultModelName = defaultNameEncoded;
try { defaultModelName = decodeURIComponent(defaultNameEncoded); } catch { /* Keep the configured filename if it is not URL-encoded. */ }
const MODEL_FILENAME = isSafeModelName(requestedModel) ? requestedModel : defaultModelName;
const MODEL_URL = `./${encodeURIComponent(MODEL_FILENAME)}`;
const host = document.querySelector('#canvas-host');
const viewport = document.querySelector('#viewport');
const loading = document.querySelector('#loading');
const loadDetail = document.querySelector('#load-detail');
const errorBox = document.querySelector('#error');
const modelStatus = document.querySelector('#model-status');
const detailStatus = document.querySelector('#detail-status');
const partTree = document.querySelector('#part-tree');
const partCount = document.querySelector('#part-count');
const bomList = document.querySelector('#bom-list');
const bomCount = document.querySelector('#bom-count');
const measureLabel = document.querySelector('#measure-label');
document.querySelector('#model-name').textContent = MODEL_FILENAME;
document.querySelector('#info-model-name').textContent = MODEL_FILENAME;
document.querySelector('#load-detail').textContent = `準備載入 ${MODEL_FILENAME}`;
document.title = `${MODEL_FILENAME}｜PVOS Viewer`;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x17242e);
scene.add(new THREE.HemisphereLight(0xdceeff, 0x52616b, 2.0));
const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(5,8,7); scene.add(key);
const fill = new THREE.DirectionalLight(0xa8d5ff, 1.0); fill.position.set(-6,2,-5); scene.add(fill);

const renderer = new THREE.WebGLRenderer({antialias:true, alpha:false, powerPreference:'high-performance'});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
host.appendChild(renderer.domElement);

let camera, perspectiveCamera, orthoCamera, controls, model, modelCenter = new THREE.Vector3(), modelRadius = 5;
let isOrtho = false, wireframe = false, measureMode = false, sectionEnabled = false, selectedMesh = null;
let partRecords = [], measurementPoints = [], measureHelpers = [];
const modelBounds = new THREE.Box3();
const sectionPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
const raycaster = new THREE.Raycaster();
const pointerNdc = new THREE.Vector2();
const defaultDirection = new THREE.Vector3(1, .8, 1).normalize();

function createCameras() {
  const aspect = Math.max(1, host.clientWidth) / Math.max(1, host.clientHeight);
  perspectiveCamera = new THREE.PerspectiveCamera(42, aspect, 0.001, 1e7);
  orthoCamera = new THREE.OrthographicCamera(-5*aspect,5*aspect,5,-5,0.001,1e7);
  camera = perspectiveCamera;
  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.075;
  controls.rotateSpeed = 0.75;
  controls.zoomSpeed = 0.8;
  controls.panSpeed = 0.8;
  controls.screenSpacePanning = true;
  controls.minDistance = 0.001;
  controls.maxDistance = 1e7;
  controls.minZoom = 0.02;
  controls.maxZoom = 500;
  controls.target.copy(modelCenter);
  controls.update();
}
function fitCamera(direction = defaultDirection) {
  if (!model || !camera) return;
  const dir = direction.clone().normalize();
  const distance = Math.max(modelRadius / Math.sin(THREE.MathUtils.degToRad(21)), modelRadius * 2.2);
  const targetPos = modelCenter.clone().addScaledVector(dir, distance);
  perspectiveCamera.position.copy(targetPos);
  perspectiveCamera.near = Math.max(modelRadius / 10000, 0.0001);
  perspectiveCamera.far = Math.max(modelRadius * 100, 1000);
  perspectiveCamera.updateProjectionMatrix();
  const aspect = Math.max(1, host.clientWidth) / Math.max(1, host.clientHeight);
  const halfHeight = modelRadius * 1.25;
  orthoCamera.left = -halfHeight * aspect; orthoCamera.right = halfHeight * aspect;
  orthoCamera.top = halfHeight; orthoCamera.bottom = -halfHeight;
  orthoCamera.near = Math.max(modelRadius / 10000, 0.0001);
  orthoCamera.far = Math.max(modelRadius * 100, 1000);
  orthoCamera.position.copy(targetPos); orthoCamera.updateProjectionMatrix();
  controls.target.copy(modelCenter); controls.update();
  if (isOrtho) { controls.object = orthoCamera; camera = orthoCamera; controls.update(); }
}
function setView(name) {
  const dirs = {
    front:new THREE.Vector3(0,0,1), back:new THREE.Vector3(0,0,-1),
    left:new THREE.Vector3(-1,0,0), right:new THREE.Vector3(1,0,0),
    top:new THREE.Vector3(0,1,0), bottom:new THREE.Vector3(0,-1,0),
    iso:defaultDirection
  };
  fitCamera(dirs[name] || defaultDirection);
}
function resize() {
  const w = Math.max(1, host.clientWidth), h = Math.max(1, host.clientHeight), aspect = w/h;
  renderer.setSize(w,h,false);
  if (perspectiveCamera) { perspectiveCamera.aspect=aspect; perspectiveCamera.updateProjectionMatrix(); }
  if (orthoCamera) {
    const hh = modelRadius * 1.25;
    orthoCamera.left=-hh*aspect; orthoCamera.right=hh*aspect; orthoCamera.top=hh; orthoCamera.bottom=-hh;
    orthoCamera.updateProjectionMatrix();
  }
}
function displayName(object, index) {
  const name = (object.name || '').trim();
  return name && !name.includes('\ufffd') ? name : `零件 ${String(index + 1).padStart(3, '0')}`;
}
function buildPartData(gltf) {
  partRecords = [];
  const sourceNameByNodeName = new Map();
  for (const nodeDef of gltf.parser.json.nodes || []) {
    const meshName = Number.isInteger(nodeDef.mesh) ? gltf.parser.json.meshes[nodeDef.mesh]?.name : '';
    if (nodeDef.name && meshName) sourceNameByNodeName.set(nodeDef.name, meshName);
  }
  model.traverse(object => {
    if (!object.isMesh) return;
    const instanceName = displayName(object, partRecords.length);
    const association = gltf.parser?.associations?.get(object);
    const nodeDef = Number.isInteger(association?.nodes) ? gltf.parser.json.nodes[association.nodes] : null;
    const meshDef = Number.isInteger(nodeDef?.mesh) ? gltf.parser.json.meshes[nodeDef.mesh] : null;
    const sourceName = (meshDef?.name || sourceNameByNodeName.get(object.name) || '').trim();
    const name = sourceName && !sourceName.includes('\ufffd') ? sourceName : instanceName;
    const label = name === instanceName ? name : `${name} [${instanceName}]`;
    partRecords.push({ object, name, instanceName, label });
  });
  partCount.textContent = `共 ${partRecords.length} 個網格零件`;
  renderPartTree();
  const groups = new Map();
  for (const part of partRecords) groups.set(part.name, (groups.get(part.name) || 0) + 1);
  const rows = [...groups].sort((a, b) => a[0].localeCompare(b[0], 'zh-Hant'));
  bomCount.textContent = `${rows.length} 種名稱／${partRecords.length} 個網格`;
  bomList.replaceChildren();
  for (const [name, quantity] of rows) {
    const row = document.createElement('div'); row.className = 'bom-row';
    const label = document.createElement('span'); label.textContent = name;
    const count = document.createElement('strong'); count.textContent = quantity;
    row.append(label, count); bomList.append(row);
  }
  document.querySelector('#export-bom').onclick = () => {
    const csv = ['零件名稱,數量', ...rows.map(([name, quantity]) => `"${name.replaceAll('"', '""')}",${quantity}`)].join('\r\n');
    const link = document.createElement('a'); link.href = URL.createObjectURL(new Blob(['\ufeff', csv], {type: 'text/csv;charset=utf-8'}));
    link.download = '組合件_BOM.csv'; link.click(); setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };
}
function renderPartTree() {
  const query = document.querySelector('#part-search').value.trim().toLocaleLowerCase();
  partTree.replaceChildren();
  if (!model) return;
  const byObject = new Map(partRecords.map(part => [part.object, part]));
  function matchingCount(object) {
    const own = byObject.get(object);
    let count = own && (!query || `${own.label} ${own.name} ${own.instanceName}`.toLocaleLowerCase().includes(query)) ? 1 : 0;
    for (const child of object.children) count += matchingCount(child);
    return count;
  }
  function appendBranch(object, parent, depth) {
    if (!matchingCount(object)) return;
    if (object.isMesh) {
      const part = byObject.get(object);
      if (!part || (query && !`${part.label} ${part.name} ${part.instanceName}`.toLocaleLowerCase().includes(query))) return;
      const row = document.createElement('button'); row.type = 'button'; row.className = 'part-row';
      row.style.paddingLeft = `${Math.min(depth * 11 + 8, 72)}px`;
      row.textContent = part.label; row.title = `${part.name} — ${part.instanceName}`; row.setAttribute('aria-label', `選取零件 ${part.label}`);
      row.onclick = () => selectMesh(part.object);
      if (part.object === selectedMesh) row.classList.add('selected');
      parent.append(row);
      return;
    }
    if (object === model) { object.children.forEach(child => appendBranch(child, parent, depth)); return; }
    const details = document.createElement('details'); details.className = 'tree-group'; details.open = Boolean(query) || depth < 1;
    const summary = document.createElement('summary');
    summary.textContent = object.name || `子組合件（${matchingCount(object)} 個零件）`;
    details.append(summary);
    for (const child of object.children) appendBranch(child, details, depth + 1);
    parent.append(details);
  }
  for (const child of model.children) appendBranch(child, partTree, 0);
}
function highlightMaterial(material) {
  const clone = material.clone();
  if (clone.emissive) { clone.emissive.set(0x27e8b5); clone.emissiveIntensity = 1.25; }
  else if (clone.color) clone.color.lerp(new THREE.Color(0x27e8b5), .72);
  return clone;
}
function selectMesh(mesh) {
  if (selectedMesh) {
    const oldMaterials = selectedMesh.userData.__viewerOriginalMaterial;
    if (oldMaterials) {
      const highlighted = Array.isArray(selectedMesh.material) ? selectedMesh.material : [selectedMesh.material];
      highlighted.forEach(material => material.dispose());
      selectedMesh.material = oldMaterials;
      delete selectedMesh.userData.__viewerOriginalMaterial;
    }
  }
  selectedMesh = mesh;
  if (mesh) {
    mesh.userData.__viewerOriginalMaterial = mesh.material;
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(highlightMaterial) : highlightMaterial(mesh.material);
  }
  renderPartTree();
}
function updateSectionPlane() {
  if (!model) return;
  const axis = document.querySelector('#section-axis').value;
  const low = modelBounds.min[axis], high = modelBounds.max[axis];
  const position = THREE.MathUtils.lerp(low, high, Number(document.querySelector('#section-position').value) / 100);
  sectionPlane.normal.set(axis === 'x' ? 1 : 0, axis === 'y' ? 1 : 0, axis === 'z' ? 1 : 0);
  sectionPlane.constant = -position;
  model.traverse(object => {
    if (!object.isMesh) return;
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    materials.forEach(material => { material.clippingPlanes = sectionEnabled ? [sectionPlane] : []; material.needsUpdate = true; });
  });
}
function clearMeasurement() {
  for (const helper of measureHelpers) { scene.remove(helper); helper.geometry?.dispose(); helper.material?.dispose(); }
  measureHelpers = []; measurementPoints = []; measureLabel.hidden = true;
}
function pickAt(event) {
  const rect = renderer.domElement.getBoundingClientRect();
  pointerNdc.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
  raycaster.setFromCamera(pointerNdc, camera);
  return raycaster.intersectObjects(partRecords.map(part => part.object), false)[0];
}
function addMeasurementPoint(point) {
  const marker = new THREE.Mesh(new THREE.SphereGeometry(Math.max(modelRadius * .004, .001), 12, 8), new THREE.MeshBasicMaterial({color: 0xffc857, depthTest: false}));
  marker.position.copy(point); marker.renderOrder = 999; scene.add(marker); measureHelpers.push(marker); measurementPoints.push(point.clone());
  if (measurementPoints.length === 1) {
    measureLabel.textContent = '起點已選，請再點選終點'; measureLabel.hidden = false; return;
  }
  const [a, b] = measurementPoints, distance = a.distanceTo(b);
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([a, b]), new THREE.LineBasicMaterial({color: 0xffc857, depthTest: false}));
  line.renderOrder = 998; scene.add(line); measureHelpers.push(line);
  measureLabel.textContent = distance < 1 ? `直線距離 ${(distance * 1000).toFixed(1)} mm（GLB 網格估算）` : `直線距離 ${distance.toFixed(3)} m（GLB 網格估算）`;
  measureLabel.hidden = false;
  measurementPoints = [];
}
let pointerStart = null;
createCameras();
new ResizeObserver(resize).observe(host);

const loader = new GLTFLoader();
function showLoadError(err) {
  loading.hidden = true;
  errorBox.hidden = false;
  errorBox.textContent = `模型載入失敗：${err?.message || '找不到模型檔或網路載入錯誤'}。請確認 GitHub Repository 根目錄存在「${MODEL_FILENAME}」，且檔名大小寫與路徑完全一致。`;
  modelStatus.textContent = '載入失敗'; detailStatus.textContent = '錯誤';
  console.error(err);
}
loader.load(MODEL_URL, gltf => {
  try {
    model = gltf.scene;
    scene.add(model);
    const box = new THREE.Box3().setFromObject(model);
    if (box.isEmpty()) throw new Error('模型沒有可顯示的幾何資料。');
    box.getCenter(modelCenter);
    const size = box.getSize(new THREE.Vector3());
    modelRadius = Math.max(size.length()/2, 0.001);
    model.position.sub(modelCenter);
    modelBounds.copy(box).translate(new THREE.Vector3(-modelCenter.x, -modelCenter.y, -modelCenter.z));
    modelCenter.set(0,0,0);
    fitCamera();
    buildPartData(gltf);
    updateSectionPlane();
    loading.hidden = true;
    modelStatus.textContent = '模型載入完成';
    detailStatus.textContent = '已載入';
  } catch (err) { showLoadError(err); }
}, xhr => {
  if (xhr.total) {
    const percent = Math.round(xhr.loaded/xhr.total*100);
    if (percent >= 100) {
      loadDetail.textContent = '模型資料已接收，正在解析幾何…';
      modelStatus.textContent = '正在解析模型'; detailStatus.textContent = '解析中';
    } else loadDetail.textContent = `載入進度 ${Math.max(0, percent)}%`;
  }
  else loadDetail.textContent = `已載入 ${(xhr.loaded/1024/1024).toFixed(1)} MB`;
}, showLoadError);

renderer.domElement.addEventListener('pointerdown', event => { pointerStart = {x: event.clientX, y: event.clientY}; });
renderer.domElement.addEventListener('pointerup', event => {
  if (!pointerStart) return;
  const moved = Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y);
  pointerStart = null;
  if (moved > 5 || !model) return;
  const hit = pickAt(event);
  if (!hit) return;
  if (measureMode) addMeasurementPoint(hit.point);
  else selectMesh(hit.object);
});
document.querySelector('#measure').addEventListener('click', event => {
  measureMode = !measureMode;
  event.currentTarget.textContent = `兩點量測：${measureMode ? '開' : '關'}`;
  renderer.domElement.style.cursor = measureMode ? 'crosshair' : '';
});
document.querySelector('#clear-measure').addEventListener('click', clearMeasurement);
document.querySelector('#section-toggle').addEventListener('click', event => {
  sectionEnabled = !sectionEnabled;
  renderer.localClippingEnabled = sectionEnabled;
  event.currentTarget.textContent = `剖切：${sectionEnabled ? '開' : '關'}`;
  document.querySelector('#section-axis').disabled = !sectionEnabled;
  document.querySelector('#section-position').disabled = !sectionEnabled;
  updateSectionPlane();
});
document.querySelector('#section-axis').addEventListener('change', updateSectionPlane);
document.querySelector('#section-position').addEventListener('input', updateSectionPlane);
document.querySelector('#part-search').addEventListener('input', renderPartTree);
document.querySelectorAll('.inspector-tabs button').forEach(button => button.addEventListener('click', () => {
  document.querySelectorAll('.inspector-tabs button').forEach(item => item.classList.toggle('active', item === button));
  document.querySelectorAll('.inspector-panel').forEach(panel => { panel.hidden = panel.id !== button.dataset.panel; });
}));
document.querySelector('#inspector-toggle').addEventListener('click', () => document.querySelector('.properties').classList.toggle('open'));

document.querySelectorAll('[data-view]').forEach(btn => btn.addEventListener('click', () => setView(btn.dataset.view)));
document.querySelector('#home-view').addEventListener('click', () => setView('iso'));
document.querySelector('#reset').addEventListener('click', () => setView('iso'));
document.querySelector('#projection').addEventListener('click', e => {
  if (!perspectiveCamera || !orthoCamera) return;
  const old = camera, next = isOrtho ? perspectiveCamera : orthoCamera;
  next.position.copy(old.position); next.quaternion.copy(old.quaternion);
  controls.object = next; camera = next; isOrtho = !isOrtho;
  controls.update();
  e.currentTarget.textContent = isOrtho ? '正投影' : '透視投影';
});
document.querySelector('#wireframe').addEventListener('click', e => {
  if (!model) return;
  wireframe = !wireframe;
  model.traverse(o => {
    if (!o.isMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    mats.forEach(m => { if (m && 'wireframe' in m) m.wireframe = wireframe; });
  });
  e.currentTarget.textContent = `線框模式：${wireframe ? '開' : '關'}`;
});
document.querySelector('#fullscreen').addEventListener('click', async () => {
  if (!document.fullscreenElement) await viewport.requestFullscreen?.();
  else await document.exitFullscreen?.();
});
function animate() { requestAnimationFrame(animate); controls.update(); renderer.render(scene,camera); }
animate();
