import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { setupBack } from './ui/back';
import './ui/fonts.css';
import './ui/styles.css';
import { preloadLater } from './ui/later';
import { setupPwa } from './ui/pwa';
import { BrokenApp, Safe } from './ui/Safe';

setupPwa();
setupBack();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Safe fallback={(e) => <BrokenApp error={e} />}>
      <App />
    </Safe>
  </StrictMode>,
);

preloadLater();
