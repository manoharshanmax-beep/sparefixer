import React from "react";
import { createRoot } from "react-dom/client";
import { init } from "./shared";
import Explore from "./Explore";
import Dashboard from "./Dashboard";
import "@fontsource-variable/archivo";
import "./style.css";
const root = createRoot(document.getElementById("root"));
init()
  .then(() =>
    root.render(
      ["/owner", "/admin"].includes(location.pathname) ? (
        <Dashboard admin={location.pathname === "/admin"} />
      ) : (
        <Explore />
      ),
    ),
  )
  .catch(() =>
    root.render(
      <p>Maps configuration unavailable. Check the Worker and reload.</p>,
    ),
  );
