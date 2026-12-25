import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { GAME_TITLE } from '@game/shared';
import { App } from './App';
import './index.css';

document.title = GAME_TITLE;

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Root element #root not found');
}

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
