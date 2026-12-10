import React from 'react'
import ReactDOM from 'react-dom/client'
import Workspace from './Workspace.jsx'

ReactDOM.createRoot(document.getElementById('root')).render(
  <Workspace />
)

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register(new URL("sw.js", location.origin + import.meta.env.BASE_URL))
      .catch(() => console.warn("Cache offline indisponível."));
  });
}
