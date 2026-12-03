import { createRoot } from 'react-dom/client';
import { App } from './presentation/App';
import { createCompositionRoot } from './compositionRoot';
import './presentation/styles.css';

const root = document.getElementById('root');
if (!root) throw new Error('No se encontró el contenedor de la aplicación');
const composition = createCompositionRoot();
createRoot(root).render(<App composition={composition} />);
