import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import "./index.css";
import App from "./App";
import Verify from "./screens/Verify";
import Check from "./screens/Check";
import I18nProvider from "./i18n/I18nProvider";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <I18nProvider>
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<App />} />
        <Route path="/verify" element={<Verify />} />
        <Route path="/check" element={<Check />} />
      </Routes>
    </BrowserRouter>
    </I18nProvider>
  </StrictMode>,
);
