import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./lib/platform";
import App from "./App";
import "./styles/globals.css";
import { initTheme } from "./lib/theme";

initTheme();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// iOS ignores user-scalable=no in some cases, so block pinch-zoom directly
document.addEventListener("gesturestart", (e) => e.preventDefault());

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js");
  });
}
