"use client";
import {useEffect, useRef, useState} from "react";
import {AmbientLight, Box3, DirectionalLight, EdgesGeometry, LineBasicMaterial,
  LineSegments, Mesh, MeshStandardMaterial, OrthographicCamera, Raycaster, Scene, Vector2,
  Vector3, WebGLRenderer} from "three";
import {buildingGroup} from "@/lib/building-three";
import type {BuildingModel} from "@/lib/building-model";
import {OrbitControls} from "three/addons/controls/OrbitControls.js";
import {SVGRenderer} from "three/addons/renderers/SVGRenderer.js";

type ComponentInfo = {id: string; material: string; size: string};
type ViewControls = {roof: (visible: boolean) => void; rotate: (degrees: number) => void; fit: () => void};
export function BuildingViewport({model, title}: {model: BuildingModel; title: string}) {
  const host = useRef<HTMLDivElement>(null);
  const api = useRef<ViewControls | null>(null);
  const [roof, setRoof] = useState(false);
  const roofRef = useRef(false);
  const [info, setInfo] = useState<ComponentInfo | null>(null);
  const [count, setCount] = useState(0);
  useEffect(() => {
    const target = host.current;
    if (!target) return;
    let renderer: WebGLRenderer | SVGRenderer;
    try {
      renderer = new WebGLRenderer({antialias: true, alpha: true});
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    } catch { renderer = new SVGRenderer(); }
    const surface = renderer.domElement;
    surface.setAttribute("aria-label", title + " in three dimensions");
    target.replaceChildren(surface);
    const scene = new Scene();
    const geometry = buildingGroup(model);
    scene.add(geometry, new AmbientLight(0xfff6df, 1.65));
    const key = new DirectionalLight(0xfff8e6, 2.3);
    key.position.set(-5,12,8);
    scene.add(key);
    const outline = new LineBasicMaterial({color: "#514c46", transparent: true, opacity: .46});
    const meshes: Mesh[] = [];
    const rooves: Mesh[] = [];
    geometry.traverse(child => { if (child instanceof Mesh) meshes.push(child); });
    for (const mesh of meshes) {
      const material = mesh.material as MeshStandardMaterial;
      const role = material.name;
      mesh.userData = {role, color: "#" + material.color.getHexString()};
      const edges = new LineSegments(new EdgesGeometry(mesh.geometry, 28), outline);
      mesh.add(edges);
      if (role === "roof") rooves.push(mesh);
    }
    const box = new Box3().setFromObject(geometry);
    const size = box.getSize(new Vector3()), centre = box.getCenter(new Vector3());
    const radius = Math.max(size.length()/2, 1);
    const camera = new OrthographicCamera(-1,1,1,-1,.01,20*radius);
    const controls = new OrbitControls(camera, target);
    controls.enablePan = false;
    controls.minZoom = .5;
    controls.maxZoom = 6;
    controls.maxPolarAngle = Math.PI*.49;
    const render = () => renderer.render(scene, camera);
    function fit() {
      camera.zoom = 1;
      camera.position.copy(centre).add(new Vector3(-1.45,1.35,1.65).multiplyScalar(radius));
      controls.target.copy(centre);
      camera.updateProjectionMatrix();
      controls.update();
      render();
    }
    function rotate(degrees: number) {
      const offset = camera.position.clone().sub(controls.target).applyAxisAngle(new Vector3(0,1,0), degrees*Math.PI/180);
      camera.position.copy(controls.target).add(offset);
      controls.update();
    }
    function resize() {
      if (!target) return;
      const w = Math.max(1,target.clientWidth), h = Math.max(1,target.clientHeight);
      const aspect = w/h, half = radius*1.04 / Math.min(aspect,1);
      Object.assign(camera,{left:-half*aspect,right:half*aspect,top:half,bottom:-half});
      camera.updateProjectionMatrix();
      renderer.setSize(w,h);
      render();
    }
    let selected: Mesh | undefined;
    function select(mesh?: Mesh) {
      if (selected) (selected.material as MeshStandardMaterial).color.set(selected.userData.color);
      selected = mesh;
      if (mesh) {
        (mesh.material as MeshStandardMaterial).color.set("#d19642");
        const bounds = new Box3().setFromObject(mesh).getSize(new Vector3());
        setInfo({id:mesh.name,material:mesh.userData.role,size:[bounds.x,bounds.y,bounds.z].map(v=>v.toFixed(2)).join(" × ") + " m"});
      } else setInfo(null);
      render();
    }
    const ray = new Raycaster();
    let press: [number,number] | null = null;
    const down = (e: PointerEvent) => { press = [e.clientX,e.clientY]; };
    const up = (e: PointerEvent) => {
      if (!press || Math.hypot(e.clientX-press[0], e.clientY-press[1]) > 4) return;
      const r = target.getBoundingClientRect();
      ray.setFromCamera(new Vector2(2*(e.clientX-r.left)/r.width-1, 1-2*(e.clientY-r.top)/r.height), camera);
      select(ray.intersectObjects(meshes.filter(m=>m.visible), false)[0]?.object as Mesh | undefined);
    };
    function showRoof(visible: boolean) {
      for (const m of rooves) m.visible = visible;
      if (selected && !selected.visible) select(); else render();
    }
    api.current = {roof: showRoof, rotate, fit};
    setCount(meshes.length); setInfo(null);
    const observer = new ResizeObserver(resize);
    observer.observe(target);
    controls.addEventListener("change", render);
    target.addEventListener("pointerdown",down);
    target.addEventListener("pointerup",up);
    fit(); resize(); showRoof(roofRef.current);
    return () => {
      observer.disconnect();
      controls.dispose();
      target.removeEventListener("pointerdown",down); target.removeEventListener("pointerup",up);
      geometry.traverse(child => {
        if (child instanceof Mesh || child instanceof LineSegments) child.geometry.dispose();
        if (child instanceof Mesh) (child.material as MeshStandardMaterial).dispose();
      });
      outline.dispose();
      if (renderer instanceof WebGLRenderer) { renderer.dispose(); renderer.forceContextLoss(); }
      target.replaceChildren();
      api.current = null;
    };
  },[model, title]);
  return <section className="building-viewport" aria-label="Building model">
    <div className="model-bar"><h2>{title}</h2><span>{count} material layers</span></div>
    <div className="model-stage" ref={host}/>
    <div className="model-tools">
      <label><input type="checkbox" checked={roof} onChange={e=>{
        roofRef.current = e.target.checked; setRoof(e.target.checked); api.current?.roof(e.target.checked);
      }}/> Show roof</label>
      <button onClick={()=>api.current?.rotate(-45)} aria-label="Rotate left">↶</button>
      <button onClick={()=>api.current?.rotate(45)} aria-label="Rotate right">↷</button>
      <button onClick={()=>api.current?.fit()}>Fit view</button>
    </div>
    <p className="model-inspection" aria-live="polite">{info ? <><strong>{info.id}</strong> · {info.size}</> :
      "Drag to orbit · Scroll to zoom · Select a layer to measure its bounds"}</p>
  </section>;
}
