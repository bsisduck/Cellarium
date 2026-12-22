import { createRoot, hydrateRoot } from 'react-dom/client';
import App from './App';
import { currentPath, isStandalone, pages } from './lib/pages';
import './styles.css';

const root = document.getElementById('root')!;
const path = currentPath(location);
const app = <App path={path} standalone={isStandalone()}/>;
if (isStandalone()) {
  document.title = pages.find(page => page.path === path)?.title ?? 'Cellarium';
  createRoot(root).render(app);
} else hydrateRoot(root, app);
