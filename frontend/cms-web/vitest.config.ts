import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import path from 'path';

const rootDir = path.resolve(__dirname, '../..').replace(/\\/g, '/');
const nodeModulesDir = path.resolve(__dirname, 'node_modules').replace(/\\/g, '/');

export default defineConfig({
  root: path.resolve(__dirname),
  plugins: [react()],
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: [path.resolve(__dirname, '../../tests/E2E/setup.ts')],
    include: [`${rootDir}/tests/E2E/**/*.test.{ts,tsx}`],
    reporters: ['default']
  },
  server: {
    fs: {
      allow: [rootDir]
    }
  },
  resolve: {
    alias: [
      { find: '@', replacement: path.resolve(__dirname, './src') },
      { find: /^@testing-library\/jest-dom\/(.*)/, replacement: `${nodeModulesDir}/@testing-library/jest-dom/$1` },
      { find: '@testing-library/jest-dom', replacement: `${nodeModulesDir}/@testing-library/jest-dom` },
      { find: /^@testing-library\/react\/(.*)/, replacement: `${nodeModulesDir}/@testing-library/react/$1` },
      { find: '@testing-library/react', replacement: `${nodeModulesDir}/@testing-library/react` },
      { find: /^react\/(.*)/, replacement: `${nodeModulesDir}/react/$1` },
      { find: 'react', replacement: `${nodeModulesDir}/react` },
      { find: /^react-dom\/(.*)/, replacement: `${nodeModulesDir}/react-dom/$1` },
      { find: 'react-dom', replacement: `${nodeModulesDir}/react-dom` },
      { find: /^lucide-react\/(.*)/, replacement: `${nodeModulesDir}/lucide-react/$1` },
      { find: 'lucide-react', replacement: `${nodeModulesDir}/lucide-react` }
    ]
  }
});
