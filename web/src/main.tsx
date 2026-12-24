import '@fontsource/saira-semi-condensed/500.css';
import '@fontsource/saira-semi-condensed/700.css';
import '@fontsource/saira-semi-condensed/800.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { startPwa } from './app/pwa';
import './index.css';

startPwa();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
