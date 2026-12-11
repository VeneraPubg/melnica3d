import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

/*
 * Модель экспортирована из Blender (melnica.blend):
 *  - Podium          — подиум 10×10 (трава, земля, дорожка);
 *  - Windmill_Parts  — башня, крыша, пояс, ступица и 4 лопасти (родитель Mill_Hub);
 *  - Tree_Model      — 9 ёлок по краям подиума;
 *  - клип Mill_HubAction — полный оборот лопастей, 21 кадр × 24 fps ≈ 0.83 с.
 * Файл melnica_animated.glb собран скриптом export_legacy.py (Blender 5.3, режим ACTIONS),
 * lights/camera/тени создаются здесь.
 */
const MODEL_URL = "melnica_animated.glb";

const canvas = document.querySelector("#scene");
const speedRange = document.querySelector("#speed-range");
const playToggle = document.querySelector("#play-toggle");
const loaderEl = document.querySelector("#loader");
const loaderText = document.querySelector("#loader-text");

/* ---------------------------------------------------------------- renderer */
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.BasicShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;

/* ---------------------------------------------------------------- scene */
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9fc4e8);
scene.fog = new THREE.Fog(0x9fc4e8, 26, 52);

const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.35;
pmrem.dispose();

const camera = new THREE.PerspectiveCamera(38, window.innerWidth / window.innerHeight, 0.1, 120);
camera.position.set(17, 13, 21);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(1.2, 3.6, -0.6);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.enablePan = false;
controls.minDistance = 8;
controls.maxDistance = 40;
controls.minPolarAngle = 0.25;
controls.maxPolarAngle = Math.PI / 2 - 0.06;
controls.autoRotate = true;
controls.autoRotateSpeed = 0.3;
controls.addEventListener("start", () => (controls.autoRotate = false));
controls.update();

/* ---------------------------------------------------------------- light */
scene.add(new THREE.HemisphereLight(0xdcecff, 0x4a6a3a, 0.9));

const sun = new THREE.DirectionalLight(0xfff3e0, 2.6);
sun.position.set(9, 16, 7);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 60;
sun.shadow.camera.left = -12;
sun.shadow.camera.right = 12;
sun.shadow.camera.top = 14;
sun.shadow.camera.bottom = -6;
sun.shadow.bias = -0.0005;
sun.shadow.normalBias = 0.03;
sun.target.position.set(0, 0, 0);
scene.add(sun, sun.target);

const rim = new THREE.DirectionalLight(0xa8c8ff, 0.7);
rim.position.set(-10, 7, -9);
scene.add(rim);

/* ---------------------------------------------------------------- model */
let mixer = null;
let clipAction = null;
let isPlaying = true;
const clock = new THREE.Clock();

// Blender отдаёт по клипу на объект — склеиваем их в один цикл.
function mergeClips(animations, name) {
  const tracks = [];
  let duration = 0;
  for (const anim of animations) {
    tracks.push(...anim.tracks);
    duration = Math.max(duration, anim.duration);
  }
  return new THREE.AnimationClip(name, duration, tracks);
}

const loader = new GLTFLoader();
const modelPromise = loader.loadAsync(MODEL_URL, (e) => {
  if (e.total) loaderText.textContent = `Загрузка модели… ${Math.round((e.loaded / e.total) * 100)}%`;
});

modelPromise
  .then((gltf) => {
    const model = gltf.scene;

    // Клипы названы по действиям объектов; собираем один общий клип,
    // чтобы все дорожки проигрывались синхронно.
    const clip = mergeClips(gltf.animations, "MelnicaLoop");

    // Имена узлов с точками (Pine_Tree.001) PropertyBinding превращает в слэши,
    // поэтому дорожки пересобираем по UUID узлов.
    const byKey = new Map();
    model.traverse((o) => byKey.set(o.name.replace(/\./g, ""), o));
    for (const track of clip.tracks) {
      const dot = track.name.lastIndexOf(".");
      const nodeName = track.name.slice(0, dot);
      const prop = track.name.slice(dot + 1);
      const node = model.getObjectByName(nodeName) || byKey.get(nodeName.replace(/\./g, ""));
      if (node) track.name = `${node.uuid}.${prop}`;
      else console.warn("Нет узла для дорожки", track.name);
    }

    // Материалы Blender-экспорта уже PBR (Base Color / Roughness), но без текстур —
    // чуть смягчаем плоскую заливку и включаем тени.
    model.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true;
      o.receiveShadow = true;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        if (!m) continue;
        // Часть мешей Blender вывернута относительно отсечения задних граней:
        // рендерим двусторонне, чтобы фасады и тени выглядели корректно.
        m.side = THREE.DoubleSide;
        m.shadowSide = THREE.FrontSide;
        m.envMapIntensity = 0.5;
        if (m.roughness > 0.7) m.roughness = 0.78;
        m.needsUpdate = true;
      }
    });

    scene.add(model);

    // Лопасти в Blender повёрнуты относительно своей локальной оси Z (размах куба),
    // а ступица крутится вокруг локальной Y — без поправки лопасти «висят» сбоку.
    // Разворачиваем каждую лопасть вокруг собственного размаха на 90°, чтобы он лёг
    // в плоскость вращения; анимация ступицы применяется после.
    model.traverse((o) => {
      if (/^Mill_Blade_\d$/.test(o.name)) {
        o.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2));
      }
    });

    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const radius = Math.max(size.x, size.z) * 0.5;

    // Камера и таргет — по центру башни, чуть ниже крыши.
    const focus = new THREE.Vector3(center.x, size.y * 0.44, center.z);
    controls.target.copy(focus);
    controls.minDistance = radius * 1.6;
    controls.maxDistance = radius * 6;
    camera.position.copy(focus).add(new THREE.Vector3(0.6, 0.36, 0.72).normalize().multiplyScalar(radius * 3.1));
    camera.lookAt(focus);
    controls.update();

    const sc = sun.shadow.camera;
    sc.left = -radius * 1.6;
    sc.right = radius * 1.6;
    sc.top = size.y + 2;
    sc.bottom = -2;
    sc.updateProjectionMatrix();
    sun.target.position.set(center.x, 0, center.z);
    sun.target.updateMatrixWorld();

    if (clip.tracks.length) {
      mixer = new THREE.AnimationMixer(model);
      clipAction = mixer.clipAction(clip);
      clipAction.setLoop(THREE.LoopRepeat, Infinity).play();
      console.log(
        "clips:",
        gltf.animations.map((c) => `${c.name} ${c.duration.toFixed(2)}s`).join(", ")
      );
    } else {
      console.warn("В GLB нет анимаций");
    }

    loaderEl.classList.add("is-hidden");
    setTimeout(() => (loaderEl.hidden = true), 500);
    window.__ready = true;
  })
  .catch((err) => {
    // Модель или модуль из vendor/ не загрузились — без этого спиннер крутился бы вечно.
    console.error("GLB load error", err);
    loaderEl.classList.add("is-error");
    loaderText.textContent = "Не удалось загрузить GLB — откройте консоль (F12)";
  });

/* ---------------------------------------------------------------- ui */
playToggle.addEventListener("click", () => {
  if (!mixer) return;
  isPlaying = !isPlaying;
  playToggle.textContent = isPlaying ? "Пауза" : "Играть";
  mixer.timeScale = isPlaying ? Number(speedRange.value) : 0;
});

speedRange.addEventListener("input", () => {
  if (mixer && isPlaying) mixer.timeScale = Number(speedRange.value);
});

window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// Показываем ошибку вместо вечного спиннера, если модули или модель не загрузились.
setTimeout(() => {
  if (window.__ready) return;
  loaderEl.classList.add("is-error");
  if (!loaderText.textContent.includes("Ошибка") && !loaderText.textContent.includes("Не удалось")) {
    loaderText.textContent = "Модель не загрузилась — откройте консоль (F12)";
  }
}, 15000);

renderer.setAnimationLoop(() => {
  const delta = Math.min(clock.getDelta(), 0.1);
  mixer?.update(delta);
  controls.update();
  renderer.render(scene, camera);
});

window.__viewer = {
  get mixer() {
    return mixer;
  },
  get action() {
    return clipAction;
  },
  scene,
  camera,
  controls,
  renderer,
};
