import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/geist/index.css";
import "@fontsource/shippori-mincho/latin-400.css";
import "@fontsource/shippori-mincho/latin-700.css";
import "./index.css";
import App from "./App";
import { router } from "@/router";

const render = () => {
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
};

void router.load().then(render);

window.addEventListener("load", () => void import("./fonts-extended").catch(() => {}), {
  once: true,
});
