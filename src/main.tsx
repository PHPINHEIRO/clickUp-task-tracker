import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import '@fontsource/plus-jakarta-sans/500.css';
import '@fontsource/plus-jakarta-sans/600.css';
import '@fontsource/plus-jakarta-sans/700.css';
import '@fontsource/plus-jakarta-sans/800.css';
import '@fontsource/sometype-mono/400.css';
import '@fontsource/sometype-mono/500.css';
import '@fontsource/sometype-mono/600.css';
import 'material-symbols/outlined.css';
import { createRoot } from 'react-dom/client';
import { getCurrentWindow } from '@tauri-apps/api/window';
import MainApp from './windows/MainApp.tsx';
import PillApp from './windows/PillApp.tsx';
import './index.css';

const isPill = getCurrentWindow().label === 'pill';

// Pill: fundo transparente já antes do primeiro render, para não piscar um retângulo opaco.
if (isPill) {
  document.documentElement.classList.add('pill-window');
  document.body.classList.remove('bg-surface');
}

createRoot(document.getElementById('root')!).render(isPill ? <PillApp /> : <MainApp />);
