import { createRoot } from "react-dom/client";
import Remake from "./Remake";
import Console from "./Console";
import "./style.css";

const film = location.pathname === "/remake";
document.title = film ? "映作 · 原声重演" : "映作 · 数字人直播导播台";
createRoot(document.getElementById("root")!).render(film ? <Remake /> : <Console />);
