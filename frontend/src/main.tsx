import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import "./index.css";

const rootElement = document.getElementById("root");

const renderError = (error: unknown) => {
  if (!rootElement) {
    return;
  }
  const message = error instanceof Error ? error.message : String(error);
  rootElement.textContent = `Błąd uruchomienia aplikacji: ${message}`;
};

if (!rootElement) {
  throw new Error("Nie znaleziono elementu #root");
}

(async () => {
  try {
    const { default: App } = await import("./App");
    ReactDOM.createRoot(rootElement).render(
      <React.StrictMode>
        <BrowserRouter>
          <App />
        </BrowserRouter>
      </React.StrictMode>
    );
  } catch (error) {
    console.error(error);
    renderError(error);
  }
})();
