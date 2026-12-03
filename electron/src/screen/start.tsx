import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { uploader } from "./desktop.ts";
import "./screen.css";

const place = document.getElementById("app");
if (!place) throw new Error("The window has no place for the screen.");
createRoot(place).render(
  <StrictMode>
    <App uploader={uploader} />
  </StrictMode>,
);
