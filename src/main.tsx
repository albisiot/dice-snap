import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './ui/fonts.css';
import './ui/styles.css';
import { preloadLater } from './ui/later';
import { setupPwa } from './ui/pwa';

setupPwa();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

preloadLater();
