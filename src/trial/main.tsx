import { createRoot } from "react-dom/client";
import Console from "./Console";
import "./style.css";

document.title = "映场 · 数字人直播导播台";
createRoot(document.getElementById("root")!).render(<Console />);
