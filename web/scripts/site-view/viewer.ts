import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';

declare const SITE_DATA: { obj: string; trees: { position: number[]; scale: number[]; species: string; layer: string; footprint: number }[]; origin: number[]; digest: string; buildings: string[] };
const scene = new THREE.Scene();
scene.background = new THREE.Color('#dce9e6');
scene.fog = new THREE.Fog('#dce9e6', 180, 400);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.querySelector('#view')!.appendChild(renderer.domElement);
const camera = new THREE.PerspectiveCamera(36, window.innerWidth / window.innerHeight, 0.1, 1000);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI / 2.03;
controls.minDistance = 15;
controls.maxDistance = 250;
scene.add(new THREE.HemisphereLight('#f7f6df', '#576c50', 2.0));
const sun = new THREE.DirectionalLight('#fff1d2', 2.6);
sun.position.set(-40, 100, -60);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -100; sun.shadow.camera.right = 100;
sun.shadow.camera.top = 100; sun.shadow.camera.bottom = -100;
sun.shadow.camera.near = 1; sun.shadow.camera.far = 300;
sun.shadow.bias = -0.00015;
scene.add(sun);
const model = new OBJLoader().parse(SITE_DATA.obj);
const terrain = model.getObjectByName('eroded_terrain');
if (!terrain) throw new Error('Site OBJ has no eroded_terrain object');
const bounds = new THREE.Box3().setFromObject(terrain);
const center = bounds.getCenter(new THREE.Vector3());
const size = bounds.getSize(new THREE.Vector3());
model.traverse((child) => {
  if (!(child instanceof THREE.Mesh)) return;
  const name = child.name;
  let color = '#b7bd8c';
  if (name.startsWith('road')) color = '#b59b73';
  else if (name.startsWith('bridge')) color = '#80654f';
  else if (name.includes('foundation')) color = '#8d8777';
  else if (name.includes('access')) color = '#bdab8b';
  else if (name.includes('roof')) color = '#8d5b48';
  else if (name.includes('wall')) color = '#ded2b1';
  else if (name.includes('post') || name.includes('sill') || name.includes('lintel')) color = '#795c45';
  else if (name.includes('floor')) color = '#b9a17c';
  child.material = new THREE.MeshStandardMaterial({ color, roughness: 0.92, side: THREE.DoubleSide });
  child.receiveShadow = true;
  child.castShadow = !name.startsWith('eroded_terrain');
});
scene.add(model);
// Scatter positions are centimetres in world coordinates; the OBJ origin is metres.
const trees = new THREE.Group();
for (const item of SITE_DATA.trees) {
  const x = item.position[0] / 100 - SITE_DATA.origin[0];
  const y = item.position[1] / 100;
  const z = item.position[2] / 100 - SITE_DATA.origin[2];
  if (item.layer !== 'tree') {
    const radius = item.footprint / 100;
    const marker = new THREE.Mesh(new THREE.IcosahedronGeometry(radius, 1), new THREE.MeshStandardMaterial({ color: item.layer === 'shrub' ? '#728d58' : '#9d9a85', roughness: 1 }));
    marker.position.set(x, y + radius * 0.5, z); marker.scale.y = 0.65; marker.castShadow = true; trees.add(marker);
    continue;
  }
  const height = Math.max(2, item.scale[1] / 1000 * 8);
  const radius = Math.max(0.6, item.scale[0] / 1000 * 1.5);
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.12, radius * 0.16, height * 0.5, 6), new THREE.MeshStandardMaterial({color:'#695441'}));
  trunk.position.set(x, y + height * 0.25, z);
  const crown = new THREE.Mesh(new THREE.ConeGeometry(radius, height * 0.72, 7), new THREE.MeshStandardMaterial({color: item.species === 'conifer' ? '#43684c' : '#718355', roughness: 1}));
  crown.position.set(x, y + height * 0.64, z);
  trunk.castShadow = crown.castShadow = true;
  trees.add(trunk, crown);
}
scene.add(trees);
sun.target.position.copy(center); scene.add(sun.target);
controls.target.copy(center).add(new THREE.Vector3(0, 2, 0));
camera.position.copy(center).add(new THREE.Vector3(-size.x * 1.05, Math.max(size.x, size.z) * 1.15, size.z * 1.5).multiplyScalar(window.innerWidth < 600 ? 2 : 1));
controls.update();
document.querySelector('#buildings')!.textContent = `Terrain, access route and ${SITE_DATA.buildings.length} building shells: ${SITE_DATA.buildings.join(', ')}.`;
document.querySelector('#extent')!.textContent = `${size.x.toFixed(0)} × ${size.z.toFixed(0)} m · ${SITE_DATA.trees.length} scatter placements`;
document.querySelector('#digest')!.textContent = `Terrain ${SITE_DATA.digest}`;
window.addEventListener('resize', () => { camera.aspect = window.innerWidth / window.innerHeight; camera.updateProjectionMatrix(); renderer.setSize(window.innerWidth, window.innerHeight); });
function animate() { controls.update(); renderer.render(scene, camera); requestAnimationFrame(animate); }
animate();
