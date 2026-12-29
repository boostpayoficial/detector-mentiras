import React from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.jsx';
import DemoApp from './components/DemoApp.jsx';
import OpenApp from './components/OpenApp.jsx';

const pathname = typeof window !== 'undefined' ? window.location.pathname : '/';
const isDemoRoute = /^\/(demo|teste|espelho)(\/|$)/i.test(pathname);
const isOpenRoute = /^\/(aberto|livre|free|app-livre)(\/|$)/i.test(pathname);

// Mirror routes (/demo, /aberto) are NOT PWAs — skip SW registration & remove manifest
if (isDemoRoute || isOpenRoute) {
  document.querySelector('link[rel="manifest"]')?.remove();
} else if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    {isOpenRoute ? <OpenApp /> : isDemoRoute ? <DemoApp /> : <App />}
  </React.StrictMode>,
);
