import { createRoot } from 'react-dom/client';
import '@fontsource-variable/manrope';
import '@fontsource/noto-sans-jp/400.css';
import '@fontsource/noto-sans-jp/700.css';
import '@fontsource/noto-sans-kr/400.css';
import '@fontsource/noto-sans-kr/700.css';
import './styles.css';
import { App } from './app/App';

createRoot(document.getElementById('root')!).render(<App />);
