import React from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.jsx';
import DemoApp from './components/DemoApp.jsx';

const isDemoRoute =
  typeof window !== 'undefined' &&
  /^\/(demo|teste|espelho)(\/|$)/i.test(window.location.pathname);

// Mirror/demo route is NOT a PWA — skip Service Worker registration & remove manifest link
if (isDemoRoute) {
  document.querySelector('link[rel="manifest"]')?.remove();
} else if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    {isDemoRoute ? <DemoApp /> : <App />}
  </React.StrictMode>,
);
