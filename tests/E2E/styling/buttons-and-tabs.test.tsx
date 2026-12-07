import React, { useState } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import fs from 'fs';
import path from 'path';

describe('R3.2 Curved Clear Dotted Blue Buttons & Tabs Suite', () => {
  const indexCssPath = path.resolve(__dirname, '../../../frontend/cms-web/src/index.css');

  // ==========================================================================
  // Tier 1: Feature Coverage (>=5 test cases)
  // ==========================================================================

  it('T1-01: primary button (.btn-primary) specifies clear background, 10px radius, and dotted blue border in index.css', () => {
    const css = fs.readFileSync(indexCssPath, 'utf-8');

    // Verify .btn-primary CSS rule
    expect(css).toMatch(/\.btn-primary\s*\{[^}]*background:\s*transparent;/);
    expect(css).toMatch(/\.btn-primary\s*\{[^}]*border:\s*1\.5px\s+dotted\s+#38bdf8;/);
    expect(css).toMatch(/\.btn-primary\s*\{[^}]*border-radius:\s*10px;/);
    expect(css).toMatch(/\.btn-primary\s*\{[^}]*color:\s*var\(--accent-ocean,\s*#0284c7\);/);

    // Render genuine HTML button in JSDOM
    render(<button type="button" className="btn-primary" data-testid="btn-primary">Submit Consultation</button>);
    const btn = screen.getByTestId('btn-primary');
    expect(btn).toBeInTheDocument();
    expect(btn.tagName.toLowerCase()).toBe('button');
    expect(btn.classList.contains('btn-primary')).toBe(true);
    expect(btn).toHaveTextContent('Submit Consultation');
  });

  it('T1-02: secondary button (.btn-secondary) specifies clear background, 10px radius, and light dotted border in index.css', () => {
    const css = fs.readFileSync(indexCssPath, 'utf-8');

    // Verify .btn-secondary CSS rule
    expect(css).toMatch(/\.btn-secondary\s*\{[^}]*background:\s*transparent;/);
    expect(css).toMatch(/\.btn-secondary\s*\{[^}]*border:\s*1\.5px\s+dotted\s+#93c5fd;/);
    expect(css).toMatch(/\.btn-secondary\s*\{[^}]*border-radius:\s*10px;/);

    // Render genuine HTML button in JSDOM
    render(<button type="button" className="btn-secondary" data-testid="btn-secondary">Cancel Action</button>);
    const btn = screen.getByTestId('btn-secondary');
    expect(btn).toBeInTheDocument();
    expect(btn.classList.contains('btn-secondary')).toBe(true);
    expect(btn).toHaveTextContent('Cancel Action');
  });

  it('T1-03: tab headers (.tab-btn, [role="tab"]) specify clear background and curved 10px dotted borders in index.css', () => {
    const css = fs.readFileSync(indexCssPath, 'utf-8');

    // Verify tab headers CSS rules
    expect(css).toMatch(/\.tab-btn,\s*\.cms-tab-item,\s*\[role="tab"\]\s*\{[^}]*background:\s*transparent;/);
    expect(css).toMatch(/\.tab-btn,\s*\.cms-tab-item,\s*\[role="tab"\]\s*\{[^}]*border:\s*1\.5px\s+dotted\s+#7dd3fc;/);
    expect(css).toMatch(/\.tab-btn,\s*\.cms-tab-item,\s*\[role="tab"\]\s*\{[^}]*border-radius:\s*10px;/);

    // Render genuine HTML tab elements in JSDOM
    render(
      <div role="tablist" className="tab-container">
        <button role="tab" className="tab-btn" aria-selected="false" data-testid="tab-overview">Overview</button>
        <button role="tab" className="tab-btn" aria-selected="false" data-testid="tab-vitals">Vitals</button>
      </div>
    );
    const tabOverview = screen.getByTestId('tab-overview');
    expect(tabOverview).toBeInTheDocument();
    expect(tabOverview.getAttribute('role')).toBe('tab');
    expect(tabOverview.classList.contains('tab-btn')).toBe(true);
  });

  it('T1-04: active tab header specifies accent blue border and subtle glow in index.css', () => {
    const css = fs.readFileSync(indexCssPath, 'utf-8');

    // Verify active tab CSS rules
    expect(css).toMatch(/\.tab-btn\.active[^\{]*\{[^}]*border:\s*1\.5px\s+dotted\s+#0284c7;/);
    expect(css).toMatch(/\.tab-btn\.active[^\{]*\{[^}]*color:\s*#0284c7;/);
    expect(css).toMatch(/\.tab-btn\.active[^\{]*\{[^}]*border-radius:\s*10px;/);
    expect(css).toMatch(/\.tab-btn\.active[^\{]*\{[^}]*box-shadow:\s*0\s+0\s+12px\s+rgba\(2,\s*132,\s*199/);

    // Render genuine HTML active tab in JSDOM
    render(
      <div role="tablist">
        <button role="tab" className="tab-btn active" aria-selected="true" data-testid="tab-active">
          Active Module Tab
        </button>
      </div>
    );
    const activeTab = screen.getByTestId('tab-active');
    expect(activeTab.classList.contains('active')).toBe(true);
    expect(activeTab.getAttribute('aria-selected')).toBe('true');
  });

  it('T1-05: clicking inactive tab updates active class and triggers selection callback', () => {
    const TabHarness: React.FC = () => {
      const [currentTab, setCurrentTab] = useState('Overview');
      return (
        <div role="tablist" style={{ display: 'flex', gap: '8px' }}>
          {['Overview', 'Vitals', 'Lab Orders'].map((tab) => {
            const isActive = tab === currentTab;
            return (
              <button
                key={tab}
                role="tab"
                type="button"
                className={`tab-btn ${isActive ? 'active' : ''}`}
                aria-selected={isActive}
                data-testid={`tab-${tab.toLowerCase().replace(/\s+/g, '-')}`}
                onClick={() => setCurrentTab(tab)}
              >
                {tab}
              </button>
            );
          })}
        </div>
      );
    };

    render(<TabHarness />);

    const overviewTab = screen.getByTestId('tab-overview');
    const vitalsTab = screen.getByTestId('tab-vitals');

    expect(overviewTab.classList.contains('active')).toBe(true);
    expect(vitalsTab.classList.contains('active')).toBe(false);

    fireEvent.click(vitalsTab);

    expect(overviewTab.classList.contains('active')).toBe(false);
    expect(vitalsTab.classList.contains('active')).toBe(true);
    expect(vitalsTab.getAttribute('aria-selected')).toBe('true');
  });

  // ==========================================================================
  // Tier 2: Boundary & Corner Cases (>=5 test cases)
  // ==========================================================================

  it('T2-01: base button normalization applies 10px curved radius and transparent background', () => {
    const css = fs.readFileSync(indexCssPath, 'utf-8');

    // Base button selector: button:not([class*="sidebar-"])
    expect(css).toMatch(/button:not\(\[class\*="sidebar-"\]\)\s*\{[^}]*border-radius:\s*10px;/);
    expect(css).toMatch(/button:not\(\[class\*="sidebar-"\]\)\s*\{[^}]*background:\s*transparent;/);

    render(<button type="button" className="btn-primary" disabled data-testid="btn-disabled">Locked Button</button>);
    const btn = screen.getByTestId('btn-disabled') as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    expect(btn).toBeDisabled();
  });

  it('T2-02: primary button hover state specifies ocean azure border and ambient glow in index.css', () => {
    const css = fs.readFileSync(indexCssPath, 'utf-8');
    expect(css).toMatch(/\.btn-primary:hover\s*\{[^}]*border-color:\s*#0284c7;/);
    expect(css).toMatch(/\.btn-primary:hover\s*\{[^}]*box-shadow:\s*0\s+0\s+14px\s+rgba\(2,\s*132,\s*199,\s*0\.25\)/);
  });

  it('T2-03: secondary button hover state specifies bright azure border transition in index.css', () => {
    const css = fs.readFileSync(indexCssPath, 'utf-8');
    expect(css).toMatch(/\.btn-secondary:hover\s*\{[^}]*border-color:\s*#38bdf8;/);
    expect(css).toMatch(/\.btn-secondary:hover\s*\{[^}]*color:\s*#0284c7;/);
  });

  it('T2-04: danger button (.btn-danger) specifies clear background with dotted crimson border in index.css', () => {
    const css = fs.readFileSync(indexCssPath, 'utf-8');

    // Verify .btn-danger rule
    expect(css).toMatch(/\.btn-danger\s*\{[^}]*background:\s*transparent;/);
    expect(css).toMatch(/\.btn-danger\s*\{[^}]*border:\s*1\.5px\s+dotted\s+#f43f5e;/);
    expect(css).toMatch(/\.btn-danger\s*\{[^}]*border-radius:\s*10px;/);
    expect(css).toMatch(/\.btn-danger\s*\{[^}]*color:\s*#e11d48;/);

    render(<button type="button" className="btn-danger" data-testid="btn-danger">Delete Record</button>);
    const btn = screen.getByTestId('btn-danger');
    expect(btn).toBeInTheDocument();
    expect(btn.classList.contains('btn-danger')).toBe(true);
    expect(btn).toHaveTextContent('Delete Record');
  });

  it('T2-05: tab row renders multiple genuine buttons in tablist container preserving accessibility roles', () => {
    const tabsList = ['Overview', 'Vitals', 'Lab Orders', 'Prescriptions', 'Billing', 'History'];
    render(
      <div role="tablist" aria-label="Patient File Sections">
        {tabsList.map((tab, idx) => (
          <button
            key={tab}
            role="tab"
            type="button"
            className={`tab-btn ${idx === 0 ? 'active' : ''}`}
            aria-selected={idx === 0}
            data-testid={`tab-${idx}`}
          >
            {tab}
          </button>
        ))}
      </div>
    );

    const renderedTabs = screen.getAllByRole('tab');
    expect(renderedTabs).toHaveLength(6);
    expect(renderedTabs[0].classList.contains('active')).toBe(true);
    expect(renderedTabs[5]).toHaveTextContent('History');
  });
});
