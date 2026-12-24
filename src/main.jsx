import React from "react";
import { createRoot } from "react-dom/client";
import { inject } from "@vercel/analytics";
import App from "./App.jsx";
import "./styles/app.css";
import "./styles/quick-menu.css";
import "./styles/screens.css";
import { initAnalytics, isKokparOnlineHost } from "./app/analytics.js";
import { initCG } from "./app/crazygames.js";

if (isKokparOnlineHost()) inject();
initAnalytics();
initCG();

createRoot(document.getElementById("root")).render(<App />);
