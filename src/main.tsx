import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { ResearchDashboard } from './components/ResearchDashboard';
import { TestingHub } from './testingLab/TestingHub';
import { HybridRedemption } from './testingLab/HybridRedemption';
import './styles/app.css';

const host = document.getElementById('root');
if (!host) throw new Error('Missing root element');
createRoot(host).render(new URLSearchParams(location.search).get('hybrid') === 'redeem' ? <HybridRedemption /> : new URLSearchParams(location.search).get('lab') === 'testing' ? <TestingHub /> : new URLSearchParams(location.search).get('research') === '1' ? <ResearchDashboard /> : <App />);
