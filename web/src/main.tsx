import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app/App";
// Fonts are bundled with the app: no request ever goes to a third-party font CDN.
import "@fontsource-variable/hanken-grotesk";
import "@fontsource-variable/jetbrains-mono";
import "@fontsource-variable/shantell-sans/full.css";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/app.css";
import "./styles/markets.css";
import "./styles/shell.css";

createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
