import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { ErrorBoundary } from "./ErrorBoundary";
import NotFound from "./NotFound";
import "./index.css";

// The starter has no router: the home page answers "/" and every other path
// shows NotFound (the hosts and the Docker image send unknown paths here).
const home = [import.meta.env.BASE_URL, `${import.meta.env.BASE_URL}index.html`].includes(window.location.pathname);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ErrorBoundary>
      {home ? <App /> : <NotFound />}
    </ErrorBoundary>
  </StrictMode>,
);
