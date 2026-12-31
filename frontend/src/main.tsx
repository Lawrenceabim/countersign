import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { pageFor } from "./pages/pageFor";
import "./styles.css";

const root = document.getElementById("root");
if (!root) throw new Error("index.html has no #root element");

createRoot(root).render(<StrictMode>{pageFor(window.location.pathname)}</StrictMode>);
