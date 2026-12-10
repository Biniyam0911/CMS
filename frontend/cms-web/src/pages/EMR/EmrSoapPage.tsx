/**
 * =========================================================================================
 * HUDERMA CLINIC MANAGEMENT SYSTEM (CMS) - EMR & SOAP CLINICAL CONSULTATION PAGE
 * =========================================================================================
 * DEVELOPER GUIDE:
 * 1. Purpose:
 *    - The primary consultation workspace for Doctors and Dermatologists.
 *    - Records SOAP notes: Subjective (Symptoms), Objective (Exams/Vitals), Assessment (ICD-10),
 *      and Plan (Medications, Lab tests, Radiology, Procedures).
 * 2. Clinical Decision Support (CDS):
 *    - Evaluates vital signs in real-time using `evaluateCdsAlerts` (from `cdsRuleEngine.ts`).
 *    - Alerts doctors on critical thresholds (e.g. Stage 2 Hypertension, Fever, Tachycardia).
 * 3. Ordering Pipeline:
 *    - Lab tests ordered here link to `LabOrders` (viewed in `LaboratoryPage.tsx`).
 *    - Prescriptions ordered here link to `Prescriptions` (viewed in `PharmacyPage.tsx`).
 *    - Invoices are automatically generated or updated for Cashiers in `BillingPage.tsx`.
 * =========================================================================================
 */

import React, { useState, useEffect } from 'react';
import {
  Stethoscope, Award, Activity, Save, Plus, Search, User, FileText,
  CheckCircle, AlertCircle, Printer, X, Trash2, Heart, Thermometer, Gauge,
  FlaskConical, History, Calendar, Check, Send, AlertTriangle, ShieldAlert, Loader2,
  ChevronDown, ChevronRight, ShoppingCart, Pill, Scissors, Clock, ArrowRight,
  Sparkles, CheckSquare, Layers, FileCheck, ShieldCheck, CreditCard, Eye,
  ChevronLeft, Users, ChevronUp, DollarSign, RefreshCw, Lock, RotateCcw, Star
} from 'lucide-react';
import { api, logAudit } from '../../api/apiClient';
import { evaluateCdsAlerts, CdsAlert } from '../../utils/cdsRuleEngine';
import { searchIcd10, Icd10Item } from '../../utils/icd10Catalog';
import RadiologyViewerModal, { RadiologyStudy } from '../../components/RadiologyViewerModal';

interface EmrSoapPageProps {
  selectedPatientId?: number | null;
  currentUser?: any;
  headerContent?: React.ReactNode;
}

// Order Catalogue Types
export interface ServiceCatalogItem {
  id: number;
  code: string;
  name: string;
  category: string;
  department?: string;
  price: number;
  description?: string;
}

interface LabTestItem {
  id: string;
  code: string;
  name: string;
  category: string;
  specimen: string;
  fasting: boolean;
  tat: string;
  price: number;
  subParams: string[];
}

interface ProcedureItem {
  id: string;
  code: string;
  name: string;
  category: string;
  duration: string;
  anesthesia: string;
  defaultSite: string;
  price: number;
}

interface MedicationItem {
  id: string;
  name: string;
  class: string;
  defaultDosage: string;
  defaultRoute: string;
  defaultFreq: string;
  defaultDuration: string;
  defaultDurationDays: number;
  defaultQty: number;
  unitPrice: number;
  instructions: string;
  warnings?: string;
}

// Basket Order Item
interface BasketItem {
  id: string;
  type: 'LAB' | 'PROCEDURE' | 'RX' | 'CERT';
  title: string;
  code: string;
  price: number;
  paramsSummary: string;
  details: any;
}

export interface SubTestParameter {
  code: string;
  name: string;
  value: string | number;
  unit?: string;
  referenceRange?: string;
  flag?: string;
  isCritical?: boolean;
}

/**
 * Extracts subtests / parameters for a lab result from HL7 OBX segments, pipe-delimited text summaries, or DB catalog parameters.
 */
export const extractSubtests = (result: any): SubTestParameter[] => {
  const subtests: SubTestParameter[] = [];
  const seenCodes = new Set<string>();

  // 1. Parse HL7 OBX segments from rawMessage if available
  const raw = result?.rawMessage || result?.RawMessage;
  if (raw && typeof raw === 'string' && raw.includes('OBX|')) {
    const lines = raw.split(/[\r\n]+/);
    for (const line of lines) {
      if (line.startsWith('OBX|')) {
        const parts = line.split('|');
        if (parts.length > 5) {
          const ident = parts[3] || '';
          const identParts = ident.split('^');
          const pCode = identParts[0]?.trim() || '';
          const pName = identParts[1]?.trim() || pCode || 'Analyte';
          const pVal = parts[5]?.trim() || '';
          const pUnit = parts[6]?.trim() || '';
          const pRef = parts[7]?.trim() || '';
          const pFlag = parts[8]?.trim() || 'Normal';
          if (pCode && pVal && !seenCodes.has(pCode.toUpperCase())) {
            seenCodes.add(pCode.toUpperCase());
            const isCrit = pFlag.includes('HH') || pFlag.includes('LL') || pFlag.toLowerCase().includes('crit');
            subtests.push({
              code: pCode,
              name: pName,
              value: pVal,
              unit: pUnit,
              referenceRange: pRef,
              flag: pFlag === 'N' ? 'Normal' : pFlag,
              isCritical: isCrit
            });
          }
        }
      }
    }
  }

  // 2. Parse pipe-separated parameters from textValue (or numericValue if stored as pipe string)
  const textVal = result?.textValue || result?.TextValue || (typeof result?.numericValue === 'string' && result.numericValue.includes('|') ? result.numericValue : '');
  if (subtests.length === 0 && textVal && typeof textVal === 'string' && textVal.includes('|')) {
    const segments = textVal.split('|').map((s: string) => s.trim()).filter(Boolean);
    for (const seg of segments) {
      const colonIdx = seg.indexOf(':');
      if (colonIdx > 0) {
        const rawNameOrCode = seg.substring(0, colonIdx).trim();
        let rest = seg.substring(colonIdx + 1).trim();

        // Extract flag if inside [brackets] or (parentheses)
        let flag = 'Normal';
        const bracketMatch = rest.match(/\[([^\]]+)\]$/);
        if (bracketMatch) {
          flag = bracketMatch[1].trim();
          rest = rest.substring(0, bracketMatch.index).trim();
        } else {
          const parenMatch = rest.match(/\(([^\)]+)\)$/);
          if (parenMatch) {
            flag = parenMatch[1].trim();
            rest = rest.substring(0, parenMatch.index).trim();
          }
        }

        // Extract ref range if present e.g. "Ref: 4.5-11.0"
        let refRange = '';
        const refMatch = rest.match(/Ref:\s*([0-9\.\-\s]+(?:\w+)?)/i);
        if (refMatch) {
          refRange = refMatch[1].trim();
          rest = rest.replace(refMatch[0], '').trim();
        }

        // Separate value from unit: e.g. "7.2 10^3/uL" -> "7.2", "10^3/uL"
        const vm = rest.match(/^([0-9\.]+|Positive|Negative|Reactive|Non-Reactive|Trace|\+|\+\+|\+\+\+)\s*(.*)$/i);
        const val = vm ? vm[1].trim() : rest;
        const unit = vm && vm[2] ? vm[2].trim() : '';

        const codeKey = rawNameOrCode.toUpperCase();
        if (rawNameOrCode && val && !seenCodes.has(codeKey)) {
          seenCodes.add(codeKey);
          const isCrit = flag === 'HH' || flag === 'LL' || flag.toLowerCase().includes('crit');
          subtests.push({
            code: rawNameOrCode,
            name: rawNameOrCode,
            value: val,
            unit: unit,
            referenceRange: refRange,
            flag: flag || 'Normal',
            isCritical: isCrit
          });
        }
      }
    }
  }

  // 3. Parse JSON formatted parameter results if present
  if (subtests.length === 0 && textVal && typeof textVal === 'string' && textVal.startsWith('{') && textVal.endsWith('}')) {
    try {
      const obj = JSON.parse(textVal);
      for (const [k, v] of Object.entries(obj)) {
        if (v !== null && v !== undefined && v !== '') {
          subtests.push({
            code: k,
            name: k,
            value: String(v),
            flag: 'Normal'
          });
        }
      }
    } catch {}
  }

  // 4. Enrich subtests with database catalog parameters if available
  const catalogParams = result?.parameters || result?.Parameters;
  if (Array.isArray(catalogParams) && catalogParams.length > 0) {
    if (subtests.length > 0) {
      subtests.forEach(st => {
        const match = catalogParams.find((cp: any) => {
          const cpCode = (cp.parameterCode || cp.ParameterCode || '').toUpperCase();
          const cpName = (cp.parameterName || cp.ParameterName || '').toUpperCase();
          const stUpper = st.code.toUpperCase();
          const stNameUpper = st.name.toUpperCase();
          return (cpCode && (cpCode === stUpper || cpCode === stNameUpper)) ||
                 (cpName && (cpName === stNameUpper || cpName.includes(stUpper)));
        });
        if (match) {
          if (match.parameterName || match.ParameterName) {
            st.name = match.parameterName || match.ParameterName;
          }
          if (!st.unit && (match.unit || match.Unit)) {
            st.unit = match.unit || match.Unit;
          }
          if (!st.referenceRange) {
            const hasG = Boolean(match.hasGenderRanges ?? match.HasGenderRanges);
            const patG = String(result?.patientGender || result?.PatientGender || result?.gender || result?.Gender || '').trim().toLowerCase();
            const isF = patG === '2' || patG.startsWith('f') || patG === 'female';
            const isM = patG === '1' || patG.startsWith('m') || patG === 'male';
            if (hasG && isF && (match.femaleReferenceLow != null || match.femaleReferenceHigh != null)) {
              st.referenceRange = `${match.femaleReferenceLow ?? '?'} - ${match.femaleReferenceHigh ?? '?'} ${st.unit || ''}`.trim() + ' (Female)';
            } else if (hasG && isM && (match.maleReferenceLow != null || match.maleReferenceHigh != null)) {
              st.referenceRange = `${match.maleReferenceLow ?? '?'} - ${match.maleReferenceHigh ?? '?'} ${st.unit || ''}`.trim() + ' (Male)';
            } else if (match.textReferenceRange || match.TextReferenceRange) {
              st.referenceRange = match.textReferenceRange || match.TextReferenceRange;
            } else if ((match.referenceLow !== null && match.referenceLow !== undefined) &&
                       (match.referenceHigh !== null && match.referenceHigh !== undefined)) {
              st.referenceRange = `${match.referenceLow} - ${match.referenceHigh} ${st.unit || ''}`.trim();
            }
          }
        }
      });
    }
  }

  return subtests;
};

export default function EmrSoapPage({ selectedPatientId, currentUser, headerContent }: EmrSoapPageProps) {
  // Only 4 subtabs: consultation, cert, history, results
  const [activeSubTab, setActiveSubTab] = useState<'consultation' | 'cert' | 'history' | 'results'>('consultation');
  const [loading, setLoading] = useState(true);

  const [isMobile, setIsMobile] = useState(() => typeof window !== 'undefined' && window.innerWidth <= 768);
  const [showMobileQueue, setShowMobileQueue] = useState(false);

  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth <= 768);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Admin check: only users with Admin/SuperAdmin role can change the attending doctor
  const isAdmin = (() => {
    const roles: string[] = Array.isArray(currentUser?.roles)
      ? currentUser.roles
      : (currentUser?.role ? [currentUser.role] : []);
    if (roles.some((r: string) => /admin/i.test(r))) return true;
    const uname = (currentUser?.username || '').toLowerCase();
    if (uname === 'admin' || uname === 'superadmin') return true;
    try {
      const raw = localStorage.getItem('auth_user') || localStorage.getItem('user');
      if (raw) {
        const parsed = JSON.parse(raw);
        const localRoles: string[] = Array.isArray(parsed?.roles)
          ? parsed.roles
          : (parsed?.role ? [parsed.role] : []);
        if (localRoles.some((r: string) => /admin/i.test(r))) return true;
        const localUname = (parsed?.username || '').toLowerCase();
        if (localUname === 'admin' || localUname === 'superadmin') return true;
      }
    } catch {}
    return false;
  })();

  // Doctor Selector State for Multi-Doctor EMR
  // If not admin, always lock to the logged-in doctorId
  const initialDoctorId = (() => {
    if (currentUser?.doctorId) return Number(currentUser.doctorId);
    try {
      const saved = localStorage.getItem('emr_selected_doctor_id');
      if (saved && isAdmin) return Number(saved);
    } catch {}
    return 0;
  })();

  const [selectedDoctorId, setSelectedDoctorId] = useState<number>(initialDoctorId);
  const [availableDoctors, setAvailableDoctors] = useState<{ id: number; name: string; specialization?: string }[]>([]);

  const getLocalDateStr = (d = new Date()) => {
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  // Date Selector State for Logged-In Doctor Queue
  const [consultDate, setConsultDate] = useState<string>(getLocalDateStr());

  // Patients Assigned to Doctor Queue
  const [patients, setPatients] = useState<any[]>([]);
  const [activePatient, setActivePatient] = useState<any>(null);
  // Maps patientId -> true if they have a paid invoice today
  const [patientPaymentMap, setPatientPaymentMap] = useState<Record<number, boolean>>({});

  // ==========================================
  // BLANK CONSULTATION FIELDS IN EXACT ORDER
  // ==========================================
  const [chiefComplaint, setChiefComplaint] = useState('');
  const [history, setHistory] = useState('');
  const [physicalExam, setPhysicalExam] = useState('');
  const [diagnosis, setDiagnosis] = useState('');
  const [icdCode, setIcdCode] = useState('');
  const [plan, setPlan] = useState('');
  const [medications, setMedications] = useState<any[]>([]);

  // CDS Alert Modal State
  const [cdsAlerts, setCdsAlerts] = useState<CdsAlert[]>([]);
  const [pendingCandidateItem, setPendingCandidateItem] = useState<{ source: 'quick' | 'basket' | 'batch'; data: any } | null>(null);
  const [overrideReason, setOverrideReason] = useState('');

  // ICD-10 Autocomplete State
  const [icdSearchQuery, setIcdSearchQuery] = useState('');
  const [icdSearchResults, setIcdSearchResults] = useState<Icd10Item[]>([]);
  const [showIcdDropdown, setShowIcdDropdown] = useState(false);

  // Vitals Longitudinal History State
  const [vitalsHistory, setVitalsHistory] = useState<any[]>([]);
  const [loadingVitalsHistory, setLoadingVitalsHistory] = useState(false);

  // Appointment Follow-up Modal State
  const [showFollowUpModal, setShowFollowUpModal] = useState(false);
  const [followUpDate, setFollowUpDate] = useState(new Date(Date.now() + 7 * 86400000).toISOString().split('T')[0]);
  const [followUpTime, setFollowUpTime] = useState('09:30');
  const [followUpReason, setFollowUpReason] = useState('Follow-up evaluation & treatment review');

  // Quick Medication Input State
  const [newDrugName, setNewDrugName] = useState('');
  const [newDosage, setNewDosage] = useState('');
  const [newQty, setNewQty] = useState<number | ''>('' as any);
  const [newFreq, setNewFreq] = useState('');
  const [newDuration, setNewDuration] = useState('');

  // Vitals State
  const [bpSys, setBpSys] = useState('120');
  const [bpDia, setBpDia] = useState('80');
  const [temp, setTemp] = useState('36.8');
  const [hr, setHr] = useState('74');
  const [spo2, setSpo2] = useState('99');
  const [weight, setWeight] = useState('70');
  const [height, setHeight] = useState('170');
  const [isSaved, setIsSaved] = useState(false);

  // HUDERMA Medical Certificate State
  const [currentEncounterId, setCurrentEncounterId] = useState<number | null>(null);
  const [isReversing, setIsReversing] = useState(false);

  // HUDERMA Medical Certificate State
  const [certDiagnosis, setCertDiagnosis] = useState('');
  const [daysExcused, setDaysExcused] = useState<number | ''>('');
  const [recommendation, setRecommendation] = useState('');
  const [certExamDate, setCertExamDate] = useState(new Date().toISOString().split('T')[0]);
  const getInitialDoctorName = () => {
    if (currentUser?.firstName) {
      return `Dr. ${currentUser.firstName} ${currentUser.lastName || ''}`.trim();
    }
    if (currentUser?.name) {
      return currentUser.name.startsWith('Dr.') ? currentUser.name : `Dr. ${currentUser.name}`;
    }
    if (currentUser?.username && currentUser.username.toLowerCase() !== 'admin') {
      return `Dr. ${currentUser.username}`;
    }
    return 'Attending Physician';
  };

  const [certDoctorName, setCertDoctorName] = useState<string>(getInitialDoctorName);
  const [certDoctorTitle, setCertDoctorTitle] = useState<string>('General Practitioner');

  const getDoctorInitials = (name: string) => {
    if (!name) return 'DR';
    const clean = name.replace(/^Dr\.?\s+/i, '').trim();
    const parts = clean.split(' ');
    if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    return clean.slice(0, 2).toUpperCase();
  };

  // ==========================================
  // SOAP NOTE DRAFT AUTOSAVE (IndexedDB)
  // Protects against browser crashes, network drops, and accidental tab close.
  // Draft is keyed by patientId + date so each patient-visit combo has its own slot.
  // ==========================================

  const getSoapDraftKey = (patientId: number) => {
    const today = new Date().toISOString().split('T')[0];
    return `soap_draft_${patientId}_${today}`;
  };

  const saveSoapDraft = (patientId: number) => {
    try {
      const key = getSoapDraftKey(patientId);
      const draft = { chiefComplaint, history, physicalExam, diagnosis, icdCode, plan, savedAt: new Date().toISOString() };
      localStorage.setItem(key, JSON.stringify(draft));
    } catch {}
  };

  const restoreSoapDraft = (patientId: number): boolean => {
    try {
      const key = getSoapDraftKey(patientId);
      const raw = localStorage.getItem(key);
      if (!raw) return false;
      const draft = JSON.parse(raw);
      // Only restore if draft is from today and has meaningful content
      const hasContent = draft.chiefComplaint || draft.history || draft.physicalExam || draft.diagnosis || draft.plan;
      if (!hasContent) return false;
      if (draft.chiefComplaint) setChiefComplaint(draft.chiefComplaint);
      if (draft.history) setHistory(draft.history);
      if (draft.physicalExam) setPhysicalExam(draft.physicalExam);
      if (draft.diagnosis) setDiagnosis(draft.diagnosis);
      if (draft.icdCode) setIcdCode(draft.icdCode);
      if (draft.plan) setPlan(draft.plan);
      return true;
    } catch {}
    return false;
  };

  const clearSoapDraft = (patientId: number) => {
    try { localStorage.removeItem(getSoapDraftKey(patientId)); } catch {}
  };

  const [hasDraftRestored, setHasDraftRestored] = useState(false);
  const [showDraftBanner, setShowDraftBanner] = useState(false);

  // Autosave every 15 seconds when a patient is active and fields have content
  useEffect(() => {
    if (!activePatient?.id) return;
    const interval = setInterval(() => {
      const hasContent = chiefComplaint || history || physicalExam || diagnosis || plan;
      if (hasContent) saveSoapDraft(activePatient.id);
    }, 15000);
    return () => clearInterval(interval);
  }, [activePatient?.id, chiefComplaint, history, physicalExam, diagnosis, icdCode, plan]);

  // Synchronize available doctors from backend API
  useEffect(() => {
    const fetchDoctors = async () => {
      try {
        const res = await api.get<any[]>('/staff/doctors');
        if (res && Array.isArray(res) && res.length > 0) {
          const docs = res.map((d: any) => ({
            id: Number(d.id || d.Id),
            name: d.doctorName || d.DoctorName || `Doctor ${d.id}`,
            specialization: d.specializationName || d.SpecializationName || 'General Practice'
          }));
          setAvailableDoctors(docs);

          // 1. If currentUser has doctorId, match it (with type coercion)
          const loggedDocId = Number(currentUser?.doctorId);
          if (loggedDocId > 0) {
            const match = docs.find((d: any) => d.id === loggedDocId);
            if (match) {
              setSelectedDoctorId(match.id);
              try { localStorage.setItem('emr_selected_doctor_id', String(match.id)); } catch {}
              setCertDoctorName(match.name);
              setCertDoctorTitle(match.specialization ? `${match.specialization} Specialist` : 'Physician');
              return;
            }
          }

          // 2. Match by username / first name / last name
          const uname = (currentUser?.username || '').toLowerCase();
          const fname = (currentUser?.firstName || '').toLowerCase();
          const lname = (currentUser?.lastName || '').toLowerCase();
          const nameMatch = docs.find((d: any) => {
            const dName = (d.name || '').toLowerCase();
            const cleanDName = dName.replace(/^dr\.?\s+/i, '');
            return (uname && uname !== 'admin' && (dName.includes(uname) || uname.includes(cleanDName))) ||
                   (fname && fname !== 'admin' && dName.includes(fname)) ||
                   (lname && lname !== 'admin' && dName.includes(lname));
          });
          if (nameMatch) {
            setSelectedDoctorId(nameMatch.id);
            try { localStorage.setItem('emr_selected_doctor_id', String(nameMatch.id)); } catch {}
            setCertDoctorName(nameMatch.name);
            setCertDoctorTitle(nameMatch.specialization ? `${nameMatch.specialization} Specialist` : 'Physician');
            return;
          }

          // 3. Fallback for Admin / Staff: keep saved selection or choose first doctor
          let savedDocId = 0;
          try { savedDocId = Number(localStorage.getItem('emr_selected_doctor_id')); } catch {}
          const savedMatch = docs.find(d => d.id === savedDocId);
          const chosen = (isAdmin && savedMatch) ? savedMatch : docs[0];
          if (chosen) {
            setSelectedDoctorId(chosen.id);
            if (isAdmin) {
              try { localStorage.setItem('emr_selected_doctor_id', String(chosen.id)); } catch {}
            }
            setCertDoctorName(chosen.name);
            setCertDoctorTitle(chosen.specialization ? `${chosen.specialization} Specialist` : 'Physician');
          }
        }
      } catch (e) {
        console.warn('Could not load doctor list:', e);
      }
    };
    fetchDoctors();
  }, [currentUser, isAdmin]);

  // Update selectedDoctorId when currentUser changes and enforce non-admin lock
  useEffect(() => {
    const loggedDocId = Number(currentUser?.doctorId);
    if (!isAdmin && loggedDocId > 0) {
      if (selectedDoctorId !== loggedDocId) {
        setSelectedDoctorId(loggedDocId);
      }
      try { localStorage.setItem('emr_selected_doctor_id', String(loggedDocId)); } catch {}
    } else if (loggedDocId > 0 && selectedDoctorId === 0) {
      setSelectedDoctorId(loggedDocId);
      try { localStorage.setItem('emr_selected_doctor_id', String(loggedDocId)); } catch {}
    }
  }, [currentUser, isAdmin, selectedDoctorId]);

  // Update certDoctorName and certDoctorTitle when selectedDoctorId changes
  useEffect(() => {
    const doc = availableDoctors.find(d => d.id === selectedDoctorId);
    if (doc) {
      setCertDoctorName(doc.name);
      setCertDoctorTitle(doc.specialization ? `${doc.specialization} Specialist` : 'Physician');
    } else if (currentUser?.firstName) {
      setCertDoctorName(`Dr. ${currentUser.firstName} ${currentUser.lastName || ''}`.trim());
      setCertDoctorTitle('Physician');
    } else if (currentUser?.name) {
      const name = currentUser.name.startsWith('Dr.') ? currentUser.name : `Dr. ${currentUser.name}`;
      setCertDoctorName(name);
      setCertDoctorTitle('Physician');
    } else if (currentUser?.username && currentUser.username.toLowerCase() !== 'admin') {
      setCertDoctorName(`Dr. ${currentUser.username}`);
      setCertDoctorTitle('Physician');
    } else if (availableDoctors.length > 0) {
      setCertDoctorName(availableDoctors[0].name);
      setCertDoctorTitle(availableDoctors[0].specialization ? `${availableDoctors[0].specialization} Specialist` : 'Physician');
    } else {
      setCertDoctorName('Attending Physician');
      setCertDoctorTitle('General Practice');
    }
  }, [selectedDoctorId, availableDoctors, currentUser]);

  // Sync loaded patient demographics to top Header when in EMR module
  useEffect(() => {
    window.dispatchEvent(new CustomEvent('emr_patient_state', { detail: activePatient }));
  }, [activePatient]);

  useEffect(() => {
    return () => {
      window.dispatchEvent(new CustomEvent('emr_patient_state', { detail: null }));
    };
  }, []);

  const [issuedCerts, setIssuedCerts] = useState<any[]>([]);
  const [expandedCertId, setExpandedCertId] = useState<number | null>(null);
  const [showPrintModal, setShowPrintModal] = useState<any>(null);

  const printPrescriptionSlip = () => {
    const elem = document.getElementById('huderma-printable-prescription');
    if (!elem) {
      window.print();
      return;
    }
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow?.document;
    if (!doc) {
      window.print();
      return;
    }
    doc.open();
    doc.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>Prescription Slip - ${activePatient?.name || 'Patient'}</title>
          <style>
            * { box-sizing: border-box; margin: 0; padding: 0; }
            body { font-family: 'Urbanist', 'Plus Jakarta Sans', Arial, -apple-system, sans-serif; background: #ffffff; color: #1c1917; padding: 8px 12px; font-size: 10px; }
            table { width: 100%; border-collapse: collapse; }
            th, td { text-align: left; padding: 4px 6px; }
            @page { size: A5; margin: 8mm; }
          </style>
        </head>
        <body>
          ${elem.outerHTML}
        </body>
      </html>
    `);
    doc.close();
    setTimeout(() => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
      setTimeout(() => {
        try { document.body.removeChild(iframe); } catch {}
      }, 1500);
    }, 200);
  };

  const printCertificateDocument = () => {
    const elem = document.getElementById('huderma-printable-certificate');
    if (!elem) {
      window.print();
      return;
    }
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow?.document;
    if (!doc) {
      window.print();
      return;
    }
    doc.open();
    doc.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>Medical Certificate - ${activePatient?.name || 'Patient'}</title>
          <style>
            * { box-sizing: border-box; margin: 0; padding: 0; }
            body { font-family: 'Urbanist', 'Plus Jakarta Sans', Arial, -apple-system, sans-serif; background: #ffffff; color: #1c1917; padding: 24px; }
            table { width: 100%; border-collapse: collapse; }
            @page { size: A5 landscape; margin: 8mm; }
          </style>
        </head>
        <body>
          ${elem.outerHTML}
        </body>
      </html>
    `);
    doc.close();
    setTimeout(() => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
      setTimeout(() => {
        try { document.body.removeChild(iframe); } catch {}
      }, 1500);
    }, 200);
  };

  // ==========================================
  // REAL PATIENT HISTORY BROWSER STATE
  // ==========================================
  const [historyEncounters, setHistoryEncounters] = useState<any[]>([]);
  const [historyLabOrders, setHistoryLabOrders] = useState<any[]>([]);
  const [historyPrescriptions, setHistoryPrescriptions] = useState<any[]>([]);
  const [historyProcedures, setHistoryProcedures] = useState<any[]>([]);
  const [historyInvoices, setHistoryInvoices] = useState<any[]>([]);
  const [radiologyStudies, setRadiologyStudies] = useState<RadiologyStudy[]>([]);
  const [selectedDicomStudy, setSelectedDicomStudy] = useState<RadiologyStudy | null>(null);
  const [historyFilter, setHistoryFilter] = useState<'ALL' | 'NOTES' | 'LABS' | 'RX' | 'PROCEDURES' | 'CERTS' | 'BILLING' | 'RADIOLOGY'>('ALL');
  const [loadingHistory, setLoadingHistory] = useState(false);

  // ==========================================
  // RESULTS TAB STATE
  // ==========================================
  const [patientLabResults, setPatientLabResults] = useState<any[]>([]);
  const [loadingResults, setLoadingResults] = useState(false);

  // ==========================================
  // ORDER MODAL STATE
  // ==========================================
  const [showOrderModal, setShowOrderModal] = useState(false);
  const [activeOrderCategory, setActiveOrderCategory] = useState<string>('LAB'); // 'LAB', 'RX', or Service Category (e.g. 'Consultation', 'Procedures')
  const [orderModalCategorySearch, setOrderModalCategorySearch] = useState<string>('');
  const [expandedNodes, setExpandedNodes] = useState<{ lab: boolean; proc: boolean; rx: boolean; cert: boolean }>({
    lab: true,
    proc: false,
    rx: false,
    cert: false
  });
  const [selectedOrderItem, setSelectedOrderItem] = useState<{ type: 'LAB' | 'PROCEDURE' | 'RX' | 'CERT'; item: any } | null>(null);
  const [checkedCatalogItems, setCheckedCatalogItems] = useState<{ [key: string]: { type: 'LAB' | 'PROCEDURE' | 'RX'; item: any } }>({});
  const [orderBasket, setOrderBasket] = useState<BasketItem[]>([]);
  const [orderDispatchedToast, setOrderDispatchedToast] = useState<string | null>(null);

  // Order Parameters
  const [orderLabPriority, setOrderLabPriority] = useState('Routine');
  const [orderLabIndication, setOrderLabIndication] = useState('');
  const [orderLabFasting, setOrderLabFasting] = useState(false);

  const [orderProcUrgency, setOrderProcUrgency] = useState('Routine');
  const [orderProcSite, setOrderProcSite] = useState('');
  const [orderProcAnesthesia, setOrderProcAnesthesia] = useState('');
  const [orderProcNotes, setOrderProcNotes] = useState('');

  const [orderRxDosage, setOrderRxDosage] = useState('');
  const [orderRxRoute, setOrderRxRoute] = useState('Oral');
  const [orderRxFreq, setOrderRxFreq] = useState('');
  const [orderRxDuration, setOrderRxDuration] = useState('');
  const [orderRxQty, setOrderRxQty] = useState<number | ''>('' as any);
  const [orderRxTiming, setOrderRxTiming] = useState('');

  // ==========================================
  // DEDICATED PRESCRIBE MODAL STATE
  // ==========================================
  const [showPrescribeModal, setShowPrescribeModal] = useState(false);
  const [editingPrescriptionId, setEditingPrescriptionId] = useState<number | null>(null);
  const [recent24hPrescriptions, setRecent24hPrescriptions] = useState<any[]>([]);
  const [showPrescriptionSlipModal, setShowPrescriptionSlipModal] = useState(false);
  const [activePrescriptionSlipItems, setActivePrescriptionSlipItems] = useState<any[]>([]);
  const [prescribeSearch, setPrescribeSearch] = useState('');
  const [prescribeCategoryFilter, setPrescribeCategoryFilter] = useState('ALL');
  const [prescribeActiveTab, setPrescribeActiveTab] = useState<'catalog' | 'custom'>('catalog');
  const [prescribeBasket, setPrescribeBasket] = useState<{
    id: string;
    drugId?: number;
    drugName: string;
    isCustom: boolean;
    dosage: string;
    route: string;
    frequency: string;
    duration: string;
    qty: number | '';
    unitPrice: number;
    instructions: string;
  }[]>([]);

  // Custom medication state
  const [customDrugName, setCustomDrugName] = useState('');
  const [customDosage, setCustomDosage] = useState('');
  const [customRoute, setCustomRoute] = useState('');
  const [customFreq, setCustomFreq] = useState('');
  const [customDuration, setCustomDuration] = useState('');
  const [customQty, setCustomQty] = useState<number | ''>('' as any);
  const [customInstructions, setCustomInstructions] = useState('');
  const [customPrice, setCustomPrice] = useState<number>(0);
  const [isSubmittingPrescription, setIsSubmittingPrescription] = useState(false);

  // DYNAMIC SERVICES CATALOG FROM DATABASE (Services Table — excludes Lab categories)
  const [servicesCatalog, setServicesCatalog] = useState<ServiceCatalogItem[]>([]);
  const [loadingServices, setLoadingServices] = useState(false);
  const [serviceSearchQuery, setServiceSearchQuery] = useState('');
  const [expandedCategories, setExpandedCategories] = useState<{ [cat: string]: boolean }>({});

  // LAB TEST CATALOG from LabTestCatalog table (separate from Services table)
  const [labCatalogItems, setLabCatalogItems] = useState<ServiceCatalogItem[]>([]);
  const [loadingLabCatalog, setLoadingLabCatalog] = useState(false);
  const [labCatalogExpanded, setLabCatalogExpanded] = useState(true);

  // Helper: is a category a "lab" category (these come from LabTestCatalog, not Services table)
  const isLabCategory = (cat: string) => {
    const c = (cat || '').toLowerCase();
    return c.includes('lab') || c === 'old lab category' || c.includes('old lab');
  };

  // Fetch lab tests from LabTestCatalog table via /lab/catalog
  useEffect(() => {
    const fetchLabCatalog = async () => {
      setLoadingLabCatalog(true);
      try {
        const raw = await api.get<any>('/lab/catalog');
        // Handle both wrapped { data: [...] } and plain array
        const data: any[] = Array.isArray(raw) ? raw : (raw?.data ?? raw?.Data ?? []);
        if (data.length > 0) {
          setLabCatalogItems(data.map((t: any) => ({
            id: t.id || t.Id,
            code: t.testCode || t.TestCode || t.code || t.Code || '',
            name: t.testName || t.TestName || t.name || t.Name || 'Lab Test',
            category: t.category || t.Category || 'Laboratory',
            department: t.sampleType || t.SampleType || 'Laboratory',
            price: parseFloat(t.price ?? t.Price ?? 0) || 0,
            displayOrder: t.displayOrder ?? t.DisplayOrder ?? 1,
            description: `Specimen: ${t.sampleType || t.SampleType || 'Blood'} · TAT: ${t.turnaroundMinutes ?? t.TurnaroundMinutes ?? 60} min`
          })).sort((a: any, b: any) => (a.displayOrder ?? 1) - (b.displayOrder ?? 1)));
        }
      } catch (err) {
        console.warn('Failed to load lab catalog:', err);
      } finally {
        setLoadingLabCatalog(false);
      }
    };
    fetchLabCatalog();
  }, []);

  // Fetch all active services from backend Services table (lab categories excluded — served by LabTestCatalog)
  useEffect(() => {
    const fetchServices = async () => {
      setLoadingServices(true);
      try {
        const data = await api.get<any[]>('/services?limit=1500');
        if (Array.isArray(data) && data.length > 0) {
          const mapped: ServiceCatalogItem[] = data
            .filter((s: any) => !isLabCategory(s.category || s.Category || ''))
            .map((s: any) => ({
              id: s.id || s.Id,
              code: s.code || s.Code || '',
              name: s.name || s.Name || 'Medical Service',
              category: s.category || s.Category || 'General',
              department: s.department || s.Department || '',
              price: parseFloat(s.price ?? s.Price ?? s.standardFee ?? s.StandardFee ?? 0) || 0,
              description: s.description || s.Description || ''
            }));
          setServicesCatalog(mapped);

          // By default expand common clinical procedure categories
          const initialExpanded: { [cat: string]: boolean } = {};
          const uniqueCats = Array.from(new Set(mapped.map(m => m.category)));
          uniqueCats.forEach((c, idx) => {
            const low = c.toLowerCase();
            initialExpanded[c] = idx === 0 || low.includes('proc') || low.includes('facial') || low.includes('consult');
          });
          setExpandedCategories(initialExpanded);
        }
      } catch (err) {
        console.warn('Failed to load services from Services table:', err);
      } finally {
        setLoadingServices(false);
      }
    };
    fetchServices();
  }, []);

  // Group services by category, filtered by search query
  const groupedServices = React.useMemo(() => {
    const query = serviceSearchQuery.trim().toLowerCase();
    const groups: { [cat: string]: ServiceCatalogItem[] } = {};

    for (const svc of servicesCatalog) {
      if (query) {
        const matchesName = (svc.name || '').toLowerCase().includes(query);
        const matchesCode = (svc.code || '').toLowerCase().includes(query);
        const matchesCat = (svc.category || '').toLowerCase().includes(query);
        if (!matchesName && !matchesCode && !matchesCat) continue;
      }
      const cat = svc.category || 'General';
      if (!groups[cat]) groups[cat] = [];
      groups[cat].push(svc);
    }

    return groups;
  }, [servicesCatalog, serviceSearchQuery]);

  // Filtered lab tests from LabTestCatalog by search query
  const filteredLabCatalogItems = React.useMemo(() => {
    const query = serviceSearchQuery.trim().toLowerCase();
    if (!query) return labCatalogItems;
    return labCatalogItems.filter(item =>
      (item.name || '').toLowerCase().includes(query) ||
      (item.code || '').toLowerCase().includes(query) ||
      (item.category || '').toLowerCase().includes(query) ||
      (item.department || '').toLowerCase().includes(query)
    );
  }, [labCatalogItems, serviceSearchQuery]);

  const getCategoryMeta = (cat: string) => {
    const c = (cat || '').toLowerCase();
    if (c.includes('lab')) {
      return { icon: FlaskConical, color: '#0284c7', bg: '#eff6ff', border: '#bae6fd', badge: '#0284c7', type: 'LAB' as const };
    }
    if (c.includes('proc') || c.includes('surg') || c.includes('minor')) {
      return { icon: Scissors, color: '#7c3aed', bg: '#faf5ff', border: '#e9d5ff', badge: '#7c3aed', type: 'PROCEDURE' as const };
    }
    if (c.includes('facial') || c.includes('aesthet') || c.includes('skin') || c.includes('laser')) {
      return { icon: Sparkles, color: '#d946ef', bg: '#fdf4ff', border: '#f5d0fe', badge: '#d946ef', type: 'PROCEDURE' as const };
    }
    if (c.includes('pharm') || c.includes('drug') || c.includes('med')) {
      return { icon: Pill, color: '#059669', bg: '#f0fdf4', border: '#bbf7d0', badge: '#059669', type: 'RX' as const };
    }
    if (c.includes('consult')) {
      return { icon: Stethoscope, color: '#2563eb', bg: '#eff6ff', border: '#bfdbfe', badge: '#2563eb', type: 'PROCEDURE' as const };
    }
    return { icon: Activity, color: '#475569', bg: '#f8fafc', border: '#e2e8f0', badge: '#475569', type: 'PROCEDURE' as const };
  };

  const [medicationCatalogue, setMedicationCatalogue] = useState<MedicationItem[]>([
    { id: 'HYDRO', name: 'Hydrocortisone 1% Cream (15g Tube)', class: 'Topical Corticosteroid', defaultDosage: 'Apply thin layer', defaultRoute: 'Topical', defaultFreq: 'Twice Daily (BID)', defaultDuration: '7 Days', defaultDurationDays: 7, defaultQty: 1, unitPrice: 85.0, instructions: 'Apply to affected skin. Avoid eye area.' },
    { id: 'CLOTR', name: 'Clotrimazole 1% Topical Cream (20g)', class: 'Antifungal', defaultDosage: 'Apply thin layer', defaultRoute: 'Topical', defaultFreq: 'Twice Daily (BID)', defaultDuration: '14 Days', defaultDurationDays: 14, defaultQty: 1, unitPrice: 95.0, instructions: 'Continue 1 week after resolution of rash' },
    { id: 'CETIR', name: 'Cetirizine 10mg Tablet', class: 'Antihistamine', defaultDosage: '1 Tablet (10mg)', defaultRoute: 'Oral', defaultFreq: 'Once Daily at Bedtime (OD)', defaultDuration: '10 Days', defaultDurationDays: 10, defaultQty: 10, unitPrice: 6.0, instructions: 'Take at night with water' },
    { id: 'DOXY', name: 'Doxycycline 100mg Capsule', class: 'Tetracycline Antibiotic', defaultDosage: '1 Capsule (100mg)', defaultRoute: 'Oral', defaultFreq: 'Twice Daily (BID)', defaultDuration: '14 Days', defaultDurationDays: 14, defaultQty: 28, unitPrice: 12.0, instructions: 'Take with full glass of water. Avoid sun.' },
    { id: 'AMOX', name: 'Amoxicillin 500mg Capsule', class: 'Penicillin Antibiotic', defaultDosage: '1 Capsule (500mg)', defaultRoute: 'Oral', defaultFreq: 'Three Times Daily (TID)', defaultDuration: '7 Days', defaultDurationDays: 7, defaultQty: 21, unitPrice: 12.0, instructions: 'Complete full 7-day course.' },
    { id: 'PARA', name: 'Paracetamol 500mg Tablet', class: 'Analgesic / Antipyretic', defaultDosage: '1-2 Tablets (500-1000mg)', defaultRoute: 'Oral', defaultFreq: 'Three Times Daily (TID) PRN', defaultDuration: '5 Days', defaultDurationDays: 5, defaultQty: 20, unitPrice: 4.0, instructions: 'Take as needed for pain or fever. Max 4g daily.' }
  ]);

  // Load Real Pharmacy Formulary Drugs from Database (sourced from dbo.Services / Pharmacy category)
  useEffect(() => {
    const fetchFormulary = async () => {
      try {
        const drugs = await api.get<any[]>('/pharmacy/formulary');
        if (drugs && Array.isArray(drugs) && drugs.length > 0) {
          const mapped: MedicationItem[] = drugs.map((d: any) => {
            const formName = d.form || d.dosageForm || d.Form || 'Tablet';
            const strengthVal = d.strength || d.Strength || '';
            const drugName = (d.genericName || d.brandName || d.name || d.GenericName || d.BrandName || 'Medication').trim();
            const lowerName = drugName.toLowerCase();
            const isTopical = lowerName.includes('cream') || lowerName.includes('ointment') || lowerName.includes('gel') || lowerName.includes('lotion') || lowerName.includes('soap') || lowerName.includes('paraffin') || lowerName.includes('vaseline') || formName.toLowerCase().includes('cream');
            const isInjectable = lowerName.includes('inj') || lowerName.includes('amp') || formName.toLowerCase().includes('inj');
            const isSuspension = lowerName.includes('susp') || lowerName.includes('syrup') || formName.toLowerCase().includes('syrup');
            const route = isTopical ? 'Topical' : isInjectable ? 'IV/IM' : 'Oral';
            const rawPrice = d.sellingPrice ?? d.SellingPrice ?? d.unitPrice ?? d.UnitPrice ?? d.price ?? d.Price;
            const price = rawPrice != null && !isNaN(parseFloat(rawPrice)) ? Math.max(0, parseFloat(rawPrice)) : 0;
            const stock = d.stockQuantity ?? d.currentStock ?? d.StockQuantity ?? 0;
            const codeVal = d.drugCode || d.DrugCode || d.code || d.Code || '';

            return {
              id: String(d.id || d.Id),
              serviceId: d.serviceId || d.ServiceId,
              code: codeVal,
              name: drugName,
              class: d.drugClass || d.DrugClass || (d.isControlled ? 'Controlled Drug' : 'Pharmacy Prescription'),
              defaultDosage: isTopical ? 'Apply thin layer' : isSuspension ? '5ml' : `1 ${formName}`.trim(),
              defaultRoute: route,
              defaultFreq: isTopical ? 'Twice Daily (BID)' : 'Three Times Daily (TID)',
              defaultDuration: '7 Days',
              defaultDurationDays: 7,
              defaultQty: isTopical ? 1 : 10,
              unitPrice: price,
              instructions: `In Stock: ${stock} units · Code: ${codeVal || 'Standard'}`
            };
          });
          setMedicationCatalogue(mapped);
        }
      } catch (err) {
        console.warn('Using default formulary catalog:', err);
      }
    };
    fetchFormulary();
    window.addEventListener('pharmacy_inventory_changed', fetchFormulary);
    return () => window.removeEventListener('pharmacy_inventory_changed', fetchFormulary);
  }, []);

  const changeDateByDays = (days: number) => {
    const current = new Date(consultDate);
    current.setDate(current.getDate() + days);
    setConsultDate(current.toISOString().split('T')[0]);
  };

  // Load patients assigned to the logged-in doctor on the selected date (defaults to today)
  const loadEmrPatients = async (doctorId?: number, date?: string) => {
    const targetDoctorId = doctorId ?? selectedDoctorId;
    const targetDate = date ?? consultDate;
    // Guard: do not query if selectedDoctorId is not yet resolved!
    if (!targetDoctorId || targetDoctorId <= 0) {
      setPatients([]);
      setActivePatient(null);
      setPatientPaymentMap({});
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      // Fetch assignments for this doctor on the selected date + date-scoped invoices for payment badge
      const [assigned, allInvoices] = await Promise.all([
        api.get<any[]>(`/triage/doctor/${targetDoctorId}`, { date: targetDate }).catch(() => []),
        api.get<any[]>('/billing/invoices', { date: targetDate, limit: 100 }).catch(() => [])
      ]);
      if (assigned && Array.isArray(assigned) && assigned.length > 0) {
        // Deduplicate by patient ID preserving order
        const seenPids = new Set<number>();
        const uniqueAssigned = assigned.filter((p: any) => {
          const pid = Number(p.patientId || p.PatientId || p.id || p.Id);
          if (!pid || seenPids.has(pid)) return false;
          seenPids.add(pid);
          return true;
        });

        const mapped = uniqueAssigned.map((p: any) => ({
          id: p.patientId || p.PatientId || p.id || p.Id,
          mrn: p.mrn || p.MRN || `HD-${p.patientId || p.id}`,
          name: p.patientName || p.PatientName || 'Assigned Patient',
          age: (() => {
            const rawDob = p.dateOfBirth || p.DateOfBirth || p.dob || p.DOB;
            if (p.age !== undefined && p.age !== null && p.age !== '' && !isNaN(Number(p.age))) return Number(p.age);
            if (p.Age !== undefined && p.Age !== null && p.Age !== '' && !isNaN(Number(p.Age))) return Number(p.Age);
            if (!rawDob) return null;
            const b = new Date(rawDob);
            if (isNaN(b.getTime())) return null;
            const now = new Date();
            let a = now.getFullYear() - b.getFullYear();
            const m = now.getMonth() - b.getMonth();
            if (m < 0 || (m === 0 && now.getDate() < b.getDate())) a--;
            return a >= 0 ? a : null;
          })(),
          gender: p.gender === 1 || p.Gender === 1 ? 'Male' : 'Female',
          blood: p.bloodGroup || p.BloodGroup || '',
          allergies: p.allergies || p.Allergies || 'None',
          insurance: p.insuranceProvider || p.InsuranceProvider || 'Cash',
          visitType: p.visitType || p.VisitType || '',
          isVip: Boolean(
            (p.consultationServiceName && p.consultationServiceName.toLowerCase().includes('vip')) ||
            (p.serviceName && p.serviceName.toLowerCase().includes('vip')) ||
            (p.serviceType && p.serviceType.toLowerCase().includes('vip')) ||
            ((p.isVip === true || p.isVip === 1 || p.IsVip === true || p.IsVip === 1) && (
              (p.consultationServiceName && p.consultationServiceName.toLowerCase().includes('vip')) ||
              (p.serviceName && p.serviceName.toLowerCase().includes('vip')) ||
              (p.serviceType && p.serviceType.toLowerCase().includes('vip')) ||
              (!p.consultationServiceName && !p.serviceName && !p.serviceType)
            ))
          ),
          serviceName: p.consultationServiceName || p.serviceName || p.serviceType || ''
        }));
        setPatients(mapped);
        const target = mapped.find((p: any) => p.id === selectedPatientId) || mapped[0];
        setActivePatient(target);

        // Build payment map: patientId -> true if the patient has a PAID invoice on consultDate
        // Color reflects the consultation payment for that specific date
        const payMap: Record<number, boolean> = {};
        if (allInvoices && Array.isArray(allInvoices)) {
          allInvoices.forEach((inv: any) => {
            const pid = Number(inv.patientId || inv.PatientId);
            const invDate = (inv.issueDate || inv.IssueDate || inv.createdAt || inv.CreatedAt || '').split('T')[0];
            const isPaid = (inv.statusId || inv.StatusId) === 4 || (inv.statusName || inv.StatusName) === 'Paid';
            if (isPaid && invDate === targetDate) {
              payMap[pid] = true;
            }
          });
        }
        setPatientPaymentMap(payMap);
      } else {
        setPatients([]);
        setActivePatient(null);
        setPatientPaymentMap({});
      }
    } catch (err) {
      console.error('Failed to load doctor assigned patients:', err);
      setPatients([]);
      setActivePatient(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadEmrPatients();
  }, [consultDate, selectedPatientId, selectedDoctorId]);


  // Load patient clinical data when activePatient changes (starts blank for clean new consult)
  useEffect(() => {
    if (!activePatient) return;

    // Try to restore draft from previous session first
    setCurrentEncounterId(null);
    setChiefComplaint('');
    setHistory('');
    setPhysicalExam('');
    setDiagnosis('');
    setIcdCode('');
    setPlan('');
    setMedications([]);
    setCertDiagnosis('');
    setRecommendation('');
    setDaysExcused('');

    // Restore today's draft if it exists
    const draftFound = restoreSoapDraft(activePatient.id);
    setHasDraftRestored(draftFound);
    setShowDraftBanner(draftFound);

    const loadPatientClinical = async () => {
      try {
        const [encounters, certs, triageVitals, patientRxs] = await Promise.all([
          api.get<any[]>(`/encounters/patient/${activePatient.id}`).catch(() => []),
          api.get<any[]>(`/medicalcertificates/patient/${activePatient.id}`).catch(() => []),
          api.get<any>(`/triage/patient/${activePatient.id}/latest`).catch(() => null),
          api.get<any[]>(`/pharmacy/prescriptions?patientId=${activePatient.id}&limit=50`).catch(() => [])
        ]);

        if (triageVitals) {
          if (triageVitals.systolicBP) setBpSys(String(triageVitals.systolicBP));
          if (triageVitals.diastolicBP) setBpDia(String(triageVitals.diastolicBP));
          if (triageVitals.heartRate) setHr(String(triageVitals.heartRate));
          if (triageVitals.temperature) setTemp(String(triageVitals.temperature));
          if (triageVitals.oxygenSaturation) setSpo2(String(triageVitals.oxygenSaturation));
          if (triageVitals.weightKg) setWeight(String(triageVitals.weightKg));
          if (triageVitals.heightCm) setHeight(String(triageVitals.heightCm));
          if (triageVitals.chiefComplaint) setChiefComplaint(triageVitals.chiefComplaint);
        }

        // Check if an encounter was already saved today (or for consultDate)
        const todayStr = consultDate || new Date().toISOString().split('T')[0];
        const savedTodayEnc = encounters?.find((e: any) => {
          const encDate = (e.encounterDate || e.EncounterDate || '').split('T')[0];
          return encDate === todayStr && Number(e.id || e.Id) < 1000000;
        });

        if (savedTodayEnc) {
          setCurrentEncounterId(savedTodayEnc.id || savedTodayEnc.Id);
          if (savedTodayEnc.chiefComplaint) setChiefComplaint(savedTodayEnc.chiefComplaint);
          if (savedTodayEnc.historyOfIllness) setHistory(savedTodayEnc.historyOfIllness);
          if (savedTodayEnc.physicalExam) setPhysicalExam(savedTodayEnc.physicalExam);
          if (savedTodayEnc.assessment) {
            setDiagnosis(savedTodayEnc.assessment);
            setCertDiagnosis(savedTodayEnc.assessment);
          }
          if (savedTodayEnc.soapPlan || savedTodayEnc.plan || savedTodayEnc.Plan) {
            setPlan(savedTodayEnc.soapPlan || savedTodayEnc.plan || savedTodayEnc.Plan);
          }
        } else {
          // Clean new consultation: leave ICD and Diagnosis completely blank!
          setCurrentEncounterId(null);
          setDiagnosis('');
          setIcdCode('');
        }

        // Populate today's prescriptions under Section 6: Medication Detail (Prescriptions)
        if (patientRxs && Array.isArray(patientRxs) && patientRxs.length > 0) {
          const todayRxs = patientRxs.filter((rx: any) => {
            const rxDate = (rx.prescribedAt || rx.PrescribedAt || rx.createdAt || rx.CreatedAt || '').split('T')[0];
            return rxDate === todayStr;
          });
          const loadedMedItems: any[] = [];
          todayRxs.forEach((rx: any) => {
            const items = rx.items || rx.Items || [];
            items.forEach((item: any) => {
              loadedMedItems.push({
                drugName: item.drugName || item.DrugName || item.instructions || item.Instructions || 'Prescribed Drug',
                dosage: item.dosage || item.Dosage || '',
                qty: item.quantity || item.Quantity || 1,
                frequency: item.frequency || item.Frequency || '',
                duration: item.durationDays ? `${item.durationDays} Days` : (item.duration || item.Duration || '')
              });
            });
          });
          if (loadedMedItems.length > 0) {
            setMedications(loadedMedItems);
          }
        }

        if (certs && certs.length > 0) {
          const mappedCerts = certs.map((c: any) => ({
            id: c.id || c.Id,
            certNo: c.certificateNo || c.CertificateNo || `HD-MC-${c.id}`,
            patientName: activePatient.name,
            cardNo: activePatient.mrn,
            age: activePatient.age,
            examinedOn: c.startDate ? String(c.startDate).split('T')[0] : new Date().toISOString().split('T')[0],
            diagnosis: c.diagnosisSummary || 'Dermatological condition',
            recommendation: c.recommendation || 'Clinical rest and prescribed medication',
            daysExcused: c.daysExcused || 5,
            doctorName: 'Dr. Kebede Biniyam',
            doctorTitle: 'Dermatology Specialist'
          }));
          setIssuedCerts(mappedCerts);
          setExpandedCertId(mappedCerts[0].id);
        } else {
          setIssuedCerts([]);
          setExpandedCertId(null);
        }
      } catch (err) {
        console.error('Failed to load patient clinical data:', err);
      }
    };
    loadPatientClinical();
  }, [activePatient]);

  // Load Real Patient History when history subtab is active
  const loadFullPatientHistory = async () => {
    if (!activePatient) return;
    setLoadingHistory(true);
    const patId = Number(activePatient.id || activePatient.Id);
    try {
      const [encs, labRes, rxs, invs, certs, procs, results, vitalsRes, radRes] = await Promise.all([
        api.get<any[]>(`/encounters/patient/${patId}`).catch(() => []),
        api.get<any[]>(`/laboratory/patient/${patId}`).catch(() => []),
        api.get<any[]>(`/pharmacy/prescriptions?patientId=${patId}&limit=100`).catch(() => []),
        api.get<any[]>(`/billing/invoices?patientId=${patId}&limit=100`).catch(() => []),
        api.get<any[]>(`/medicalcertificates/patient/${patId}`).catch(() => []),
        api.get<any[]>(`/procedures/patient/${patId}`).catch(() => []),
        api.get<any[]>(`/laboratory/patient/${patId}/results`).catch(() => []),
        api.get<any[]>(`/triage/patient/${patId}/history`).catch(() => []),
        api.get<any[]>(`/radiology/patient/${patId}`).catch(() => [])
      ]);

      setHistoryEncounters(encs || []);
      setHistoryProcedures(procs || []);

      const rawLabs = Array.isArray(labRes) ? labRes : [];
      // Group raw lab rows by orderNumber / orderId so orders with multiple items do not repeat
      const groupedOrdersMap = new Map<string, any>();
      rawLabs
        .filter((l: any) => (!l.patientId && !l.PatientId) ? true : Number(l.patientId || l.PatientId) === patId)
        .forEach((l: any) => {
          const ordKey = String(l.orderNumber || l.OrderNumber || l.orderId || l.OrderId || l.id || l.Id);
          const currentTestName = l.testName || l.TestName || l.clinicalInfo || l.ClinicalInfo || 'Diagnostic Lab Order';
          const isRowVerified = l.isVerified === true || l.isVerified === 1 || l.IsVerified === true || l.IsVerified === 1 ||
                                l.statusName === 'Approved' || l.statusName === 'Completed' || l.statusName === 'Verified' ||
                                l.StatusName === 'Approved' || l.StatusName === 'Completed' || l.StatusName === 'Verified' ||
                                l.itemStatus === 5;

          if (!groupedOrdersMap.has(ordKey)) {
            groupedOrdersMap.set(ordKey, {
              id: l.id || l.orderId || l.OrderId,
              orderNumber: l.orderNumber || l.OrderNumber || `LAB-${l.orderId || l.id}`,
              patientId: l.patientId || l.PatientId || patId,
              doctorName: l.doctorName || l.DoctorName || 'Attending Physician',
              orderDate: l.orderedAt || l.OrderedAt || l.orderDate || new Date().toISOString(),
              clinicalInfo: currentTestName,
              tests: [currentTestName],
              isVerified: isRowVerified,
              statusName: isRowVerified ? 'Approved' : (l.statusName || l.StatusName || (l.itemStatus === 1 ? 'Ordered' : 'In Process'))
            });
          } else {
            const existing = groupedOrdersMap.get(ordKey);
            if (!existing.tests.includes(currentTestName)) {
              existing.tests.push(currentTestName);
              existing.clinicalInfo = existing.tests.join(', ');
            }
            if (isRowVerified) {
              existing.isVerified = true;
              existing.statusName = 'Approved';
            }
          }
        });

      // Cross-reference with patientLabResults: if any result for this order is verified, mark Approved
      const mappedLabs = Array.from(groupedOrdersMap.values()).map(ord => {
        const hasVerifiedResult = (results || []).some((r: any) =>
          (String(r.orderNumber || r.OrderNumber || `LAB-${r.orderId}`) === String(ord.orderNumber) ||
           String(r.orderId || r.OrderId) === String(ord.id)) &&
          (r.isVerified === true || r.isVerified === 1 || r.IsVerified === true || r.IsVerified === 1)
        );
        if (hasVerifiedResult) {
          ord.isVerified = true;
          ord.statusName = 'Approved';
        }
        return ord;
      });

      setHistoryLabOrders(mappedLabs);

      setHistoryPrescriptions(rxs || []);
      setHistoryInvoices(invs || []);

      const radStudies = Array.isArray(radRes) ? radRes : ((radRes as any)?.data || []);
      setRadiologyStudies(radStudies);

      const mappedResults = (results || []).map((r: any) => ({
        id: r.id || r.Id,
        orderId: r.orderId || r.OrderId,
        testId: r.testId || r.TestId,
        testCode: r.testCode || r.TestCode || '',
        testName: r.testName || r.TestName || r.clinicalInfo || 'Lab Test',
        orderNumber: r.orderNumber || r.OrderNumber || `LAB-${r.orderId || r.OrderId}`,
        enteredAt: r.enteredAt || r.EnteredAt || r.orderedAt || new Date().toISOString(),
        numericValue: r.numericValue !== null && r.numericValue !== undefined && r.numericValue !== '' ? r.numericValue : (r.NumericValue !== null && r.NumericValue !== undefined && r.NumericValue !== '' ? r.NumericValue : (r.textValue && !String(r.textValue).includes('|') ? r.textValue : '')),
        textValue: r.textValue || r.TextValue || '',
        rawMessage: r.rawMessage || r.RawMessage || '',
        parameters: r.parameters || r.Parameters || [],
        unit: r.unit || r.Unit || '',
        flag: r.flag || r.Flag || '',
        referenceRange: r.referenceRange || r.ReferenceRange || '',
        isVerified: r.isVerified || r.IsVerified || false,
        isCritical: r.isCritical || r.IsCritical || false
      }));
      setPatientLabResults(mappedResults);
      setVitalsHistory(vitalsRes || []);
    } catch (err) {
      console.error('Failed to fetch patient history records:', err);
    } finally {
      setLoadingHistory(false);
    }
  };

  useEffect(() => {
    if (activeSubTab === 'history') {
      loadFullPatientHistory();
    }
  }, [activeSubTab, activePatient]);

  const loadPatientResults = async () => {
    if (!activePatient) return;
    setLoadingResults(true);
    const patId = Number(activePatient.id || activePatient.Id);
    try {
      const results = await api.get<any[]>(`/laboratory/patient/${patId}/results`).catch(() => []);
      const mapped = (results || []).map((r: any) => ({
        id: r.id || r.Id,
        orderId: r.orderId || r.OrderId,
        testId: r.testId || r.TestId,
        testCode: r.testCode || r.TestCode || '',
        testName: r.testName || r.TestName || r.clinicalInfo || 'Lab Test',
        orderNumber: r.orderNumber || r.OrderNumber || `LAB-${r.orderId || r.OrderId}`,
        enteredAt: r.enteredAt || r.EnteredAt || r.orderedAt || new Date().toISOString(),
        numericValue: r.numericValue !== null && r.numericValue !== undefined && r.numericValue !== '' ? r.numericValue : (r.NumericValue !== null && r.NumericValue !== undefined && r.NumericValue !== '' ? r.NumericValue : (r.textValue && !String(r.textValue).includes('|') ? r.textValue : '')),
        textValue: r.textValue || r.TextValue || '',
        rawMessage: r.rawMessage || r.RawMessage || '',
        parameters: r.parameters || r.Parameters || [],
        unit: r.unit || r.Unit || '',
        flag: r.flag || r.Flag || '',
        referenceRange: r.referenceRange || r.ReferenceRange || '',
        isVerified: r.isVerified || r.IsVerified || false,
        isCritical: r.isCritical || r.IsCritical || false
      }));
      // Sort newest first
      mapped.sort((a: any, b: any) => new Date(b.enteredAt).getTime() - new Date(a.enteredAt).getTime());
      setPatientLabResults(mapped);
    } catch (err) {
      console.error('Failed to load patient results:', err);
      setPatientLabResults([]);
    } finally {
      setLoadingResults(false);
    }
  };

  useEffect(() => {
    if (activeSubTab === 'results') {
      loadPatientResults();
    }
  }, [activeSubTab, activePatient]);

  const executeAddMedicationDirect = async (item: any) => {
    setMedications(prev => [...prev, item]);
    // Reset quick fields
    setNewDrugName('');
    setNewDosage('');
    setNewQty(1);
    setNewFreq('');
    setNewDuration('');

    // Persist prescription to backend immediately and reflect in Patient History
    if (activePatient) {
      const patId = activePatient.id;
      try {
        const resRx: any = await api.post('/pharmacy/prescriptions', {
          tenantId: 1,
          patientId: Number(patId) || 1,
          doctorId: selectedDoctorId || currentUser?.doctorId || 1,
          encounterId: currentEncounterId || null,
          diagnosis: diagnosis || 'Clinical Consultation',
          items: [{
            drugId: null,
            route: 'Oral',
            dosage: item.dosage && item.dosage.trim().length > 0 ? item.dosage.trim() : null,
            frequency: item.frequency && item.frequency.trim().length > 0 ? item.frequency.trim() : null,
            duration: item.duration && item.duration.trim().length > 0 ? item.duration.trim() : null,
            quantity: item.qty ? Math.round(Number(item.qty)) : 1,
            instructions: `${item.drugName} ${item.dosage || ''} ${item.frequency || ''}`.trim()
          }]
        });

        const presId = resRx?.prescriptionId || resRx?.PrescriptionId || resRx?.data?.prescriptionId;
        setHistoryPrescriptions(prev => [
          {
            id: presId || Date.now(),
            patientId: patId,
            prescribedAt: new Date().toISOString(),
            doctorName: certDoctorName,
            items: [{
              drugName: item.drugName,
              dosage: item.dosage,
              frequency: item.frequency,
              duration: item.duration,
              quantity: item.qty
            }]
          },
          ...prev
        ]);
        setOrderDispatchedToast(`✓ Prescribed ${item.drugName} — saved to Medication Detail & Patient History!`);
        setTimeout(() => setOrderDispatchedToast(null), 3500);
      } catch (rxErr) {
        console.warn('Prescription auto-save error:', rxErr);
      }
    }
  };

  const handleConfirmCdsOverride = () => {
    if (!pendingCandidateItem) return;
    if (pendingCandidateItem.source === 'quick') {
      executeAddMedicationDirect(pendingCandidateItem.data);
    } else if (pendingCandidateItem.source === 'basket') {
      setOrderBasket(prev => [...prev, pendingCandidateItem.data]);
    }
    setCdsAlerts([]);
    setPendingCandidateItem(null);
    setOverrideReason('');
  };

  const handleAddMedication = () => {
    if (!newDrugName) return;
    const newItem = {
      drugName: newDrugName,
      dosage: newDosage,
      qty: newQty,
      frequency: newFreq,
      duration: newDuration
    };

    // Evaluate Clinical Decision Support (CDS) Allergies & Interactions
    const existingRxNames = [
      ...medications.map(m => m.drugName),
      ...orderBasket.filter(b => b.type === 'RX').map(b => b.title),
      ...historyPrescriptions.map(p => p.drugName || p.DrugName || '')
    ];
    const alerts = evaluateCdsAlerts(activePatient?.allergies, existingRxNames, newDrugName);

    if (alerts.length > 0) {
      setCdsAlerts(alerts);
      setPendingCandidateItem({ source: 'quick', data: newItem });
      return;
    }

    executeAddMedicationDirect(newItem);
  };

  const handleRemoveMedication = (idx: number) => {
    setMedications(medications.filter((_, i) => i !== idx));
  };

  const handleSaveConsultation = async () => {
    if (!activePatient) return;
    try {
      const payload = {
        id: currentEncounterId || undefined,
        tenantId: 1,
        patientId: activePatient.id,
        doctorId: selectedDoctorId,
        chiefComplaint: chiefComplaint,
        historyOfIllness: history,
        physicalExam: physicalExam,
        assessment: diagnosis,
        plan: plan,
        soapPlan: plan,
        vitalSigns: JSON.stringify({ bp: `${bpSys}/${bpDia}`, hr, temp, spo2, weight }),
        createdBy: currentUser?.id || 1,
        isFinalized: true
      };

      let res: any;
      if (currentEncounterId) {
        res = await api.put(`/encounters/${currentEncounterId}`, payload);
      } else {
        res = await api.post('/encounters', payload);
      }

      const savedId = (res as any)?.encounterId || (res as any)?.data?.encounterId || currentEncounterId;
      if (savedId) {
        setCurrentEncounterId(Number(savedId));
      }

      // Also ensure any medications in Section 6 are persisted to prescriptions
      if (medications.length > 0) {
        try {
          const patId = activePatient.id;
          await api.post('/pharmacy/prescriptions', {
            tenantId: 1,
            patientId: Number(patId) || 1,
            doctorId: selectedDoctorId || currentUser?.doctorId || 1,
            encounterId: savedId || currentEncounterId || null,
            diagnosis: diagnosis || 'Clinical Consultation',
            items: medications.map(m => ({
              drugId: null,
              route: 'Oral',
              dosage: m.dosage && m.dosage.trim().length > 0 ? m.dosage.trim() : null,
              frequency: m.frequency && m.frequency.trim().length > 0 ? m.frequency.trim() : null,
              duration: m.duration && m.duration.trim().length > 0 ? m.duration.trim() : null,
              quantity: m.qty ? Math.round(Number(m.qty)) : 1,
              instructions: `${m.drugName} ${m.dosage || ''} ${m.frequency || ''}`.trim()
            }))
          });
        } catch (rxErr) {
          console.warn('Prescription save with consultation error:', rxErr);
        }
      }

      // Update local history encounters immediately so user sees saved note
      const newEnc = {
        id: savedId || Date.now(),
        patientId: activePatient.id,
        doctorName: certDoctorName || 'Attending Doctor',
        encounterDate: consultDate || new Date().toISOString().split('T')[0],
        chiefComplaint: chiefComplaint,
        historyOfIllness: history,
        physicalExam: physicalExam,
        assessment: diagnosis,
        plan: plan,
        soapPlan: plan,
        vitalSigns: JSON.stringify({ bp: `${bpSys}/${bpDia}`, hr, temp, spo2, weight })
      };
      setHistoryEncounters(prev => {
        const filtered = prev.filter(e => e.id !== (savedId || currentEncounterId));
        return [newEnc, ...filtered];
      });

      setIsSaved(true);
      setOrderDispatchedToast(currentEncounterId ? '✓ Clinical Consultation Note Updated in EHR Database!' : '✓ Clinical Consultation Note Saved to EHR Database!');
      if (activePatient?.id) clearSoapDraft(activePatient.id);
      setShowDraftBanner(false);
      setTimeout(() => {
        setIsSaved(false);
        setOrderDispatchedToast(null);
      }, 4000);
      loadFullPatientHistory();
    } catch (err: any) {
      console.error('Save consultation error:', err);
      setIsSaved(false);
      setOrderDispatchedToast(`Failed to save clinical note: ${err.message || 'Server error'}`);
      setTimeout(() => setOrderDispatchedToast(null), 4000);
    }
  };

  const handleReverseClinicalData = async () => {
    if (!activePatient) return;
    const confirmReverse = window.confirm(
      `Are you sure you want to reverse (delete) all clinical consultation data, diagnoses, prescriptions, and certificates for ${activePatient.name} on ${consultDate}?\n\nThis will remove the consultation note and clinical records saved for this date.`
    );
    if (!confirmReverse) return;

    try {
      setIsReversing(true);
      await api.delete(`/encounters/patient/${activePatient.id}/reverse?date=${consultDate}`);

      setCurrentEncounterId(null);
      setChiefComplaint('');
      setHistory('');
      setPhysicalExam('');
      setDiagnosis('');
      setIcdCode('');
      setPlan('');
      setMedications([]);
      setCertDiagnosis('');
      setRecommendation('');
      setDaysExcused('');
      if (activePatient?.id) clearSoapDraft(activePatient.id);
      setShowDraftBanner(false);

      setOrderDispatchedToast(`✓ Clinical data for ${consultDate} has been reversed.`);
      setTimeout(() => setOrderDispatchedToast(null), 4000);

      loadFullPatientHistory();
      loadEmrPatients(selectedDoctorId, consultDate);
    } catch (err: any) {
      console.error('Reverse clinical data error:', err);
      setOrderDispatchedToast(`Failed to reverse clinical data: ${err.message || 'Server error'}`);
      setTimeout(() => setOrderDispatchedToast(null), 4000);
    } finally {
      setIsReversing(false);
    }
  };

  const toggleNode = (node: 'lab' | 'proc' | 'rx' | 'cert') => {
    setExpandedNodes(prev => ({ ...prev, [node]: !prev[node] }));
  };

  const handleSelectCatalogItem = (type: 'LAB' | 'PROCEDURE' | 'RX' | 'CERT', item: any) => {
    setSelectedOrderItem({ type, item });
    if (type === 'LAB') {
      setOrderLabPriority('Routine');
      setOrderLabIndication('');
      setOrderLabFasting(item.fasting || false);
    } else if (type === 'PROCEDURE') {
      setOrderProcUrgency('Routine');
      setOrderProcSite(item.defaultSite || 'Affected Area');
      setOrderProcAnesthesia(item.anesthesia || 'Local Anesthesia');
      setOrderProcNotes(`Perform ${item.name} as indicated.`);
    } else if (type === 'RX') {
      setOrderRxDosage(item.defaultDosage);
      setOrderRxRoute(item.defaultRoute);
      setOrderRxFreq(item.defaultFreq);
      setOrderRxDuration(item.defaultDuration);
      setOrderRxQty(item.defaultQty);
      setOrderRxTiming(item.instructions);
    }
  };

  const handleAddToBasket = () => {
    if (!selectedOrderItem) return;
    const { type, item } = selectedOrderItem;
    let newBasketItem: BasketItem;

    if (type === 'LAB') {
      newBasketItem = {
        id: `lab-${item.id}-${Date.now()}`,
        type: 'LAB',
        title: item.name,
        code: item.code,
        price: item.price,
        paramsSummary: `Priority: ${orderLabPriority} | Specimen: ${item.specimen} ${orderLabFasting ? '| Fasting' : ''}`,
        details: { testId: Number(item.id) || 1, priority: orderLabPriority, indication: orderLabIndication, fasting: orderLabFasting, subParams: item.subParams }
      };
    } else if (type === 'PROCEDURE') {
      newBasketItem = {
        id: `proc-${item.id}-${Date.now()}`,
        type: 'PROCEDURE',
        title: item.name,
        code: item.code,
        price: item.price,
        paramsSummary: `Urgency: ${orderProcUrgency} | Site: ${orderProcSite} | Anesthesia: ${orderProcAnesthesia}`,
        details: { urgency: orderProcUrgency, site: orderProcSite, anesthesia: orderProcAnesthesia, notes: orderProcNotes }
      };
    } else if (type === 'RX') {
      newBasketItem = {
        id: `rx-${item.id}-${Date.now()}`,
        type: 'RX',
        title: item.name,
        code: item.class,
        price: item.unitPrice * (Number(orderRxQty) || 1),
        paramsSummary: `${orderRxDosage} - ${orderRxRoute} - ${orderRxFreq} for ${orderRxDuration} (Qty: ${orderRxQty})`,
        details: { dosage: orderRxDosage, route: orderRxRoute, freq: orderRxFreq, duration: orderRxDuration, qty: orderRxQty, timing: orderRxTiming }
      };

      const existingRxNames = [
        ...medications.map(m => m.drugName),
        ...orderBasket.filter(b => b.type === 'RX').map(b => b.title),
        ...historyPrescriptions.map(p => p.drugName || p.DrugName || '')
      ];
      const alerts = evaluateCdsAlerts(activePatient?.allergies, existingRxNames, item.name);
      if (alerts.length > 0) {
        setCdsAlerts(alerts);
        setPendingCandidateItem({ source: 'basket', data: newBasketItem });
        return;
      }
    } else {
      // CERT
      newBasketItem = {
        id: `cert-${Date.now()}`,
        type: 'CERT',
        title: 'Official Medical Certificate (Huderma)',
        code: 'MC-HUDERMA',
        price: 0,
        paramsSummary: `Dx: ${certDiagnosis || diagnosis || 'Dermatitis'} | Rest: ${daysExcused} Days`,
        details: {
          certNo: `HD-MC-${new Date().getFullYear()}-00${issuedCerts.length + 1}`,
          patientName: activePatient.name.toUpperCase(),
          cardNo: activePatient.mrn,
          age: activePatient.age,
          examinedOn: certExamDate,
          diagnosis: certDiagnosis || diagnosis,
          recommendation: recommendation,
          daysExcused: daysExcused,
          doctorName: certDoctorName,
          doctorTitle: certDoctorTitle
        }
      };
    }

    setOrderBasket(prev => [...prev, newBasketItem]);
  };

  const handleRemoveFromBasket = (id: string) => {
    setOrderBasket(prev => prev.filter(x => x.id !== id));
  };

  // MULTISELECT ORDERING HELPER FUNCTIONS (Direct selection, no Add-to-Basket needed)
  const isServiceChecked = (type: 'LAB' | 'PROCEDURE' | 'RX', id: any) => {
    const key = `${type}:${id}`;
    return orderBasket.some(b => b.id === key);
  };

  const toggleServiceSelection = (type: 'LAB' | 'PROCEDURE' | 'RX', item: any) => {
    const key = `${type}:${item.id}`;
    const existingIndex = orderBasket.findIndex(b => b.id === key);

    if (existingIndex >= 0) {
      // Uncheck / Remove
      setOrderBasket(prev => prev.filter(b => b.id !== key));
    } else {
      // Check / Add
      let newItem: BasketItem;
      if (type === 'LAB') {
        newItem = {
          id: key,
          type: 'LAB',
          title: item.name,
          code: item.code,
          price: item.price || 0,
          paramsSummary: `Routine · ${item.specimen || 'Standard'}`,
          details: {
            testId: Number(item.id) || 1,
            priority: 'Routine',
            indication: '',
            fasting: item.fasting || false,
            subParams: item.subParams
          }
        };
      } else if (type === 'RX') {
        const uPrice = parseFloat(item.unitPrice ?? item.price) || 0;
        const q = Number(item.defaultQty) || 1;
        const rawName = (item.name || '').toLowerCase();
        const formName = (item.form || item.dosageForm || '').toLowerCase();
        const isTopical = rawName.includes('cream') || rawName.includes('ointment') || rawName.includes('lotion') || rawName.includes('soap') || rawName.includes('paraffin') || rawName.includes('vaseline') || formName.includes('cream');
        const defaultRoute = item.defaultRoute || (isTopical ? 'Topical' : 'Oral');
        const defaultDosage = item.defaultDosage || (isTopical ? 'Apply thin layer' : '1 Unit');
        const defaultFreq = item.defaultFreq || (isTopical ? 'Twice Daily (BID)' : 'OD');

        newItem = {
          id: key,
          type: 'RX',
          title: item.name,
          code: item.code || item.class || 'Prescription',
          price: uPrice * q,
          paramsSummary: `${defaultDosage} · ${defaultFreq} · ${item.defaultDuration || '7 Days'}`,
          details: {
            drugId: Number(item.id) || 1,
            unitPrice: uPrice,
            dosage: defaultDosage,
            route: defaultRoute,
            freq: defaultFreq,
            duration: item.defaultDuration || '7 Days',
            qty: q,
            timing: item.instructions || 'Take as directed'
          }
        };

        // Evaluate CDS Alerts
        const existingRxNames = [
          ...medications.map(m => m.drugName),
          ...orderBasket.filter(b => b.type === 'RX').map(b => b.title),
          ...historyPrescriptions.map(p => p.drugName || p.DrugName || '')
        ];
        const alerts = evaluateCdsAlerts(activePatient?.allergies, existingRxNames, item.name);
        if (alerts.length > 0) {
          setCdsAlerts(alerts);
        }
      } else {
        const isFacialItem = (item.category || '').toLowerCase().includes('facial') || activeOrderCategory.toLowerCase().includes('facial');
        newItem = {
          id: key,
          type: 'PROCEDURE',
          title: item.name,
          code: item.code,
          price: item.price || 0,
          paramsSummary: isFacialItem ? 'Facial Service · PLC' : `Urgency: Routine | ${item.category}`,
          details: {
            urgency: 'Routine',
            site: item.defaultSite || 'Affected Area',
            anesthesia: item.anesthesia,
            notes: isFacialItem ? '' : `Perform ${item.name} as indicated`,
            category: item.category,
            isFacial: isFacialItem,
            isPlc: true,
            isOther: false
          }
        };
      }

      setOrderBasket(prev => [...prev, newItem]);
    }
  };

  const handleToggleSelectCategory = (type: 'LAB' | 'PROCEDURE' | 'RX', itemsList: any[]) => {
    const allChecked = itemsList.every(i => isServiceChecked(type, i.id));
    if (allChecked) {
      // Deselect all
      const keysToRemove = new Set(itemsList.map(i => `${type}:${i.id}`));
      setOrderBasket(prev => prev.filter(b => !keysToRemove.has(b.id)));
    } else {
      // Select all unselected
      const newItems: BasketItem[] = [];
      for (const item of itemsList) {
        const key = `${type}:${item.id}`;
        if (!orderBasket.some(b => b.id === key)) {
          if (type === 'LAB') {
            newItems.push({
              id: key,
              type: 'LAB',
              title: item.name,
              code: item.code,
              price: item.price || 0,
              paramsSummary: `Routine · ${item.specimen || 'Standard'}`,
              details: { testId: Number(item.id) || 1, priority: 'Routine', indication: '', fasting: item.fasting || false, subParams: item.subParams }
            });
          } else if (type === 'RX') {
            const uPrice = parseFloat(item.unitPrice) || 0;
            const q = Number(item.defaultQty) || 1;
            newItems.push({
              id: key,
              type: 'RX',
              title: item.name,
              code: item.class || 'Prescription',
              price: uPrice * q,
              paramsSummary: `${item.defaultDosage || '1 Tablet'} · ${item.defaultFreq || 'OD'} · ${item.defaultDuration || '7 Days'}`,
              details: {
                drugId: Number(item.id) || 1,
                unitPrice: uPrice,
                dosage: item.defaultDosage || '1 Tablet',
                route: item.defaultRoute || 'Oral',
                freq: item.defaultFreq || 'OD',
                duration: item.defaultDuration || '7 Days',
                qty: q,
                timing: item.instructions || 'Take as directed'
              }
            });
          } else {
              const isFacialItem = (item.category || '').toLowerCase().includes('facial') || activeOrderCategory.toLowerCase().includes('facial');
              newItems.push({
                id: key,
                type: 'PROCEDURE',
                title: item.name,
                code: item.code,
                price: item.price || 0,
                paramsSummary: isFacialItem ? 'Facial Service · PLC' : `Urgency: Routine | ${item.category}`,
                details: {
                  urgency: 'Routine',
                  site: item.defaultSite || 'Affected Area',
                  anesthesia: item.anesthesia,
                  notes: isFacialItem ? '' : `Perform ${item.name} as indicated`,
                  category: item.category,
                  isFacial: isFacialItem,
                  isPlc: true,
                  isOther: false
                }
              });
          }
        }
      }
      setOrderBasket(prev => [...prev, ...newItems]);
    }
  };

  const updateBasketItemDetails = (id: string, updates: Partial<any>) => {
    setOrderBasket(prev => prev.map(b => {
      if (b.id !== id) return b;
      const newDetails = { ...b.details, ...updates };
      let newPrice = b.price;
      if (updates.qty !== undefined) {
        const q = parseInt(updates.qty) || 1;
        newPrice = (newDetails.unitPrice || 0) * q;
      }
      let summary = b.paramsSummary;
      if (b.type === 'RX') {
        summary = `${newDetails.dosage || '1 Tab'} · ${newDetails.freq || 'OD'} · ${newDetails.duration || '7 Days'} (Qty: ${newDetails.qty || 1})`;
      } else if (b.type === 'LAB') {
        summary = `Priority: ${newDetails.priority || 'Routine'} ${newDetails.indication ? `· ${newDetails.indication}` : ''}`;
      } else if (b.type === 'PROCEDURE') {
        summary = `Urgency: ${newDetails.urgency || 'Routine'} ${newDetails.notes ? `· ${newDetails.notes}` : ''}`;
      }
      return {
        ...b,
        price: newPrice,
        details: newDetails,
        paramsSummary: summary
      };
    }));
  };

  // MULTI-DISCIPLINARY DISPATCH + DATABASE BILLING INVOICE INSERTION
  const handleSubmitAllOrders = async () => {
    let currentBasket = [...orderBasket];
    if (currentBasket.length === 0 && selectedOrderItem) {
      // Auto-add active configured item so the user doesn't lose what they entered
      const { type, item } = selectedOrderItem;
      let newBasketItem: BasketItem;
      if (type === 'LAB') {
        newBasketItem = {
          id: `lab-${item.id}-${Date.now()}`,
          type: 'LAB',
          title: item.name,
          code: item.code,
          price: item.price,
          paramsSummary: `Priority: ${orderLabPriority} | Specimen: ${item.specimen}`,
          details: { testId: Number(item.id) || 1, priority: orderLabPriority, indication: orderLabIndication, fasting: orderLabFasting, subParams: item.subParams }
        };
      } else if (type === 'PROCEDURE') {
        newBasketItem = {
          id: `proc-${item.id}-${Date.now()}`,
          type: 'PROCEDURE',
          title: item.name,
          code: item.code,
          price: item.price,
          paramsSummary: `Urgency: ${orderProcUrgency} | Site: ${orderProcSite}`,
          details: { urgency: orderProcUrgency, site: orderProcSite, anesthesia: orderProcAnesthesia, notes: orderProcNotes }
        };
      } else if (type === 'RX') {
        newBasketItem = {
          id: `rx-${item.id}-${Date.now()}`,
          type: 'RX',
          title: item.name,
          code: item.class,
          price: item.unitPrice * (Number(orderRxQty) || 1),
          paramsSummary: `${orderRxDosage} - ${orderRxRoute} - ${orderRxFreq} for ${orderRxDuration} (Qty: ${orderRxQty})`,
          details: { dosage: orderRxDosage, route: orderRxRoute, freq: orderRxFreq, duration: orderRxDuration, qty: orderRxQty, timing: orderRxTiming }
        };
      } else {
        newBasketItem = {
          id: `cert-${Date.now()}`,
          type: 'CERT',
          title: 'Official Medical Certificate (Huderma)',
          code: 'MC-HUDERMA',
          price: 0,
          paramsSummary: `Dx: ${certDiagnosis || diagnosis || 'Dermatitis'} | Rest: ${daysExcused} Days`,
          details: {
            certNo: `HD-MC-${new Date().getFullYear()}-00${issuedCerts.length + 1}`,
            patientName: (activePatient?.name || 'PATIENT').toUpperCase(),
            cardNo: activePatient?.mrn || 'MRN-001',
            age: activePatient?.age ?? '',
            examinedOn: certExamDate,
            diagnosis: certDiagnosis || diagnosis,
            recommendation: recommendation,
            daysExcused: daysExcused,
            doctorName: certDoctorName,
            doctorTitle: certDoctorTitle
          }
        };
      }
      currentBasket = [newBasketItem];
      setOrderBasket(currentBasket);
    }

    if (currentBasket.length === 0) return;
    const patId = Number(activePatient?.id || activePatient?.Id || activePatient?.patientId || 1);
    // Use selectedDoctorId; availableDoctors[0].id is the safe fallback (never use 1 which doesn't exist in Doctors table)
    const doctorId = selectedDoctorId || (availableDoctors.length > 0 ? availableDoctors[0].id : null);

    try {
      // 1. Dispatch Laboratory Orders — batch ALL tests into ONE order so they share an OrderNumber/barcode
      const labItems = currentBasket.filter(x => x.type === 'LAB');
      let batchedLabOrderId = 0; // Single orderId shared across all lab billing line items

      if (labItems.length > 0 && doctorId) {
        // Collect all valid testIds; skip items with no testId
        const validTestIds = labItems
          .map(item => item.details?.testId && Number(item.details.testId) > 0 ? Number(item.details.testId) : null)
          .filter((id): id is number => id !== null);

        if (validTestIds.length > 0) {
          try {
            const labRes: any = await api.post('/laboratory/orders', {
              tenantId: 1,
              patientId: patId,
              encounterId: null,
              orderedBy: doctorId,
              priority: 2,
              clinicalInfo: labItems.map(l => l.title).join(', '),
              testIds: validTestIds
            });
            batchedLabOrderId = Number(labRes?.orderId || labRes?.OrderId || labRes?.data?.orderId || 0);
          } catch (labErr) {
            console.warn('Lab order backend dispatch error:', labErr);
          }
        }
      } else if (labItems.length > 0 && !doctorId) {
        console.warn('No valid doctorId — lab orders skipped.');
      }

      // NOTE: No optimistic push here — loadFullPatientHistory() below re-fetches server state
      // which correctly shows the approved order with its true status (no duplicate, no stale status)

      // 2. Dispatch Pharmacy Prescriptions
      const rxItems = currentBasket.filter(x => x.type === 'RX');
      let createdPrescriptionId: number | null = null;
      if (rxItems.length > 0) {
        setMedications(prev => [
          ...prev,
          ...rxItems.map(x => ({
            drugName: x.title,
            dosage: x.details.dosage,
            qty: x.details.qty,
            frequency: x.details.freq,
            duration: x.details.duration
          }))
        ]);

        try {
          const rxRes: any = await api.post('/pharmacy/prescriptions', {
            tenantId: 1,
            patientId: patId,
            doctorId: selectedDoctorId || 1,
            encounterId: null,
            diagnosis: diagnosis || 'Clinical Encounter',
            items: rxItems.map(r => ({
              drugId: Number(r.details?.drugId) > 0 ? Number(r.details.drugId) : null,
              route: r.details?.route && r.details.route.trim().length > 0 ? r.details.route.trim() : null,
              dosage: r.details?.dosage && r.details.dosage.trim().length > 0 ? r.details.dosage.trim() : null,
              frequency: r.details?.freq && r.details.freq.trim().length > 0 ? r.details.freq.trim() : null,
              duration: r.details?.duration && r.details.duration.trim().length > 0 ? r.details.duration.trim() : null,
              quantity: Number(r.details?.qty) > 0 ? Math.round(Number(r.details.qty)) : null,
              instructions: r.details?.timing && r.details.timing.trim().length > 0 ? `${r.title} - ${r.details.timing.trim()}` : r.title
            }))
          });
          const presId = rxRes?.prescriptionId || rxRes?.PrescriptionId || rxRes?.data?.prescriptionId || rxRes?.data?.PrescriptionId;
          if (presId && Number(presId) > 0) {
            createdPrescriptionId = Number(presId);
          }
          await logAudit({
            tableName: 'Prescriptions',
            recordId: createdPrescriptionId || `RX-${patId}`,
            operation: 'CREATE_PRESCRIPTION',
            oldValues: null,
            newValues: { patientId: patId, doctorId: selectedDoctorId, itemsCount: rxItems.length, items: rxItems.map(r => r.title) }
          });
        } catch (rxErr) {
          console.warn('Prescription backend dispatch error:', rxErr);
        }

        setHistoryPrescriptions(prev => [
          {
            id: createdPrescriptionId || Date.now(),
            patientId: patId,
            prescribedAt: new Date().toISOString(),
            items: rxItems.map(r => ({
              drugName: r.title,
              dosage: r.details.dosage,
              frequency: r.details.freq,
              duration: r.details.duration
            }))
          },
          ...prev
        ]);
      }

      // 3. Dispatch Clinical Procedures
      // Rule: Anything other than consultation, laboratory, prescription and medical certificate orders should be treated as procedures
      const procItems = currentBasket.filter(x => 
        x.type !== 'LAB' && 
        x.type !== 'RX' && 
        x.type !== 'CERT' && 
        (x.type as string) !== 'CONSULTATION'
      );
      if (procItems.length > 0) {
        for (const p of procItems) {
          try {
            await api.post('/procedures', {
              tenantId: 1,
              encounterId: null,
              patientId: patId,
              orderedBy: selectedDoctorId || 1,
              procedureName: p.title,
              procedureCode: p.code,
              clinicalNotes: p.paramsSummary || 'Clinical procedure order'
            });

            // If Facial item, also record into Facial module so it appears in Facial PLC or Other reports
            const isFacialItem = p.details?.isFacial || (p.details?.category || '').toLowerCase().includes('facial') || (servicesCatalog.find(s => s.name === p.title)?.category || '').toLowerCase().includes('facial');
            if (isFacialItem) {
              try {
                const pNames = (activePatient?.name || 'Patient Client').trim().split(/\s+/);
                const fName = pNames[0] || 'Client';
                const mName = pNames.length > 2 ? pNames[1] : '';
                const lName = pNames.length > 2 ? pNames.slice(2).join(' ') : (pNames[1] || 'Patient');
                await api.post('/facial/registrations', {
                  firstName: fName,
                  middleName: mName,
                  lastName: lName,
                  age: activePatient?.age ? parseInt(String(activePatient.age)) : null,
                  gender: activePatient?.gender || 'Unknown',
                  mobile: activePatient?.phone || activePatient?.mobile || '',
                  procedureType: p.title,
                  quantity: 1,
                  unitPrice: p.price || 0,
                  discount: 0,
                  totalPrice: p.price || 0,
                  doctorId: selectedDoctorId || null,
                  doctorName: availableDoctors.find(d => d.id === selectedDoctorId)?.name || 'Attending Physician',
                  isPlc: p.details?.isPlc !== false,
                  isOther: p.details?.isOther === true,
                  notes: p.details?.notes || ''
                });
              } catch (fErr) {
                console.warn('Facial registration recording error from EMR order:', fErr);
              }
            }
          } catch (pErr) {
            console.warn('Procedure order error:', pErr);
          }
        }
        setHistoryProcedures(prev => [
          ...procItems.map((p, idx) => ({
            id: Date.now() + idx,
            procedureCode: p.code,
            procedureName: p.title,
            clinicalNotes: p.paramsSummary || 'Clinical procedure order',
            statusName: 'Ordered',
            createdAt: new Date().toISOString()
          })),
          ...prev
        ]);
      }

      // 4. Dispatch Medical Certificates
      const certItems = currentBasket.filter(x => x.type === 'CERT');
      for (const c of certItems) {
        const certObj = c.details;
        await api.post('/medicalcertificates', {
          tenantId: 1,
          patientId: patId,
          doctorId: selectedDoctorId,
          certificateType: 'Medical Certificate',
          diagnosisSummary: certObj.diagnosis,
          recommendation: certObj.recommendation,
          startDate: certObj.examinedOn,
          endDate: new Date(Date.now() + certObj.daysExcused * 86400000).toISOString().split('T')[0],
          daysExcused: certObj.daysExcused
        }).catch(() => {});
        setIssuedCerts(prev => [certObj, ...prev]);
        setExpandedCertId(certObj.id || 1);
        await logAudit({
          tableName: 'MedicalCertificates',
          recordId: certObj.id || `CERT-${patId}`,
          operation: 'ISSUE_MEDICAL_CERTIFICATE',
          oldValues: null,
          newValues: { patientId: patId, doctorName: certDoctorName, diagnosis: certObj.diagnosis, daysExcused: certObj.daysExcused, recommendation: certObj.recommendation }
        });
      }

      // 5. Database Billing Invoice Creation for All Ordered Items
      const billableItems = currentBasket.map(item => {
        let refId: number | null = null;
        if (item.type === 'LAB') {
          refId = batchedLabOrderId > 0 ? batchedLabOrderId : null; // All lab items share one order
        } else if (item.type === 'RX') {
          refId = createdPrescriptionId;
        }
        return {
          itemType: item.type === 'LAB' ? 'Laboratory' : (item.type === 'RX' ? 'Pharmacy' : ((item.type as string) === 'CONSULTATION' ? 'Consultation' : 'Procedure')),
          description: `${item.title} (${item.code})`,
          quantity: item.type === 'RX' ? Number(item.details.qty) || 1 : 1,
          unitPrice: item.type === 'RX' ? Math.round((item.price / (Number(item.details.qty) || 1)) * 100) / 100 : item.price,
          discount: 0,
          refId
        };
      });

      let createdInvoiceNo = `INV-${new Date().toISOString().split('T')[0]}-${Math.floor(1000 + Math.random() * 9000)}`;
      if (billableItems.length > 0) {
        try {
          const invRes = await api.post('/billing/invoices', {
            tenantId: 1,
            patientId: patId,
            doctorId: doctorId || selectedDoctorId || null,
            encounterId: null,
            createdBy: 1,
            items: billableItems
          });
          if ((invRes as any)?.invoiceNo) createdInvoiceNo = (invRes as any).invoiceNo;
        } catch (invErr) {
          console.warn('Billing invoice creation error:', invErr);
        }

        const totalBilled = billableItems.reduce((acc, it) => acc + (it.quantity * it.unitPrice), 0);
        setHistoryInvoices(prev => [
          {
            id: Date.now(),
            invoiceNo: createdInvoiceNo,
            patientId: patId,
            totalAmount: totalBilled * 1.15,
            paidAmount: 0,
            statusName: 'Issued',
            issueDate: new Date().toISOString()
          },
          ...prev
        ]);
      }

      // Append to Clinical Plan
      const newPlanLines: string[] = [];
      if (rxItems.length > 0) {
        newPlanLines.push(`• Prescribed: ${rxItems.map(x => `${x.title} (${x.details.dosage} ${x.details.freq} x ${x.details.duration})`).join(', ')}`);
      }
      if (labItems.length > 0) {
        newPlanLines.push(`• Labs Ordered: ${labItems.map(x => x.title).join(', ')}`);
      }
      if (procItems.length > 0) {
        newPlanLines.push(`• Procedures Ordered: ${procItems.map(x => x.title).join(', ')}`);
      }
      if (certItems.length > 0) {
        newPlanLines.push(`• Medical Certificate Issued: ${certItems.map(x => `${x.details.daysExcused} Days Rest`).join(', ')}`);
      }

      if (newPlanLines.length > 0) {
        setPlan(prev => prev ? `${prev}\n\n[Clinical Orders Dispatched]:\n${newPlanLines.join('\n')}` : `[Clinical Orders Dispatched]:\n${newPlanLines.join('\n')}`);
      }

      const totalBilled = currentBasket.reduce((sum, i) => sum + i.price, 0);
      setOrderBasket([]);
      setSelectedOrderItem(null);
      setShowOrderModal(false);
      setOrderDispatchedToast(
        totalBilled > 0
          ? `Dispatched ${currentBasket.length} order(s) & created invoice of Br ${totalBilled.toFixed(2)} in Billing!`
          : `Dispatched ${currentBasket.length} order(s) successfully!`
      );
      setTimeout(() => setOrderDispatchedToast(null), 5000);
    } catch (err: any) {
      console.error('Dispatch orders error:', err);
      setOrderDispatchedToast(`Order dispatch error: ${err.message || 'Server error'}`);
      setTimeout(() => setOrderDispatchedToast(null), 5000);
    }
  };

  // ==========================================
  // DEDICATED PRESCRIBE HANDLERS
  // ==========================================
  const loadPrescriptionIntoBasket = (rx: any | null) => {
    if (!rx) {
      setEditingPrescriptionId(null);
      setPrescribeBasket([]);
      return;
    }
    const rxId = Number(rx.id || rx.Id || 0);
    setEditingPrescriptionId(rxId > 0 ? rxId : null);
    const itemsList = rx.items || rx.Items || [];
    const loadedItems: typeof prescribeBasket = itemsList.map((it: any, iIdx: number) => {
      const drugName = it.drugName || it.DrugName || it.instructions || it.Instructions || 'Medication';
      return {
        id: `PREV-${rx.id || 0}-${iIdx}-${Date.now()}`,
        drugId: it.drugId || it.DrugId || undefined,
        drugName,
        isCustom: !(it.drugId || it.DrugId),
        dosage: it.dosage || it.Dosage || '',
        route: it.route || it.Route || '',
        frequency: it.frequency || it.Frequency || '',
        duration: it.durationDays ? `${it.durationDays} Days` : (it.duration || it.Duration || ''),
        qty: it.quantity || it.Quantity || '',
        unitPrice: 0,
        instructions: it.instructions || it.Instructions || drugName
      };
    });
    setPrescribeBasket(loadedItems);
  };

  const openPrescribeModal = () => {
    const nowMs = Date.now();
    const twentyFourHoursMs = 24 * 60 * 60 * 1000;
    const recentRxs = (historyPrescriptions || []).filter((rx: any) => {
      const rawDt = rx.prescribedAt || rx.PrescribedAt || rx.createdAt || rx.CreatedAt;
      if (!rawDt) return false;
      const dtMs = new Date(rawDt).getTime();
      return !isNaN(dtMs) && (nowMs - dtMs) >= 0 && (nowMs - dtMs) <= twentyFourHoursMs;
    });
    setRecent24hPrescriptions(recentRxs);

    if (recentRxs.length > 0) {
      loadPrescriptionIntoBasket(recentRxs[0]);
    } else {
      loadPrescriptionIntoBasket(null);
    }
    setShowPrescribeModal(true);
  };

  const handleAddMedicationToPrescribeBasket = (item: MedicationItem) => {
    const key = `FORMULARY-${item.id}`;
    if (prescribeBasket.some(b => b.id === key)) {
      setPrescribeBasket(prev => prev.filter(b => b.id !== key));
      return;
    }
    setPrescribeBasket(prev => [
      ...prev,
      {
        id: key,
        drugId: !isNaN(Number(item.id)) ? Number(item.id) : undefined,
        drugName: item.name,
        isCustom: false,
        dosage: '',
        route: '',
        frequency: '',
        duration: '',
        qty: '' as any,
        unitPrice: item.unitPrice || 0,
        instructions: ''
      }
    ]);
  };

  const handleAddCustomMedicationToBasket = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!customDrugName.trim()) return;

    const newId = `CUSTOM-${Date.now()}`;
    setPrescribeBasket(prev => [
      ...prev,
      {
        id: newId,
        drugId: undefined,
        drugName: customDrugName.trim(),
        isCustom: true,
        dosage: customDosage.trim(),
        route: customRoute || '',
        frequency: customFreq,
        duration: customDuration,
        qty: customQty !== '' ? (Number(customQty) || '') : ('' as any),
        unitPrice: Number(customPrice) || 0,
        instructions: customInstructions.trim()
      }
    ]);

    // Reset custom inputs
    setCustomDrugName('');
    setCustomDosage('');
    setCustomRoute('');
    setCustomFreq('');
    setCustomDuration('');
    setCustomQty('' as any);
    setCustomPrice(0);
    setCustomInstructions('');
  };

  const handleRemoveFromPrescribeBasket = (id: string) => {
    setPrescribeBasket(prev => prev.filter(b => b.id !== id));
  };

  const handleUpdatePrescribeItem = (id: string, field: string, val: any) => {
    setPrescribeBasket(prev => prev.map(b => (b.id === id ? { ...b, [field]: val } : b)));
  };

  const handlePrescribeSubmit = async (shouldOpenPrintModal = false) => {
    if (!activePatient || prescribeBasket.length === 0) return;
    setIsSubmittingPrescription(true);
    // Keep snapshot of items for printing slip
    const slipItems = [...prescribeBasket];
    setActivePrescriptionSlipItems(slipItems);
    try {
      const patId = activePatient.id;
      const diagText = diagnosis || 'Clinical Consultation';

      // 1. Backend dispatch to /pharmacy/prescriptions (PUT if editing within 24h, else POST)
      let createdPresId: number | null = editingPrescriptionId;
      const rxPayload = {
        tenantId: 1,
        patientId: Number(patId) || 1,
        doctorId: selectedDoctorId || currentUser?.doctorId || 1,
        encounterId: null,
        diagnosis: diagText,
        items: prescribeBasket.map(item => ({
          drugId: item.drugId && Number(item.drugId) > 0 ? Number(item.drugId) : null,
          drugName: item.drugName && item.drugName.trim().length > 0 ? item.drugName.trim() : null,
          route: item.route && item.route.trim().length > 0 ? item.route.trim() : null,
          dosage: item.dosage && item.dosage.trim().length > 0 ? item.dosage.trim() : null,
          frequency: item.frequency && item.frequency.trim().length > 0 ? item.frequency.trim() : null,
          duration: item.duration && item.duration.trim().length > 0 ? item.duration.trim() : null,
          quantity: item.qty !== '' && !isNaN(Number(item.qty)) && Number(item.qty) > 0 ? Math.round(Number(item.qty)) : null,
          instructions: item.instructions && item.instructions.trim().length > 0 ? item.instructions.trim() : item.drugName
        }))
      };
      try {
        if (editingPrescriptionId) {
          await api.put(`/pharmacy/prescriptions/${editingPrescriptionId}`, rxPayload);
        } else {
          const rxRes: any = await api.post('/pharmacy/prescriptions', rxPayload);
          const presId = rxRes?.prescriptionId || rxRes?.PrescriptionId || rxRes?.data?.prescriptionId || rxRes?.data?.PrescriptionId;
          if (presId && Number(presId) > 0) createdPresId = Number(presId);
        }
        await logAudit({
          tableName: 'Prescriptions',
          recordId: createdPresId || `RX-${patId}`,
          operation: editingPrescriptionId ? 'UPDATE_PRESCRIPTION' : 'CREATE_PRESCRIPTION',
          oldValues: null,
          newValues: { patientId: patId, doctorId: selectedDoctorId, diagnosis: diagText, items: prescribeBasket.map(i => ({ drug: i.drugName, qty: i.qty, dosage: i.dosage })) }
        });
      } catch (err) {
        console.warn('Backend prescription dispatch error:', err);
      }

      // 2. Add to billing invoice for newly created prescriptions
      if (!editingPrescriptionId) {
        try {
          const billedItems = prescribeBasket.map(b => ({
            itemType: 'Pharmacy',
            description: `${b.drugName} (${b.dosage || ''} - ${b.qty || 1} pcs)`.trim(),
            quantity: b.qty !== '' && !isNaN(Number(b.qty)) && Number(b.qty) > 0 ? Math.round(Number(b.qty)) : 1,
            unitPrice: Number(b.unitPrice) || 0,
            discount: 0,
            refId: createdPresId
          }));
          if (billedItems.length > 0) {
            await api.post('/billing/invoices', {
              tenantId: 1,
              patientId: Number(patId) || 1,
              doctorId: selectedDoctorId || currentUser?.doctorId || null,
              encounterId: null,
              createdBy: 1,
              items: billedItems
            }).catch(bErr => console.warn('Prescription billing invoice creation error:', bErr));
          }
        } catch (err) {
          console.warn('Prescription billing error:', err);
        }
      }

      // 3. Immediately reflect in 6. Medication Details (Prescriptions) of clinical entry area
      const mappedMedRows = prescribeBasket.map(b => ({
        drugName: b.drugName,
        dosage: b.dosage,
        qty: b.qty,
        frequency: b.frequency,
        duration: b.duration
      }));
      if (editingPrescriptionId) {
        setMedications(mappedMedRows);
        setHistoryPrescriptions(prev => prev.map((rx: any) =>
          Number(rx.id || rx.Id) === editingPrescriptionId
            ? { ...rx, items: prescribeBasket.map(b => ({ drugName: b.drugName, dosage: b.dosage, frequency: b.frequency, duration: b.duration, quantity: b.qty })) }
            : rx
        ));
      } else {
        setMedications(prev => [...prev, ...mappedMedRows]);
        setHistoryPrescriptions(prev => [
          {
            id: createdPresId || Date.now(),
            patientId: patId,
            prescribedAt: new Date().toISOString(),
            doctorName: certDoctorName,
            items: prescribeBasket.map(b => ({
              drugName: b.drugName,
              dosage: b.dosage,
              frequency: b.frequency,
              duration: b.duration,
              quantity: b.qty
            }))
          },
          ...prev
        ]);
      }

      // 5. Toast & Reset
      setOrderDispatchedToast(
        editingPrescriptionId
          ? `✓ Updated prescription (${prescribeBasket.length} medication(s)) for ${activePatient.name}!`
          : `✓ Successfully prescribed ${prescribeBasket.length} medication(s) for ${activePatient.name}! Live in Section 6 & Patient History.`
      );
      setTimeout(() => setOrderDispatchedToast(null), 5000);
      setPrescribeBasket([]);
      setEditingPrescriptionId(null);
      setShowPrescribeModal(false);

      if (shouldOpenPrintModal) {
        setShowPrescriptionSlipModal(true);
      }
    } catch (err) {
      console.error('Prescribe submit error:', err);
    } finally {
      setIsSubmittingPrescription(false);
    }
  };

  const handlePrescribeAndPrint = async () => {
    await handlePrescribeSubmit(true);
  };

  const handleIssueCertificateDirect = async (e: React.FormEvent) => {
    e.preventDefault();
    const newCert = {
      id: issuedCerts.length + 1,
      certNo: `HD-MC-${new Date().getFullYear()}-00${issuedCerts.length + 1}`,
      patientName: activePatient.name.toUpperCase(),
      cardNo: activePatient.mrn,
      age: activePatient.age,
      examinedOn: certExamDate,
      diagnosis: certDiagnosis || diagnosis || 'Dermatitis',
      recommendation: recommendation || '',
      daysExcused: daysExcused === '' ? 0 : Number(daysExcused),
      doctorName: certDoctorName,
      doctorTitle: certDoctorTitle
    };

    try {
      await api.post('/medicalcertificates', {
        tenantId: 1,
        patientId: activePatient.id,
        doctorId: selectedDoctorId,
        certificateType: 'Medical Certificate',
        diagnosisSummary: newCert.diagnosis,
        recommendation: newCert.recommendation,
        startDate: newCert.examinedOn,
        endDate: new Date(Date.now() + (Number(daysExcused) || 0) * 86400000).toISOString().split('T')[0],
        daysExcused: Number(daysExcused) || 0
      }).catch(() => {});
      await logAudit({
        tableName: 'MedicalCertificates',
        recordId: newCert.certNo || `CERT-${activePatient.id}`,
        operation: 'ISSUE_MEDICAL_CERTIFICATE',
        oldValues: null,
        newValues: { patientId: activePatient.id, patientName: activePatient.name, doctorName: certDoctorName, diagnosis: newCert.diagnosis, daysExcused, recommendation }
      });
    } catch (err) {
      console.error('Issue certificate error:', err);
    }

    setIssuedCerts([newCert, ...issuedCerts]);
    setExpandedCertId(newCert.id);
  };

  return (
    <div>
      {/* Print & UI CSS */}
      <style>{`
        input.no-spinners::-webkit-outer-spin-button,
        input.no-spinners::-webkit-inner-spin-button {
          -webkit-appearance: none;
          margin: 0;
        }
        input.no-spinners[type=number] {
          -moz-appearance: textfield;
        }
        @media print {
          body * { visibility: hidden; }
          #huderma-printable-certificate, #huderma-printable-certificate *,
          #huderma-printable-prescription, #huderma-printable-prescription * {
            visibility: visible;
          }
          #huderma-printable-certificate, #huderma-printable-prescription {
            position: absolute; left: 0; top: 0; width: 100%; margin: 0; padding: 24px;
            background: #ffffff !important; box-shadow: none !important; border: none !important;
          }
        }
      `}</style>

      {/* Toast Alert */}
      {orderDispatchedToast && (
        <div style={{ position: 'fixed', top: '20px', right: '20px', zIndex: 9999, padding: '12px 18px', borderRadius: '8px', background: '#059669', color: '#ffffff', boxShadow: '0 8px 24px rgba(0,0,0,0.18)', display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 600, fontSize: '0.85rem' }}>
          <CheckCircle size={18} /> {orderDispatchedToast}
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: (!isMobile) ? '290px 1fr' : '1fr', gap: '18px', alignItems: 'start' }}>

        {/* LEFT: DOCTOR'S ASSIGNED PATIENT QUEUE WITH DATE SELECTOR */}
        <div className="glass-panel" style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '12px', maxHeight: (isMobile && !showMobileQueue) ? 'auto' : '90vh', overflowY: 'auto' }}>
            
            {isMobile && (
              <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center' }}>
                <button
                  type="button"
                  onClick={() => setShowMobileQueue(!showMobileQueue)}
                  className="btn-secondary"
                  style={{ padding: '2px 8px', fontSize: '0.72rem' }}
                >
                  {showMobileQueue ? 'Hide Queue' : `View Queue (${patients.length})`}
                </button>
              </div>
            )}

            {(!isMobile || showMobileQueue) && (
              <>
                {/* Attending Doctor Selector & Patient Count */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', padding: '8px 10px', background: '#fdfcf9', borderRadius: '8px', border: '1px solid var(--border-color)' }}>
                  {isAdmin && availableDoctors.length > 1 ? (
                    <select
                      value={selectedDoctorId}
                      onChange={e => {
                        const newId = Number(e.target.value);
                        setSelectedDoctorId(newId);
                        try { localStorage.setItem('emr_selected_doctor_id', String(newId)); } catch {}
                        const doc = availableDoctors.find(d => d.id === newId);
                        if (doc) {
                          setCertDoctorName(doc.name);
                          setCertDoctorTitle(doc.specialization ? `${doc.specialization} Specialist` : 'Physician');
                        }
                      }}
                      style={{
                        flex: 1,
                        minWidth: 0,
                        padding: '5px 8px',
                        fontSize: '0.78rem',
                        fontWeight: 700,
                        color: 'var(--text-main)',
                        borderRadius: '6px',
                        border: '1px solid var(--border-color)',
                        background: '#ffffff',
                        cursor: 'pointer'
                      }}
                    >
                      {availableDoctors.map(d => (
                        <option key={d.id} value={d.id}>
                          {d.name} {d.specialization ? `(${d.specialization})` : ''}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <div style={{ flex: 1, minWidth: 0, fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#10b981', display: 'inline-block', flexShrink: 0 }}></span>
                      <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {availableDoctors.find(d => d.id === selectedDoctorId)?.name || availableDoctors[0]?.name || 'Attending Physician'}
                      </span>
                      {!isAdmin && (
                        <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: '3px', background: '#e2e8f0', padding: '2px 5px', borderRadius: '4px', fontWeight: 600, flexShrink: 0 }} title="Only administrators can switch the attending doctor queue">
                          <Lock size={10} />
                        </span>
                      )}
                    </div>
                  )}
                  <span style={{ fontSize: '0.7rem', color: '#0284c7', fontWeight: 700, whiteSpace: 'nowrap', flexShrink: 0 }}>
                    {patients.length} Patient{patients.length === 1 ? '' : 's'}
                  </span>
                </div>

                {/* Fancy Consultation Date Picker + Icon-Only Refresh */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <div
                    style={{
                      flex: 1,
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      padding: '7px 12px',
                      borderRadius: '10px',
                      background: 'linear-gradient(135deg, #f0f9ff 0%, #ffffff 100%)',
                      border: '1.5px solid #bae6fd',
                      boxShadow: '0 2px 6px rgba(2, 132, 199, 0.08)'
                    }}
                  >
                    <Calendar size={15} color="#0284c7" style={{ flexShrink: 0 }} />
                    <input
                      type="date"
                      value={consultDate}
                      onChange={e => setConsultDate(e.target.value)}
                      style={{
                        flex: 1,
                        border: 'none',
                        background: 'transparent',
                        fontSize: '0.8rem',
                        fontWeight: 700,
                        color: '#0369a1',
                        outline: 'none',
                        cursor: 'pointer',
                        padding: 0
                      }}
                    />
                  </div>
                  <button
                    type="button"
                    title="Refresh patient queue"
                    onClick={() => loadEmrPatients()}
                    className="btn-secondary"
                    style={{
                      width: '36px',
                      height: '36px',
                      padding: 0,
                      borderRadius: '10px',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                      border: '1.5px solid #bae6fd',
                      background: '#ffffff',
                      color: '#0284c7',
                      boxShadow: '0 2px 6px rgba(2, 132, 199, 0.08)'
                    }}
                  >
                    <RefreshCw size={15} />
                  </button>
                </div>

                {/* Assigned Patients List for Doctor */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  {patients.length === 0 ? (
                    <div style={{ padding: '18px 10px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.78rem', background: '#fdfcf9', borderRadius: '8px', border: '1px dashed var(--border-color)' }}>
                      No patients assigned to {certDoctorName} on {consultDate}.
                    </div>
                  ) : (
                    patients.map(p => {
                      const isSelected = activePatient?.id === p.id;
                      const isPaid = patientPaymentMap[p.id] === true;
                      // Selected takes blue, otherwise green/red based on payment
                      const bgColor = isSelected ? '#e0f2fe' : (isPaid ? '#f0fdf4' : '#fef2f2');
                      const borderColor = isSelected ? '#0284c7' : (isPaid ? '#86efac' : '#fca5a5');
                      const borderWidth = isSelected ? '1.5px' : '1px';
                      return (
                        <div
                          key={p.id}
                          onClick={() => {
                            setActivePatient(p);
                            if (isMobile) setShowMobileQueue(false);
                          }}
                          style={{
                            padding: '10px 12px',
                            borderRadius: '8px',
                            background: bgColor,
                            border: `${borderWidth} solid ${borderColor}`,
                            cursor: 'pointer',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            fontSize: '0.78rem',
                            transition: 'all 0.1s'
                          }}
                        >
                          <div>
                            <div style={{ fontWeight: 700, color: isSelected ? '#0369a1' : 'var(--text-main)' }}>
                              {p.name}
                            </div>
                            {p.visitType && (
                              <div style={{ fontSize: '0.67rem', fontWeight: 600, color: p.visitType === 'New' ? '#0369a1' : (p.visitType === 'Repeat' ? '#059669' : '#d97706'), marginTop: '1px' }}>
                                • {p.visitType} Visit
                              </div>
                            )}
                            {(p.isVip || (p.serviceName && p.serviceName.toLowerCase().includes('vip'))) && (
                              <div style={{ fontSize: '0.65rem', fontWeight: 800, color: '#7c3aed', marginTop: '2px', letterSpacing: '0.04em', display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                                <span style={{ background: 'linear-gradient(135deg, #7c3aed, #6366f1)', color: '#fff', padding: '1px 5px', borderRadius: '4px' }}>★ VIP</span>
                                {p.serviceName && <span style={{ color: '#6d28d9', fontSize: '0.62rem' }}>{p.serviceName}</span>}
                              </div>
                            )}
                            <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', fontFamily: 'monospace' }}>
                              {p.mrn}{p.age !== null && p.age !== undefined && p.age !== '' ? ` • ${p.age}y` : ''} {p.gender}
                            </div>
                          </div>
                          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '3px' }}>
                            <span className={isSelected ? 'badge badge-info' : 'badge badge-normal'} style={{ fontSize: '0.65rem' }}>
                              {isSelected ? 'Active' : 'Queued'}
                            </span>
                            <span style={{ fontSize: '0.62rem', fontWeight: 700, padding: '1px 5px', borderRadius: '4px', background: isPaid ? '#dcfce7' : '#fee2e2', color: isPaid ? '#166534' : '#991b1b' }}>
                              {isPaid ? '✓ PAID' : '✗ UNPAID'}
                            </span>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </>
            )}

            {isMobile && !showMobileQueue && activePatient && (
              <div style={{ padding: '10px 12px', background: '#e0f2fe', borderRadius: '8px', border: '1.5px solid #0284c7', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <div style={{ fontWeight: 700, color: '#0369a1', fontSize: '0.85rem' }}>Active: {activePatient.name}</div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{activePatient.mrn}{activePatient.age !== null && activePatient.age !== undefined && activePatient.age !== '' ? ` • ${activePatient.age}y` : ''} {activePatient.gender}</div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowMobileQueue(true)}
                  className="btn-secondary"
                  style={{ padding: '4px 10px', fontSize: '0.72rem' }}
                >
                  Switch Patient
                </button>
              </div>
            )}
          </div>

          {/* RIGHT: HEADER + SUB TABS + CLINICAL WORKSPACE */}
          <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', order: isMobile ? -1 : 0 }}>
            {headerContent}

            {/* Sub Tabs */}
            {/* isEditingClosed: if consultDate is before today, past-note editing is locked */}
            {(() => {
              const todayStr = new Date().toISOString().split('T')[0];
              const isEditingClosed = consultDate < todayStr;
              return (
                <div style={{ display: 'flex', gap: '8px', marginBottom: '16px', flexWrap: 'wrap', alignItems: 'center' }}>
                  <button onClick={() => setActiveSubTab('consultation')} className={activeSubTab === 'consultation' ? 'btn-primary' : 'btn-secondary'}>
                    <Stethoscope size={15} /> Consultation Note &amp; EMR
                  </button>
                  <button onClick={() => setActiveSubTab('cert')} className={activeSubTab === 'cert' ? 'btn-primary' : 'btn-secondary'}>
                    <Award size={15} /> Medical Certificates ({issuedCerts.length})
                  </button>
                  <button onClick={() => setActiveSubTab('history')} className={activeSubTab === 'history' ? 'btn-primary' : 'btn-secondary'}>
                    <History size={15} /> Patient History
                  </button>
                  <button onClick={() => setActiveSubTab('results')} className={activeSubTab === 'results' ? 'btn-primary' : 'btn-secondary'}>
                    <FlaskConical size={15} /> Lab Results
                  </button>
                  {isEditingClosed && activeSubTab === 'consultation' && (
                    <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: '6px', padding: '5px 10px', background: '#fef3c7', border: '1px solid #f59e0b', borderRadius: '6px', fontSize: '0.75rem', color: '#92400e', fontWeight: 600 }}>
                      <AlertTriangle size={13} color="#f59e0b" />
                      Past date — existing notes are read-only. You can still submit a new note.
                    </div>
                  )}
                </div>
              );
            })()}

            {/* ========================================================================= */}
            {/* 1. CONSULTATION VIEW (Chief Complaint, History, Exam, Diagnosis, Plan, Rx) */}
            {/* ========================================================================= */}
            {activeSubTab === 'consultation' && (
              <div className="glass-panel" style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
            
            {(() => {
              const todayStr = new Date().toISOString().split('T')[0];
              const isEditingClosed = consultDate < todayStr;
              const readOnlyStyle = isEditingClosed ? { background: '#f8f5ee', color: 'var(--text-muted)', cursor: 'not-allowed' } : {};
              return (
                <>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', borderBottom: '1px solid var(--border-color)', paddingBottom: '10px' }}>
                    <div>
                      <h3 style={{ fontSize: '1.05rem', fontWeight: 700 }}>
                        Clinical Note Entry — {activePatient?.name || 'No Patient Selected'}
                      </h3>
                      <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Card No: {activePatient?.mrn || 'N/A'}</span>
                    </div>

                    <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                      {isSaved && <span className="badge badge-normal"><CheckCircle size={11} /> Saved to Database</span>}
                      {!isEditingClosed && (
                        <button onClick={handleSaveConsultation} className="btn-primary">
                          <Save size={15} /> Save Consultation
                        </button>
                      )}
                      {isEditingClosed && (
                        <button onClick={handleSaveConsultation} className="btn-secondary" style={{ borderColor: '#f59e0b', color: '#92400e' }}>
                          <Save size={15} /> Submit New Note
                        </button>
                      )}
                      <button
                        onClick={handleReverseClinicalData}
                        disabled={isReversing}
                        className="btn-secondary"
                        style={{
                          borderColor: '#fca5a5',
                          color: '#b91c1c',
                          background: '#fff1f2',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '5px',
                          fontSize: '0.8rem'
                        }}
                        title="Delete / roll back clinical consultation data, orders, and certificates saved for this patient on this date"
                      >
                        <RotateCcw size={14} /> {isReversing ? 'Reversing...' : 'Reverse Clinical Data'}
                      </button>
                      <button
                        onClick={openPrescribeModal}
                        className="btn-primary"
                        style={{
                          fontWeight: 700,
                          fontSize: '0.8rem',
                          padding: '7px 12px',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '5px'
                        }}
                      >
                        <Pill size={14} /> + Prescribe
                      </button>
                      <button
                        onClick={() => setShowOrderModal(true)}
                        className="btn-primary"
                        style={{
                          fontWeight: 700,
                          fontSize: '0.8rem',
                          padding: '7px 12px',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '5px'
                        }}
                      >
                        <ShoppingCart size={14} /> Order
                      </button>
                    </div>
                  </div>

                  {isEditingClosed && (
                    <div style={{ padding: '8px 12px', background: '#fef3c7', border: '1px solid #f59e0b', borderRadius: '6px', fontSize: '0.78rem', color: '#92400e', fontWeight: 600 }}>
                      ⚠️ Viewing historical notes for <strong>{consultDate}</strong>. Existing notes are read-only. Clear fields below to submit a new note for this encounter date.
                    </div>
                  )}

                  {showDraftBanner && (
                    <div style={{ padding: '8px 12px', background: '#ecfdf5', border: '1px solid #10b981', borderRadius: '6px', fontSize: '0.78rem', color: '#065f46', fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '4px' }}>
                      <span>💾 Unsaved draft recovered from your previous session. Review and save when ready.</span>
                      <button onClick={() => setShowDraftBanner(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#065f46', fontSize: '1rem', fontWeight: 700 }}>✕</button>
                    </div>
                  )}

                  {/* FIELD 1: CHIEF COMPLAINT */}
                  <div>
                    <label style={{ fontSize: '0.78rem', color: '#0369a1', fontWeight: 700, display: 'block', marginBottom: '4px' }}>
                      1. Chief Complaint
                    </label>
                    <textarea
                      rows={2}
                      value={chiefComplaint}
                      onChange={e => !isEditingClosed && setChiefComplaint(e.target.value)}
                      readOnly={isEditingClosed}
                      style={isEditingClosed ? readOnlyStyle : {}}
                    />
                  </div>

                  {/* FIELD 2: HISTORY */}
                  <div>
                    <label style={{ fontSize: '0.78rem', color: '#0369a1', fontWeight: 700, display: 'block', marginBottom: '4px' }}>
                      2. History (HPI &amp; Past Medical History)
                    </label>
                    <textarea
                      rows={3}
                      value={history}
                      onChange={e => !isEditingClosed && setHistory(e.target.value)}
                      readOnly={isEditingClosed}
                      style={isEditingClosed ? readOnlyStyle : {}}
                    />
                  </div>

                  {/* FIELD 3: PHYSICAL EXAMINATION */}
                  <div>
                    <label style={{ fontSize: '0.78rem', color: '#0369a1', fontWeight: 700, display: 'block', marginBottom: '4px' }}>
                      3. Physical Examination
                    </label>
                    <textarea
                      rows={3}
                      value={physicalExam}
                      onChange={e => !isEditingClosed && setPhysicalExam(e.target.value)}
                      readOnly={isEditingClosed}
                      style={isEditingClosed ? readOnlyStyle : {}}
                    />
                  </div>

                  {/* FIELD 4: DIAGNOSIS & ICD-10 AUTOCOMPLETE */}
                  <div style={{ position: 'relative' }}>
                    <div style={{ display: 'grid', gridTemplateColumns: '140px 1fr auto', gap: '10px', alignItems: 'flex-end' }}>
                      <div>
                        <label style={{ fontSize: '0.78rem', color: '#0369a1', fontWeight: 700, display: 'block', marginBottom: '4px' }}>
                          ICD-10 Code
                        </label>
                        <input
                          type="text"
                          value={icdCode}
                          onChange={e => {
                            if (!isEditingClosed) {
                              setIcdCode(e.target.value);
                              const hits = searchIcd10(e.target.value);
                              setIcdSearchResults(hits);
                              setShowIcdDropdown(hits.length > 0);
                            }
                          }}
                          readOnly={isEditingClosed}
                          placeholder="e.g. L20.9"
                          style={{ fontFamily: 'monospace', fontWeight: 700, ...(isEditingClosed ? readOnlyStyle : {}) }}
                        />
                      </div>
                      <div>
                        <label style={{ fontSize: '0.78rem', color: '#0369a1', fontWeight: 700, display: 'block', marginBottom: '4px' }}>
                          4. Diagnosis (Clinical Assessment)
                        </label>
                        <input
                          type="text"
                          value={diagnosis}
                          onChange={e => {
                            if (!isEditingClosed) {
                              setDiagnosis(e.target.value);
                              setCertDiagnosis(e.target.value);
                              const hits = searchIcd10(e.target.value);
                              setIcdSearchResults(hits);
                              setShowIcdDropdown(hits.length > 0);
                            }
                          }}
                          onFocus={() => {
                            if (!isEditingClosed) {
                              const hits = searchIcd10(diagnosis || icdCode);
                              setIcdSearchResults(hits);
                              setShowIcdDropdown(true);
                            }
                          }}
                          readOnly={isEditingClosed}
                          placeholder="Search ICD-10 diagnosis (e.g., Atopic dermatitis, Eczema, Acne, Tinea...)"
                          required
                          style={isEditingClosed ? readOnlyStyle : {}}
                        />
                      </div>
                      {!isEditingClosed && (
                        <button
                          type="button"
                          onClick={() => {
                            const hits = searchIcd10('');
                            setIcdSearchResults(hits);
                            setShowIcdDropdown(!showIcdDropdown);
                          }}
                          className="btn-secondary"
                          style={{ padding: '8px 12px', fontSize: '0.75rem', height: '36px' }}
                          title="Browse ICD-10 Catalog"
                        >
                          <Search size={14} /> ICD-10
                        </button>
                      )}
                    </div>

                    {/* ICD-10 Search Popover Dropdown */}
                    {showIcdDropdown && !isEditingClosed && (
                      <div
                        style={{
                          position: 'absolute',
                          top: '100%',
                          left: 0,
                          right: 0,
                          zIndex: 200,
                          marginTop: '4px',
                          background: '#ffffff',
                          borderRadius: '8px',
                          boxShadow: '0 10px 25px rgba(0,0,0,0.18)',
                          border: '1.5px solid #0284c7',
                          maxHeight: '260px',
                          overflowY: 'auto'
                        }}
                      >
                        <div style={{ padding: '8px 12px', background: '#f0f9ff', borderBottom: '1px solid #bae6fd', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span style={{ fontSize: '0.72rem', fontWeight: 700, color: '#0369a1' }}>
                            ICD-10 Clinical Diagnostic Catalog ({icdSearchResults.length} matches)
                          </span>
                          <button
                            type="button"
                            onClick={() => setShowIcdDropdown(false)}
                            style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748b' }}
                          >
                            <X size={14} />
                          </button>
                        </div>
                        {icdSearchResults.length === 0 ? (
                          <div style={{ padding: '12px', textAlign: 'center', color: '#64748b', fontSize: '0.78rem' }}>
                            No matching ICD-10 codes found.
                          </div>
                        ) : (
                          icdSearchResults.map(item => (
                            <div
                              key={item.code}
                              onClick={() => {
                                setIcdCode(item.code);
                                setDiagnosis(`${item.description} [${item.code}]`);
                                setCertDiagnosis(item.description);
                                setShowIcdDropdown(false);
                              }}
                              style={{
                                padding: '8px 12px',
                                borderBottom: '1px solid #f1f5f9',
                                cursor: 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                fontSize: '0.78rem',
                                transition: 'background 0.1s'
                              }}
                              onMouseEnter={e => (e.currentTarget.style.background = '#f8fafc')}
                              onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
                            >
                              <div>
                                <span style={{ fontWeight: 800, color: '#0284c7', fontFamily: 'monospace', marginRight: '8px' }}>
                                  {item.code}
                                </span>
                                <span style={{ fontWeight: 600, color: 'var(--text-main)' }}>
                                  {item.description}
                                </span>
                              </div>
                              <div style={{ display: 'flex', gap: '5px', alignItems: 'center' }}>
                                {item.isChronic && (
                                  <span style={{ fontSize: '0.62rem', fontWeight: 700, padding: '1px 5px', borderRadius: '4px', background: '#fef3c7', color: '#b45309' }}>
                                    Chronic
                                  </span>
                                )}
                                <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)', background: '#f1f5f9', padding: '1px 6px', borderRadius: '4px' }}>
                                  {item.chapter}
                                </span>
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    )}
                  </div>

                  {/* FIELD 5: PLAN */}
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                      <label style={{ fontSize: '0.78rem', color: '#0369a1', fontWeight: 700 }}>
                        5. Plan &amp; Treatment Instructions
                      </label>
                      {!isEditingClosed && (
                        <button
                          type="button"
                          onClick={() => setShowFollowUpModal(true)}
                          className="btn-secondary"
                          style={{ padding: '3px 8px', fontSize: '0.72rem', display: 'flex', alignItems: 'center', gap: '4px' }}
                        >
                          <Calendar size={13} color="#0284c7" /> Schedule Follow-up Visit
                        </button>
                      )}
                    </div>
                    <textarea
                      rows={3}
                      value={plan}
                      onChange={e => !isEditingClosed && setPlan(e.target.value)}
                      readOnly={isEditingClosed}
                      style={isEditingClosed ? readOnlyStyle : {}}
                    />
                  </div>
                </>
              );
            })()}

            {/* FIELD 6: MEDICATION DETAILS (Drug Name, Dosage, Qty, Frequency, Duration) */}
            <div style={{ borderTop: '1px solid var(--border-color)', paddingTop: '12px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                <label style={{ fontSize: '0.78rem', color: '#0369a1', fontWeight: 700 }}>
                  6. Medication Details (Prescriptions)
                </label>
                <button
                  type="button"
                  onClick={openPrescribeModal}
                  className="btn-primary"
                  style={{ padding: '5px 12px', fontSize: '0.74rem', display: 'inline-flex', alignItems: 'center', gap: '5px', fontWeight: 700 }}
                >
                  <Pill size={14} /> + Prescribe Medications
                </button>
              </div>

              {/* Medication Table */}
              <table className="cms-table" style={{ marginBottom: '12px' }}>
                <thead>
                  <tr>
                    <th>Drug Name</th>
                    <th>Dosage</th>
                    <th>Qty</th>
                    <th>Frequency</th>
                    <th>Duration</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {medications.length === 0 ? (
                    <tr>
                      <td colSpan={6} style={{ textAlign: 'center', padding: '14px', color: 'var(--text-muted)', fontSize: '0.78rem', fontStyle: 'italic' }}>
                        No medications prescribed yet. Add below or click + Prescribe Medications.
                      </td>
                    </tr>
                  ) : (
                    medications.map((m, idx) => (
                      <tr key={idx}>
                        <td style={{ fontWeight: 700, color: 'var(--text-main)' }}>{m.drugName}</td>
                        <td>{m.dosage}</td>
                        <td style={{ fontWeight: 700 }}>{m.qty}</td>
                        <td>{m.frequency}</td>
                        <td>{m.duration}</td>
                        <td>
                          <button onClick={() => handleRemoveMedication(idx)} style={{ background: 'none', border: 'none', color: '#b91c1c', cursor: 'pointer' }}>
                            <Trash2 size={13} />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>

              {/* Inline Quick Medication Adder */}
              <div style={{ padding: '10px', background: '#fdfcf9', borderRadius: '8px', border: '1px solid var(--border-color)', display: 'grid', gridTemplateColumns: '1.4fr 1fr 70px 1.1fr 1fr auto', gap: '6px', alignItems: 'flex-end' }}>
                <div>
                  <label style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Drug Name</label>
                  <input type="text" value={newDrugName} onChange={e => setNewDrugName(e.target.value)} placeholder="Drug Name" />
                </div>
                <div>
                  <label style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Dosage</label>
                  <input type="text" value={newDosage} onChange={e => setNewDosage(e.target.value)} placeholder="Dosage" />
                </div>
                <div>
                  <label style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Qty</label>
                  <input type="number" min={1} value={newQty} onChange={e => setNewQty(parseInt(e.target.value) || 1)} />
                </div>
                <div>
                  <label style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Frequency</label>
                  <input type="text" value={newFreq} onChange={e => setNewFreq(e.target.value)} placeholder="Frequency" />
                </div>
                <div>
                  <label style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Duration</label>
                  <input type="text" value={newDuration} onChange={e => setNewDuration(e.target.value)} placeholder="Duration" />
                </div>
                <button onClick={handleAddMedication} className="btn-primary" style={{ padding: '7px 10px' }}>
                  <Plus size={14} /> Add
                </button>
              </div>
            </div>
          </div>
      )}

      {/* ========================================================================= */}
      {/* 2. MEDICAL CERTIFICATES (Vertically Expandable Accordion & Direct Issue)  */}
      {/* ========================================================================= */}
      {activeSubTab === 'cert' && (
        <div style={{ display: 'grid', gridTemplateColumns: '360px 1fr', gap: '20px' }}>
          
          {/* Direct Issue Form */}
          <div className="glass-panel" style={{ padding: '20px' }}>
            <h3 style={{ fontSize: '1rem', fontWeight: 700, marginBottom: '14px', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Award size={16} color="#c89345" /> Issue New Certificate
            </h3>

            <form onSubmit={handleIssueCertificateDirect} style={{ display: 'flex', flexDirection: 'column', gap: '11px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                <div>
                  <label style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 600 }}>Card No. (MRN)</label>
                  <input type="text" value={activePatient?.mrn} readOnly style={{ background: '#f5f2eb', fontWeight: 600 }} />
                </div>
                <div>
                  <label style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 600 }}>Age</label>
                  <input type="number" value={activePatient?.age} readOnly style={{ background: '#f5f2eb', fontWeight: 600 }} />
                </div>
              </div>

              <div>
                <label style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 600 }}>Patient Full Name</label>
                <input type="text" value={activePatient?.name} readOnly style={{ background: '#f5f2eb', fontWeight: 700, textTransform: 'uppercase' }} />
              </div>

              <div>
                <label style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 600 }}>Examined On (Date)</label>
                <input type="date" value={certExamDate} onChange={e => setCertExamDate(e.target.value)} required />
              </div>

              <div>
                <label style={{ fontSize: '0.72rem', color: '#0369a1', fontWeight: 700 }}>Diagnosis (Auto from Consultation)</label>
                <textarea
                  rows={2}
                  value={certDiagnosis || diagnosis}
                  onChange={e => setCertDiagnosis(e.target.value)}
                  placeholder="Diagnosis summary"
                  required
                />
              </div>

              <div>
                <label style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 600 }}>Dr's Recommendation</label>
                <textarea
                  rows={2}
                  value={recommendation}
                  onChange={e => setRecommendation(e.target.value)}
                  placeholder="Clinical recommendation (optional)"
                />
              </div>

              <div>
                <label style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 600 }}>Rest Recommended (Days)</label>
                <input
                  type="number"
                  value={daysExcused}
                  onChange={e => {
                    const val = e.target.value;
                    if (val === '') setDaysExcused('');
                    else setDaysExcused(Math.max(0, parseInt(val) || 0));
                  }}
                  min={0}
                  placeholder="0 (or leave blank)"
                  style={{
                    MozAppearance: 'textfield'
                  }}
                  className="no-spinners"
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                <div>
                  <label style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 600 }}>Attending Doctor {!isAdmin && '(Locked)'}</label>
                  <input
                    type="text"
                    value={certDoctorName}
                    onChange={e => { if (isAdmin) setCertDoctorName(e.target.value); }}
                    readOnly={!isAdmin}
                    style={{ background: !isAdmin ? '#f1f5f9' : '#ffffff', cursor: !isAdmin ? 'not-allowed' : 'text' }}
                    required
                  />
                </div>
                <div>
                  <label style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 600 }}>Designation {!isAdmin && '(Locked)'}</label>
                  <input
                    type="text"
                    value={certDoctorTitle}
                    onChange={e => { if (isAdmin) setCertDoctorTitle(e.target.value); }}
                    readOnly={!isAdmin}
                    style={{ background: !isAdmin ? '#f1f5f9' : '#ffffff', cursor: !isAdmin ? 'not-allowed' : 'text' }}
                  />
                </div>
              </div>

              <button
                type="submit"
                className="btn-primary"
                style={{
                  justifyContent: 'center',
                  marginTop: '8px',
                  padding: '9px',
                  fontWeight: 700
                }}
              >
                <Award size={15} /> Save &amp; Issue Certificate
              </button>
            </form>
          </div>

          {/* Vertically Expandable Previous Medical Certificates Accordion */}
          <div className="glass-panel" style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border-color)', paddingBottom: '10px' }}>
              <div>
                <h3 style={{ fontSize: '1rem', fontWeight: 700 }}>Previously Issued Certificates for {activePatient?.name}</h3>
                <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Click any certificate below to expand full sheet & print</span>
              </div>
            </div>

            {issuedCerts.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '30px', color: 'var(--text-muted)', fontSize: '0.82rem' }}>
                No medical certificates recorded for this patient. Issue one using the form on the left or via the Order Hub.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {issuedCerts.map(c => {
                  const isExpanded = expandedCertId === c.id;
                  return (
                    <div
                      key={c.id}
                      style={{
                        border: '1px solid var(--border-color)',
                        borderRadius: '8px',
                        overflow: 'hidden',
                        background: '#ffffff',
                        transition: 'all 0.15s ease'
                      }}
                    >
                      {/* Accordion Card Header */}
                      <div
                        onClick={() => setExpandedCertId(isExpanded ? null : c.id)}
                        style={{
                          padding: '12px 16px',
                          background: isExpanded ? '#fbf8f2' : '#ffffff',
                          cursor: 'pointer',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          borderBottom: isExpanded ? '1px solid var(--border-color)' : 'none'
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                          <Award size={18} color="#c89345" />
                          <div>
                            <div style={{ fontWeight: 700, fontSize: '0.85rem', color: 'var(--text-main)' }}>
                              {c.certNo} • {c.examinedOn}
                            </div>
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                              <strong>Dx:</strong> {c.diagnosis} • <strong>Rest:</strong> {c.daysExcused} Days
                            </div>
                          </div>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <button
                            onClick={e => {
                              e.stopPropagation();
                              setShowPrintModal(c);
                            }}
                            className="btn-secondary"
                            style={{ padding: '3px 8px', fontSize: '0.72rem' }}
                          >
                            <Printer size={12} /> Print PDF
                          </button>
                          {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                        </div>
                      </div>

                      {/* Accordion Expanded Official Huderma View */}
                      {isExpanded && (
                        <div style={{ padding: '24px 28px', background: '#ffffff', borderTop: '1px solid #f0eae1' }}>
                          <div
                            style={{
                              border: '1px solid #e5dfd5',
                              borderRadius: '8px',
                              padding: '28px 32px',
                              color: '#1c1917',
                              fontFamily: "'Plus Jakarta Sans', Arial, sans-serif"
                            }}
                          >
                            {/* Logo left + Bilingual Header centered */}
                            <div style={{ display: 'flex', flexDirection: 'row', alignItems: 'center', marginBottom: '20px', borderBottom: '1.5px solid #f0eae1', paddingBottom: '16px', gap: '16px' }}>
                              {/* Left: Logo */}
                              <div style={{ width: '130px', flexShrink: 0 }}>
                                <img src="/huderma_logo.png" alt="Huderma" style={{ width: '100%', maxHeight: '60px', objectFit: 'contain' }} />
                                <div style={{ fontSize: '0.6rem', color: '#c89345', fontWeight: 700, letterSpacing: '0.15em', marginTop: '2px', textAlign: 'center' }}>
                                  LOVE YOUR SKIN
                                </div>
                              </div>

                              {/* Center: Clinic Details */}
                              <div style={{ flex: 1, textAlign: 'center', paddingRight: '130px' }}>
                                <div style={{ fontSize: '1.05rem', fontWeight: 800, color: '#c89345' }}>Huderma Dermatology Specialty Clinic</div>
                                <div style={{ fontSize: '0.96rem', fontWeight: 800, color: '#c89345', marginBottom: '4px' }}>ሁደርማ የቆዳ ልዩ ክሊኒክ</div>
                                <div style={{ fontSize: '0.72rem', color: '#44403c', display: 'flex', gap: '10px', flexWrap: 'wrap', justifyContent: 'center' }}>
                                  <span>Kirkos Sub City, Woreda 01, H. No. 062</span>
                                  <span>•</span>
                                  <span>Tel: +251 949 74 44 44 / +251 949 54 44 44</span>
                                  <span>•</span>
                                  <span>hudermacare@gmail.com</span>
                                </div>
                              </div>
                            </div>

                            <div style={{ textAlign: 'center', margin: '18px 0 16px' }}>
                              <h3 style={{ fontSize: '1.15rem', fontWeight: 800, textDecoration: 'underline', color: '#000' }}>
                                Medical Certificate
                              </h3>
                            </div>

                            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', fontSize: '0.82rem' }}>
                              <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr', gap: '18px' }}>
                                <div style={{ display: 'flex', alignItems: 'flex-end', gap: '8px' }}>
                                  <span style={{ fontWeight: 600 }}>Card No.</span>
                                  <span style={{ flex: 1, borderBottom: '1.5px dashed #000', fontWeight: 700, fontFamily: 'monospace' }}>
                                    {c.cardNo}
                                  </span>
                                </div>
                                <div style={{ display: 'flex', alignItems: 'flex-end', gap: '8px' }}>
                                  <span style={{ fontWeight: 600 }}>Age</span>
                                  <span style={{ flex: 1, borderBottom: '1.5px dashed #000', fontWeight: 700 }}>
                                    {c.age}
                                  </span>
                                </div>
                              </div>

                              <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr', gap: '18px' }}>
                                <div style={{ display: 'flex', alignItems: 'flex-end', gap: '8px' }}>
                                  <span style={{ fontWeight: 600 }}>Fullname</span>
                                  <span style={{ flex: 1, borderBottom: '1.5px dashed #000', fontWeight: 800, textTransform: 'uppercase' }}>
                                    {c.patientName}
                                  </span>
                                </div>
                                <div style={{ display: 'flex', alignItems: 'flex-end', gap: '8px' }}>
                                  <span style={{ fontWeight: 600 }}>Examined on</span>
                                  <span style={{ flex: 1, borderBottom: '1.5px dashed #000', fontWeight: 600 }}>
                                    {c.examinedOn}
                                  </span>
                                </div>
                              </div>

                              <div style={{ display: 'flex', alignItems: 'flex-end', gap: '8px' }}>
                                <span style={{ fontWeight: 600 }}>Diagnosis</span>
                                <span style={{ flex: 1, borderBottom: '1.5px dashed #000', fontWeight: 700 }}>
                                  {c.diagnosis}
                                </span>
                              </div>

                              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                <span style={{ fontWeight: 600 }}>Dr's Recommendation</span>
                                <div style={{ borderBottom: '1.5px dashed #000', padding: '0 4px 2px', fontWeight: 600 }}>
                                  {c.recommendation}
                                </div>
                              </div>

                              <div style={{ display: 'flex', alignItems: 'flex-end', gap: '8px' }}>
                                <span style={{ fontWeight: 600 }}>Rest Recommended</span>
                                <span style={{ width: '60px', borderBottom: '1.5px dashed #000', fontWeight: 800, textAlign: 'center' }}>
                                  {c.daysExcused}
                                </span>
                                <span style={{ fontWeight: 600 }}>Days</span>
                              </div>
                            </div>

                            <div style={{ marginTop: '28px' }}>
                              <div style={{ fontWeight: 800, fontSize: '0.88rem' }}>{c.doctorName}</div>
                              <div style={{ fontSize: '0.75rem', color: '#57534e' }}>{c.doctorTitle}</div>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 3. PATIENT COMPREHENSIVE EHR & HISTORY (Real Notes, Labs, Rx, Invoices)   */}
      {/* ========================================================================= */}
      {activeSubTab === 'history' && (
        <div className="glass-panel" style={{ padding: '20px' }}>
          
          {/* Header & Filter Chips */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', flexWrap: 'wrap', gap: '10px' }}>
            <div>
              <h3 style={{ fontSize: '1.05rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '7px' }}>
                <History color="#0284c7" size={18} /> Comprehensive Medical Record & History — {activePatient?.name}
              </h3>
              <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Card No: {activePatient?.mrn}</span>
            </div>

            <div style={{ display: 'flex', gap: '5px', flexWrap: 'wrap' }}>
              {[
                { key: 'ALL', label: 'All Records' },
                { key: 'NOTES', label: `Consultations (${historyEncounters.length})` },
                { key: 'LABS', label: `Lab Orders (${historyLabOrders.length})` },
                { key: 'PROCEDURES', label: `Procedures (${historyProcedures.length})` },
                { key: 'RX', label: `Prescriptions (${historyPrescriptions.length})` },
                { key: 'CERTS', label: `Certificates (${issuedCerts.length})` },
                { key: 'BILLING', label: `Invoices (${historyInvoices.length})` },
                { key: 'RADIOLOGY', label: `Radiology & PACS (${radiologyStudies.length})` }
              ].map(f => (
                <button
                  key={f.key}
                  onClick={() => setHistoryFilter(f.key as any)}
                  className="btn-secondary"
                  style={{
                    padding: '4px 8px',
                    fontSize: '0.72rem',
                    background: historyFilter === f.key ? '#0284c7' : undefined,
                    color: historyFilter === f.key ? '#ffffff' : undefined,
                    borderColor: historyFilter === f.key ? '#0284c7' : undefined
                  }}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {loadingHistory ? (
            <div style={{ textAlign: 'center', padding: '30px', color: 'var(--text-muted)' }}>
              <Loader2 size={20} className="animate-spin" style={{ margin: '0 auto 6px' }} />
              Fetching clinical history records...
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>

              {/* Date-grouped chronological history */}
              {(() => {
                // Build unified flat list of all history items with a sortable date
                const allItems: { date: string; sortKey: number; type: string; node: any }[] = [];

                if (historyFilter === 'ALL' || historyFilter === 'NOTES') {
                  historyEncounters.forEach((enc, idx) => {
                    const d = enc.encounterDate ? String(enc.encounterDate).split('T')[0] : '0000-00-00';
                    allItems.push({ date: d, sortKey: new Date(d).getTime() || 0, type: 'NOTE', node: enc });
                  });
                }
                if (historyFilter === 'ALL' || historyFilter === 'LABS') {
                  historyLabOrders.forEach((lab, idx) => {
                    const d = lab.orderDate ? String(lab.orderDate).split('T')[0] : '0000-00-00';
                    allItems.push({ date: d, sortKey: new Date(d).getTime() || 0, type: 'LAB', node: lab });
                  });
                }
                if (historyFilter === 'ALL' || historyFilter === 'RX') {
                  historyPrescriptions.forEach((rx, idx) => {
                    const d = rx.prescribedAt ? String(rx.prescribedAt).split('T')[0] : '0000-00-00';
                    allItems.push({ date: d, sortKey: new Date(d).getTime() || 0, type: 'RX', node: rx });
                  });
                }
                if (historyFilter === 'ALL' || historyFilter === 'PROCEDURES') {
                  historyProcedures.forEach((proc: any, idx: number) => {
                    const d = proc.createdAt ? String(proc.createdAt).split('T')[0] : '0000-00-00';
                    allItems.push({ date: d, sortKey: new Date(d).getTime() || 0, type: 'PROC', node: proc });
                  });
                }
                if (historyFilter === 'ALL' || historyFilter === 'CERTS') {
                  issuedCerts.forEach((cert, idx) => {
                    const d = cert.examinedOn || '0000-00-00';
                    allItems.push({ date: d, sortKey: new Date(d).getTime() || 0, type: 'CERT', node: cert });
                  });
                }
                if (historyFilter === 'ALL' || historyFilter === 'BILLING') {
                  historyInvoices.forEach((inv, idx) => {
                    const d = inv.createdAt ? String(inv.createdAt).split('T')[0] : (inv.invoiceDate ? String(inv.invoiceDate).split('T')[0] : '0000-00-00');
                    allItems.push({ date: d, sortKey: new Date(d).getTime() || 0, type: 'INV', node: inv });
                  });
                }
                if (historyFilter === 'ALL' || historyFilter === 'RADIOLOGY') {
                  radiologyStudies.forEach((study, idx) => {
                    const d = study.studyDate ? String(study.studyDate).split('T')[0] : '0000-00-00';
                    allItems.push({ date: d, sortKey: new Date(d).getTime() || 0, type: 'RAD', node: study });
                  });
                }

                // Sort descending by date
                allItems.sort((a, b) => b.sortKey - a.sortKey);

                // Group by date string
                const grouped: { [date: string]: typeof allItems } = {};
                allItems.forEach(item => {
                  if (!grouped[item.date]) grouped[item.date] = [];
                  grouped[item.date].push(item);
                });
                const dates = Object.keys(grouped).sort((a, b) => new Date(b).getTime() - new Date(a).getTime());

                if (dates.length === 0) {
                  return (
                    <div style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                      No history records found.
                    </div>
                  );
                }

                return dates.map(date => (
                  <div key={date} style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {/* Date header */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', margin: '4px 0 2px' }}>
                      <span style={{ fontWeight: 700, fontSize: '0.8rem', color: '#0369a1', background: '#e0f2fe', padding: '2px 10px', borderRadius: '20px', whiteSpace: 'nowrap' }}>
                        {new Date(date).toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' })}
                      </span>
                      <div style={{ flex: 1, height: '1px', background: '#e2e8f0' }} />
                    </div>

                    {/* Items for this date */}
                    {grouped[date].map((item, i) => {
                      if (item.type === 'NOTE') {
                        const enc = item.node;
                        return (
                          <div key={`note-${i}`} style={{ padding: '12px 14px', borderRadius: '8px', background: '#fdfcf9', border: '1px solid var(--border-color)', marginLeft: '8px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '5px' }}>
                              <span className="badge badge-info" style={{ fontSize: '0.67rem' }}>Consultation Note</span>
                              <strong style={{ fontSize: '0.8rem' }}>{enc.doctorName || 'Dr.'}</strong>
                            </div>
                            {enc.chiefComplaint && <div style={{ fontSize: '0.78rem', marginBottom: '2px' }}><strong>Chief Complaint:</strong> {enc.chiefComplaint}</div>}
                            {enc.historyOfIllness && <div style={{ fontSize: '0.78rem', marginBottom: '2px' }}><strong>History:</strong> {enc.historyOfIllness}</div>}
                            {enc.physicalExam && <div style={{ fontSize: '0.78rem', marginBottom: '2px' }}><strong>Physical Exam:</strong> {enc.physicalExam}</div>}
                            {enc.assessment && <div style={{ fontSize: '0.78rem', marginBottom: '2px', color: '#0369a1' }}><strong>Diagnosis:</strong> {enc.assessment}</div>}
                            {(enc.soapPlan || enc.plan || enc.Plan) && <div style={{ fontSize: '0.78rem', color: '#059669' }}><strong>Plan:</strong> {enc.soapPlan || enc.plan || enc.Plan}</div>}
                          </div>
                        );
                      }

                      if (item.type === 'LAB') {
                        const lab = item.node;
                        const orderResults = patientLabResults.filter(r =>
                          (r.orderNumber && lab.orderNumber && (r.orderNumber === lab.orderNumber || String(r.orderNumber) === String(lab.orderNumber))) ||
                          (r.orderId && lab.id && Number(r.orderId) === Number(lab.id))
                        );
                        return (
                          <div key={`lab-${i}`} style={{ borderRadius: '8px', background: '#f0fdf4', border: '1px solid #bbf7d0', overflow: 'hidden', marginLeft: '8px' }}>
                            <div style={{ padding: '8px 12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '6px' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                <span className="badge badge-normal" style={{ fontSize: '0.67rem' }}>Lab #{lab.orderNumber || lab.id}</span>
                                <span style={{ fontWeight: 700, fontSize: '0.8rem' }}>{lab.clinicalInfo || 'Lab Order'}</span>
                              </div>
                              <span style={{ fontSize: '0.7rem', padding: '2px 8px', borderRadius: '4px', fontWeight: 700,
                                background: lab.statusName === 'Completed' || lab.statusName === 'Verified' || lab.statusName === 'Approved' ? '#dcfce7' : '#fef3c7',
                                color: lab.statusName === 'Completed' || lab.statusName === 'Verified' || lab.statusName === 'Approved' ? '#166534' : '#92400e' }}>
                                {lab.statusName || 'Processing'}
                              </span>
                            </div>
                            {orderResults.length > 0 && (
                              <div style={{ padding: '6px 12px 10px', fontSize: '0.75rem' }}>
                                {orderResults.slice(0, 3).map((r: any, ri: number) => (
                                  <span key={ri} style={{ marginRight: '12px', color: 'var(--text-muted)' }}>
                                    {r.testName}: <strong style={{ color: 'var(--text-main)' }}>{r.numericValue || '—'} {r.unit}</strong>
                                    {r.flag && r.flag !== 'Normal' && <span style={{ color: r.flag.includes('H') ? '#dc2626' : '#2563eb', fontWeight: 700 }}> {r.flag}</span>}
                                  </span>
                                ))}
                                {orderResults.length > 3 && <span style={{ color: 'var(--text-muted)', fontSize: '0.7rem' }}>+{orderResults.length - 3} more</span>}
                              </div>
                            )}
                          </div>
                        );
                      }

                      if (item.type === 'RX') {
                        const rx = item.node;
                        return (
                          <div key={`rx-${i}`} style={{ padding: '10px 14px', borderRadius: '8px', background: '#f5f3ff', border: '1px solid #ddd6fe', marginLeft: '8px' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                              <span className="badge badge-warning" style={{ fontSize: '0.67rem' }}>Prescription #{rx.id}</span>
                            </div>
                            {(rx.items || []).map((it: any, ii: number) => (
                              <div key={ii} style={{ fontSize: '0.78rem', fontWeight: 600 }}>• {it.drugName} ({it.dosage} — {it.frequency} × {it.duration})</div>
                            ))}
                          </div>
                        );
                      }

                      if (item.type === 'PROC') {
                        const proc = item.node;
                        const statusColor = proc.statusName === 'Completed' ? '#059669' : proc.statusName === 'Cancelled' ? '#dc2626' : '#0284c7';
                        return (
                          <div key={`proc-${i}`} style={{ padding: '10px 14px', borderRadius: '8px', background: '#fdf4ff', border: '1px solid #e9d5ff', marginLeft: '8px' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '3px' }}>
                              <span style={{ fontSize: '0.68rem', fontWeight: 800, background: '#6d28d9', color: '#fff', padding: '2px 8px', borderRadius: '4px' }}>Procedure</span>
                              <span style={{ fontSize: '0.72rem', fontWeight: 700, color: statusColor }}>● {proc.statusName || 'Ordered'}</span>
                            </div>
                            <div style={{ fontWeight: 700, fontSize: '0.83rem' }}>{proc.procedureName || proc.ProcedureName || 'Clinical Procedure'}</div>
                            {(proc.clinicalNotes || proc.ClinicalNotes) && <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)', marginTop: '2px' }}>Note: {proc.clinicalNotes || proc.ClinicalNotes}</div>}
                          </div>
                        );
                      }

                      if (item.type === 'CERT') {
                        const cert = item.node;
                        return (
                          <div key={`cert-${i}`} style={{ padding: '10px 14px', borderRadius: '8px', background: '#fffbeb', border: '1px solid #fef3c7', marginLeft: '8px' }}>
                            <span className="badge badge-info" style={{ fontSize: '0.67rem', background: '#c89345', color: '#fff' }}>Medical Certificate {cert.certNo}</span>
                            <div style={{ fontWeight: 700, fontSize: '0.8rem', marginTop: '4px' }}>Dx: {cert.diagnosis} ({cert.daysExcused} Days Excused)</div>
                            <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>{cert.recommendation}</div>
                          </div>
                        );
                      }

                      if (item.type === 'INV') {
                        const inv = item.node;
                        return (
                          <div key={`inv-${i}`} style={{ padding: '10px 14px', borderRadius: '8px', background: '#fdfcf9', border: '1px solid var(--border-color)', marginLeft: '8px' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                              <span className="badge badge-normal" style={{ fontSize: '0.67rem' }}>Invoice #{inv.invoiceNo || inv.id}</span>
                              <strong style={{ fontSize: '0.85rem', color: '#0369a1' }}>Br {(inv.totalAmount || inv.total || 0).toFixed(2)}</strong>
                            </div>
                            <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)', marginTop: '2px' }}>Status: {inv.statusName || inv.status || 'Issued'} • Paid: Br {(inv.paidAmount || inv.paid || 0).toFixed(2)}</div>
                          </div>
                        );
                      }

                      if (item.type === 'RAD') {
                        const study = item.node;
                        return (
                          <div key={`rad-${i}`} style={{ padding: '10px 14px', borderRadius: '8px', background: '#f8fafc', border: '1.5px solid #cbd5e1', marginLeft: '8px' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                <span className="badge badge-info" style={{ fontSize: '0.68rem', fontWeight: 800 }}>{study.modalityCode || 'CR'}</span>
                                <strong style={{ fontSize: '0.83rem' }}>{study.studyType} — {study.bodyPart}</strong>
                              </div>
                              <button onClick={() => setSelectedDicomStudy(study)} className="btn-primary" style={{ padding: '3px 10px', fontSize: '0.72rem' }}>
                                <Eye size={12} /> View
                              </button>
                            </div>
                            {study.impression && <div style={{ fontSize: '0.73rem', color: '#0369a1', marginTop: '4px' }}><strong>Impression:</strong> {study.impression}</div>}
                          </div>
                        );
                      }

                      return null;
                    })}
                  </div>
                ));
              })()}            </div>
          )}
        </div>
      )}

      {/* DICOM PACS Viewer Modal */}
      {selectedDicomStudy && (
        <RadiologyViewerModal
          study={selectedDicomStudy}
          onClose={() => setSelectedDicomStudy(null)}
        />
      )}


      {/* ========================================================================= */}
      {/* 4. RESULTS TAB (Lab Results, chronological)                               */}
      {/* ========================================================================= */}
      {activeSubTab === 'results' && (
        <div className="glass-panel" style={{ padding: '18px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px', borderBottom: '1px solid var(--border-color)', paddingBottom: '10px' }}>
            <div>
              <h3 style={{ fontSize: '1rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '6px' }}>
                <FlaskConical size={16} color="#0284c7" /> Lab Results
              </h3>
              <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                Patient: {activePatient?.name} — {activePatient?.mrn} | Chronological (newest first)
              </span>
            </div>
            <button onClick={loadPatientResults} className="btn-secondary" style={{ padding: '5px 10px', fontSize: '0.75rem' }}>
              <FlaskConical size={13} /> Refresh Results
            </button>
          </div>

          {loadingResults ? (
            <div style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)' }}>
              <Loader2 size={24} className="animate-spin" style={{ margin: '0 auto 8px' }} />
              Loading results...
            </div>
          ) : patientLabResults.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)' }}>
              <FlaskConical size={36} style={{ margin: '0 auto 10px', opacity: 0.3 }} />
              <div style={{ fontWeight: 600 }}>No laboratory results found for {activePatient?.name}</div>
              <div style={{ fontSize: '0.78rem', marginTop: '4px' }}>Results will appear here once lab tests are completed and verified.</div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {patientLabResults.map((r, idx) => {
                const subtests = extractSubtests(r);
                const hasSubtests = subtests.length > 0;
                const flagColor = r.flag === 'H' || r.flag === 'HH' ? '#dc2626' :
                                  r.flag === 'L' || r.flag === 'LL' ? '#2563eb' : '#059669';
                const entryDate = r.enteredAt ? new Date(r.enteredAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
                const entryTime = r.enteredAt ? new Date(r.enteredAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '';

                if (!hasSubtests) {
                  // Standalone test without subtests: display result directly with the test itself
                  return (
                    <div
                      key={idx}
                      style={{
                        padding: '12px 14px',
                        borderRadius: '8px',
                        background: r.isCritical ? '#fef2f2' : '#fdfcf9',
                        border: `1px solid ${r.isCritical ? '#fca5a5' : 'var(--border-color)'}`,
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: '12px'
                      }}
                    >
                      <div style={{ flex: 1 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '3px' }}>
                          <span style={{ fontWeight: 700, fontSize: '0.88rem', color: 'var(--text-main)' }}>{r.testName}</span>
                          {r.isCritical && <span className="badge badge-critical" style={{ fontSize: '0.62rem' }}>⚠ CRITICAL</span>}
                          {r.isVerified && <span className="badge badge-normal" style={{ fontSize: '0.62rem' }}>✓ Verified</span>}
                        </div>
                        <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                          {r.orderNumber} • {entryDate} {entryTime}
                        </div>
                        {r.referenceRange && (
                          <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                            Ref: {r.referenceRange}
                          </div>
                        )}
                      </div>
                      <div style={{ textAlign: 'right', minWidth: '80px' }}>
                        <div style={{ fontSize: '1.1rem', fontWeight: 800, color: r.flag ? flagColor : 'var(--text-main)' }}>
                          {r.numericValue || '—'} {r.unit}
                        </div>
                        {r.flag && (
                          <div style={{ fontSize: '0.72rem', fontWeight: 700, color: flagColor }}>
                            {r.flag === 'H' ? '↑ HIGH' : r.flag === 'HH' ? '↑↑ CRITICAL HIGH' : r.flag === 'L' ? '↓ LOW' : r.flag === 'LL' ? '↓↓ CRITICAL LOW' : r.flag}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                }

                // Has subtests / parameters: Show test header, and indented subtests underneath
                return (
                  <div
                    key={idx}
                    style={{
                      borderRadius: '8px',
                      background: '#ffffff',
                      border: '1px solid #cbd5e1',
                      overflow: 'hidden',
                      boxShadow: '0 1px 3px rgba(0,0,0,0.05)'
                    }}
                  >
                    <div style={{
                      padding: '10px 14px',
                      background: '#f8fafc',
                      borderBottom: '1px solid #e2e8f0',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center'
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <FlaskConical size={16} color="#0284c7" />
                        <div>
                          <span style={{ fontWeight: 700, fontSize: '0.9rem', color: 'var(--text-main)' }}>{r.testName}</span>
                          <span style={{ marginLeft: '8px', fontSize: '0.68rem', padding: '2px 7px', borderRadius: '4px', background: '#e0f2fe', color: '#0369a1', fontWeight: 600 }}>
                            Panel ({subtests.length} parameters)
                          </span>
                        </div>
                        {r.isCritical && <span className="badge badge-critical" style={{ fontSize: '0.62rem' }}>⚠ CRITICAL</span>}
                        {r.isVerified && <span className="badge badge-normal" style={{ fontSize: '0.62rem' }}>✓ Verified</span>}
                      </div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                        {r.orderNumber} • {entryDate} {entryTime}
                      </div>
                    </div>

                    <div style={{ padding: '8px 12px' }}>
                      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.75rem' }}>
                        <thead>
                          <tr style={{ background: '#f1f5f9', color: '#475569' }}>
                            <th style={{ padding: '6px 10px', textAlign: 'left', fontWeight: 600, borderRadius: '4px 0 0 4px' }}>Subtest / Parameter</th>
                            <th style={{ padding: '6px 10px', textAlign: 'center', fontWeight: 600 }}>Result Value</th>
                            <th style={{ padding: '6px 10px', textAlign: 'center', fontWeight: 600 }}>Unit</th>
                            <th style={{ padding: '6px 10px', textAlign: 'center', fontWeight: 600 }}>Reference Range</th>
                            <th style={{ padding: '6px 10px', textAlign: 'center', fontWeight: 600, borderRadius: '0 4px 4px 0' }}>Flag</th>
                          </tr>
                        </thead>
                        <tbody>
                          {subtests.map((st, si) => {
                            const stFlagColor = st.flag === 'H' || st.flag === 'HH' || st.flag?.toLowerCase().includes('high') ? '#dc2626' :
                                                st.flag === 'L' || st.flag === 'LL' || st.flag?.toLowerCase().includes('low') ? '#2563eb' : '#059669';
                            return (
                              <tr key={si} style={{ borderBottom: si === subtests.length - 1 ? 'none' : '1px solid #f1f5f9' }}>
                                <td style={{ padding: '6px 10px 6px 24px', fontWeight: 600 }}>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                    <span style={{ color: '#0284c7', fontWeight: 700 }}>↳</span>
                                    <span>{st.name}</span>
                                    {st.code && st.code !== st.name && <span style={{ color: 'var(--text-muted)', fontSize: '0.68rem' }}>({st.code})</span>}
                                    {st.isCritical && <span style={{ fontSize: '0.6rem', padding: '0 3px', background: '#fee2e2', color: '#991b1b', borderRadius: '2px', fontWeight: 700 }}>CRIT</span>}
                                  </div>
                                </td>
                                <td style={{ padding: '6px 10px', textAlign: 'center', fontWeight: 700, color: st.flag && st.flag !== 'Normal' ? stFlagColor : 'var(--text-main)' }}>
                                  {st.value ?? '—'}
                                </td>
                                <td style={{ padding: '6px 10px', textAlign: 'center', color: 'var(--text-muted)' }}>
                                  {st.unit || '—'}
                                </td>
                                <td style={{ padding: '6px 10px', textAlign: 'center', color: 'var(--text-muted)' }}>
                                  {st.referenceRange || '—'}
                                </td>
                                <td style={{ padding: '6px 10px', textAlign: 'center' }}>
                                  {st.flag && st.flag !== 'Normal' ? (
                                    <span style={{
                                      padding: '1px 6px',
                                      borderRadius: '3px',
                                      background: st.flag === 'H' || st.flag === 'HH' || st.flag?.toLowerCase().includes('high') ? '#fee2e2' : '#dbeafe',
                                      color: stFlagColor,
                                      fontWeight: 700,
                                      fontSize: '0.68rem'
                                    }}>
                                      {st.flag}
                                    </span>
                                  ) : (
                                    <span style={{ color: '#059669', fontSize: '0.68rem', fontWeight: 500 }}>Normal</span>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
        </div>
      </div>

      {/* ========================================================================= */}
      {/* ORDER MODAL (Including Medical Certificate Node)                          */}
      {/* ========================================================================= */}
      {showOrderModal && (() => {
        const totalEstimatedCost = orderBasket.reduce((sum, item) => sum + (item.price || 0), 0);
        const labSelectedCount = orderBasket.filter(b => b.type === 'LAB').length;
        const rxSelectedCount = orderBasket.filter(b => b.type === 'RX').length;

        // Current category items
        let middlePanelTitle = 'Laboratory Tests';
        let middlePanelIcon = FlaskConical;
        let middlePanelColor = '#0284c7';
        let middlePanelItems: any[] = [];
        let middlePanelType: 'LAB' | 'RX' | 'PROCEDURE' = 'LAB';

        const q = orderModalCategorySearch.trim().toLowerCase();

        if (activeOrderCategory === 'LAB') {
          middlePanelTitle = 'Laboratory Tests';
          middlePanelIcon = FlaskConical;
          middlePanelColor = '#0284c7';
          middlePanelType = 'LAB';
          middlePanelItems = (filteredLabCatalogItems || []).filter(item => 
            !q || (item.name || '').toLowerCase().includes(q) || (item.code || '').toLowerCase().includes(q)
          );
        } else {
          // Dynamic category from groupedServices
          const catMeta = getCategoryMeta(activeOrderCategory);
          const isPharmacy = activeOrderCategory.toLowerCase() === 'pharmacy';
          middlePanelTitle = isPharmacy ? 'Pharmacy Medications' : activeOrderCategory;
          middlePanelIcon = isPharmacy ? Pill : (catMeta.icon || Stethoscope);
          middlePanelColor = isPharmacy ? '#059669' : (catMeta.color || '#6366f1');
          middlePanelType = (catMeta.type as any) || (isPharmacy ? 'RX' : 'PROCEDURE');
          const items = groupedServices[activeOrderCategory] || [];
          middlePanelItems = items.filter(item =>
            !q || (item.name || '').toLowerCase().includes(q) || (item.code || '').toLowerCase().includes(q)
          );
        }

        const isAllCurrentSelected = middlePanelItems.length > 0 && middlePanelItems.every(i => isServiceChecked(middlePanelType, i.id));
        const MiddleIcon = middlePanelIcon;

        return (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,15,15,0.7)', backdropFilter: 'blur(5px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '16px' }}>
            <div style={{ width: '1160px', maxWidth: '98vw', height: '90vh', display: 'flex', flexDirection: 'column', background: '#ffffff', borderRadius: '16px', overflow: 'hidden', boxShadow: '0 25px 65px rgba(0,0,0,0.35)', border: '1px solid #cbd5e1' }}>

              {/* HEADER */}
              <div style={{ flexShrink: 0, padding: '12px 20px', background: 'linear-gradient(135deg,#0369a1,#0284c7)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <div style={{ width: '36px', height: '36px', borderRadius: '9px', background: 'rgba(255,255,255,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <ShoppingCart size={19} color="#fff" />
                  </div>
                  <div>
                    <div style={{ fontSize: '1.05rem', fontWeight: 800, color: '#fff' }}>Clinical Order Hub — {activePatient?.name}</div>
                    <div style={{ fontSize: '0.72rem', color: 'rgba(255,255,255,0.85)' }}>Card: <strong>{activePatient?.mrn}</strong> · Select category & check items to order directly</div>
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  {orderBasket.length > 0 && (
                    <span style={{ padding: '4px 12px', borderRadius: '20px', background: '#f59e0b', color: '#fff', fontSize: '0.76rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '5px' }}>
                      <Check size={13} /> {orderBasket.length} Selected · Br {totalEstimatedCost.toFixed(2)}
                    </span>
                  )}
                  <button onClick={() => setShowOrderModal(false)} style={{ background: 'rgba(255,255,255,0.18)', border: 'none', borderRadius: '7px', padding: '7px', cursor: 'pointer', display: 'flex', alignItems: 'center' }}>
                    <X size={18} color="#fff" />
                  </button>
                </div>
              </div>

              {/* 3-PANEL BODY */}
              <div style={{ flex: 1, display: 'flex', overflow: 'hidden', minHeight: 0 }}>

                {/* ======================================================== */}
                {/* PANEL 1 (LEFT, 210px): Categories Navigation            */}
                {/* ======================================================== */}
                <div style={{ width: '210px', flexShrink: 0, borderRight: '1px solid #e2e8f0', background: '#f8fafc', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
                  <div style={{ padding: '10px 14px', borderBottom: '1px solid #e2e8f0', background: '#f1f5f9', fontSize: '0.68rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.06em', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span>Categories</span>
                    {orderBasket.length > 0 && (
                      <span style={{ background: '#0284c7', color: '#fff', padding: '1px 6px', borderRadius: '10px', fontSize: '0.62rem', fontWeight: 700 }}>
                        {orderBasket.length}
                      </span>
                    )}
                  </div>

                  <div style={{ flex: 1, overflowY: 'auto', padding: '8px 6px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    {/* Laboratory Category */}
                    <button
                      type="button"
                      onClick={() => { setActiveOrderCategory('LAB'); setOrderModalCategorySearch(''); }}
                      style={{
                        width: '100%',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '9px 10px',
                        borderRadius: '8px',
                        border: 'none',
                        background: activeOrderCategory === 'LAB' ? '#e0f2fe' : 'transparent',
                        color: activeOrderCategory === 'LAB' ? '#0369a1' : '#334155',
                        fontWeight: activeOrderCategory === 'LAB' ? 700 : 500,
                        fontSize: '0.78rem',
                        cursor: 'pointer',
                        textAlign: 'left'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <FlaskConical size={15} color="#0284c7" />
                        <span>Laboratory</span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                        {labSelectedCount > 0 && (
                          <span style={{ background: '#0284c7', color: '#fff', padding: '1px 5px', borderRadius: '8px', fontSize: '0.62rem', fontWeight: 700 }}>
                            {labSelectedCount}
                          </span>
                        )}
                        <span style={{ fontSize: '0.68rem', color: '#94a3b8' }}>{filteredLabCatalogItems?.length || 0}</span>
                      </div>
                    </button>

                    <div style={{ height: '1px', background: '#e2e8f0', margin: '4px 0' }} />

                    {/* Dynamic Service Categories */}
                    {Object.entries(groupedServices).map(([catName, items]) => {
                      const meta = getCategoryMeta(catName);
                      const IconC = meta.icon || Stethoscope;
                      const isCatActive = activeOrderCategory === catName;
                      const catSelectedCount = items.filter(s => isServiceChecked('PROCEDURE', s.id)).length;

                      return (
                        <button
                          key={catName}
                          type="button"
                          onClick={() => { setActiveOrderCategory(catName); setOrderModalCategorySearch(''); }}
                          style={{
                            width: '100%',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            padding: '9px 10px',
                            borderRadius: '8px',
                            border: 'none',
                            background: isCatActive ? meta.bg : 'transparent',
                            color: isCatActive ? meta.color : '#334155',
                            fontWeight: isCatActive ? 700 : 500,
                            fontSize: '0.78rem',
                            cursor: 'pointer',
                            textAlign: 'left'
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <IconC size={15} color={meta.color} />
                            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{catName}</span>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                            {catSelectedCount > 0 && (
                              <span style={{ background: meta.badge || '#6366f1', color: '#fff', padding: '1px 5px', borderRadius: '8px', fontSize: '0.62rem', fontWeight: 700 }}>
                                {catSelectedCount}
                              </span>
                            )}
                            <span style={{ fontSize: '0.68rem', color: '#94a3b8' }}>{items.length}</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* ======================================================== */}
                {/* PANEL 2 (MIDDLE, flex: 1): Services Under Category     */}
                {/* ======================================================== */}
                <div style={{ flex: 1, borderRight: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', background: '#ffffff', minWidth: '360px', overflow: 'hidden' }}>
                  {/* Category Header & Filter */}
                  <div style={{ padding: '10px 16px', borderBottom: '1px solid #e2e8f0', background: '#f8fafc', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 700, fontSize: '0.86rem', color: middlePanelColor }}>
                        <MiddleIcon size={16} color={middlePanelColor} />
                        <span>{middlePanelTitle} ({middlePanelItems.length})</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleToggleSelectCategory(middlePanelType, middlePanelItems)}
                        style={{ background: 'none', border: 'none', color: middlePanelColor, fontSize: '0.72rem', fontWeight: 700, cursor: 'pointer', textDecoration: 'underline' }}
                      >
                        {isAllCurrentSelected ? 'Deselect All' : 'Select All'}
                      </button>
                    </div>

                    <div style={{ position: 'relative' }}>
                      <Search size={14} style={{ position: 'absolute', left: '9px', top: '8px', color: '#94a3b8' }} />
                      <input
                        value={orderModalCategorySearch}
                        onChange={e => setOrderModalCategorySearch(e.target.value)}
                        placeholder={`Filter in ${middlePanelTitle}…`}
                        style={{ width: '100%', boxSizing: 'border-box', padding: '6px 10px 6px 28px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '0.76rem', color: '#1e293b', background: '#fff', outline: 'none' }}
                      />
                    </div>
                  </div>

                  {/* Items List with Multi-select Checkboxes */}
                  <div style={{ flex: 1, overflowY: 'auto', padding: '6px' }}>
                    {loadingServices && activeOrderCategory !== 'LAB' && activeOrderCategory !== 'RX' ? (
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '36px', gap: '8px', color: '#64748b', fontSize: '0.8rem' }}>
                        <div style={{ width: '16px', height: '16px', border: '2px solid #cbd5e1', borderTopColor: '#0284c7', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
                        Loading services…
                      </div>
                    ) : middlePanelItems.length === 0 ? (
                      <div style={{ textAlign: 'center', padding: '40px 20px', color: '#94a3b8', fontSize: '0.8rem' }}>
                        No items found matching "{orderModalCategorySearch}".
                      </div>
                    ) : (
                      middlePanelItems.map(item => {
                        const isChecked = isServiceChecked(middlePanelType, item.id);
                        return (
                          <div
                            key={`${middlePanelType}-${item.id}`}
                            onClick={() => toggleServiceSelection(middlePanelType, item)}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: '10px',
                              padding: '8px 12px',
                              borderRadius: '8px',
                              margin: '2px 0',
                              background: isChecked ? '#eff6ff' : 'transparent',
                              border: isChecked ? '1px solid #bfdbfe' : '1px solid transparent',
                              cursor: 'pointer',
                              transition: 'all 0.15s ease'
                            }}
                          >
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => toggleServiceSelection(middlePanelType, item)}
                              onClick={e => e.stopPropagation()}
                              style={{ width: '16px', height: '16px', cursor: 'pointer', flexShrink: 0, accentColor: '#0284c7' }}
                            />
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div style={{ fontSize: '0.8rem', fontWeight: isChecked ? 700 : 600, color: isChecked ? '#1e40af' : '#1e293b', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {item.name}
                              </div>
                              <div style={{ fontSize: '0.67rem', color: '#64748b', marginTop: '1px' }}>
                                {item.code ? `${item.code} · ` : ''}
                                <strong style={{ color: '#0369a1' }}>Br {parseFloat(item.price ?? item.unitPrice ?? 0).toFixed(2)}</strong>
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* ======================================================== */}
                {/* PANEL 3 (RIGHT, 420px): Selected Orders Review & Config */}
                {/* ======================================================== */}
                <div style={{ width: '420px', flexShrink: 0, background: '#f8fafc', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
                  {/* Selected Header */}
                  <div style={{ padding: '10px 16px', borderBottom: '1px solid #e2e8f0', background: '#f1f5f9', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span style={{ fontSize: '0.72rem', fontWeight: 800, color: '#334155', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                        Selected Orders ({orderBasket.length})
                      </span>
                    </div>
                    {orderBasket.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setOrderBasket([])}
                        style={{ background: 'none', border: 'none', color: '#dc2626', fontSize: '0.7rem', fontWeight: 700, cursor: 'pointer' }}
                      >
                        Clear All
                      </button>
                    )}
                  </div>

                  {/* Selected List with inline config */}
                  <div style={{ flex: 1, overflowY: 'auto', padding: '12px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    {orderBasket.length === 0 ? (
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', color: '#94a3b8', textAlign: 'center', padding: '20px' }}>
                        <ShoppingCart size={42} style={{ opacity: 0.2, marginBottom: '10px' }} />
                        <div style={{ fontWeight: 700, fontSize: '0.9rem', color: '#64748b' }}>No services selected</div>
                        <div style={{ fontSize: '0.75rem', marginTop: '4px' }}>Click categories on the left and check items to order them directly.</div>
                      </div>
                    ) : (
                      <>
                        {/* 1. Laboratory Orders */}
                        {orderBasket.filter(b => b.type === 'LAB').length > 0 && (
                          <div style={{ borderRadius: '8px', border: '1px solid #bae6fd', background: '#fff', overflow: 'hidden' }}>
                            <div style={{ padding: '6px 10px', background: '#eff6ff', borderBottom: '1px solid #bae6fd', fontSize: '0.72rem', fontWeight: 700, color: '#0369a1', display: 'flex', alignItems: 'center', gap: '6px' }}>
                              <FlaskConical size={13} color="#0369a1" />
                              Laboratory Orders ({orderBasket.filter(b => b.type === 'LAB').length})
                            </div>
                            <div style={{ padding: '6px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                              {orderBasket.filter(b => b.type === 'LAB').map(b => (
                                <div key={b.id} style={{ padding: '7px 8px', borderRadius: '6px', background: '#f8fafc', border: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                                    <div>
                                      <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#0f172a' }}>{b.title}</div>
                                      <div style={{ fontSize: '0.67rem', color: '#64748b' }}>{b.code} · Br {b.price.toFixed(2)}</div>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => handleRemoveFromBasket(b.id)}
                                      style={{ background: 'none', border: 'none', color: '#dc2626', cursor: 'pointer', padding: '2px' }}
                                    >
                                      <X size={14} />
                                    </button>
                                  </div>
                                  <div style={{ display: 'grid', gridTemplateColumns: '90px 1fr', gap: '6px', marginTop: '2px' }}>
                                    <select
                                      value={b.details?.priority || 'Routine'}
                                      onChange={e => updateBasketItemDetails(b.id, { priority: e.target.value })}
                                      style={{ padding: '3px 4px', borderRadius: '4px', border: '1px solid #cbd5e1', fontSize: '0.7rem' }}
                                    >
                                      <option value="Routine">Routine</option>
                                      <option value="STAT">STAT (Urgent)</option>
                                    </select>
                                    <input
                                      type="text"
                                      value={b.details?.indication || ''}
                                      onChange={e => updateBasketItemDetails(b.id, { indication: e.target.value })}
                                      placeholder="Indication / Notes..."
                                      style={{ padding: '3px 6px', borderRadius: '4px', border: '1px solid #cbd5e1', fontSize: '0.7rem' }}
                                    />
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* 2. Pharmacy Prescriptions */}
                        {orderBasket.filter(b => b.type === 'RX').length > 0 && (
                          <div style={{ borderRadius: '8px', border: '1px solid #bbf7d0', background: '#fff', overflow: 'hidden' }}>
                            <div style={{ padding: '6px 10px', background: '#f0fdf4', borderBottom: '1px solid #bbf7d0', fontSize: '0.72rem', fontWeight: 700, color: '#15803d', display: 'flex', alignItems: 'center', gap: '6px' }}>
                              <Pill size={13} color="#15803d" />
                              Prescription Orders ({orderBasket.filter(b => b.type === 'RX').length})
                            </div>
                            <div style={{ padding: '6px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                              {orderBasket.filter(b => b.type === 'RX').map(b => (
                                <div key={b.id} style={{ padding: '8px', borderRadius: '6px', background: '#f8fafc', border: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                                    <div>
                                      <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#0f172a' }}>{b.title}</div>
                                      <div style={{ fontSize: '0.67rem', color: '#15803d', fontWeight: 600 }}>Br {b.price.toFixed(2)} (Br {(b.details?.unitPrice || 0).toFixed(2)}/unit)</div>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => handleRemoveFromBasket(b.id)}
                                      style={{ background: 'none', border: 'none', color: '#dc2626', cursor: 'pointer', padding: '2px' }}
                                    >
                                      <X size={14} />
                                    </button>
                                  </div>


                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* 3. Clinical Procedures & Services */}
                        {orderBasket.filter(b => b.type !== 'LAB' && b.type !== 'RX').length > 0 && (
                          <div style={{ borderRadius: '8px', border: '1px solid #ddd6fe', background: '#fff', overflow: 'hidden' }}>
                            <div style={{ padding: '6px 10px', background: '#f5f3ff', borderBottom: '1px solid #ddd6fe', fontSize: '0.72rem', fontWeight: 700, color: '#6d28d9', display: 'flex', alignItems: 'center', gap: '6px' }}>
                              <Stethoscope size={13} color="#6d28d9" />
                              Procedures &amp; Services ({orderBasket.filter(b => b.type !== 'LAB' && b.type !== 'RX').length})
                            </div>
                            <div style={{ padding: '6px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                              {orderBasket.filter(b => b.type !== 'LAB' && b.type !== 'RX').map(b => {
                                const isFacial = b.details?.isFacial || (b.details?.category || '').toLowerCase().includes('facial') || (servicesCatalog.find(s => s.name === b.title)?.category || '').toLowerCase().includes('facial');
                                return (
                                  <div key={b.id} style={{ padding: '7px 8px', borderRadius: '6px', background: '#f8fafc', border: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                                      <div>
                                        <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#0f172a' }}>{b.title}</div>
                                        <div style={{ fontSize: '0.67rem', color: '#64748b' }}>{b.code} · Br {b.price.toFixed(2)}</div>
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() => handleRemoveFromBasket(b.id)}
                                        style={{ background: 'none', border: 'none', color: '#dc2626', cursor: 'pointer', padding: '2px' }}
                                      >
                                        <X size={14} />
                                      </button>
                                    </div>
                                    {isFacial ? (
                                      <div style={{ display: 'flex', alignItems: 'center', gap: '16px', marginTop: '4px', padding: '4px 8px', background: '#fdf4ff', borderRadius: '4px', border: '1px solid #f5d0fe' }}>
                                        <label style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '0.74rem', fontWeight: 700, color: '#86198f', cursor: 'pointer' }}>
                                          <input
                                            type="radio"
                                            name={`facial-type-${b.id}`}
                                            checked={b.details?.isPlc !== false}
                                            onChange={() => updateBasketItemDetails(b.id, { isPlc: true, isOther: false, paramsSummary: 'Facial Service · PLC' })}
                                            style={{ cursor: 'pointer', accentColor: '#c026d3' }}
                                          />
                                          <span>PLC</span>
                                        </label>
                                        <label style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '0.74rem', fontWeight: 700, color: '#86198f', cursor: 'pointer' }}>
                                          <input
                                            type="radio"
                                            name={`facial-type-${b.id}`}
                                            checked={b.details?.isOther === true}
                                            onChange={() => updateBasketItemDetails(b.id, { isPlc: false, isOther: true, paramsSummary: 'Facial Service · Other' })}
                                            style={{ cursor: 'pointer', accentColor: '#c026d3' }}
                                          />
                                          <span>Other</span>
                                        </label>
                                      </div>
                                    ) : (
                                      <input
                                        type="text"
                                        value={b.details?.notes || ''}
                                        onChange={e => updateBasketItemDetails(b.id, { notes: e.target.value })}
                                        placeholder="Special instructions / Notes..."
                                        style={{ padding: '3px 6px', borderRadius: '4px', border: '1px solid #cbd5e1', fontSize: '0.7rem' }}
                                      />
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </>
                    )}
                  </div>

                  {/* Right Panel Footer: Direct One-Click Order Button */}
                  <div style={{ flexShrink: 0, borderTop: '2px solid #e2e8f0', padding: '12px 16px', background: '#f1f5f9', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                    <button
                      type="button"
                      onClick={() => setShowOrderModal(false)}
                      className="btn-secondary"
                      style={{ padding: '8px 16px', fontSize: '0.8rem' }}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleSubmitAllOrders}
                      disabled={orderBasket.length === 0}
                      className="btn-primary"
                      style={{
                        padding: '9px 20px',
                        fontSize: '0.82rem',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '7px',
                        opacity: orderBasket.length === 0 ? 0.5 : 1,
                        cursor: orderBasket.length === 0 ? 'not-allowed' : 'pointer'
                      }}
                    >
                      <Send size={14} />
                      Order ({orderBasket.length} items · Br {totalEstimatedCost.toFixed(2)})
                    </button>
                  </div>
                </div>

              </div>

            </div>
          </div>
        );
      })()}

      {/* ========================================================================= */}
      {/* DEDICATED PRESCRIBE MODAL (Pharmacy Formulary + Custom Medications)       */}
      {/* ========================================================================= */}
      {showPrescribeModal && (() => {
        const q = prescribeSearch.trim().toLowerCase();
        const filteredFormulary = medicationCatalogue.filter(item => {
          const matchQ = !q || (item.name || '').toLowerCase().includes(q) || (item.class || '').toLowerCase().includes(q);
          const matchCat = prescribeCategoryFilter === 'ALL' || (item.class || '').toLowerCase().includes(prescribeCategoryFilter.toLowerCase());
          return matchQ && matchCat;
        });

        const formularyClasses = Array.from(new Set(medicationCatalogue.map(m => m.class).filter(Boolean)));
        const totalEstimatedCost = prescribeBasket.reduce((sum, item) => sum + (item.unitPrice * (item.qty || 1)), 0);

        return (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,15,15,0.7)', backdropFilter: 'blur(5px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '16px' }}>
            <div style={{ width: '1160px', maxWidth: '98vw', height: '90vh', display: 'flex', flexDirection: 'column', background: '#ffffff', borderRadius: '16px', overflow: 'hidden', boxShadow: '0 25px 65px rgba(0,0,0,0.35)', border: '1px solid #cbd5e1' }}>
              
              {/* HEADER */}
              <div style={{ flexShrink: 0, padding: '14px 22px', background: 'linear-gradient(135deg,#047857,#059669)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <div style={{ width: '38px', height: '38px', borderRadius: '10px', background: 'rgba(255,255,255,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <Pill size={20} color="#fff" />
                  </div>
                  <div>
                    <div style={{ fontSize: '1.08rem', fontWeight: 800, color: '#fff' }}>Prescribe Medications — {activePatient?.name}</div>
                    <div style={{ fontSize: '0.73rem', color: 'rgba(255,255,255,0.88)' }}>Card: <strong>{activePatient?.mrn}</strong> · Select from Pharmacy Category or enter custom medications</div>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  {prescribeBasket.length > 0 && (
                    <span style={{ padding: '4px 12px', borderRadius: '20px', background: '#f59e0b', color: '#fff', fontSize: '0.76rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '5px' }}>
                      <Check size={13} /> {prescribeBasket.length} Meds Selected · Br {totalEstimatedCost.toFixed(2)}
                    </span>
                  )}
                  <button onClick={() => setShowPrescribeModal(false)} style={{ background: 'rgba(255,255,255,0.18)', border: 'none', borderRadius: '7px', padding: '7px', cursor: 'pointer', display: 'flex', alignItems: 'center' }}>
                    <X size={18} color="#fff" />
                  </button>
                </div>
              </div>

              {/* TABS BAR (Formulary vs Custom) */}
              <div style={{ flexShrink: 0, background: '#f8fafc', borderBottom: '1px solid #e2e8f0', padding: '8px 20px', display: 'flex', gap: '10px' }}>
                <button
                  type="button"
                  onClick={() => setPrescribeActiveTab('catalog')}
                  className={prescribeActiveTab === 'catalog' ? 'btn-primary' : 'btn-secondary'}
                  style={{
                    fontSize: '0.78rem',
                    padding: '6px 16px',
                    borderRadius: '8px',
                    fontWeight: 700,
                    background: prescribeActiveTab === 'catalog' ? '#059669' : '#fff',
                    borderColor: prescribeActiveTab === 'catalog' ? '#059669' : '#cbd5e1',
                    color: prescribeActiveTab === 'catalog' ? '#fff' : '#334155',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px'
                  }}
                >
                  <Pill size={14} /> Pharmacy Category ({medicationCatalogue.length})
                </button>
                <button
                  type="button"
                  onClick={() => setPrescribeActiveTab('custom')}
                  className={prescribeActiveTab === 'custom' ? 'btn-primary' : 'btn-secondary'}
                  style={{
                    fontSize: '0.78rem',
                    padding: '6px 16px',
                    borderRadius: '8px',
                    fontWeight: 700,
                    background: prescribeActiveTab === 'custom' ? '#059669' : '#fff',
                    borderColor: prescribeActiveTab === 'custom' ? '#059669' : '#cbd5e1',
                    color: prescribeActiveTab === 'custom' ? '#fff' : '#334155',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px'
                  }}
                >
                  <Plus size={14} /> + Write Custom Medication
                </button>
              </div>

              {/* BODY: 2-PANEL LAYOUT */}
              <div style={{ flex: 1, display: 'flex', overflow: 'hidden', minHeight: 0 }}>
                
                {/* LEFT / CENTER PANEL: Items selection or Custom form */}
                <div style={{ flex: 1, borderRight: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', background: '#ffffff', minWidth: '400px', overflow: 'hidden' }}>
                  
                  {prescribeActiveTab === 'catalog' ? (
                    <>
                      {/* Search & Category Filter Toolbar */}
                      <div style={{ padding: '12px 16px', borderBottom: '1px solid #e2e8f0', background: '#f8fafc', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                        <div style={{ position: 'relative' }}>
                          <Search size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
                          <input
                            value={prescribeSearch}
                            onChange={e => setPrescribeSearch(e.target.value)}
                            placeholder="Search medication name, active ingredient, brand or dosage form..."
                            style={{ width: '100%', boxSizing: 'border-box', padding: '7px 10px 7px 32px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '0.78rem' }}
                          />
                        </div>

                        {/* Category filter pills */}
                        <div style={{ display: 'flex', gap: '6px', overflowX: 'auto', paddingBottom: '4px' }}>
                          <button
                            type="button"
                            onClick={() => setPrescribeCategoryFilter('ALL')}
                            style={{
                              fontSize: '0.7rem',
                              padding: '3px 10px',
                              borderRadius: '12px',
                              border: '1px solid',
                              borderColor: prescribeCategoryFilter === 'ALL' ? '#059669' : '#e2e8f0',
                              background: prescribeCategoryFilter === 'ALL' ? '#ecfdf5' : '#fff',
                              color: prescribeCategoryFilter === 'ALL' ? '#047857' : '#64748b',
                              fontWeight: prescribeCategoryFilter === 'ALL' ? 700 : 500,
                              cursor: 'pointer',
                              whiteSpace: 'nowrap'
                            }}
                          >
                            All ({medicationCatalogue.length})
                          </button>
                          {formularyClasses.slice(0, 8).map(cls => (
                            <button
                              key={cls}
                              type="button"
                              onClick={() => setPrescribeCategoryFilter(cls)}
                              style={{
                                fontSize: '0.7rem',
                                padding: '3px 10px',
                                borderRadius: '12px',
                                border: '1px solid',
                                borderColor: prescribeCategoryFilter === cls ? '#059669' : '#e2e8f0',
                                background: prescribeCategoryFilter === cls ? '#ecfdf5' : '#fff',
                                color: prescribeCategoryFilter === cls ? '#047857' : '#64748b',
                                fontWeight: prescribeCategoryFilter === cls ? 700 : 500,
                                cursor: 'pointer',
                                whiteSpace: 'nowrap'
                              }}
                            >
                              {cls}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Formulary Drug Cards */}
                      <div style={{ flex: 1, overflowY: 'auto', padding: '12px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                        {filteredFormulary.length === 0 ? (
                          <div style={{ textAlign: 'center', padding: '40px 20px', color: '#94a3b8', fontSize: '0.85rem' }}>
                            <p>No medications found matching "{prescribeSearch}".</p>
                            <button
                              type="button"
                              onClick={() => { setPrescribeActiveTab('custom'); setCustomDrugName(prescribeSearch); }}
                              className="btn-primary"
                              style={{ marginTop: '10px', background: '#059669', borderColor: '#059669', fontSize: '0.78rem' }}
                            >
                              <Plus size={14} /> Write "{prescribeSearch}" as Custom Medication
                            </button>
                          </div>
                        ) : (
                          filteredFormulary.map(item => {
                            const isSelected = prescribeBasket.some(b => b.id === `FORMULARY-${item.id}`);
                            return (
                              <div
                                key={item.id}
                                onClick={() => handleAddMedicationToPrescribeBasket(item)}
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  padding: '10px 14px',
                                  borderRadius: '8px',
                                  border: isSelected ? '1.5px solid #059669' : '1px solid #e2e8f0',
                                  background: isSelected ? '#ecfdf5' : '#ffffff',
                                  cursor: 'pointer',
                                  transition: 'all 0.15s ease'
                                }}
                              >
                                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flex: 1, minWidth: 0 }}>
                                  <input
                                    type="checkbox"
                                    checked={isSelected}
                                    onChange={() => handleAddMedicationToPrescribeBasket(item)}
                                    onClick={e => e.stopPropagation()}
                                    style={{ width: '16px', height: '16px', cursor: 'pointer', accentColor: '#059669' }}
                                  />
                                  <div>
                                    <div style={{ fontWeight: 700, fontSize: '0.82rem', color: isSelected ? '#065f46' : 'var(--text-main)' }}>
                                      {item.name}
                                    </div>
                                    <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '2px', display: 'flex', gap: '8px', alignItems: 'center' }}>
                                      <span style={{ background: '#f1f5f9', padding: '1px 6px', borderRadius: '4px', fontWeight: 600 }}>{item.class}</span>
                                      <span>{item.defaultDosage} · {item.defaultFreq}</span>
                                      <span>•</span>
                                      <span style={{ color: '#0369a1' }}>{item.instructions}</span>
                                    </div>
                                  </div>
                                </div>

                                <div style={{ textAlign: 'right', flexShrink: 0, marginLeft: '12px' }}>
                                  <div style={{ fontWeight: 700, color: item.unitPrice > 0 ? '#059669' : '#64748b', fontSize: '0.82rem', fontFamily: 'monospace' }}>
                                    {item.unitPrice > 0 ? `Br ${item.unitPrice.toFixed(2)}` : 'Unset (Br 0.00)'}
                                  </div>
                                  <span style={{
                                    fontSize: '0.68rem',
                                    color: isSelected ? '#059669' : '#64748b',
                                    fontWeight: isSelected ? 700 : 500
                                  }}>
                                    {isSelected ? '✓ Added' : '+ Add'}
                                  </span>
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </>
                  ) : (
                    /* CUSTOM MEDICATION FORM */
                    <div style={{ flex: 1, overflowY: 'auto', padding: '24px', maxWidth: '640px' }}>
                      <div style={{ marginBottom: '16px' }}>
                        <h4 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text-main)', margin: '0 0 4px 0' }}>
                          Prescribe Custom / Unlisted Medication
                        </h4>
                        <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', margin: 0 }}>
                          If a medication is not currently registered in the clinic's pharmacy category formulary, enter the prescription specifications directly.
                        </p>
                      </div>

                      <form onSubmit={handleAddCustomMedicationToBasket} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                        <div>
                          <label style={{ fontSize: '0.75rem', fontWeight: 700, color: '#334155', display: 'block', marginBottom: '4px' }}>
                            Medication Name &amp; Strength <span style={{ color: '#dc2626' }}>*</span>
                          </label>
                          <input
                            type="text"
                            required
                            placeholder="e.g. Ciprofloxacin 500mg, Multivitamin Syrup, Hydrocortisone 1%..."
                            value={customDrugName}
                            onChange={e => setCustomDrugName(e.target.value)}
                            style={{ width: '100%', padding: '8px 12px', fontSize: '0.82rem', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                            autoFocus
                          />
                        </div>

                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                          <div>
                            <label style={{ fontSize: '0.75rem', fontWeight: 700, color: '#334155', display: 'block', marginBottom: '4px' }}>Dosage Unit</label>
                            <input
                              type="text"
                              value={customDosage}
                              onChange={e => setCustomDosage(e.target.value)}
                              placeholder="e.g. 1 Tablet, 500mg, 5ml"
                              style={{ width: '100%', padding: '7px 10px', fontSize: '0.8rem', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                            />
                          </div>

                          <div>
                            <label style={{ fontSize: '0.75rem', fontWeight: 700, color: '#334155', display: 'block', marginBottom: '4px' }}>Route of Admin</label>
                            <select
                              value={customRoute}
                              onChange={e => setCustomRoute(e.target.value)}
                              style={{ width: '100%', padding: '7px 10px', fontSize: '0.8rem', borderRadius: '6px', border: '1px solid #cbd5e1', background: '#fff' }}
                            >
                              <option value="">-- Route (Optional) --</option>
                              <option value="Oral">Oral</option>
                              <option value="Topical">Topical</option>
                              <option value="IV / IM Injection">IV / IM Injection</option>
                              <option value="Inhalation">Inhalation</option>
                              <option value="Ophthalmic">Ophthalmic (Eye)</option>
                              <option value="Otic">Otic (Ear)</option>
                              <option value="Sublingual">Sublingual</option>
                              <option value="Rectal">Rectal</option>
                            </select>
                          </div>
                        </div>

                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                          <div>
                            <label style={{ fontSize: '0.75rem', fontWeight: 700, color: '#334155', display: 'block', marginBottom: '4px' }}>Frequency</label>
                            <select
                              value={customFreq}
                              onChange={e => setCustomFreq(e.target.value)}
                              style={{ width: '100%', padding: '7px 10px', fontSize: '0.8rem', borderRadius: '6px', border: '1px solid #cbd5e1', background: '#fff' }}
                            >
                              <option value="">-- Select Frequency --</option>
                              <option value="Once Daily (OD)">Once Daily (OD)</option>
                              <option value="Twice Daily (BID)">Twice Daily (BID)</option>
                              <option value="Three Times Daily (TID)">Three Times Daily (TID)</option>
                              <option value="Four Times Daily (QID)">Four Times Daily (QID)</option>
                              <option value="Every 8 Hours (Q8H)">Every 8 Hours (Q8H)</option>
                              <option value="Every 12 Hours (Q12H)">Every 12 Hours (Q12H)</option>
                              <option value="At Bedtime (HS)">At Bedtime (HS)</option>
                              <option value="As Needed (PRN)">As Needed (PRN)</option>
                              <option value="Once Weekly">Once Weekly</option>
                            </select>
                          </div>

                          <div>
                            <label style={{ fontSize: '0.75rem', fontWeight: 700, color: '#334155', display: 'block', marginBottom: '4px' }}>Duration</label>
                            <select
                              value={customDuration}
                              onChange={e => setCustomDuration(e.target.value)}
                              style={{ width: '100%', padding: '7px 10px', fontSize: '0.8rem', borderRadius: '6px', border: '1px solid #cbd5e1', background: '#fff' }}
                            >
                              <option value="">-- Select Duration --</option>
                              <option value="3 Days">3 Days</option>
                              <option value="5 Days">5 Days</option>
                              <option value="7 Days">7 Days</option>
                              <option value="10 Days">10 Days</option>
                              <option value="14 Days">14 Days</option>
                              <option value="21 Days">21 Days</option>
                              <option value="1 Month">1 Month</option>
                              <option value="2 Months">2 Months</option>
                              <option value="3 Months">3 Months</option>
                            </select>
                          </div>
                        </div>

                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                          <div>
                            <label style={{ fontSize: '0.75rem', fontWeight: 700, color: '#334155', display: 'block', marginBottom: '4px' }}>Total Dispense Qty</label>
                            <input
                              type="number"
                              min={1}
                              placeholder="e.g. 10, 30"
                              value={customQty}
                              onChange={e => setCustomQty(e.target.value === '' ? ('' as any) : (parseInt(e.target.value) || ('' as any)))}
                              style={{ width: '100%', padding: '7px 10px', fontSize: '0.8rem', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                            />
                          </div>

                          <div>
                            <label style={{ fontSize: '0.75rem', fontWeight: 700, color: '#334155', display: 'block', marginBottom: '4px' }}>Price / Unit (ETB, Optional)</label>
                            <input
                              type="number"
                              min={0}
                              step="0.01"
                              value={customPrice}
                              onChange={e => setCustomPrice(parseFloat(e.target.value) || 0)}
                              style={{ width: '100%', padding: '7px 10px', fontSize: '0.8rem', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                            />
                          </div>
                        </div>

                        <div>
                          <label style={{ fontSize: '0.75rem', fontWeight: 700, color: '#334155', display: 'block', marginBottom: '4px' }}>Instructions &amp; Warnings</label>
                          <input
                            type="text"
                            value={customInstructions}
                            onChange={e => setCustomInstructions(e.target.value)}
                            placeholder="e.g. As directed by physician"
                            style={{ width: '100%', padding: '7px 10px', fontSize: '0.8rem', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                          />
                        </div>

                        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '8px' }}>
                          <button
                            type="submit"
                            disabled={!customDrugName.trim()}
                            className="btn-primary"
                            style={{ background: '#059669', borderColor: '#059669', padding: '8px 18px', fontSize: '0.82rem', display: 'flex', alignItems: 'center', gap: '6px' }}
                          >
                            <Plus size={15} /> Add Custom Medication to Prescription
                          </button>
                        </div>
                      </form>
                    </div>
                  )}
                </div>

                {/* RIGHT PANEL (490px): Prescription Basket Styled Exactly Like Printout Format */}
                <div style={{ width: '490px', flexShrink: 0, background: '#f8fafc', display: 'flex', flexDirection: 'column', overflow: 'hidden', borderLeft: '1px solid #e2e8f0' }}>
                  
                  {/* Basket Header */}
                  <div style={{ padding: '12px 18px', borderBottom: '1px solid #e2e8f0', background: '#f1f5f9', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div style={{ fontWeight: 800, fontSize: '0.84rem', color: '#1e293b', display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <Pill size={16} color="#059669" />
                      <span>Prescription Basket ({prescribeBasket.length})</span>
                    </div>
                    {prescribeBasket.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setPrescribeBasket([])}
                        style={{ background: 'none', border: 'none', color: '#b91c1c', fontSize: '0.72rem', fontWeight: 700, cursor: 'pointer' }}
                      >
                        Clear All
                      </button>
                    )}
                  </div>

                  {/* 24h Existing vs New Prescription Selector */}
                  {recent24hPrescriptions.length > 0 && (
                    <div style={{ padding: '8px 14px', background: '#eff6ff', borderBottom: '1px solid #bfdbfe', display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <label style={{ fontSize: '0.72rem', fontWeight: 700, color: '#1e40af', whiteSpace: 'nowrap' }}>
                        Target:
                      </label>
                      <select
                        value={editingPrescriptionId ? String(editingPrescriptionId) : ''}
                        onChange={e => {
                          const val = e.target.value;
                          if (!val) {
                            loadPrescriptionIntoBasket(null);
                          } else {
                            const found = recent24hPrescriptions.find((r: any) => String(r.id || r.Id) === val);
                            loadPrescriptionIntoBasket(found || null);
                          }
                        }}
                        style={{ flex: 1, padding: '5px 8px', fontSize: '0.76rem', fontWeight: 600, borderRadius: '6px', border: '1px solid #93c5fd', background: '#ffffff', color: '#1e3a8a' }}
                      >
                        {recent24hPrescriptions.map((rx: any) => {
                          const rxId = rx.id || rx.Id;
                          const dt = rx.prescribedAt || rx.PrescribedAt || rx.createdAt || rx.CreatedAt;
                          const timeStr = dt ? new Date(dt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
                          const cnt = (rx.items || rx.Items || []).length;
                          return (
                            <option key={rxId} value={String(rxId)}>
                              Add/Edit Existing Rx #{rxId} ({timeStr} · {cnt} item{cnt === 1 ? '' : 's'})
                            </option>
                          );
                        })}
                        <option value="">+ Create New Prescription</option>
                      </select>
                    </div>
                  )}

                  {/* Printout-Styled Slip Container */}
                  <div style={{ flex: 1, overflowY: 'auto', padding: '12px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    <datalist id="rx-frequency-options">
                      <option value="Once Daily (OD)" />
                      <option value="Twice Daily (BID)" />
                      <option value="Three Times Daily (TID)" />
                      <option value="Four Times Daily (QID)" />
                      <option value="Every 8 Hours (Q8H)" />
                      <option value="Every 12 Hours (Q12H)" />
                      <option value="At Bedtime (HS)" />
                      <option value="As Needed (PRN)" />
                      <option value="Once Weekly" />
                    </datalist>

                    {/* Exact Printout Slip Format */}
                    <div style={{ background: '#ffffff', border: '1px solid #d6cec2', padding: '14px 16px', color: '#1c1917', fontFamily: "'Plus Jakarta Sans', Arial, sans-serif", borderRadius: '4px', boxShadow: '0 2px 6px rgba(0,0,0,0.04)' }}>
                      {/* Header with Clinic & Doctor */}
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '2px solid #059669', paddingBottom: '10px', marginBottom: '12px', gap: '8px' }}>
                        <div>
                          <div style={{ fontSize: '0.82rem', fontWeight: 800, color: '#059669' }}>Huderma Dermatology Specialty Clinic</div>
                          <div style={{ fontSize: '0.66rem', color: '#64748b', marginTop: '1px' }}>Department of Outpatient Consultation &amp; Clinical Care</div>
                          <div style={{ fontSize: '0.64rem', color: '#64748b' }}>Tel: +251 949 74 44 44 | Addis Ababa, Ethiopia</div>
                        </div>
                        <div style={{ textAlign: 'right', flexShrink: 0 }}>
                          <div style={{ fontWeight: 800, fontSize: '0.8rem', color: '#0f172a' }}>{certDoctorName}</div>
                          <div style={{ fontSize: '0.66rem', color: '#059669', fontWeight: 600 }}>{certDoctorTitle}</div>
                          <div style={{ fontSize: '0.64rem', color: '#64748b', marginTop: '1px' }}>Date: {new Date().toLocaleDateString()}</div>
                        </div>
                      </div>

                      {/* Patient Details Banner */}
                      <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr 1fr', gap: '6px', background: '#f8fafc', padding: '7px 10px', borderRadius: '6px', border: '1px solid #e2e8f0', fontSize: '0.66rem', marginBottom: '10px' }}>
                        <div><strong>Patient:</strong> {activePatient?.name || 'Walk-in Patient'}</div>
                        <div><strong>MRN / Card:</strong> <span style={{ fontFamily: 'monospace', fontWeight: 700 }}>{activePatient?.mrn || 'N/A'}</span></div>
                        <div><strong>Age / Sex:</strong> {activePatient?.age ? `${activePatient.age}y` : 'Adult'} · {activePatient?.gender || 'N/A'}</div>
                        <div style={{ gridColumn: '1 / -1', borderTop: '1px solid #e2e8f0', paddingTop: '4px', color: '#334155' }}>
                          <strong>Clinical Diagnosis / Indication:</strong> {diagnosis || 'Clinical Consultation'}
                        </div>
                      </div>

                      {/* Rx Heading */}
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '8px' }}>
                        <span style={{ fontSize: '1.15rem', fontWeight: 900, fontFamily: 'serif', color: '#059669', fontStyle: 'italic', lineHeight: 1 }}>℞</span>
                        <span style={{ fontSize: '0.72rem', fontWeight: 800, color: '#0f172a', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Prescription Orders</span>
                      </div>

                      {/* Items Table matching printout */}
                      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.72rem', marginBottom: '14px' }}>
                        <thead>
                          <tr style={{ background: '#f1f5f9', borderBottom: '1.5px solid #cbd5e1', textAlign: 'left' }}>
                            <th style={{ padding: '5px 6px', width: '24px' }}>#</th>
                            <th style={{ padding: '5px 6px' }}>Prescribed Medication</th>
                            <th style={{ padding: '5px 6px', width: '135px' }}>Frequency</th>
                            <th style={{ padding: '5px 4px', width: '24px' }}></th>
                          </tr>
                        </thead>
                        <tbody>
                          {prescribeBasket.length === 0 ? (
                            <tr>
                              <td colSpan={4} style={{ textAlign: 'center', padding: '26px 10px', color: '#94a3b8', fontSize: '0.74rem' }}>
                                No medications added yet. Select items from the left to populate this prescription slip.
                              </td>
                            </tr>
                          ) : (
                            prescribeBasket.map((item, idx) => (
                              <tr key={item.id} style={{ borderBottom: '1px solid #e2e8f0' }}>
                                <td style={{ padding: '6px 6px', fontWeight: 700, color: '#64748b', verticalAlign: 'top' }}>{idx + 1}.</td>
                                <td style={{ padding: '5px 6px', verticalAlign: 'top' }}>
                                  <input
                                    type="text"
                                    value={item.drugName}
                                    onChange={e => handleUpdatePrescribeItem(item.id, 'drugName', e.target.value)}
                                    placeholder="Medication name..."
                                    style={{
                                      width: '100%',
                                      fontWeight: 700,
                                      fontSize: '0.75rem',
                                      color: '#0f172a',
                                      padding: '3px 6px',
                                      borderRadius: '4px',
                                      border: '1px solid #e2e8f0',
                                      background: '#ffffff'
                                    }}
                                  />
                                  {item.instructions ? (
                                    <div style={{ fontSize: '0.66rem', color: '#0369a1', marginTop: '2px', fontStyle: 'italic' }}>{item.instructions}</div>
                                  ) : null}
                                </td>
                                <td style={{ padding: '5px 6px', verticalAlign: 'top' }}>
                                  <input
                                    type="text"
                                    list="rx-frequency-options"
                                    value={item.frequency}
                                    onChange={e => handleUpdatePrescribeItem(item.id, 'frequency', e.target.value)}
                                    placeholder="BID, OD, TID..."
                                    style={{
                                      width: '100%',
                                      fontSize: '0.72rem',
                                      fontWeight: 600,
                                      padding: '3px 6px',
                                      borderRadius: '4px',
                                      border: '1px solid #e2e8f0',
                                      background: '#ffffff',
                                      color: '#0f172a'
                                    }}
                                  />
                                </td>
                                <td style={{ padding: '5px 4px', verticalAlign: 'top', textAlign: 'center' }}>
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveFromPrescribeBasket(item.id)}
                                    title="Remove"
                                    style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', padding: '2px' }}
                                  >
                                    <X size={13} />
                                  </button>
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>

                      {/* Footer with Dispenser & Doctor Signature */}
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: '18px', paddingTop: '10px', borderTop: '1px solid #e2e8f0', gap: '10px' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                          <div style={{ fontSize: '0.63rem', color: '#94a3b8' }}>
                            Please present this prescription slip to the clinic dispensary or licensed pharmacy.
                          </div>
                          <div style={{ fontSize: '0.7rem', fontWeight: 700, color: '#1e293b' }}>
                            Dispenser: ________________________
                          </div>
                        </div>
                        <div style={{ textAlign: 'center', minWidth: '130px', flexShrink: 0 }}>
                          <div style={{ borderBottom: '1.5px dashed #000', marginBottom: '4px', height: '20px' }}></div>
                          <div style={{ fontSize: '0.7rem', fontWeight: 700 }}>{certDoctorName}</div>
                          <div style={{ fontSize: '0.62rem', color: '#64748b' }}>Prescriber Signature &amp; Stamp</div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Basket Footer with Submit Button */}
                  <div style={{ padding: '14px 18px', borderTop: '1px solid #e2e8f0', background: '#ffffff', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.8rem' }}>
                      <span style={{ color: '#64748b' }}>Total Prescribed:</span>
                      <strong style={{ color: '#0f172a' }}>{prescribeBasket.length} Medication(s)</strong>
                    </div>

                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button
                        type="button"
                        onClick={handlePrescribeAndPrint}
                        disabled={prescribeBasket.length === 0 || isSubmittingPrescription}
                        className="btn-secondary"
                        style={{
                          flex: 1,
                          padding: '10px 8px',
                          fontWeight: 700,
                          fontSize: '0.82rem',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '6px'
                        }}
                        title="Save prescription and print prescription slip"
                      >
                        <Printer size={15} /> {isSubmittingPrescription ? 'Saving...' : 'Print Rx (Save)'}
                      </button>

                      <button
                        type="button"
                        onClick={() => handlePrescribeSubmit(false)}
                        disabled={prescribeBasket.length === 0 || isSubmittingPrescription}
                        className="btn-primary"
                        style={{
                          flex: 1.6,
                          padding: '10px 8px',
                          fontWeight: 700,
                          fontSize: '0.84rem',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '6px',
                          opacity: (prescribeBasket.length === 0 || isSubmittingPrescription) ? 0.5 : 1
                        }}
                      >
                        <Send size={15} />
                        {isSubmittingPrescription ? 'Submitting...' : `Submit (${prescribeBasket.length})`}
                      </button>
                    </div>
                  </div>
                </div>

              </div>

            </div>
          </div>
        );
      })()}

      {/* Print Modal */}
      {showPrintModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(28,25,23,0.75)', backdropFilter: 'blur(5px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 2000, padding: '20px' }}>
          <div className="glass-panel" style={{ width: '740px', maxHeight: '95vh', overflowY: 'auto', padding: '32px', background: '#ffffff', border: '1px solid var(--border-color)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', borderBottom: '1px solid #e5dfd5', paddingBottom: '12px' }}>
              <div style={{ fontSize: '0.85rem', fontWeight: 700, color: '#0369a1' }}>Official Medical Certificate Document</div>
              <div style={{ display: 'flex', gap: '10px' }}>
                <button onClick={printCertificateDocument} className="btn-primary" style={{ background: '#c89345', borderColor: '#c89345' }}>
                  <Printer size={15} /> Print Certificate / Save as PDF
                </button>
                <button onClick={() => setShowPrintModal(null)} className="btn-secondary"><X size={15} /> Close</button>
              </div>
            </div>

            <div id="huderma-printable-certificate" style={{ background: '#ffffff', border: '1px solid #d6cec2', padding: '40px 48px', color: '#1c1917', fontFamily: "'Plus Jakarta Sans', Arial, sans-serif" }}>
              {/* Logo left + Bilingual Header centered */}
              <div style={{ display: 'flex', flexDirection: 'row', alignItems: 'center', marginBottom: '28px', borderBottom: '2px solid #e5dfd5', paddingBottom: '20px', gap: '20px' }}>
                {/* Left: Logo */}
                <div style={{ width: '160px', flexShrink: 0 }}>
                  <img src="/huderma_logo.png" alt="Huderma" style={{ width: '100%', maxHeight: '76px', objectFit: 'contain' }} />
                  <div style={{ fontSize: '0.68rem', color: '#c89345', fontWeight: 700, letterSpacing: '0.15em', marginTop: '2px', textAlign: 'center' }}>LOVE YOUR SKIN</div>
                </div>
                {/* Center: Clinic Details */}
                <div style={{ flex: 1, textAlign: 'center', paddingRight: '160px' }}>
                  <div style={{ fontSize: '1.25rem', fontWeight: 800, color: '#c89345' }}>Huderma Dermatology Specialty Clinic</div>
                  <div style={{ fontSize: '1.15rem', fontWeight: 800, color: '#c89345', marginBottom: '6px' }}>ሁደርማ የቆዳ ልዩ ክሊኒክ</div>
                  <div style={{ fontSize: '0.8rem', color: '#292524', display: 'flex', gap: '14px', flexWrap: 'wrap', justifyContent: 'center', marginTop: '4px' }}>
                    <div>Kirkos Sub City, Woreda 01, H. No. 062 (ቂርቆስ ክ/ከተማ ወረዳ 01)</div>
                    <div>•</div>
                    <div>Tel: +251 949 74 44 44 / +251 949 54 44 44</div>
                    <div>•</div>
                    <div>hudermacare@gmail.com | www.huderma.com</div>
                  </div>
                </div>
              </div>

              <div style={{ textAlign: 'center', margin: '32px 0 28px' }}>
                <h2 style={{ fontSize: '1.45rem', fontWeight: 800, textDecoration: 'underline', textUnderlineOffset: '6px', color: '#000000' }}>Medical Certificate</h2>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '22px', fontSize: '0.92rem' }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr', gap: '28px', alignItems: 'flex-end' }}>
                  <div style={{ display: 'flex', alignItems: 'flex-end', gap: '10px' }}><span style={{ fontWeight: 600, minWidth: '70px' }}>Card No.</span><span style={{ flex: 1, borderBottom: '1.5px dashed #000', padding: '0 8px 2px', fontWeight: 700, fontFamily: 'monospace' }}>{showPrintModal.cardNo || activePatient?.mrn}</span></div>
                  <div style={{ display: 'flex', alignItems: 'flex-end', gap: '10px' }}><span style={{ fontWeight: 600, minWidth: '40px' }}>Age</span><span style={{ flex: 1, borderBottom: '1.5px dashed #000', padding: '0 8px 2px', fontWeight: 700 }}>{showPrintModal.age || activePatient?.age}</span></div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr', gap: '28px', alignItems: 'flex-end' }}>
                  <div style={{ display: 'flex', alignItems: 'flex-end', gap: '10px' }}><span style={{ fontWeight: 600, minWidth: '70px' }}>Fullname</span><span style={{ flex: 1, borderBottom: '1.5px dashed #000', padding: '0 8px 2px', fontWeight: 800, textTransform: 'uppercase' }}>{showPrintModal.patientName || activePatient?.name}</span></div>
                  <div style={{ display: 'flex', alignItems: 'flex-end', gap: '10px' }}><span style={{ fontWeight: 600, minWidth: '100px' }}>Examined on</span><span style={{ flex: 1, borderBottom: '1.5px dashed #000', padding: '0 8px 2px', fontWeight: 600 }}>{showPrintModal.examinedOn || certExamDate}</span></div>
                </div>
                <div style={{ display: 'flex', alignItems: 'flex-end', gap: '10px' }}><span style={{ fontWeight: 600, minWidth: '70px' }}>Diagnosis</span><span style={{ flex: 1, borderBottom: '1.5px dashed #000', padding: '0 8px 2px', fontWeight: 700 }}>{showPrintModal.diagnosis || certDiagnosis || diagnosis}</span></div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}><span style={{ fontWeight: 600 }}>Dr's Recommendation</span><div style={{ borderBottom: '1.5px dashed #000', padding: '0 8px 4px', fontWeight: 600, minHeight: '28px' }}>{showPrintModal.recommendation || recommendation}</div></div>
                <div style={{ display: 'flex', alignItems: 'flex-end', gap: '10px' }}><span style={{ fontWeight: 600, minWidth: '150px' }}>Rest Recommended</span><span style={{ width: '90px', borderBottom: '1.5px dashed #000', padding: '0 8px 2px', fontWeight: 800, textAlign: 'center' }}>{showPrintModal.daysExcused || daysExcused}</span><span style={{ fontWeight: 600 }}>Days</span></div>
              </div>

              <div style={{ marginTop: '54px', paddingTop: '10px' }}>
                <div style={{ fontWeight: 800, fontSize: '1rem' }}>{showPrintModal.doctorName || certDoctorName}</div>
                <div style={{ fontSize: '0.82rem', color: '#57534e', fontWeight: 600 }}>{showPrintModal.doctorTitle || certDoctorTitle}</div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Official Prescription Slip Print Modal */}
      {showPrescriptionSlipModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(28,25,23,0.75)', backdropFilter: 'blur(5px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 2000, padding: '20px' }}>
          <div className="glass-panel" style={{ width: '740px', maxHeight: '95vh', overflowY: 'auto', padding: '32px', background: '#ffffff', border: '1px solid var(--border-color)', borderRadius: '12px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', borderBottom: '1px solid #e5dfd5', paddingBottom: '12px' }}>
              <div style={{ fontSize: '0.85rem', fontWeight: 700, color: '#0369a1' }}>Official Medical Prescription Slip</div>
              <div style={{ display: 'flex', gap: '10px' }}>
                <button onClick={printPrescriptionSlip} className="btn-primary" style={{ background: '#059669', borderColor: '#059669' }}>
                  <Printer size={15} /> Print Prescription / PDF
                </button>
                <button onClick={() => setShowPrescriptionSlipModal(false)} className="btn-secondary"><X size={15} /> Close</button>
              </div>
            </div>

            <div id="huderma-printable-prescription" style={{ background: '#ffffff', border: '1px solid #d6cec2', padding: '14px 18px', color: '#1c1917', fontFamily: "'Plus Jakarta Sans', Arial, sans-serif" }}>
              {/* Header with Clinic & Doctor */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '2px solid #059669', paddingBottom: '16px', marginBottom: '20px' }}>
                <div>
                  <div style={{ fontSize: '0.95rem', fontWeight: 800, color: '#059669' }}>Huderma Dermatology Specialty Clinic</div>
                  <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '2px' }}>Department of Outpatient Consultation &amp; Clinical Care</div>
                  <div style={{ fontSize: '0.72rem', color: '#64748b' }}>Tel: +251 949 74 44 44 | Addis Ababa, Ethiopia</div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontWeight: 800, fontSize: '0.95rem', color: '#0f172a' }}>{certDoctorName}</div>
                  <div style={{ fontSize: '0.75rem', color: '#059669', fontWeight: 600 }}>{certDoctorTitle}</div>
                  <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '2px' }}>Date: {new Date().toLocaleDateString()}</div>
                </div>
              </div>

              {/* Patient Details Banner */}
              <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr 1fr', gap: '8px', background: '#f8fafc', padding: '8px 12px', borderRadius: '8px', border: '1px solid #e2e8f0', fontSize: '0.7rem', marginBottom: '14px' }}>
                <div><strong>Patient:</strong> {activePatient?.name || 'Walk-in Patient'}</div>
                <div><strong>MRN / Card:</strong> <span style={{ fontFamily: 'monospace', fontWeight: 700 }}>{activePatient?.mrn || 'N/A'}</span></div>
                <div><strong>Age / Sex:</strong> {activePatient?.age ? `${activePatient.age}y` : 'Adult'} · {activePatient?.gender || 'N/A'}</div>
                <div style={{ gridColumn: '1 / -1', borderTop: '1px solid #e2e8f0', paddingTop: '4px', color: '#334155' }}>
                  <strong>Clinical Diagnosis / Indication:</strong> {diagnosis || 'Clinical Consultation'}
                </div>
              </div>

              {/* Rx Heading */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px' }}>
                <span style={{ fontSize: '1.3rem', fontWeight: 900, fontFamily: 'serif', color: '#059669', fontStyle: 'italic', lineHeight: 1 }}>℞</span>
                <span style={{ fontSize: '0.78rem', fontWeight: 800, color: '#0f172a', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Prescription Orders</span>
              </div>

              {/* Items Table */}
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.72rem', marginBottom: '16px' }}>
                <thead>
                  <tr style={{ background: '#f1f5f9', borderBottom: '1.5px solid #cbd5e1', textAlign: 'left' }}>
                    <th style={{ padding: '6px 8px', width: '32px' }}>#</th>
                    <th style={{ padding: '6px 8px' }}>Prescribed Medication</th>
                    <th style={{ padding: '6px 8px', width: '160px' }}>Frequency</th>
                  </tr>
                </thead>
                <tbody>
                  {(activePrescriptionSlipItems.length > 0 ? activePrescriptionSlipItems : prescribeBasket).map((med, i) => (
                    <tr key={i} style={{ borderBottom: '1px solid #e2e8f0' }}>
                      <td style={{ padding: '6px 8px', fontWeight: 700, color: '#64748b', verticalAlign: 'top' }}>{i + 1}.</td>
                      <td style={{ padding: '6px 8px', verticalAlign: 'top' }}>
                        <div style={{ fontWeight: 700, color: '#0f172a', fontSize: '0.82rem' }}>{med.drugName}</div>
                        {med.instructions ? (
                          <div style={{ fontSize: '0.7rem', color: '#0369a1', marginTop: '2px', fontStyle: 'italic' }}>{med.instructions}</div>
                        ) : null}
                      </td>
                      <td style={{ padding: '6px 8px', verticalAlign: 'top', fontWeight: 600, color: '#0f172a' }}>
                        {med.frequency || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {/* Footer with Doctor Signature & Stamp */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: '40px', paddingTop: '16px', borderTop: '1px solid #e2e8f0' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <div style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
                    Please present this prescription slip to the clinic dispensary or licensed pharmacy.
                  </div>
                  <div style={{ marginTop: '12px', fontSize: '0.82rem', fontWeight: 700, color: '#1e293b' }}>
                    Dispenser: __________________________________
                  </div>
                </div>
                <div style={{ textAlign: 'center', minWidth: '180px' }}>
                  <div style={{ borderBottom: '1.5px dashed #000', marginBottom: '6px', height: '35px' }}></div>
                  <div style={{ fontSize: '0.82rem', fontWeight: 700 }}>{certDoctorName}</div>
                  <div style={{ fontSize: '0.7rem', color: '#64748b' }}>Prescriber Signature &amp; Stamp</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 5. CLINICAL DECISION SUPPORT (CDS) SAFETY ALERT MODAL                    */}
      {/* ========================================================================= */}
      {cdsAlerts.length > 0 && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 10000, background: 'rgba(0,0,0,0.65)', backdropFilter: 'blur(3px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
          <div className="glass-panel" style={{ background: '#ffffff', width: '100%', maxWidth: '580px', borderRadius: '12px', border: '2px solid #ef4444', overflow: 'hidden', boxShadow: '0 20px 40px rgba(0,0,0,0.3)' }}>
            <div style={{ padding: '16px 20px', background: '#fee2e2', borderBottom: '1px solid #fca5a5', display: 'flex', alignItems: 'center', gap: '10px' }}>
              <ShieldAlert size={24} color="#dc2626" />
              <div>
                <h3 style={{ fontSize: '1.05rem', fontWeight: 800, color: '#991b1b', margin: 0 }}>
                  Clinical Decision Support: Safety Warning
                </h3>
                <span style={{ fontSize: '0.75rem', color: '#b91c1c' }}>
                  Patient: <strong>{activePatient?.name}</strong> • Known Allergies: <strong>{activePatient?.allergies || 'None'}</strong>
                </span>
              </div>
            </div>

            <div style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '14px', maxHeight: '60vh', overflowY: 'auto' }}>
              {cdsAlerts.map(alt => (
                <div
                  key={alt.id}
                  style={{
                    padding: '14px',
                    borderRadius: '8px',
                    background: alt.severity === 'CRITICAL' ? '#fef2f2' : '#fffbeb',
                    border: `1.5px solid ${alt.severity === 'CRITICAL' ? '#f87171' : '#fcd34d'}`
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <AlertTriangle size={16} color={alt.severity === 'CRITICAL' ? '#dc2626' : '#d97706'} />
                      <strong style={{ fontSize: '0.85rem', color: alt.severity === 'CRITICAL' ? '#991b1b' : '#92400e' }}>
                        {alt.title}
                      </strong>
                    </div>
                    <span
                      style={{
                        fontSize: '0.65rem',
                        fontWeight: 800,
                        padding: '2px 7px',
                        borderRadius: '4px',
                        background: alt.severity === 'CRITICAL' ? '#dc2626' : '#d97706',
                        color: '#ffffff'
                      }}
                    >
                      {alt.severity}
                    </span>
                  </div>

                  <p style={{ fontSize: '0.78rem', color: '#334155', margin: '4px 0 8px' }}>
                    {alt.mechanism}
                  </p>

                  <div style={{ padding: '8px 10px', background: '#ffffff', borderRadius: '6px', border: '1px solid #e2e8f0', fontSize: '0.74rem', color: '#0f172a' }}>
                    <strong>Clinical Recommendation:</strong> {alt.clinicalRecommendation}
                  </div>
                </div>
              ))}

              <div>
                <label style={{ fontSize: '0.75rem', fontWeight: 700, color: '#334155', display: 'block', marginBottom: '4px' }}>
                  Override Justification (Required for Audit Trail if proceeding):
                </label>
                <input
                  type="text"
                  value={overrideReason}
                  onChange={e => setOverrideReason(e.target.value)}
                  placeholder="e.g. Benefit outweighs risk; desensitization protocol active; monitored administration"
                  style={{ width: '100%', padding: '8px 10px', fontSize: '0.78rem' }}
                />
              </div>
            </div>

            <div style={{ padding: '14px 20px', background: '#f8fafc', borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button
                type="button"
                onClick={() => {
                  setCdsAlerts([]);
                  setPendingCandidateItem(null);
                  setOverrideReason('');
                }}
                className="btn-secondary"
                style={{ padding: '8px 14px' }}
              >
                Cancel &amp; Select Alternate Drug
              </button>
              <button
                type="button"
                onClick={handleConfirmCdsOverride}
                disabled={!overrideReason.trim()}
                className="btn-primary"
                style={{
                  background: overrideReason.trim() ? '#dc2626' : '#94a3b8',
                  borderColor: overrideReason.trim() ? '#b91c1c' : '#94a3b8',
                  padding: '8px 16px',
                  cursor: overrideReason.trim() ? 'pointer' : 'not-allowed'
                }}
              >
                Override Alert &amp; Add Drug
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 6. SCHEDULE FOLLOW-UP APPOINTMENT MODAL (EMR SOAP PLAN)                   */}
      {/* ========================================================================= */}
      {showFollowUpModal && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 10000, background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(3px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
          <div className="glass-panel" style={{ background: '#ffffff', width: '100%', maxWidth: '480px', borderRadius: '12px', overflow: 'hidden', boxShadow: '0 20px 40px rgba(0,0,0,0.25)' }}>
            <div style={{ padding: '16px 20px', background: 'linear-gradient(135deg, #0284c7, #0369a1)', color: '#ffffff', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Calendar size={18} />
                <h3 style={{ fontSize: '1rem', fontWeight: 700, margin: 0 }}>Schedule Follow-up Visit</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowFollowUpModal(false)}
                style={{ background: 'none', border: 'none', color: '#ffffff', cursor: 'pointer' }}
              >
                <X size={18} />
              </button>
            </div>

            <div style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div>
                <label style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-muted)' }}>Patient</label>
                <div style={{ fontWeight: 700, fontSize: '0.88rem' }}>{activePatient?.name} ({activePatient?.mrn})</div>
              </div>

              <div>
                <label style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-muted)' }}>Attending Doctor</label>
                <div style={{ fontWeight: 600, fontSize: '0.85rem' }}>{certDoctorName}</div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: '10px' }}>
                <div>
                  <label style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-muted)' }}>Follow-up Date</label>
                  <input
                    type="date"
                    value={followUpDate}
                    onChange={e => setFollowUpDate(e.target.value)}
                    min={new Date().toISOString().split('T')[0]}
                    required
                  />
                </div>
                <div>
                  <label style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-muted)' }}>Slot Time</label>
                  <input
                    type="time"
                    value={followUpTime}
                    onChange={e => setFollowUpTime(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div>
                <label style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-muted)' }}>Reason / Clinical Objective</label>
                <input
                  type="text"
                  value={followUpReason}
                  onChange={e => setFollowUpReason(e.target.value)}
                  placeholder="e.g. Skin biopsy suture removal & biopsy pathology review"
                  required
                />
              </div>
            </div>

            <div style={{ padding: '14px 20px', background: '#f8fafc', borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button
                type="button"
                onClick={() => setShowFollowUpModal(false)}
                className="btn-secondary"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  try {
                    const slotDateTime = `${followUpDate}T${followUpTime}:00`;
                    await api.post('/appointments', {
                      tenantId: 1,
                      patientId: activePatient.id,
                      doctorId: selectedDoctorId,
                      slotDateTime: slotDateTime,
                      durationMinutes: 30,
                      reasonForVisit: followUpReason
                    });

                    // Append follow-up appointment confirmation line to Clinical Plan
                    setPlan(prev => prev
                      ? `${prev}\n• Scheduled Follow-up Appointment on ${followUpDate} at ${followUpTime} with ${certDoctorName} (${followUpReason})`
                      : `• Scheduled Follow-up Appointment on ${followUpDate} at ${followUpTime} with ${certDoctorName} (${followUpReason})`
                    );

                    setShowFollowUpModal(false);
                    setOrderDispatchedToast(`✓ Follow-up visit booked for ${followUpDate} at ${followUpTime}!`);
                    setTimeout(() => setOrderDispatchedToast(null), 4000);
                  } catch (err: any) {
                    console.error('Book follow-up appointment error:', err);
                    setOrderDispatchedToast(`Appointment booking error: ${err.message || 'Server error'}`);
                    setTimeout(() => setOrderDispatchedToast(null), 4000);
                  }
                }}
                className="btn-primary"
              >
                Confirm &amp; Book Appointment
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
