import { createRoot } from "react-dom/client";
import { BuildingLayoutLab } from "../components/BuildingLayoutLab";
import { LabPage } from "../components/lab";

const root = document.getElementById("root");
const solver = document.getElementById("building-solver");
if (root && solver?.textContent) {
  const script = URL.createObjectURL(new Blob([solver.textContent], { type: "text/javascript" }));
  const dark = window.matchMedia("(prefers-color-scheme: dark)");
  const applyTheme = () => document.documentElement.classList.toggle("dark", dark.matches);
  applyTheme();
  dark.addEventListener("change", applyTheme);
  createRoot(root).render(
    <LabPage
      title="Building"
      description="A search tries room arrangements and shows the best one it finds. This file works offline."
    >
      <BuildingLayoutLab createSolverWorker={() => new Worker(script)} />
    </LabPage>,
  );
}
