import type { ComponentType } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import QuickAdd from './QuickAdd';
import Tracker from './Tracker';
import './index.css';

const screens: Record<string, ComponentType> = {
  '#tracker': Tracker,
  '#quick-add': QuickAdd,
};
const Screen = screens[window.location.hash] ?? App;

createRoot(document.getElementById('root')!).render(<Screen />);