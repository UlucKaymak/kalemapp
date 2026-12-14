import React from 'react';
import ReactDOM from 'react-dom/client';
import 'material-symbols/rounded.css';
import { App } from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import './styles/terracotta.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary fallbackTitle="Kalemlique çalışma alanında bir hata oluştu">
      <App />
    </ErrorBoundary>
  </React.StrictMode>
);
