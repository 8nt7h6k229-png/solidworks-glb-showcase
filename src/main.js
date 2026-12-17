import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const MODEL_URL = './組合件.glb';
const host = document.querySelector('#canvas-host');
const viewport = document.querySelector('#viewport');
const loading = document.querySelector('#loading');
const loadDetail = document.querySelector('#load-detail');
const errorBox = document.querySelector('#error');
const modelStatus = document.querySelector('#model-status');
const detailStatus = document.querySelector('#detail-status');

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
let isOrtho = false, wireframe = false;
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
createCameras();
new ResizeObserver(resize).observe(host);

const loader = new GLTFLoader();
function showLoadError(err) {
  loading.hidden = true;
  errorBox.hidden = false;
  errorBox.textContent = `模型載入失敗：${err?.message || '找不到模型檔或網路載入錯誤'}。請確認 GitHub Repository 根目錄存在「組合件.glb」，且檔名大小寫與路徑完全一致。`;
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
    modelCenter.set(0,0,0);
    fitCamera();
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
