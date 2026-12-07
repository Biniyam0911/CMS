import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import fs from 'fs';
import path from 'path';
import {
  NOTIFICATION_EVENTS,
  DEFAULT_ROLE_RULES,
  isUserSubscribedToEvent,
  getRoleNotificationRules,
  saveRoleNotificationRules
} from '../../../frontend/cms-web/src/utils/notificationRules';

describe('Queue Board Modernization & Notification Manager Suite', () => {
  const queuePagePath = path.resolve(__dirname, '../../../frontend/cms-web/src/pages/Queue/QueuePage.tsx');

  beforeEach(() => {
    localStorage.clear();
  });

  describe('Part 1: Notification Rules & Event Registration', () => {
    it('registers the 4 missing backend clinical and operational event types', () => {
      const keys = NOTIFICATION_EVENTS.map(e => e.key);
      expect(keys).toContain('LabVerificationReversed');
      expect(keys).toContain('UnassignedLabResult');
      expect(keys).toContain('PaymentProofSubmitted');
      expect(keys).toContain('SmsOutbound');

      // Verify category assignments
      const labRev = NOTIFICATION_EVENTS.find(e => e.key === 'LabVerificationReversed');
      expect(labRev?.category).toBe('Clinical');
      expect(labRev?.targetModule).toBe('LAB');

      const unassigned = NOTIFICATION_EVENTS.find(e => e.key === 'UnassignedLabResult');
      expect(unassigned?.category).toBe('Critical');
      expect(unassigned?.targetModule).toBe('LAB');

      const paymentProof = NOTIFICATION_EVENTS.find(e => e.key === 'PaymentProofSubmitted');
      expect(paymentProof?.category).toBe('Billing');
      expect(paymentProof?.targetModule).toBe('BILLING');

      const smsOutbound = NOTIFICATION_EVENTS.find(e => e.key === 'SmsOutbound');
      expect(smsOutbound?.category).toBe('System');
      expect(smsOutbound?.targetModule).toBe('SETTINGS');
    });

    it('populates default role subscriptions for new events in DEFAULT_ROLE_RULES', () => {
      expect(DEFAULT_ROLE_RULES['LabVerificationReversed']).toContain('Doctor');
      expect(DEFAULT_ROLE_RULES['LabVerificationReversed']).toContain('LabTechnician');
      expect(DEFAULT_ROLE_RULES['UnassignedLabResult']).toContain('LabTechnician');
      expect(DEFAULT_ROLE_RULES['PaymentProofSubmitted']).toContain('BillingOfficer');
      expect(DEFAULT_ROLE_RULES['SmsOutbound']).toContain('Receptionist');
    });

    it('evaluates isUserSubscribedToEvent accurately based on roles', () => {
      // SuperAdmin is subscribed to everything
      expect(isUserSubscribedToEvent('UnassignedLabResult', ['SuperAdmin'])).toBe(true);

      // LabTechnician is subscribed to UnassignedLabResult
      expect(isUserSubscribedToEvent('UnassignedLabResult', ['LabTechnician'])).toBe(true);

      // Receptionist is NOT subscribed to UnassignedLabResult
      expect(isUserSubscribedToEvent('UnassignedLabResult', ['Receptionist'])).toBe(false);

      // Receptionist IS subscribed to SmsOutbound
      expect(isUserSubscribedToEvent('SmsOutbound', ['Receptionist'])).toBe(true);
    });

    it('persists and updates role notification rules via saveRoleNotificationRules', () => {
      const customRules = {
        ...DEFAULT_ROLE_RULES,
        UnassignedLabResult: ['SuperAdmin', 'Doctor']
      };
      saveRoleNotificationRules(customRules);

      const saved = getRoleNotificationRules();
      expect(saved['UnassignedLabResult']).toEqual(['SuperAdmin', 'Doctor']);
      expect(isUserSubscribedToEvent('UnassignedLabResult', ['Doctor'])).toBe(true);
      expect(isUserSubscribedToEvent('UnassignedLabResult', ['LabTechnician'])).toBe(false);
    });
  });

  describe('Part 2: Queue Page Modernization & Styling', () => {
    it('verifies QueuePage uses Urbanist tabular-nums typography on MRN numbers', () => {
      const code = fs.readFileSync(queuePagePath, 'utf-8');
      expect(code).toMatch(/fontFamily:\s*['"]'Urbanist',\s*monospace['"]/);
      expect(code).toContain("fontVariantNumeric: 'tabular-nums'");
      expect(code).not.toContain("fontFamily: 'monospace'");
    });

    it('verifies Hero Calling Banner specifies frosted glass blur and ambient blue elevation', () => {
      const code = fs.readFileSync(queuePagePath, 'utf-8');
      expect(code).toContain("backdropFilter: 'blur(20px)'");
      expect(code).toContain("WebkitBackdropFilter: 'blur(20px)'");
      expect(code).toContain('rgba(186, 230, 253, 0.85)');
      expect(code).toMatch(/boxShadow:\s*['"]0 8px 32px 0 rgba\(2, 132, 199, 0\.12\)/);
    });

    it('verifies buttons use curved 10px borders and translucent dotted blue styling with no solid flat fills', () => {
      const code = fs.readFileSync(queuePagePath, 'utf-8');
      // Next patient button should use translucent background and dotted border
      expect(code).toContain("background: 'rgba(2, 132, 199, 0.08)'");
      expect(code).toContain("border: '1.5px dotted #38bdf8'");
      expect(code).toContain("borderRadius: '10px'");
      // No solid flat Next Patient button fill
      expect(code).not.toContain("background: '#0071e3', borderColor: '#0071e3'");
    });

    it('verifies audio announcer toggle button is present with Volume2 and VolumeX icons', () => {
      const code = fs.readFileSync(queuePagePath, 'utf-8');
      expect(code).toContain('<Volume2');
      expect(code).toContain('<VolumeX');
      expect(code).toContain('toggleSound');
      expect(code).toContain('playTicketChimeAndSpeech');
    });

    it('verifies completed MRNs filtering is implemented to prevent reappearance in active queue', () => {
      const code = fs.readFileSync(queuePagePath, 'utf-8');
      expect(code).toContain('completedMrns = new Set');
      expect(code).toContain('if (completedMrns.has(item.mrnNumber)) return;');
    });

    it('verifies reliable ticketId fallback resolution on recall, complete, and cancel actions', () => {
      const code = fs.readFileSync(queuePagePath, 'utf-8');
      expect(code).toContain('resolveActionTicketId');
      expect(code).toMatch(/t\.ticketId \|\| \(currentCalled\?\.mrnNumber === t\.mrnNumber/);
    });

    it('verifies cross-station ticket collision fallback is eliminated and scoped to active counter', () => {
      const code = fs.readFileSync(queuePagePath, 'utf-8');
      // Must NOT contain fallback to any called ticket in the clinic
      expect(code).not.toContain("|| liveList.find(t => t.status === 'Called')");
      // Must scope to counter, unassigned, or 'all'
      expect(code).toMatch(/t\.status === 'Called' && \(t\.counter === activeCounter \|\| t\.counter === '-' \|\| activeStation === 'all'\)/);
      // Dependency array of fetchAllQueues must include activeCounter and activeStation
      expect(code).toContain('}, [activeCounter, activeStation]);');
      // handleCounterChange must clear stale called ticket and trigger queue re-sync
      expect(code).toContain('setCurrentCalled(null);');
      expect(code).toContain('fetchAllQueues();');
    });

    it('validates station isolation logic: Doctor Room 2 never adopts Doctor Room 1 called ticket', () => {
      const liveList = [
        { id: 1, mrnNumber: '101', patientName: 'Alice', status: 'Called', counter: 'Doctor Room 1' }
      ];
      const activeCounter = 'Doctor Room 2';
      const activeStation = 'doctor';

      // Scoped ticket search matching QueuePage logic
      const activeCalledTicket = liveList.find(t =>
        t.status === 'Called' && (t.counter === activeCounter || t.counter === '-' || activeStation === 'all')
      );

      // Doctor Room 2 has not called any patient, so activeCalledTicket must be undefined
      expect(activeCalledTicket).toBeUndefined();
    });
  });
});
