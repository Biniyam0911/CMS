import React, { useState, useEffect, useMemo, useRef } from 'react';
import * as XLSX from 'xlsx';
import {
  MessageSquare,
  Send,
  Users,
  Award,
  User,
  FileSpreadsheet,
  Plus,
  Trash2,
  Search,
  CheckCircle,
  AlertCircle,
  RefreshCw,
  Loader2,
  Phone
} from 'lucide-react';
import { api } from '../../api/apiClient';

interface AudiencePatient {
  patientId: number;
  mrn: string;
  patientName: string;
  primaryPhone: string;
  metricValue: number;
  metricLabel: string;
}

interface PatientSearchItem {
  id: number;
  mrn: string;
  firstName: string;
  lastName: string;
  primaryPhone?: string;
}

interface RecipientRow {
  key: string;
  phone: string;
  patientId?: number | null;
  name: string;
  source: string;
  detail?: string;
  selected: boolean;
}

interface SmsLogItem {
  id: number;
  recipientPhone: string;
  patientName?: string;
  message: string;
  triggerEvent: string;
  status: string;
  createdAt: string;
}

const normalizePhoneKey = (raw: string): string => {
  const cleaned = raw.trim().replace(/[^\d+]/g, '');
  if (!cleaned) return '';
  if (cleaned.startsWith('+251')) return cleaned;
  if (cleaned.startsWith('251') && cleaned.length >= 12) return `+${cleaned}`;
  if (cleaned.startsWith('0') && cleaned.length === 10) return `+251${cleaned.slice(1)}`;
  if ((cleaned.startsWith('9') || cleaned.startsWith('7')) && cleaned.length === 9) return `+251${cleaned}`;
  return cleaned;
};

const isLikelyPhone = (val: string): boolean => {
  const digits = val.replace(/\D/g, '');
  return digits.length >= 9 && digits.length <= 15;
};

export default function SmsMessagingPage() {
  const [activeTab, setActiveTab] = useState<'bulk' | 'automated'>('bulk');

  // Automated SMS state
  const [autoLoading, setAutoLoading] = useState(false);
  const [autoSaving, setAutoSaving] = useState(false);
  const [autoConfig, setAutoConfig] = useState<{
    patientRegistrationEnabled: boolean;
    clinicAppointmentEnabled: boolean;
    facialAppointmentEnabled: boolean;
    facialRegistrationEnabled: boolean;
    patientRegistrationTemplate?: string;
    clinicAppointmentTemplate?: string;
    facialAppointmentTemplate?: string;
    facialRegistrationTemplate?: string;
  }>({
    patientRegistrationEnabled: true,
    clinicAppointmentEnabled: true,
    facialAppointmentEnabled: true,
    facialRegistrationEnabled: true
  });
  const [autoTemplates, setAutoTemplates] = useState<any[]>([]);
  const [editedTemplates, setEditedTemplates] = useState<Record<string, string>>({});
  const [autoMessage, setAutoMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadAutomationSettings = async () => {
    try {
      setAutoLoading(true);
      const res: any = await api.get('/sms/automation-settings');
      const payload = res?.data ?? res;
      if (payload?.config) {
        setAutoConfig({
          patientRegistrationEnabled: payload.config.patientRegistrationEnabled ?? true,
          clinicAppointmentEnabled: payload.config.clinicAppointmentEnabled ?? true,
          facialAppointmentEnabled: payload.config.facialAppointmentEnabled ?? true,
          facialRegistrationEnabled: payload.config.facialRegistrationEnabled ?? true,
          patientRegistrationTemplate: payload.config.patientRegistrationTemplate ?? '',
          clinicAppointmentTemplate: payload.config.clinicAppointmentTemplate ?? '',
          facialAppointmentTemplate: payload.config.facialAppointmentTemplate ?? '',
          facialRegistrationTemplate: payload.config.facialRegistrationTemplate ?? ''
        });
      }
      if (Array.isArray(payload?.templates)) {
        setAutoTemplates(payload.templates);
        const map: Record<string, string> = {};
        payload.templates.forEach((t: any) => {
          map[t.templateKey || t.key] = t.messageTemplate || '';
        });
        setEditedTemplates(map);
      }
    } catch (err) {
      console.error('Failed to load automated SMS settings:', err);
    } finally {
      setAutoLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'automated') {
      loadAutomationSettings();
    }
  }, [activeTab]);

  const handleToggleAutomation = async (
    key: 'patientRegistrationEnabled' | 'clinicAppointmentEnabled' | 'facialAppointmentEnabled' | 'facialRegistrationEnabled',
    nextVal: boolean
  ) => {
    const updated = { ...autoConfig, [key]: nextVal };
    setAutoConfig(updated);
    setAutoMessage(null);
    try {
      setAutoSaving(true);
      await api.put('/sms/automation-settings', updated);
      setAutoMessage({ type: 'success', text: `Automated SMS setting ${nextVal ? 'enabled' : 'stopped'} successfully.` });
    } catch (err: any) {
      setAutoConfig(autoConfig);
      setAutoMessage({ type: 'error', text: err?.message || 'Failed to update automated SMS setting.' });
    } finally {
      setAutoSaving(false);
    }
  };

  const handleSaveTemplate = async (templateKey: string, text: string) => {
    const updated = { ...autoConfig, [templateKey]: text };
    setAutoConfig(updated);
    setAutoMessage(null);
    try {
      setAutoSaving(true);
      await api.put('/sms/automation-settings', updated);
      setAutoMessage({ type: 'success', text: 'Automated SMS template saved successfully.' });
    } catch (err: any) {
      setAutoMessage({ type: 'error', text: err?.message || 'Failed to save automated SMS template.' });
    } finally {
      setAutoSaving(false);
    }
  };

  // Audience checkboxes & configurable inputs
  const [includeFrequent, setIncludeFrequent] = useState(false);
  const [minVisitsInput, setMinVisitsInput] = useState<number>(10);
  const [frequentLimit, setFrequentLimit] = useState<number>(100);
  const [includeTopPaying, setIncludeTopPaying] = useState(false);
  const [topPayingLimit, setTopPayingLimit] = useState<number>(100);
  const [includeAllCustomers, setIncludeAllCustomers] = useState(false);
  const [includeFacialCustomers, setIncludeFacialCustomers] = useState(false);
  const [includeLastPatients, setIncludeLastPatients] = useState(false);
  const [lastPatientsLimit, setLastPatientsLimit] = useState<number>(50);
  const [includeSinglePatient, setIncludeSinglePatient] = useState(false);

  // Audience data
  const [frequentPatients, setFrequentPatients] = useState<AudiencePatient[]>([]);
  const [loadingFrequent, setLoadingFrequent] = useState(false);

  const [topPayingPatients, setTopPayingPatients] = useState<AudiencePatient[]>([]);
  const [loadingTopPaying, setLoadingTopPaying] = useState(false);

  const [allCustomers, setAllCustomers] = useState<AudiencePatient[]>([]);
  const [loadingAllCustomers, setLoadingAllCustomers] = useState(false);

  const [facialCustomers, setFacialCustomers] = useState<AudiencePatient[]>([]);
  const [loadingFacialCustomers, setLoadingFacialCustomers] = useState(false);

  const [lastPatients, setLastPatients] = useState<AudiencePatient[]>([]);
  const [loadingLastPatients, setLoadingLastPatients] = useState(false);
  const [recipientPage, setRecipientPage] = useState(1);
  const recipientPageSize = 50;

  // Single patient search
  const [patientQuery, setPatientQuery] = useState('');
  const [patientResults, setPatientResults] = useState<PatientSearchItem[]>([]);
  const [searchingPatients, setSearchingPatients] = useState(false);
  const [selectedSinglePatient, setSelectedSinglePatient] = useState<PatientSearchItem | null>(null);

  // Manual & Excel rows
  const [customRows, setCustomRows] = useState<RecipientRow[]>([]);
  const [manualPhoneInput, setManualPhoneInput] = useState('');
  const [excelFileName, setExcelFileName] = useState('');
  const [excelImportMsg, setExcelImportMsg] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Deselected keys (so users can uncheck any row from any source)
  const [uncheckedKeys, setUncheckedKeys] = useState<Set<string>>(new Set());

  // Compose & Send
  const [messageText, setMessageText] = useState('');
  const [sending, setSending] = useState(false);
  const [sendResult, setSendResult] = useState<{
    type: 'success' | 'error';
    text: string;
    failures?: { phone: string; error: string }[];
  } | null>(null);

  // Recent SMS logs (search, date filter, pagination)
  const [logs, setLogs] = useState<SmsLogItem[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [logSearch, setLogSearch] = useState('');
  const [logDate, setLogDate] = useState('');
  const [logPage, setLogPage] = useState(1);
  const [logPageSize, setLogPageSize] = useState(15);
  const [logTotal, setLogTotal] = useState(0);
  const [logTotalPages, setLogTotalPages] = useState(1);

  const loadLogs = async (
    targetPage: number = logPage,
    targetSearch: string = logSearch,
    targetDate: string = logDate,
    targetPageSize: number = logPageSize
  ) => {
    try {
      setLoadingLogs(true);
      const params: Record<string, string | number> = {
        page: targetPage,
        pageSize: targetPageSize
      };
      if (targetSearch.trim()) params.q = targetSearch.trim();
      if (targetDate) params.date = targetDate;

      const res = await api.get<any>('/sms/logs/paged', params);
      const rawItems = res?.items ?? res?.Items ?? [];
      const mapped: SmsLogItem[] = (Array.isArray(rawItems) ? rawItems : []).map((r: any) => ({
        id: r.id ?? r.Id,
        recipientPhone: r.recipientPhone ?? r.RecipientPhone ?? '',
        patientName: r.patientName ?? r.PatientName ?? '',
        message: r.message ?? r.Message ?? '',
        triggerEvent: r.triggerEvent ?? r.TriggerEvent ?? 'Manual',
        status: r.status ?? r.Status ?? 'Sent',
        createdAt: r.createdAt ?? r.CreatedAt ?? ''
      }));
      setLogs(mapped);
      setLogTotal(res?.total ?? res?.Total ?? mapped.length);
      setLogTotalPages(res?.totalPages ?? res?.TotalPages ?? 1);
    } catch (err) {
      console.error('Failed to load SMS logs:', err);
    } finally {
      setLoadingLogs(false);
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      loadLogs(logPage, logSearch, logDate, logPageSize);
    }, 200);
    return () => clearTimeout(timer);
  }, [logPage, logSearch, logDate, logPageSize]);

  const mapAudience = (data: any[]): AudiencePatient[] =>
    (Array.isArray(data) ? data : []).map((d: any) => ({
      patientId: d.patientId ?? d.PatientId,
      mrn: d.mrn ?? d.MRN ?? '',
      patientName: d.patientName ?? d.PatientName ?? '',
      primaryPhone: d.primaryPhone ?? d.PrimaryPhone ?? '',
      metricValue: Number(d.metricValue ?? d.MetricValue ?? 0),
      metricLabel: d.metricLabel ?? d.MetricLabel ?? ''
    }));

  // Fetch Patients (> X Visits)
  useEffect(() => {
    if (!includeFrequent) return;
    const timer = setTimeout(async () => {
      try {
        setLoadingFrequent(true);
        const data = await api.get<any[]>('/sms/audiences/frequent-visitors', {
          greaterThan: Math.max(0, Number(minVisitsInput) || 0),
          limit: Math.max(1, Math.min(100000, Number(frequentLimit) || 100))
        });
        setFrequentPatients(mapAudience(data));
      } catch (err) {
        console.error('Failed to fetch frequent visitors:', err);
      } finally {
        setLoadingFrequent(false);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [includeFrequent, minVisitsInput, frequentLimit]);

  // Fetch Top X Highest Paying Customers
  useEffect(() => {
    if (!includeTopPaying) return;
    const timer = setTimeout(async () => {
      try {
        setLoadingTopPaying(true);
        const limitVal = Math.max(1, Math.min(100000, Number(topPayingLimit) || 100));
        const data = await api.get<any[]>('/sms/audiences/top-paying', { limit: limitVal });
        setTopPayingPatients(mapAudience(data));
      } catch (err) {
        console.error('Failed to fetch top paying customers:', err);
      } finally {
        setLoadingTopPaying(false);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [includeTopPaying, topPayingLimit]);

  // Fetch All Customers
  useEffect(() => {
    if (!includeAllCustomers) return;
    let active = true;
    (async () => {
      try {
        setLoadingAllCustomers(true);
        const data = await api.get<any[]>('/sms/audiences/all-customers');
        if (active) setAllCustomers(mapAudience(data));
      } catch (err) {
        console.error('Failed to fetch all customers:', err);
      } finally {
        if (active) setLoadingAllCustomers(false);
      }
    })();
    return () => { active = false; };
  }, [includeAllCustomers]);

  // Fetch Facial Customers
  useEffect(() => {
    if (!includeFacialCustomers) return;
    let active = true;
    (async () => {
      try {
        setLoadingFacialCustomers(true);
        const data = await api.get<any[]>('/sms/audiences/facial-customers');
        if (active) setFacialCustomers(mapAudience(data));
      } catch (err) {
        console.error('Failed to fetch facial customers:', err);
      } finally {
        if (active) setLoadingFacialCustomers(false);
      }
    })();
    return () => { active = false; };
  }, [includeFacialCustomers]);

  // Fetch Last X Patients
  useEffect(() => {
    if (!includeLastPatients) return;
    const timer = setTimeout(async () => {
      try {
        setLoadingLastPatients(true);
        const limitVal = Math.max(1, Math.min(100000, Number(lastPatientsLimit) || 50));
        const data = await api.get<any[]>('/sms/audiences/last-patients', { limit: limitVal });
        setLastPatients(mapAudience(data));
      } catch (err) {
        console.error('Failed to fetch last X patients:', err);
      } finally {
        setLoadingLastPatients(false);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [includeLastPatients, lastPatientsLimit]);

  // Single patient search
  useEffect(() => {
    if (!includeSinglePatient) return;
    const timer = setTimeout(async () => {
      try {
        setSearchingPatients(true);
        const res = await api.get<any>('/patients/search', { q: patientQuery.trim(), page: 1, pageSize: 15 });
        const raw = Array.isArray(res) ? res : (res?.data || res?.Data || []);
        setPatientResults(
          raw.map((p: any) => ({
            id: p.id ?? p.Id,
            mrn: p.mrn ?? p.MRN ?? '',
            firstName: p.firstName ?? p.FirstName ?? '',
            lastName: p.lastName ?? p.LastName ?? '',
            primaryPhone: p.primaryPhone ?? p.PrimaryPhone ?? ''
          }))
        );
      } catch (err) {
        console.error('Patient search error:', err);
        setPatientResults([]);
      } finally {
        setSearchingPatients(false);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [patientQuery, includeSinglePatient]);

  // Add manual phone number(s)
  const handleAddManualNumbers = () => {
    const tokens = manualPhoneInput
      .split(/[\n,;]+/)
      .map(t => t.trim())
      .filter(Boolean);
    if (tokens.length === 0) return;

    setCustomRows(prev => {
      const existing = new Set(prev.map(r => normalizePhoneKey(r.phone)));
      const additions: RecipientRow[] = [];
      for (const t of tokens) {
        const norm = normalizePhoneKey(t);
        if (!norm || !isLikelyPhone(norm) || existing.has(norm)) continue;
        existing.add(norm);
        additions.push({
          key: `manual:${norm}`,
          phone: norm,
          patientId: null,
          name: 'Manual Number',
          source: 'Manual',
          detail: 'Entered manually',
          selected: true
        });
      }
      return [...additions, ...prev];
    });
    setManualPhoneInput('');
  };

  // Import phone numbers only from Excel (.xlsx, .xls, .csv)
  const handleExcelUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setExcelFileName(file.name);
    setExcelImportMsg('');

    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });
      const firstSheetName = workbook.SheetNames[0];
      if (!firstSheetName) {
        setExcelImportMsg('No worksheet found in the uploaded file.');
        return;
      }

      const sheet = workbook.Sheets[firstSheetName];
      const rows = XLSX.utils.sheet_to_json<any[]>(sheet, { header: 1, raw: false });

      const extractedPhones: string[] = [];
      for (const row of rows) {
        if (!Array.isArray(row)) continue;
        for (const cell of row) {
          if (cell === null || cell === undefined) continue;
          const str = String(cell).trim();
          if (!str) continue;
          // Extract phone numbers only (skip text headers/names)
          const matches = str.match(/(?:\+?\d[\d\s\-()]{7,16}\d)/g);
          if (matches) {
            for (const m of matches) {
              const norm = normalizePhoneKey(m);
              if (isLikelyPhone(norm)) {
                extractedPhones.push(norm);
              }
            }
          }
        }
      }

      const uniquePhones = Array.from(new Set(extractedPhones));
      if (uniquePhones.length === 0) {
        setExcelImportMsg('No valid phone numbers were found in this Excel file.');
        return;
      }

      let addedCount = 0;
      setCustomRows(prev => {
        const existing = new Set(prev.map(r => normalizePhoneKey(r.phone)));
        const additions: RecipientRow[] = [];
        for (const phone of uniquePhones) {
          if (existing.has(phone)) continue;
          existing.add(phone);
          addedCount++;
          additions.push({
            key: `excel:${phone}`,
            phone,
            patientId: null,
            name: 'Excel Contact',
            source: 'Excel Import',
            detail: file.name,
            selected: true
          });
        }
        return [...additions, ...prev];
      });

      setExcelImportMsg(`Imported ${addedCount} unique phone number(s) from ${file.name}.`);
    } catch (err) {
      console.error('Excel parse error:', err);
      setExcelImportMsg('Failed to read Excel file. Please upload a valid .xlsx, .xls, or .csv file.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  // Merge all active sources into one deduplicated recipients table
  const mergedRecipients = useMemo<RecipientRow[]>(() => {
    const byPhone = new Map<string, RecipientRow>();

    const addRow = (row: Omit<RecipientRow, 'selected'>) => {
      const norm = normalizePhoneKey(row.phone);
      if (!norm || !isLikelyPhone(norm)) return;
      if (byPhone.has(norm)) return;
      byPhone.set(norm, {
        ...row,
        phone: norm,
        selected: !uncheckedKeys.has(row.key)
      });
    };

    if (includeSinglePatient && selectedSinglePatient && selectedSinglePatient.primaryPhone) {
      addRow({
        key: `single:${selectedSinglePatient.id}`,
        phone: selectedSinglePatient.primaryPhone,
        patientId: selectedSinglePatient.id,
        name: `${selectedSinglePatient.firstName} ${selectedSinglePatient.lastName}`.trim(),
        source: 'Single Patient',
        detail: selectedSinglePatient.mrn
      });
    }

    if (includeFrequent) {
      for (const p of frequentPatients) {
        addRow({
          key: `freq:${p.patientId}`,
          phone: p.primaryPhone,
          patientId: p.patientId,
          name: `${p.patientName} (${p.metricLabel})`,
          source: `>${minVisitsInput} Visits`,
          detail: `${p.mrn} • ${p.metricLabel}`
        });
      }
    }

    if (includeTopPaying) {
      for (const p of topPayingPatients) {
        addRow({
          key: `top:${p.patientId}`,
          phone: p.primaryPhone,
          patientId: p.patientId,
          name: `${p.patientName} (${p.metricLabel})`,
          source: `Top ${topPayingLimit} Paying`,
          detail: `${p.mrn} • ${p.metricLabel}`
        });
      }
    }

    if (includeLastPatients) {
      for (const p of lastPatients) {
        addRow({
          key: `last:${p.patientId}`,
          phone: p.primaryPhone,
          patientId: p.patientId,
          name: `${p.patientName} (${p.metricLabel})`,
          source: `Last ${lastPatientsLimit} Patients`,
          detail: `${p.mrn} • ${p.metricLabel}`
        });
      }
    }

    if (includeAllCustomers) {
      for (const p of allCustomers) {
        addRow({
          key: `all:${p.patientId}`,
          phone: p.primaryPhone,
          patientId: p.patientId,
          name: p.patientName,
          source: 'All Customers',
          detail: p.mrn
        });
      }
    }

    if (includeFacialCustomers) {
      for (const p of facialCustomers) {
        addRow({
          key: `facial:${p.primaryPhone}`,
          phone: p.primaryPhone,
          patientId: p.patientId || undefined,
          name: p.patientName,
          source: 'Facial Customers',
          detail: `${p.mrn ? p.mrn + ' • ' : ''}${p.metricLabel}`
        });
      }
    }

    for (const r of customRows) {
      addRow(r);
    }

    return Array.from(byPhone.values());
  }, [
    includeSinglePatient,
    selectedSinglePatient,
    includeFrequent,
    frequentPatients,
    minVisitsInput,
    includeTopPaying,
    topPayingPatients,
    topPayingLimit,
    includeLastPatients,
    lastPatients,
    lastPatientsLimit,
    includeAllCustomers,
    allCustomers,
    includeFacialCustomers,
    facialCustomers,
    customRows,
    uncheckedKeys
  ]);

  const totalRecipientPages = Math.max(1, Math.ceil(mergedRecipients.length / recipientPageSize));
  const safeRecipientPage = Math.min(recipientPage, totalRecipientPages);
  const pagedRecipients = useMemo(() => {
    const start = (safeRecipientPage - 1) * recipientPageSize;
    return mergedRecipients.slice(start, start + recipientPageSize);
  }, [mergedRecipients, safeRecipientPage, recipientPageSize]);

  useEffect(() => {
    if (recipientPage > totalRecipientPages) {
      setRecipientPage(totalRecipientPages);
    }
  }, [recipientPage, totalRecipientPages]);

  const selectedRecipients = useMemo(
    () => mergedRecipients.filter(r => r.selected),
    [mergedRecipients]
  );

  const toggleRowSelection = (key: string) => {
    setUncheckedKeys(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const removeCustomRow = (key: string) => {
    setCustomRows(prev => prev.filter(r => r.key !== key));
  };

  const handleSendSms = async (e: React.FormEvent) => {
    e.preventDefault();
    setSendResult(null);

    if (!messageText.trim()) {
      setSendResult({ type: 'error', text: 'Please enter a message to send.' });
      return;
    }
    if (selectedRecipients.length === 0) {
      setSendResult({ type: 'error', text: 'Please select or add at least one recipient phone number.' });
      return;
    }

    try {
      setSending(true);
      if (selectedRecipients.length === 1) {
        const r = selectedRecipients[0];
        await api.post('/sms/send', {
          recipientPhone: r.phone,
          message: messageText.trim(),
          triggerEvent: 'ManualSingle',
          patientId: r.patientId ?? null
        });
        setSendResult({ type: 'success', text: `SMS sent to ${r.phone}.` });
      } else {
        const res = await api.post<any>('/sms/send-bulk', {
          message: messageText.trim(),
          triggerEvent: 'ManualBulk',
          recipients: selectedRecipients.map(r => ({
            phone: r.phone,
            patientId: r.patientId ?? null
          }))
        });
        const sentCount = res?.sentCount ?? res?.SentCount ?? 0;
        const failedCount = res?.failedCount ?? res?.FailedCount ?? 0;
        const total = res?.total ?? res?.Total ?? selectedRecipients.length;
        const failures = res?.failures ?? res?.Failures ?? [];
        setSendResult({
          type: failedCount > 0 && sentCount === 0 ? 'error' : 'success',
          text: `Dispatched ${sentCount} of ${total} SMS message(s)${failedCount > 0 ? ` (${failedCount} failed)` : ''}.`,
          failures
        });
      }
      await loadLogs();
    } catch (err: any) {
      setSendResult({ type: 'error', text: err?.message || 'Failed to send SMS.' });
    } finally {
      setSending(false);
    }
  };

  const smsSegments = Math.max(1, Math.ceil(messageText.length / 160));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Header Banner */}
      <div
        className="glass-panel"
        style={{
          padding: '20px 24px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '14px',
          background: 'linear-gradient(135deg, rgba(6,182,212,0.12), rgba(59,130,246,0.1))'
        }}
      >
        <div>
          <h2 style={{ fontSize: '1.25rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '10px' }}>
            <MessageSquare size={20} color="#06b6d4" /> SMS Messaging & Campaigns
          </h2>
          <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)', marginTop: '4px' }}>
            Send single or bulk non-automated SMS messages to patient segments, manual numbers, or imported Excel lists.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '18px', textAlign: 'right' }}>
          <div>
            <div style={{ fontSize: '1.3rem', fontWeight: 700, color: '#38bdf8' }}>{selectedRecipients.length}</div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Selected Recipients</div>
          </div>
          <div>
            <div style={{ fontSize: '1.3rem', fontWeight: 700, color: '#34d399' }}>{mergedRecipients.length}</div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Total Unique</div>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
        <button
          type="button"
          onClick={() => setActiveTab('bulk')}
          className={activeTab === 'bulk' ? 'btn-primary' : 'btn-secondary'}
          style={{ padding: '8px 16px', fontSize: '0.85rem', fontWeight: 700 }}
        >
          <Send size={15} /> Bulk &amp; Single SMS
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('automated')}
          className={activeTab === 'automated' ? 'btn-primary' : 'btn-secondary'}
          style={{ padding: '8px 16px', fontSize: '0.85rem', fontWeight: 700 }}
        >
          <MessageSquare size={15} /> Automated Messaging
        </button>
      </div>

      {activeTab === 'automated' && (
        <div className="glass-panel" style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
            <div>
              <h3 style={{ fontSize: '1.05rem', fontWeight: 700 }}>Automated System Messages</h3>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                Preview the automated SMS messages sent by the system for patient registration, clinic appointments, and facial appointments. Toggle any trigger off to stop sending it automatically.
              </p>
            </div>
            <button type="button" onClick={loadAutomationSettings} className="btn-secondary" disabled={autoLoading} style={{ fontSize: '0.8rem' }}>
              <RefreshCw size={14} className={autoLoading ? 'spin' : ''} /> Refresh
            </button>
          </div>

          {autoMessage && (
            <div style={{
              padding: '10px 14px',
              borderRadius: '8px',
              fontSize: '0.83rem',
              background: autoMessage.type === 'success' ? 'rgba(16,185,129,0.14)' : 'rgba(239,68,68,0.14)',
              border: `1px solid ${autoMessage.type === 'success' ? '#10b981' : '#ef4444'}`,
              color: autoMessage.type === 'success' ? '#047857' : '#b91c1c',
              display: 'flex',
              alignItems: 'center',
              gap: '8px'
            }}>
              {autoMessage.type === 'success' ? <CheckCircle size={16} /> : <AlertCircle size={16} />}
              <span>{autoMessage.text}</span>
            </div>
          )}

          {autoLoading ? (
            <div style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)' }}>
              <Loader2 size={20} className="spin" style={{ margin: '0 auto 6px' }} /> Loading automated SMS templates...
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '16px' }}>
              {autoTemplates.map((tpl: any) => {
                const key = tpl.key as 'patientRegistrationEnabled' | 'clinicAppointmentEnabled' | 'facialAppointmentEnabled' | 'facialRegistrationEnabled';
                const tplKey = (tpl.templateKey || tpl.key) as string;
                const isEnabled = autoConfig[key];
                const currentText = editedTemplates[tplKey] ?? tpl.messageTemplate ?? '';
                return (
                  <div
                    key={tpl.key}
                    style={{
                      padding: '16px',
                      borderRadius: '10px',
                      border: `1.5px solid ${isEnabled ? '#bae6fd' : '#fecaca'}`,
                      background: isEnabled ? '#f8fafc' : '#fff5f5',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '10px'
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px' }}>
                      <div>
                        <div style={{ fontWeight: 700, fontSize: '0.92rem', color: 'var(--text-main)' }}>{tpl.title}</div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '2px' }}>{tpl.description}</div>
                      </div>
                      <button
                        type="button"
                        disabled={autoSaving}
                        onClick={() => handleToggleAutomation(key, !isEnabled)}
                        className={isEnabled ? 'btn-danger' : 'btn-primary'}
                        style={{ padding: '5px 12px', fontSize: '0.75rem', fontWeight: 700, whiteSpace: 'nowrap' }}
                      >
                        {isEnabled ? 'Stop Auto SMS' : 'Resume Auto SMS'}
                      </button>
                    </div>
                    <div style={{ fontSize: '0.72rem', fontWeight: 700, color: isEnabled ? '#059669' : '#dc2626' }}>
                      Status: {isEnabled ? 'ACTIVE (Sending Automatically)' : 'STOPPED (Paused)'}
                    </div>
                    <textarea
                      rows={7}
                      value={currentText}
                      onChange={e => setEditedTemplates(prev => ({ ...prev, [tplKey]: e.target.value }))}
                      style={{
                        width: '100%',
                        padding: '10px 12px',
                        borderRadius: '8px',
                        background: '#ffffff',
                        border: '1px solid var(--border-color)',
                        fontSize: '0.76rem',
                        lineHeight: 1.5,
                        fontFamily: 'inherit',
                        color: '#1e293b',
                        resize: 'vertical'
                      }}
                    />
                    <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                      <button
                        type="button"
                        disabled={autoSaving}
                        onClick={() => handleSaveTemplate(tplKey, currentText)}
                        className="btn-primary"
                        style={{ padding: '6px 14px', fontSize: '0.76rem', fontWeight: 700 }}
                      >
                        {autoSaving ? 'Saving...' : 'Save Template'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {activeTab === 'bulk' && (
      <>
      {/* Audience Selection Checkboxes & Import */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '16px' }}>
        {/* Checkbox 1: Patients (> X Visits) */}
        <div
          className="glass-panel"
          style={{
            padding: '16px',
            border: includeFrequent ? '1px solid rgba(6,182,212,0.6)' : '1px solid var(--border-color)',
            background: includeFrequent ? 'rgba(6,182,212,0.08)' : undefined,
            display: 'flex',
            flexDirection: 'column',
            gap: '8px'
          }}
        >
          <label style={{ cursor: 'pointer', display: 'flex', gap: '10px', alignItems: 'flex-start' }}>
            <input
              type="checkbox"
              checked={includeFrequent}
              onChange={e => setIncludeFrequent(e.target.checked)}
              style={{ width: '18px', height: '18px', marginTop: '2px', accentColor: '#06b6d4' }}
            />
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 700, fontSize: '0.92rem', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Users size={15} color="#06b6d4" /> Patients (&gt; {minVisitsInput} Visits)
              </div>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '3px' }}>
                Sorted descending by visit count.
              </div>
            </div>
          </label>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', paddingLeft: '28px', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>Visits &gt;</span>
            <input
              type="number"
              min={0}
              max={1000}
              value={minVisitsInput}
              onChange={e => setMinVisitsInput(Math.max(0, Number(e.target.value)))}
              style={{ width: '68px', padding: '4px 8px', fontSize: '0.82rem' }}
            />
            <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>Patients:</span>
            <input
              type="number"
              min={1}
              value={frequentLimit}
              onChange={e => setFrequentLimit(Math.max(1, Number(e.target.value)))}
              style={{ width: '74px', padding: '4px 8px', fontSize: '0.82rem' }}
            />
          </div>
          {includeFrequent && (
            <div style={{ paddingLeft: '28px', fontSize: '0.78rem', color: '#38bdf8', fontWeight: 600 }}>
              {loadingFrequent ? 'Loading...' : `${frequentPatients.length} patient(s) loaded`}
            </div>
          )}
        </div>

        {/* Checkbox 2: Top X Highest Paying Customers */}
        <div
          className="glass-panel"
          style={{
            padding: '16px',
            border: includeTopPaying ? '1px solid rgba(16,185,129,0.6)' : '1px solid var(--border-color)',
            background: includeTopPaying ? 'rgba(16,185,129,0.08)' : undefined,
            display: 'flex',
            flexDirection: 'column',
            gap: '8px'
          }}
        >
          <label style={{ cursor: 'pointer', display: 'flex', gap: '10px', alignItems: 'flex-start' }}>
            <input
              type="checkbox"
              checked={includeTopPaying}
              onChange={e => setIncludeTopPaying(e.target.checked)}
              style={{ width: '18px', height: '18px', marginTop: '2px', accentColor: '#10b981' }}
            />
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 700, fontSize: '0.92rem', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Award size={15} color="#10b981" /> Top {topPayingLimit} Highest Paying
              </div>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '3px' }}>
                Ranked descending by total paid amount.
              </div>
            </div>
          </label>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', paddingLeft: '28px' }}>
            <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>Top</span>
            <input
              type="number"
              min={1}
              value={topPayingLimit}
              onChange={e => setTopPayingLimit(Math.max(1, Number(e.target.value)))}
              style={{ width: '85px', padding: '4px 8px', fontSize: '0.82rem' }}
            />
            <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>customers</span>
          </div>
          {includeTopPaying && (
            <div style={{ paddingLeft: '28px', fontSize: '0.78rem', color: '#34d399', fontWeight: 600 }}>
              {loadingTopPaying ? 'Loading...' : `${topPayingPatients.length} customer(s) loaded`}
            </div>
          )}
        </div>

        {/* Checkbox 3: Last X Patients */}
        <div
          className="glass-panel"
          style={{
            padding: '16px',
            border: includeLastPatients ? '1px solid rgba(139,92,246,0.6)' : '1px solid var(--border-color)',
            background: includeLastPatients ? 'rgba(139,92,246,0.08)' : undefined,
            display: 'flex',
            flexDirection: 'column',
            gap: '8px'
          }}
        >
          <label style={{ cursor: 'pointer', display: 'flex', gap: '10px', alignItems: 'flex-start' }}>
            <input
              type="checkbox"
              checked={includeLastPatients}
              onChange={e => setIncludeLastPatients(e.target.checked)}
              style={{ width: '18px', height: '18px', marginTop: '2px', accentColor: '#8b5cf6' }}
            />
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 700, fontSize: '0.92rem', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Users size={15} color="#8b5cf6" /> Last {lastPatientsLimit} Patients
              </div>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '3px' }}>
                Most recently registered patients.
              </div>
            </div>
          </label>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', paddingLeft: '28px' }}>
            <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>Last</span>
            <input
              type="number"
              min={1}
              value={lastPatientsLimit}
              onChange={e => setLastPatientsLimit(Math.max(1, Number(e.target.value)))}
              style={{ width: '85px', padding: '4px 8px', fontSize: '0.82rem' }}
            />
            <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>patients</span>
          </div>
          {includeLastPatients && (
            <div style={{ paddingLeft: '28px', fontSize: '0.78rem', color: '#a78bfa', fontWeight: 600 }}>
              {loadingLastPatients ? 'Loading...' : `${lastPatients.length} patient(s) loaded`}
            </div>
          )}
        </div>

        {/* Checkbox 4: All Customers */}
        <label
          className="glass-panel"
          style={{
            padding: '16px',
            cursor: 'pointer',
            border: includeAllCustomers ? '1px solid rgba(245,158,11,0.6)' : '1px solid var(--border-color)',
            background: includeAllCustomers ? 'rgba(245,158,11,0.08)' : undefined,
            display: 'flex',
            gap: '12px',
            alignItems: 'flex-start'
          }}
        >
          <input
            type="checkbox"
            checked={includeAllCustomers}
            onChange={e => setIncludeAllCustomers(e.target.checked)}
            style={{ width: '18px', height: '18px', marginTop: '2px', accentColor: '#f59e0b' }}
          />
          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: 700, fontSize: '0.92rem', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Users size={15} color="#f59e0b" /> All Customers
            </div>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '3px' }}>
              All active registered patients with phone numbers.
            </div>
            {includeAllCustomers && (
              <div style={{ marginTop: '6px', fontSize: '0.78rem', color: '#fbbf24', fontWeight: 600 }}>
                {loadingAllCustomers ? 'Loading...' : `${allCustomers.length} customer(s) loaded`}
              </div>
            )}
          </div>
        </label>

        {/* Checkbox 5: Facial Customers */}
        <label
          className="glass-panel"
          style={{
            padding: '16px',
            cursor: 'pointer',
            border: includeFacialCustomers ? '1px solid rgba(236,72,153,0.6)' : '1px solid var(--border-color)',
            background: includeFacialCustomers ? 'rgba(236,72,153,0.08)' : undefined,
            display: 'flex',
            gap: '12px',
            alignItems: 'flex-start'
          }}
        >
          <input
            type="checkbox"
            checked={includeFacialCustomers}
            onChange={e => setIncludeFacialCustomers(e.target.checked)}
            style={{ width: '18px', height: '18px', marginTop: '2px', accentColor: '#ec4899' }}
          />
          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: 700, fontSize: '0.92rem', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Users size={15} color="#ec4899" /> Facial Customers
            </div>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '3px' }}>
              All registered facial aesthetics clients with phone numbers.
            </div>
            {includeFacialCustomers && (
              <div style={{ marginTop: '6px', fontSize: '0.78rem', color: '#ec4899', fontWeight: 600 }}>
                {loadingFacialCustomers ? 'Loading...' : `${facialCustomers.length} facial customer(s) loaded`}
              </div>
            )}
          </div>
        </label>

        {/* Checkbox 3: Single Patient */}
        <div
          className="glass-panel"
          style={{
            padding: '16px',
            border: includeSinglePatient ? '1px solid rgba(59,130,246,0.6)' : '1px solid var(--border-color)',
            background: includeSinglePatient ? 'rgba(59,130,246,0.08)' : undefined
          }}
        >
          <label style={{ cursor: 'pointer', display: 'flex', gap: '12px', alignItems: 'flex-start' }}>
            <input
              type="checkbox"
              checked={includeSinglePatient}
              onChange={e => setIncludeSinglePatient(e.target.checked)}
              style={{ width: '18px', height: '18px', marginTop: '2px', accentColor: '#3b82f6' }}
            />
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 700, fontSize: '0.92rem', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <User size={15} color="#3b82f6" /> Single Patient
              </div>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '3px' }}>
                Search and target one specific patient.
              </div>
            </div>
          </label>

          {includeSinglePatient && (
            <div style={{ marginTop: '10px' }}>
              {selectedSinglePatient ? (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 10px', borderRadius: '8px', background: 'rgba(59,130,246,0.12)', fontSize: '0.82rem' }}>
                  <div>
                    <div style={{ fontWeight: 600 }}>{selectedSinglePatient.firstName} {selectedSinglePatient.lastName}</div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                      {selectedSinglePatient.mrn} • {selectedSinglePatient.primaryPhone || 'No phone'}
                    </div>
                  </div>
                  <button type="button" onClick={() => setSelectedSinglePatient(null)} className="btn-secondary" style={{ padding: '3px 8px', fontSize: '0.75rem' }}>
                    Change
                  </button>
                </div>
              ) : (
                <div>
                  <div style={{ position: 'relative' }}>
                    <Search size={13} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                    <input
                      type="text"
                      value={patientQuery}
                      onChange={e => setPatientQuery(e.target.value)}
                      placeholder="Search patient name, MRN, phone..."
                      style={{ width: '100%', paddingLeft: '30px', fontSize: '0.82rem' }}
                    />
                  </div>
                  <div style={{ maxHeight: '120px', overflowY: 'auto', marginTop: '6px', border: '1px solid var(--border-color)', borderRadius: '8px' }}>
                    {searchingPatients ? (
                      <div style={{ padding: '8px', fontSize: '0.78rem', color: 'var(--text-muted)', textAlign: 'center' }}>Searching...</div>
                    ) : patientResults.length === 0 ? (
                      <div style={{ padding: '8px', fontSize: '0.78rem', color: 'var(--text-muted)', textAlign: 'center' }}>No patients found</div>
                    ) : (
                      patientResults.map(p => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => setSelectedSinglePatient(p)}
                          style={{
                            width: '100%',
                            textAlign: 'left',
                            padding: '6px 10px',
                            background: 'transparent',
                            border: 'none',
                            borderBottom: '1px solid var(--border-color)',
                            color: 'inherit',
                            cursor: 'pointer',
                            fontSize: '0.8rem',
                            display: 'flex',
                            justifyContent: 'space-between'
                          }}
                        >
                          <span style={{ fontWeight: 600 }}>{p.firstName} {p.lastName}</span>
                          <span style={{ color: 'var(--text-muted)' }}>{p.primaryPhone || 'No phone'}</span>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Add Multiple Numbers & Excel Import */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '16px' }}>
        <div className="glass-panel" style={{ padding: '18px' }}>
          <h3 style={{ fontSize: '0.98rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px' }}>
            <Phone size={16} color="#06b6d4" /> Add Multiple Phone Numbers
          </h3>
          <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginBottom: '10px' }}>
            Enter one or multiple phone numbers separated by commas or new lines.
          </p>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'flex-start' }}>
            <textarea
              rows={2}
              value={manualPhoneInput}
              onChange={e => setManualPhoneInput(e.target.value)}
              placeholder="e.g. +251911223344, 0912345678"
              style={{ flex: 1, resize: 'vertical' }}
            />
            <button type="button" onClick={handleAddManualNumbers} className="btn-primary" style={{ whiteSpace: 'nowrap' }}>
              <Plus size={15} /> Add to Table
            </button>
          </div>
        </div>

        <div className="glass-panel" style={{ padding: '18px' }}>
          <h3 style={{ fontSize: '0.98rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px' }}>
            <FileSpreadsheet size={16} color="#10b981" /> Import Phone Numbers from Excel
          </h3>
          <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginBottom: '10px' }}>
            Upload an `.xlsx`, `.xls`, or `.csv` file. Only valid phone numbers are extracted and added to the table below.
          </p>
          <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={handleExcelUpload}
              style={{ display: 'none' }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="btn-secondary"
              style={{ borderColor: 'rgba(16,185,129,0.5)', color: '#34d399' }}
            >
              <FileSpreadsheet size={15} /> Choose Excel File
            </button>
            {excelFileName && <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{excelFileName}</span>}
          </div>
          {excelImportMsg && (
            <div style={{ marginTop: '8px', fontSize: '0.8rem', color: '#34d399', fontWeight: 600 }}>
              {excelImportMsg}
            </div>
          )}
        </div>
      </div>

      {/* Recipients Table + Compose Box */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '16px', alignItems: 'start' }}>
        {/* Recipients Table */}
        <div className="glass-panel" style={{ padding: '18px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
            <h3 style={{ fontSize: '1rem', fontWeight: 700 }}>
              Recipients Table ({selectedRecipients.length} / {mergedRecipients.length})
            </h3>
            <div style={{ display: 'flex', gap: '8px' }}>
              {uncheckedKeys.size > 0 && (
                <button type="button" onClick={() => setUncheckedKeys(new Set())} className="btn-secondary" style={{ padding: '4px 10px', fontSize: '0.75rem' }}>
                  Select All
                </button>
              )}
              {customRows.length > 0 && (
                <button type="button" onClick={() => setCustomRows([])} className="btn-secondary" style={{ padding: '4px 10px', fontSize: '0.75rem', color: '#f87171' }}>
                  Clear Manual/Excel
                </button>
              )}
            </div>
          </div>

          {mergedRecipients.length === 0 ? (
            <div style={{ padding: '32px 12px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
              Check an audience box above, add numbers manually, or import from Excel to populate recipients.
            </div>
          ) : (
            <>
              <div style={{ maxHeight: '340px', overflowY: 'auto', border: '1px solid var(--border-color)', borderRadius: '8px' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid var(--border-color)', textAlign: 'left', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                      <th style={{ padding: '8px 10px', width: '32px' }}>Use</th>
                      <th style={{ padding: '8px 10px', width: '50px' }}>#</th>
                      <th style={{ padding: '8px 10px' }}>Phone Number</th>
                      <th style={{ padding: '8px 10px' }}>Recipient</th>
                      <th style={{ padding: '8px 10px', textAlign: 'right' }}></th>
                    </tr>
                  </thead>
                  <tbody>
                    {pagedRecipients.map((row, idx) => (
                      <tr key={row.key} style={{ borderBottom: '1px solid var(--border-color)', fontSize: '0.82rem' }}>
                        <td style={{ padding: '8px 10px' }}>
                          <input
                            type="checkbox"
                            checked={row.selected}
                            onChange={() => toggleRowSelection(row.key)}
                            style={{ accentColor: '#06b6d4' }}
                          />
                        </td>
                        <td style={{ padding: '8px 10px', color: 'var(--text-muted)', fontWeight: 600 }}>
                          {(safeRecipientPage - 1) * recipientPageSize + idx + 1}
                        </td>
                        <td style={{ padding: '8px 10px', fontFamily: 'monospace', fontWeight: 600 }}>{row.phone}</td>
                        <td style={{ padding: '8px 10px' }}>
                          <div style={{ fontWeight: 600 }}>{row.name}</div>
                          {row.detail && <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{row.detail}</div>}
                        </td>
                        <td style={{ padding: '8px 10px', textAlign: 'right' }}>
                          {(row.source === 'Manual' || row.source === 'Excel Import') && (
                            <button
                              type="button"
                              onClick={() => removeCustomRow(row.key)}
                              style={{ background: 'none', border: 'none', color: '#f87171', cursor: 'pointer' }}
                              title="Remove"
                            >
                              <Trash2 size={14} />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {totalRecipientPages > 1 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '10px', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                  <span>
                    Showing {(safeRecipientPage - 1) * recipientPageSize + 1}–{Math.min(safeRecipientPage * recipientPageSize, mergedRecipients.length)} of {mergedRecipients.length}
                  </span>
                  <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                    <button
                      type="button"
                      className="btn-secondary"
                      disabled={safeRecipientPage <= 1}
                      onClick={() => setRecipientPage(p => Math.max(1, p - 1))}
                      style={{ padding: '4px 10px', fontSize: '0.75rem' }}
                    >
                      Prev
                    </button>
                    <span style={{ fontWeight: 600 }}>Page {safeRecipientPage} / {totalRecipientPages}</span>
                    <button
                      type="button"
                      className="btn-secondary"
                      disabled={safeRecipientPage >= totalRecipientPages}
                      onClick={() => setRecipientPage(p => Math.min(totalRecipientPages, p + 1))}
                      style={{ padding: '4px 10px', fontSize: '0.75rem' }}
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Compose & Send Form */}
        <form onSubmit={handleSendSms} className="glass-panel" style={{ padding: '18px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <h3 style={{ fontSize: '1rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Send size={16} color="#06b6d4" /> Compose SMS Message
          </h3>

          <textarea
            rows={7}
            value={messageText}
            onChange={e => setMessageText(e.target.value)}
            placeholder="Write your message here (non-automated announcement, promotion, follow-up, etc.)..."
            required
            style={{ width: '100%', resize: 'vertical' }}
          />

          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.76rem', color: 'var(--text-muted)' }}>
            <span>{messageText.length} characters • ~{smsSegments} SMS segment(s)</span>
            <span>Sender: HUDERMA PLC</span>
          </div>

          {sendResult && (
            <div
              style={{
                padding: '10px 12px',
                borderRadius: '8px',
                background: sendResult.type === 'success' ? 'rgba(16,185,129,0.12)' : 'rgba(239,68,68,0.12)',
                color: sendResult.type === 'success' ? '#34d399' : '#f87171',
                fontSize: '0.83rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '4px'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 600 }}>
                {sendResult.type === 'success' ? <CheckCircle size={15} /> : <AlertCircle size={15} />}
                {sendResult.text}
              </div>
              {sendResult.failures && sendResult.failures.length > 0 && (
                <div style={{ fontSize: '0.75rem', marginTop: '4px' }}>
                  {sendResult.failures.slice(0, 5).map((f, idx) => (
                    <div key={idx}>{f.phone}: {f.error}</div>
                  ))}
                </div>
              )}
            </div>
          )}

          <button type="submit" className="btn-primary" disabled={sending || selectedRecipients.length === 0} style={{ justifyContent: 'center' }}>
            {sending ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
            {sending
              ? `Sending to ${selectedRecipients.length} recipient(s)...`
              : `Send SMS to ${selectedRecipients.length} Recipient(s)`}
          </button>
        </form>
      </div>

      {/* Recent SMS Outbox */}
      <div className="glass-panel" style={{ padding: '18px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '10px' }}>
          <div>
            <h3 style={{ fontSize: '1rem', fontWeight: 700 }}>Recent Dispatched SMS Logs</h3>
            <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
              {logTotal} total log(s){logDate ? ` on ${logDate}` : ''}
            </div>
          </div>

          <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
            <div style={{ position: 'relative' }}>
              <Search size={13} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
              <input
                type="text"
                value={logSearch}
                onChange={e => {
                  setLogSearch(e.target.value);
                  setLogPage(1);
                }}
                placeholder="Search phone, patient, message..."
                style={{ paddingLeft: '30px', fontSize: '0.82rem', minWidth: '210px' }}
              />
            </div>

            <input
              type="date"
              value={logDate}
              onChange={e => {
                setLogDate(e.target.value);
                setLogPage(1);
              }}
              style={{ fontSize: '0.82rem' }}
            />

            {logDate && (
              <button
                type="button"
                onClick={() => {
                  setLogDate('');
                  setLogPage(1);
                }}
                className="btn-secondary"
                style={{ padding: '5px 10px', fontSize: '0.78rem' }}
              >
                All Dates
              </button>
            )}

            <select
              value={logPageSize}
              onChange={e => {
                setLogPageSize(Number(e.target.value));
                setLogPage(1);
              }}
              style={{ fontSize: '0.8rem', padding: '5px 8px' }}
            >
              <option value={10}>10 / page</option>
              <option value={15}>15 / page</option>
              <option value={25}>25 / page</option>
              <option value={50}>50 / page</option>
            </select>

            <button
              type="button"
              onClick={() => loadLogs(logPage, logSearch, logDate, logPageSize)}
              className="btn-secondary"
              style={{ padding: '5px 10px', fontSize: '0.78rem' }}
            >
              <RefreshCw size={13} className={loadingLogs ? 'animate-spin' : ''} /> Refresh
            </button>
          </div>
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--border-color)', textAlign: 'left', fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                <th style={{ padding: '8px 10px' }}>Date</th>
                <th style={{ padding: '8px 10px' }}>Phone</th>
                <th style={{ padding: '8px 10px' }}>Patient</th>
                <th style={{ padding: '8px 10px' }}>Type</th>
                <th style={{ padding: '8px 10px' }}>Message</th>
                <th style={{ padding: '8px 10px' }}>Status</th>
              </tr>
            </thead>
            <tbody>
              {logs.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ padding: '18px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.84rem' }}>
                    {loadingLogs ? 'Loading SMS logs...' : 'No matching SMS logs found.'}
                  </td>
                </tr>
              ) : (
                logs.map(log => (
                  <tr key={log.id} style={{ borderBottom: '1px solid var(--border-color)', fontSize: '0.82rem' }}>
                    <td style={{ padding: '8px 10px', whiteSpace: 'nowrap', color: 'var(--text-muted)' }}>
                      {log.createdAt ? new Date(log.createdAt).toLocaleString() : '—'}
                    </td>
                    <td style={{ padding: '8px 10px', fontFamily: 'monospace' }}>{log.recipientPhone}</td>
                    <td style={{ padding: '8px 10px' }}>{log.patientName || '—'}</td>
                    <td style={{ padding: '8px 10px' }}>
                      <span className="badge badge-info">{log.triggerEvent}</span>
                    </td>
                    <td style={{ padding: '8px 10px', maxWidth: '340px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={log.message}>
                      {log.message}
                    </td>
                    <td style={{ padding: '8px 10px' }}>
                      <span className={log.status === 'Sent' ? 'badge badge-normal' : 'badge badge-danger'}>
                        {log.status}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '12px', flexWrap: 'wrap', gap: '8px', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
          <span>Page {logPage} of {logTotalPages}</span>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              type="button"
              disabled={logPage <= 1 || loadingLogs}
              onClick={() => setLogPage(p => Math.max(1, p - 1))}
              className="btn-secondary"
              style={{ padding: '4px 10px', fontSize: '0.78rem' }}
            >
              Previous
            </button>
            <button
              type="button"
              disabled={logPage >= logTotalPages || loadingLogs}
              onClick={() => setLogPage(p => Math.min(logTotalPages, p + 1))}
              className="btn-secondary"
              style={{ padding: '4px 10px', fontSize: '0.78rem' }}
            >
              Next
            </button>
          </div>
        </div>
      </div>
      </>
      )}
    </div>
  );
}
