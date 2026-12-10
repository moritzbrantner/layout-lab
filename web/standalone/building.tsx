import {createRoot} from "react-dom/client";
import {ProceduralWorkspace} from "../components/ProceduralWorkspace";
import "../app/globals.css";
import "../app/building-layout/building.css";
import "../app/building-layout/composer.css";

function workerFactory(id:string) {
  const source=document.getElementById(id)?.textContent;
  if (!source) throw Error(`Missing worker: ${id}`);
  const url=URL.createObjectURL(new Blob([source],{type:"text/javascript"}));
  return ()=>new Worker(url);
}
const root=document.getElementById("root");
if(root) createRoot(root).render(<ProceduralWorkspace standalone createGraphWorker={workerFactory("graph-worker")} createSolverWorker={workerFactory("building-solver")}/>);
