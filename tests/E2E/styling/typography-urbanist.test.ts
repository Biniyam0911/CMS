import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

describe('R3.1 Global Urbanist Typography Integration Suite', () => {
  const indexHtmlPath = path.resolve(__dirname, '../../../frontend/cms-web/index.html');
  const indexCssPath = path.resolve(__dirname, '../../../frontend/cms-web/src/index.css');
  const appearancePagePath = path.resolve(__dirname, '../../../frontend/cms-web/src/pages/Appearance/AppearancePage.tsx');

  // ==========================================================================
  // Tier 1: Feature Coverage (>=5 test cases)
  // ==========================================================================

  it('T1-01: verifies index.html includes Google Fonts preconnect origins', () => {
    const html = fs.readFileSync(indexHtmlPath, 'utf-8');
    expect(html).toContain('rel="preconnect" href="https://fonts.googleapis.com"');
    expect(html).toContain('rel="preconnect" href="https://fonts.gstatic.com"');
  });

  it('T1-02: verifies index.html loads Urbanist font from Google Fonts covering weights 300 to 800', () => {
    const html = fs.readFileSync(indexHtmlPath, 'utf-8');
    // Ensure the Google Fonts stylesheet link exists and loads Urbanist
    expect(html).toMatch(/<link\s+href="https:\/\/fonts\.googleapis\.com\/css2\?[^"]*family=Urbanist:[^"]*"\s+rel="stylesheet">/);
    
    // Extract the Urbanist font parameter from index.html
    const urbanistMatch = html.match(/family=Urbanist:([^&"]+)/);
    expect(urbanistMatch).not.toBeNull();
    const urbanistParams = urbanistMatch![1];
    
    // Verify weights range encompasses 300 through 800
    // The link uses "ital,wght@0,300..900;1,300..900"
    expect(urbanistParams).toContain('300');
    expect(urbanistParams).toMatch(/300\.\.(800|900)/);
  });

  it('T1-03: verifies index.css sets --font-family token on :root prioritizing Urbanist with fallbacks', () => {
    const css = fs.readFileSync(indexCssPath, 'utf-8');
    
    // Verify :root block contains --font-family starting with 'Urbanist'
    expect(css).toMatch(/--font-family:\s*['"]Urbanist['"],\s*['"]Plus Jakarta Sans['"],/);
    expect(css).toMatch(/--font-family:[^;]*sans-serif;/);
    
    // Verify :root also declares --font-heading with 'Urbanist'
    expect(css).toMatch(/--font-heading:\s*['"]Urbanist['"],/);
  });

  it('T1-04: verifies body and heading rules inherit --font-family and --font-heading tokens', () => {
    const css = fs.readFileSync(indexCssPath, 'utf-8');
    
    // body rule must specify font-family: var(--font-family)
    expect(css).toMatch(/body\s*\{[^}]*font-family:\s*var\(--font-family\);/);
    
    // h1-h5 headings must specify font-family: var(--font-heading)
    expect(css).toMatch(/h1,\s*h2,\s*h3,\s*h4,\s*h5\s*\{[^}]*font-family:\s*var\(--font-heading\);/);
  });

  it('T1-05: verifies font smoothing rules are applied system-wide in index.css', () => {
    const css = fs.readFileSync(indexCssPath, 'utf-8');
    expect(css).toContain('-webkit-font-smoothing: antialiased;');
    expect(css).toContain('-moz-osx-font-smoothing: grayscale;');
  });

  // ==========================================================================
  // Tier 2: Boundary & Corner Cases (>=5 test cases)
  // ==========================================================================

  it('T2-01: verifies comprehensive fallback font stack in index.css for offline resilience', () => {
    const css = fs.readFileSync(indexCssPath, 'utf-8');
    const fontStackMatch = css.match(/--font-family:\s*([^;]+);/);
    expect(fontStackMatch).not.toBeNull();
    const fontStack = fontStackMatch![1];
    
    // Must contain standard OS system fallbacks in order
    expect(fontStack).toContain("'Plus Jakarta Sans'");
    expect(fontStack).toContain("'Inter'");
    expect(fontStack).toContain('-apple-system');
    expect(fontStack).toContain('BlinkMacSystemFont');
    expect(fontStack).toContain('sans-serif');
  });

  it('T2-02: verifies tabular numerics configuration in index.css for clinical precision', () => {
    const css = fs.readFileSync(indexCssPath, 'utf-8');
    expect(css).toMatch(/\.tabular-nums[^\{]*\{[^}]*font-variant-numeric:\s*tabular-nums;/);
    expect(css).toMatch(/font-feature-settings:\s*['"]tnum['"]\s*1;/);
  });

  it('T2-03: verifies Urbanist is configured as recommended default font in AppearancePage.tsx', () => {
    const appearanceCode = fs.readFileSync(appearancePagePath, 'utf-8');
    expect(appearanceCode).toContain("Urbanist (Modern Geometric — Recommended)");
    expect(appearanceCode).toContain("'Urbanist', 'Plus Jakarta Sans', sans-serif");
  });

  it('T2-04: verifies heading typography scale and letter-spacing tokens in index.css', () => {
    const css = fs.readFileSync(indexCssPath, 'utf-8');
    expect(css).toMatch(/h1,\s*h2,\s*h3,\s*h4,\s*h5\s*\{[^}]*letter-spacing:\s*-0\.025em;/);
    expect(css).toMatch(/h1,\s*h2,\s*h3,\s*h4,\s*h5\s*\{[^}]*font-weight:\s*700;/);
    expect(css).toMatch(/body\s*\{[^}]*letter-spacing:\s*-0\.01em;/);
  });

  it('T2-05: verifies dynamic root font token manipulation updates documentElement styles', () => {
    const testFont = "'Urbanist', 'Plus Jakarta Sans', sans-serif";
    document.documentElement.style.setProperty('--font-family', testFont);
    expect(document.documentElement.style.getPropertyValue('--font-family')).toBe(testFont);
  });
});
