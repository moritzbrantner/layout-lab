import {createRoot} from "react-dom/client";
import {BuildingLayoutLab} from "../components/BuildingLayoutLab";
import "../app/globals.css";
import "../app/building-layout/building.css";

const root = document.getElementById("root");
if (root) createRoot(root).render(<BuildingLayoutLab standalone/>);
