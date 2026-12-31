import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { StartPage } from "./pages/StartPage";
import "./styles.css";

const root = document.getElementById("root");
if (!root) throw new Error("index.html has no #root element");

createRoot(root).render(
  <StrictMode>
    <StartPage />
  </StrictMode>,
);
