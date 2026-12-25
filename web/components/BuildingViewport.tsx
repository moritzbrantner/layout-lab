"use client";
import { useEffect, useRef, useState } from "react";
import {
  AmbientLight,
  Box3,
  DirectionalLight,
  EdgesGeometry,
  LineBasicMaterial,
  LineSegments,
  OrthographicCamera,
  Raycaster,
  Scene,
  Vector2,
  Vector3,
  WebGLRenderer,
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { SVGRenderer } from "three/addons/renderers/SVGRenderer.js";
import { Pick, ToggleField, ToolButton } from "./lab";
import { buildingMesh } from "@/lib/building-three";
import type { BuildingMesh, BuildingModel } from "@/lib/building-model";

type Selection = { id: string; size: string } | null;

function viewport(
  target: HTMLDivElement,
  inspect: (selection: Selection) => void,
  setLost: (lost: boolean) => void,
) {
  let renderer: WebGLRenderer | SVGRenderer;
  try {
    renderer = new WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  } catch {
    renderer = new SVGRenderer();
  }
  target.replaceChildren(renderer.domElement);
  const scene = new Scene();
  const key = new DirectionalLight(0xfff8e6, 2.3);
  key.position.set(-5, 12, 8);
  scene.add(key, new AmbientLight(0xfff6df, 1.65));
  const outline = new LineBasicMaterial({ color: "#514c46", transparent: true, opacity: 0.46 });
  const layers = new Map<
    string,
    {
      source: BuildingMesh;
      mesh: ReturnType<typeof buildingMesh>;
      edges: EdgesGeometry;
      color: number;
    }
  >();
  let selected = "",
    roofVisible = false;
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.01, 1000);
  const controls = new OrbitControls(camera, target);
  controls.enablePan = false;
  controls.minZoom = 0.5;
  controls.maxZoom = 6;
  controls.maxPolarAngle = Math.PI * 0.49;
  // A finger that moves up or down scrolls the page, and so does the wheel without Ctrl.
  target.style.touchAction = "pan-y";
  const wheel = (e: WheelEvent) => {
    if (!e.ctrlKey && !e.metaKey) e.stopImmediatePropagation();
  };
  target.addEventListener("wheel", wheel, { capture: true });
  const centre = new Vector3();
  let radius = 1,
    modelRadius = 1;
  const render = () => renderer.render(scene, camera);
  function fit() {
    radius = modelRadius;
    camera.zoom = 1;
    resize();
    camera.position.copy(centre).add(new Vector3(-1.25, 1.8, 1.35).multiplyScalar(radius));
    controls.target.copy(centre);
    camera.updateProjectionMatrix();
    controls.update();
    render();
  }
  function resize() {
    const w = Math.max(1, target.clientWidth),
      h = Math.max(1, target.clientHeight);
    const aspect = w / h,
      half = (radius * 0.92) / Math.min(aspect, 1);
    Object.assign(camera, { left: -half * aspect, right: half * aspect, top: half, bottom: -half });
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    render();
  }
  function select(id: string) {
    const old = layers.get(selected);
    if (old) old.mesh.material.color.setHex(old.color);
    const layer = layers.get(id);
    selected = layer?.mesh.visible ? id : "";
    if (selected && layer) {
      layer.mesh.material.color.set("#d19642");
      const size = new Box3().setFromObject(layer.mesh).getSize(new Vector3());
      inspect({
        id,
        size:
          size
            .toArray()
            .map((n) => n.toFixed(2))
            .join(" × ") + " m",
      });
    } else inspect(null);
    render();
  }
  function remove(id: string) {
    const layer = layers.get(id);
    if (!layer) return;
    scene.remove(layer.mesh);
    layer.mesh.geometry.dispose();
    layer.mesh.material.dispose();
    layer.edges.dispose();
    layers.delete(id);
  }
  const ray = new Raycaster();
  let press: [number, number] | null = null;
  const down = (e: PointerEvent) => {
    press = [e.clientX, e.clientY];
  };
  const up = (e: PointerEvent) => {
    const start = press;
    press = null;
    if (!start || Math.hypot(e.clientX - start[0], e.clientY - start[1]) > 4) return;
    const r = target.getBoundingClientRect();
    ray.setFromCamera(
      new Vector2(
        (2 * (e.clientX - r.left)) / r.width - 1,
        1 - (2 * (e.clientY - r.top)) / r.height,
      ),
      camera,
    );
    const candidates = Array.from(layers.values(), (l) => l.mesh).filter((mesh) => mesh.visible);
    select(ray.intersectObjects(candidates, false)[0]?.object.name ?? "");
  };
  const cancel = () => {
    press = null;
  };
  const lost = (e: Event) => {
    e.preventDefault();
    setLost(true);
  };
  const restored = () => {
    setLost(false);
    render();
  };
  renderer.domElement.addEventListener("webglcontextlost", lost);
  renderer.domElement.addEventListener("webglcontextrestored", restored);
  const observer = new ResizeObserver(resize);
  observer.observe(target);
  controls.addEventListener("change", render);
  target.addEventListener("pointerdown", down);
  target.addEventListener("pointerup", up);
  target.addEventListener("pointercancel", cancel);
  return {
    display(model: BuildingModel) {
      const previousFloor = layers.get("floor")?.source;
      const keepCamera = previousFloor === model.meshes.find((l) => l.material === "floor");
      for (const [id, layer] of layers) if (!model.meshes.includes(layer.source)) remove(id);
      for (const source of model.meshes) {
        if (layers.has(source.id)) continue;
        const mesh = buildingMesh(source, model.metresPerUnit);
        const edges = new EdgesGeometry(mesh.geometry, 28);
        mesh.add(new LineSegments(edges, outline));
        mesh.visible = source.material !== "roof" || roofVisible;
        scene.add(mesh);
        layers.set(source.id, { source, mesh, edges, color: mesh.material.color.getHex() });
      }
      const bounds = new Box3(
        new Vector3(...model.bounds.min).multiplyScalar(model.metresPerUnit),
        new Vector3(...model.bounds.max).multiplyScalar(model.metresPerUnit),
      );
      bounds.getCenter(centre);
      modelRadius = Math.max(bounds.getSize(new Vector3()).length() / 2, 1);
      if (!keepCamera) fit();
      select(keepCamera ? selected : "");
    },
    roof(visible: boolean) {
      roofVisible = visible;
      const layer = layers.get("roof");
      if (layer) layer.mesh.visible = visible;
      if (!visible && selected === "roof") select("");
      else render();
    },
    rotate(degrees: number) {
      const offset = camera.position
        .clone()
        .sub(controls.target)
        .applyAxisAngle(new Vector3(0, 1, 0), (degrees * Math.PI) / 180);
      camera.position.copy(controls.target).add(offset);
      controls.update();
    },
    zoom(factor: number) {
      camera.zoom = Math.min(controls.maxZoom, Math.max(controls.minZoom, camera.zoom * factor));
      camera.updateProjectionMatrix();
      controls.update();
      render();
    },
    fit,
    select,
    dispose() {
      observer.disconnect();
      controls.dispose();
      target.removeEventListener("pointerdown", down);
      target.removeEventListener("pointerup", up);
      target.removeEventListener("pointercancel", cancel);
      target.removeEventListener("wheel", wheel, { capture: true });
      renderer.domElement.removeEventListener("webglcontextlost", lost);
      renderer.domElement.removeEventListener("webglcontextrestored", restored);
      for (const id of layers.keys()) remove(id);
      outline.dispose();
      if (renderer instanceof WebGLRenderer) {
        renderer.dispose();
        renderer.forceContextLoss();
      }
      target.replaceChildren();
    },
  };
}

export function BuildingViewport({ model, title }: { model: BuildingModel; title: string }) {
  const host = useRef<HTMLDivElement>(null);
  const api = useRef<ReturnType<typeof viewport> | null>(null);
  const [lost, setLost] = useState(false);
  const [roof, setRoof] = useState(false);
  const [info, setInfo] = useState<Selection>(null);
  useEffect(() => {
    if (!host.current) return;
    const view = viewport(host.current, setInfo, setLost);
    api.current = view;
    return () => {
      view.dispose();
      api.current = null;
    };
  }, []);
  useEffect(() => api.current?.display(model), [model]);
  return (
    <section aria-label="Building model" className="grid min-w-0 gap-3">
      <div className="model-bar flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="text-lg font-semibold">{title}</h2>
        <span className="text-sm text-muted-foreground">{model.meshes.length} material layers</span>
      </div>
      <div
        className="model-stage relative h-[45dvh] cursor-grab overflow-hidden rounded-md border border-border bg-muted/40 active:cursor-grabbing sm:h-[min(56dvh,32rem)] [&>canvas]:absolute [&>canvas]:inset-0 [&>canvas]:block [&>svg]:absolute [&>svg]:inset-0 [&>svg]:block"
        ref={host}
        role="img"
        aria-label={title + " in three dimensions"}
      />
      {lost ? (
        <p role="alert" className="text-sm">
          The browser stopped the 3D drawing. It usually comes back after a moment. The floor plan
          below still works.
        </p>
      ) : null}
      <p className="text-xs leading-5 text-muted-foreground">
        <span className="pointer-coarse:hidden">
          Drag to turn the building, scroll with Ctrl to zoom, and click a wall to see its size.
        </span>
        <span className="hidden pointer-coarse:inline">
          Swipe sideways to turn the building, pinch to zoom, and tap a wall to see its size.
        </span>
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <Pick
          label="Inspect model layer"
          className="w-56"
          value={info?.id ?? ""}
          onChange={(event) => api.current?.select(event.currentTarget.value)}
        >
          <option value="">None</option>
          {model.meshes
            .filter((mesh) => roof || mesh.material !== "roof")
            .map((mesh) => (
              <option key={mesh.id} value={mesh.id}>
                {mesh.id}
              </option>
            ))}
        </Pick>
        <div className="ml-3">
          <ToggleField
            label="Show roof"
            checked={roof}
            onChange={(visible) => {
              setRoof(visible);
              api.current?.roof(visible);
            }}
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          <ToolButton onClick={() => api.current?.rotate(-45)}>Rotate left</ToolButton>
          <ToolButton onClick={() => api.current?.rotate(45)}>Rotate right</ToolButton>
          <ToolButton onClick={() => api.current?.zoom(1.25)}>Zoom in</ToolButton>
          <ToolButton onClick={() => api.current?.zoom(0.8)}>Zoom out</ToolButton>
          <ToolButton onClick={() => api.current?.fit()}>Fit view</ToolButton>
        </div>
      </div>
      <p className="model-inspection min-h-5 text-sm text-muted-foreground" aria-live="polite">
        {info ? `${info.id}: ${info.size}` : ""}
      </p>
    </section>
  );
}
