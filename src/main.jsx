import React from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.jsx';
import DemoApp from './components/DemoApp.jsx';
import OpenApp from './components/OpenApp.jsx';

const pathname = typeof window !== 'undefined' ? window.location.pathname : '/';
const isDemoRoute = /^\/(demo|teste|espelho)(\/|$)/i.test(pathname);
const isOpenRoute = /^\/(aberto|livre|free|app-livre)(\/|$)/i.test(pathname);

// Mirror routes (/demo, /aberto) are NOT PWAs — skip SW registration, remove manifest, and load Microsoft Clarity
if (isDemoRoute || isOpenRoute) {
  document.querySelector('link[rel="manifest"]')?.remove();

  // Microsoft Clarity (mirror routes only)
  (function (c, l, a, r, i, t, y) {
    c[a] = c[a] || function () { (c[a].q = c[a].q || []).push(arguments); };
    t = l.createElement(r);
    t.async = 1;
    t.src = 'https://www.clarity.ms/tag/' + i;
    y = l.getElementsByTagName(r)[0];
    y.parentNode.insertBefore(t, y);
  })(window, document, 'clarity', 'script', 'szinav36s7');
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
