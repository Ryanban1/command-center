import { createRoot } from 'react-dom/client';
import App from './App';
import Tracker from './Tracker';
import './index.css';

const isTracker = window.location.hash === '#tracker';

createRoot(document.getElementById('root')!).render(isTracker ? <Tracker /> : <App />);