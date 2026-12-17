import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { startAuth } from './lib/sync.ts';
import './styles.css';

startAuth();
createRoot(document.getElementById('root')!).render(<App />);

// Offline werken: de service worker bewaart enkel de programmabestanden, nooit je gegevens (zie public/sw.js).
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}
