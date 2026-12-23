import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';
import { LanguageProvider } from './i18n.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';

// Recover cleanly if a lazy-loaded chunk hash changed after a republish
window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault();
  window.location.reload();
});

let refreshingForNewSW = false;
if ('serviceWorker' in navigator) {
  const hadController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController && !refreshingForNewSW) {
      refreshingForNewSW = true;
      window.location.reload();
    }
  });
}

registerSW({
  immediate: true,
  onRegisteredSW(_swUrl, registration) {
    registration?.update().catch(() => {});
  },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <LanguageProvider>
        <App />
      </LanguageProvider>
    </ErrorBoundary>
  </StrictMode>,
);
