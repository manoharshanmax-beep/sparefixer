import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Every page is built with src/i18n/jsx-runtime.js, so its text comes out in the visitor’s language. “#i18n” is in package.json.
export default defineConfig({ plugins: [react({ jsxImportSource: '#i18n' })] });
