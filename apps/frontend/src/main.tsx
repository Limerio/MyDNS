import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/geist/index.css";
import "@fontsource/shippori-mincho/latin-400.css";
import "@fontsource/shippori-mincho/latin-700.css";
import "./index.css";
import App from "./App";
import { getToken } from "@/api/http";
import { loadPageAt } from "@/pages/lazy";

const render = () => {
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
};

if (getToken()) void loadPageAt(window.location.pathname).then(render);
else render();

window.addEventListener("load", () => void import("./fonts-extended").catch(() => {}), {
  once: true,
});
