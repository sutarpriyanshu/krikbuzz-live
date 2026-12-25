import '@fontsource-variable/bricolage-grotesque/wdth.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { startPwa } from './app/pwa';
import { openLastWorld } from './app/world';
import './index.css';

startPwa();
openLastWorld();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
