import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { AccountPage } from "./pages/AccountPage";
import { StartPage } from "./pages/StartPage";
import "./styles.css";

const root = document.getElementById("root");
if (!root) throw new Error("index.html has no #root element");

// Two addresses don't need a router yet. The member pages will.
const isAccount = window.location.pathname.replace(/\/$/, "") === "/account";

createRoot(root).render(<StrictMode>{isAccount ? <AccountPage /> : <StartPage />}</StrictMode>);
