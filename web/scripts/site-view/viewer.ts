import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { OBJLoader } from "three/addons/loaders/OBJLoader.js";
import type { BuildingDetails } from "./building-details";

declare const SITE_DATA: {
  obj: string;
  trees: {
    position: number[];
    scale: number[];
    species: string;
    layer: string;
    footprint: number;
  }[];
  origin: number[];
  digest: string;
  buildings: BuildingDetails[];
};
const scene = new THREE.Scene();
scene.background = new THREE.Color("#dce9e6");
scene.fog = new THREE.Fog("#dce9e6", 180, 400);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.querySelector("#view")!.appendChild(renderer.domElement);
const camera = new THREE.PerspectiveCamera(36, window.innerWidth / window.innerHeight, 0.1, 1000);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI / 2.03;
controls.minDistance = 15;
controls.maxDistance = 250;
scene.add(new THREE.HemisphereLight("#f7f6df", "#576c50", 2.0));
const sun = new THREE.DirectionalLight("#fff1d2", 2.6);
sun.position.set(-40, 100, -60);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -100;
sun.shadow.camera.right = 100;
sun.shadow.camera.top = 100;
sun.shadow.camera.bottom = -100;
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 300;
sun.shadow.bias = -0.00015;
sun.shadow.normalBias = 0.06;
scene.add(sun);
const model = new OBJLoader().parse(SITE_DATA.obj);
const terrain = model.getObjectByName("eroded_terrain");
if (!terrain) throw new Error("Site OBJ has no eroded_terrain object");
const bounds = new THREE.Box3().setFromObject(terrain);
const center = bounds.getCenter(new THREE.Vector3());
const size = bounds.getSize(new THREE.Vector3());
model.traverse((child) => {
  if (!(child instanceof THREE.Mesh)) return;
  const name = child.name;
  let color = "#b7bd8c";
  if (name.startsWith("road")) color = "#b59b73";
  else if (name.startsWith("bridge")) color = "#80654f";
  else if (name.includes("foundation")) color = "#8d8777";
  else if (name.includes("access")) color = "#bdab8b";
  else if (name.includes("roof")) color = "#8d5b48";
  else if (name.includes("wall")) color = "#ded2b1";
  else if (name.includes("post") || name.includes("sill") || name.includes("lintel"))
    color = "#795c45";
  else if (name.includes("floor")) color = "#b9a17c";
  child.material = new THREE.MeshStandardMaterial({
    color,
    roughness: 0.92,
    side: THREE.DoubleSide,
  });
  child.receiveShadow = true;
  child.castShadow = !name.startsWith("eroded_terrain");
});
scene.add(model);
// Scatter positions are centimetres in world coordinates; the OBJ origin is metres.
const trees = new THREE.Group();
for (const item of SITE_DATA.trees) {
  const x = item.position[0] / 100 - SITE_DATA.origin[0];
  const y = item.position[1] / 100;
  const z = item.position[2] / 100 - SITE_DATA.origin[2];
  if (item.layer !== "tree") {
    const radius = item.footprint / 100;
    const marker = new THREE.Mesh(
      new THREE.IcosahedronGeometry(radius, 1),
      new THREE.MeshStandardMaterial({
        color: item.layer === "shrub" ? "#728d58" : "#9d9a85",
        roughness: 1,
      }),
    );
    marker.position.set(x, y + radius * 0.5, z);
    marker.scale.y = 0.65;
    marker.castShadow = true;
    trees.add(marker);
    continue;
  }
  const height = Math.max(2, (item.scale[1] / 1000) * 8);
  const radius = Math.max(0.6, (item.scale[0] / 1000) * 1.5);
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.12, radius * 0.16, height * 0.5, 6),
    new THREE.MeshStandardMaterial({ color: "#695441" }),
  );
  trunk.position.set(x, y + height * 0.25, z);
  const crown = new THREE.Mesh(
    new THREE.ConeGeometry(radius, height * 0.72, 7),
    new THREE.MeshStandardMaterial({
      color: item.species === "conifer" ? "#43684c" : "#718355",
      roughness: 1,
    }),
  );
  crown.position.set(x, y + height * 0.64, z);
  trunk.castShadow = crown.castShadow = true;
  trees.add(trunk, crown);
}
scene.add(trees);
sun.target.position.copy(center);
scene.add(sun.target);
const wide = window.innerWidth >= 600;
const overviewTarget = center.clone().add(new THREE.Vector3(wide ? size.x * 0.06 : 0, 2, 0));
const overviewEye = overviewTarget
  .clone()
  .add(
    new THREE.Vector3(
      -size.x * 0.24,
      Math.max(size.x, size.z) * 0.72,
      -size.z * 2.4,
    ).multiplyScalar(wide ? 1 : 2.35),
  );
function resetView() {
  controls.target.copy(overviewTarget);
  camera.position.copy(overviewEye);
  controls.update();
}
resetView();

const select = document.querySelector<HTMLSelectElement>("#building-select")!;
const inspector = document.querySelector<HTMLElement>("#building-inspector")!;
const overview = document.querySelector<HTMLElement>("#site-overview")!;
const heading = document.querySelector("#building-heading")!;
const evidence = document.querySelector("#building-evidence")!;
const showRoof = document.querySelector<HTMLInputElement>("#show-building-roof")!;
const programLink = document.querySelector<HTMLAnchorElement>("#download-program")!;
const designLink = document.querySelector<HTMLAnchorElement>("#download-design")!;
const workbenchLink = document.querySelector<HTMLAnchorElement>("#open-workbench")!;
const editingNote = document.querySelector("#edit-note")!;
const buildings = new Map(
  SITE_DATA.buildings.map((building) => {
    const meshes = model.children.filter((child) => child.name.startsWith(building.meshPrefix));
    const box = new THREE.Box3();
    for (const mesh of meshes) {
      box.expandByObject(mesh);
    }
    select.add(new Option(building.id, building.id));
    const roof = meshes.find((mesh) => mesh.name === building.meshPrefix + "roof");
    return [building.id, { building, box, roof }] as const;
  }),
);
let selected = buildings.get(select.value);
const label = (name: string, value: string) => {
  const term = document.createElement("dt"),
    description = document.createElement("dd");
  term.textContent = name;
  description.textContent = value;
  evidence.append(term, description);
};
function download(link: HTMLAnchorElement, file: { name: string; json: string } | undefined) {
  if (link.href.startsWith("blob:")) {
    URL.revokeObjectURL(link.href);
  }
  link.hidden = !file;
  if (file) {
    link.href = URL.createObjectURL(new Blob([file.json], { type: "application/json" }));
    link.download = file.name;
  } else {
    link.removeAttribute("href");
    link.removeAttribute("download");
  }
}
function selectBuilding() {
  if (selected?.roof) {
    selected.roof.visible = true;
  }
  selected = buildings.get(select.value);
  inspector.hidden = !selected;
  overview.hidden = Boolean(selected);
  if (!selected) {
    download(programLink, undefined);
    download(designLink, undefined);
    resetView();
    return;
  }
  const { building, roof } = selected;
  heading.textContent = building.id;
  evidence.replaceChildren();
  showRoof.checked = true;
  showRoof.disabled = !roof;
  if (building.roof) {
    label("Roof", building.roof.pitchDegrees ? `${building.roof.pitchDegrees}° pitch` : "Flat");
  }
  if (building.access) {
    const { kind, risers, riser, tread, width, run, rise, maxGrade, terrainClearance } =
      building.access;
    label(
      "Approach",
      kind === "stairs"
        ? `${risers} risers × ${(Math.abs(riser) * 100).toFixed(1)} cm · ${(tread * 100).toFixed(0)} cm treads`
        : `${((maxGrade ?? 0) * 100).toFixed(1)}% ramp grade`,
    );
    label(
      "Approach dimensions",
      `${width.toFixed(2)} m wide · ${run.toFixed(2)} m run · ${rise.toFixed(2)} m rise`,
    );
    label("Terrain clearance", `${terrainClearance.toFixed(2)} m below the approach`);
  }
  if (building.foundation) {
    label(
      "Foundation",
      `${(building.foundation.topY - building.foundation.bottomY).toFixed(2)} m deep`,
    );
  }
  download(programLink, building.project);
  download(designLink, building.design);
  const workbenchUrl = building.design?.workbenchUrl;
  workbenchLink.hidden = !workbenchUrl;
  if (workbenchUrl) {
    workbenchLink.href = workbenchUrl;
  } else {
    workbenchLink.removeAttribute("href");
  }
  editingNote.textContent = building.design
    ? "Open the saved design in the workbench to edit it. Export the edited design and rerun the parcel CLI with --design to update this site."
    : "Import the room program in the workbench to edit it. Export a program and rerun the parcel CLI with --program to update this site.";
}

select.addEventListener("change", selectBuilding);
showRoof.addEventListener("change", () => {
  if (selected?.roof) {
    selected.roof.visible = showRoof.checked;
  }
});
document.querySelector("#fit-building")!.addEventListener("click", () => {
  if (!selected || selected.box.isEmpty()) {
    return;
  }
  const sphere = selected.box.getBoundingSphere(new THREE.Sphere());
  const halfVertical = THREE.MathUtils.degToRad(camera.fov) / 2;
  const halfHorizontal = Math.atan(Math.tan(halfVertical) * camera.aspect);
  const distance = (sphere.radius / Math.sin(Math.min(halfVertical, halfHorizontal))) * 1.15;
  const direction = camera.position.clone().sub(controls.target).normalize();
  controls.target.copy(sphere.center);
  camera.position.copy(sphere.center).addScaledVector(direction, distance);
  controls.update();
});
selectBuilding();
document.querySelector("#extent")!.textContent =
  `${size.x.toFixed(0)} × ${size.z.toFixed(0)} m · ${SITE_DATA.trees.length} scatter placements`;
document.querySelector("#digest")!.textContent = `Terrain ${SITE_DATA.digest}`;
window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
function animate() {
  controls.update();
  renderer.render(scene, camera);
  requestAnimationFrame(animate);
}
animate();
