import {createRoot} from "react-dom/client";
import {BuildingLayoutLab} from "../components/BuildingLayoutLab";
import "../app/globals.css";
import "../app/building-layout/building.css";

const root = document.getElementById("root");
const solver = document.getElementById("building-solver");
if (root && solver?.textContent) {
  const script = URL.createObjectURL(new Blob([solver.textContent], {type:"text/javascript"}));
  createRoot(root).render(<BuildingLayoutLab standalone createSolverWorker={()=>new Worker(script)}/>);
}
