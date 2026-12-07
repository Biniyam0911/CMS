import React, { useState, useEffect } from 'react';
import {
  Layers, Plus, Search, Edit2, Trash2, CheckCircle2, XCircle, Filter,
  Tag, DollarSign, Building, FileText, X, Check, ArrowUpDown, Sparkles,
  Percent, ShieldCheck, Stethoscope, FlaskConical, Scissors, Pill, HeartPulse,
  Clock, ChevronDown, ChevronUp, AlertCircle
} from 'lucide-react';
import { api, logAudit } from '../../api/apiClient';

interface ServiceCategory {
  id: number;
  name: string;
  code: string;
  description: string;
  itemCount: number;
}

interface ClinicalService {
  id: number;
  code: string;
  name: string;
  categoryId: number;
  categoryName: string;
  department: string;
  standardFee: number;
  taxable: boolean;
  isActive: boolean;
  description: string;
}

interface LabParameter {
  id?: number;
  code: string;
  name: string;
  unit: string;
  normalRangeLow?: number | null;
  normalRangeHigh?: number | null;
  textReferenceRange?: string;
  displayOrder?: number;
  hasGenderRanges?: boolean;
  maleReferenceLow?: number | null;
  maleReferenceHigh?: number | null;
  femaleReferenceLow?: number | null;
  femaleReferenceHigh?: number | null;
}

interface LabTestMaster {
  id: number;
  code: string;
  name: string;
  category: string;
  sampleType: string;
  turnaroundMinutes: number;
  price: number;
  displayOrder: number;
  fastingRequired: boolean;
  isActive: boolean;
  hasGenderRanges?: boolean;
  maleNormalRangeLow?: number | null;
  maleNormalRangeHigh?: number | null;
  femaleNormalRangeLow?: number | null;
  femaleNormalRangeHigh?: number | null;
  textReferenceRange?: string;
  parameters: LabParameter[];
}

const DEFAULT_CATEGORIES: ServiceCategory[] = [
  { id: 1, name: 'Consultation & Outpatient', code: 'CAT-CON', description: 'Physician clinical consultation, follow-ups and triage', itemCount: 5 },
  { id: 2, name: 'Laboratory Diagnostics', code: 'CAT-LAB', description: 'Clinical biochemistry, hematology, urinalysis and pathology', itemCount: 10 },
  { id: 3, name: 'Procedures & Minor Surgery', code: 'CAT-PROC', description: 'Biopsy, excisions, debridement and wound management', itemCount: 6 },
  { id: 4, name: 'Dermatology & Aesthetics', code: 'CAT-DERM', description: 'Laser therapy, chemical peels, cryotherapy and skin rejuvenation', itemCount: 7 },
  { id: 5, name: 'Nursing & Infusions', code: 'CAT-NURS', description: 'Injections, IV fluid hydration, dressings and vitals', itemCount: 4 },
  { id: 6, name: 'Pharmacy & Consumables', code: 'CAT-PHARM', description: 'Prescriptions, medical supplies and topical formulations', itemCount: 12 }
];

const DEFAULT_SERVICES: ClinicalService[] = [
  { id: 1, code: 'SRV-CON-01', name: 'General Dermatology Consultation', categoryId: 1, categoryName: 'Consultation & Outpatient', department: 'Dermatology', standardFee: 500.0, taxable: false, isActive: true, description: 'Initial comprehensive dermatologist examination' },
  { id: 2, code: 'SRV-CON-02', name: 'Specialist Follow-up Consultation', categoryId: 1, categoryName: 'Consultation & Outpatient', department: 'Dermatology', standardFee: 350.0, taxable: false, isActive: true, description: 'Review and management within 14 days' },
  { id: 3, code: 'SRV-CON-03', name: 'Urgent / STAT Consultation', categoryId: 1, categoryName: 'Consultation & Outpatient', department: 'Dermatology / Triage', standardFee: 650.0, taxable: false, isActive: true, description: 'Same-day urgent assessment' },
  { id: 4, code: 'SRV-CON-04', name: 'Teledermatology Remote Review', categoryId: 1, categoryName: 'Consultation & Outpatient', department: 'Telemedicine', standardFee: 400.0, taxable: false, isActive: true, description: 'Online asynchronous photo review & e-Rx' },
  { id: 5, code: 'SRV-DERM-01', name: 'Skin Punch Biopsy (3-4mm)', categoryId: 3, categoryName: 'Procedures & Minor Surgery', department: 'Dermatology Surgery', standardFee: 750.0, taxable: false, isActive: true, description: 'Diagnostic skin biopsy with local anesthesia' },
  { id: 6, code: 'SRV-DERM-02', name: 'Liquid Nitrogen Cryotherapy (1-3 Lesions)', categoryId: 4, categoryName: 'Dermatology & Aesthetics', department: 'Aesthetics Clinic', standardFee: 450.0, taxable: true, isActive: true, description: 'Cryosurgical destruction of benign skin lesions' },
  { id: 7, code: 'SRV-DERM-03', name: 'Chemical Peel Rejuvenation (Salicylic/Glycolic)', categoryId: 4, categoryName: 'Dermatology & Aesthetics', department: 'Aesthetics Clinic', standardFee: 1200.0, taxable: true, isActive: true, description: 'Acne and hyperpigmentation medical peel' },
  { id: 8, code: 'SRV-DERM-04', name: 'Laser Hair & Pigment Therapy (Per Session)', categoryId: 4, categoryName: 'Dermatology & Aesthetics', department: 'Laser Center', standardFee: 1800.0, taxable: true, isActive: true, description: 'Nd:YAG medical laser session' },
  { id: 12, code: 'SRV-NURS-01', name: 'Intravenous Cannulation & Fluid Hydration', categoryId: 5, categoryName: 'Nursing & Infusions', department: 'Nursing / Day Ward', standardFee: 250.0, taxable: false, isActive: true, description: 'IV placement with 500ml Ringer Lactate' }
];

export default function ServicesPage() {
  const [isMobile, setIsMobile] = useState(window.innerWidth <= 768);
  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth <= 768);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const [activeTab, setActiveTab] = useState<'services' | 'lab_catalog' | 'categories'>('services');

  // Categories State
  const [categories, setCategories] = useState<ServiceCategory[]>(() => {
    try {
      const saved = localStorage.getItem('clinic_categories');
      if (saved) return JSON.parse(saved);
    } catch {}
    return DEFAULT_CATEGORIES;
  });

  // Clinical Services State
  const [services, setServices] = useState<ClinicalService[]>(() => {
    try {
      const saved = localStorage.getItem('clinic_services');
      if (saved) return JSON.parse(saved);
    } catch {}
    return DEFAULT_SERVICES;
  });

  // Comprehensive Laboratory Tests & Sub-Tests State (loaded from /lab/catalog)
  const [labTests, setLabTests] = useState<LabTestMaster[]>([]);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');
  const [serviceSortOrder, setServiceSortOrder] = useState<'asc' | 'desc' | 'none'>('none');
  const [expandedLabId, setExpandedLabId] = useState<number | null>(1);

  // Available unique categories derived from both loaded services and categories
  const availableCategories = React.useMemo(() => {
    const set = new Set<string>();
    categories.forEach(c => { if (c.name) set.add(c.name.trim()); });
    services.forEach(s => { if (s.categoryName) set.add(s.categoryName.trim()); });
    return Array.from(set).sort();
  }, [categories, services]);

  // Filtered lists based on search query, category filter and status filter
  const filteredServices = services.filter(s => {
    if (selectedCategoryFilter !== 'ALL') {
      const catName = (s.categoryName || '').trim().toLowerCase();
      const filterVal = selectedCategoryFilter.trim().toLowerCase();
      if (catName !== filterVal) return false;
    }
    if (statusFilter === 'ACTIVE' && !s.isActive) return false;
    if (statusFilter === 'INACTIVE' && s.isActive) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchName = s.name?.toLowerCase().includes(q);
      const matchCode = s.code?.toLowerCase().includes(q);
      const matchCat = s.categoryName?.toLowerCase().includes(q);
      const matchDept = s.department?.toLowerCase().includes(q);
      const matchDesc = s.description?.toLowerCase().includes(q);
      if (!matchName && !matchCode && !matchCat && !matchDept && !matchDesc) return false;
    }
    return true;
  });

  const sortedServices = [...filteredServices].sort((a, b) => {
    if (serviceSortOrder === 'asc') return (a.name || '').localeCompare(b.name || '');
    if (serviceSortOrder === 'desc') return (b.name || '').localeCompare(a.name || '');
    return 0;
  });

  const filteredLabTests = labTests.filter(t => {
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchName = t.name?.toLowerCase().includes(q);
      const matchCode = t.code?.toLowerCase().includes(q);
      const matchCat = t.category?.toLowerCase().includes(q);
      const matchSample = t.sampleType?.toLowerCase().includes(q);
      const matchParams = (t.parameters || []).some(p =>
        p.name?.toLowerCase().includes(q) || p.code?.toLowerCase().includes(q)
      );
      if (!matchName && !matchCode && !matchCat && !matchSample && !matchParams) return false;
    }
    return true;
  });

  const filteredCategories = categories.filter(c => {
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchName = c.name?.toLowerCase().includes(q);
      const matchCode = c.code?.toLowerCase().includes(q);
      const matchDesc = c.description?.toLowerCase().includes(q);
      if (!matchName && !matchCode && !matchDesc) return false;
    }
    return true;
  });

  // Modals State
  const [showServiceModal, setShowServiceModal] = useState(false);
  const [editingService, setEditingService] = useState<ClinicalService | null>(null);

  const [showLabModal, setShowLabModal] = useState(false);
  const [editingLab, setEditingLab] = useState<LabTestMaster | null>(null);

  const [showCategoryModal, setShowCategoryModal] = useState(false);
  const [editingCategory, setEditingCategory] = useState<ServiceCategory | null>(null);

  // Form State for Service
  const [formCode, setFormCode] = useState('');
  const [formName, setFormName] = useState('');
  const [formCategoryId, setFormCategoryId] = useState(1);
  const [formDepartment, setFormDepartment] = useState('Dermatology');
  const [formStandardFee, setFormStandardFee] = useState('500.0');
  const [formTaxable, setFormTaxable] = useState(false);
  const [formIsActive, setFormIsActive] = useState(true);
  const [formDescription, setFormDescription] = useState('');

  // Form State for Lab Test
  const [labFormCode, setLabFormCode] = useState('');
  const [labFormName, setLabFormName] = useState('');
  const [labFormCat, setLabFormCat] = useState('Biochemistry');
  const [labFormSample, setLabFormSample] = useState('Serum');
  const [labFormTat, setLabFormTat] = useState('60');
  const [labFormPrice, setLabFormPrice] = useState('300.0');
  const [labFormFasting, setLabFormFasting] = useState(false);
  const [labFormParams, setLabFormParams] = useState<LabParameter[]>([
    { code: 'PARAM-1', name: 'Primary Analyte', unit: 'mg/dL', normalRangeLow: 10, normalRangeHigh: 50, displayOrder: 1 }
  ]);
  const [labFormDisplayOrder, setLabFormDisplayOrder] = useState(1);

  // Form State for Category
  const [formCatName, setFormCatName] = useState('');
  const [formCatCode, setFormCatCode] = useState('');
  const [formCatDesc, setFormCatDesc] = useState('');

  // Toast
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  // Load backend catalog if available
  const loadBackendServicesAndCategories = async () => {
    try {
      const [srvData, catData, labData] = await Promise.all([
        api.get<any[]>('/services', { limit: 1500 }).catch(() => []),
        api.get<any[]>('/services/categories').catch(() => []),
        api.get<any>('/lab/catalog').catch(() => [])
      ]);

      if (srvData && Array.isArray(srvData) && srvData.length > 0) {
        setServices(srvData.map((s: any) => ({
          id: s.id || s.Id,
          code: s.code || s.Code,
          name: s.name || s.Name,
          categoryId: s.categoryId || s.CategoryId || 1,
          categoryName: s.category || s.Category || 'General Clinical',
          department: s.department || s.Department || 'General Clinical',
          standardFee: Number(s.standardFee ?? s.price ?? s.Price ?? 0),
          taxable: Boolean(s.taxable ?? s.Taxable),
          isActive: Boolean(s.isActive ?? s.IsActive ?? true),
          description: s.description || s.Description || ''
        })));
      }

      if (catData && Array.isArray(catData) && catData.length > 0) {
        setCategories(catData.map((c: any) => ({
          id: c.id || c.Id,
          name: c.name || c.Name,
          code: c.code || c.Code,
          description: c.description || c.Description || '',
          itemCount: c.itemCount || c.ItemCount || 0
        })));
      }

      const rawLab: any[] = Array.isArray(labData) ? labData : (labData?.data ?? labData?.Data ?? []);
      if (rawLab.length > 0) {
        setLabTests(rawLab.map((t: any) => {
          const rawParams: any[] = t.parameters || t.Parameters || [];
          const testHasGender = Boolean(t.hasGenderRanges ?? t.HasGenderRanges ?? false);
          const params: LabParameter[] = rawParams
            .map((p: any) => ({
              code: p.parameterCode || p.ParameterCode || p.code || p.Code || '',
              name: p.parameterName || p.ParameterName || p.name || p.Name || '',
              unit: p.unit || p.Unit || '',
              normalRangeLow: p.referenceLow ?? p.ReferenceLow ?? p.normalRangeLow ?? p.NormalRangeLow ?? null,
              normalRangeHigh: p.referenceHigh ?? p.ReferenceHigh ?? p.normalRangeHigh ?? p.NormalRangeHigh ?? null,
              textReferenceRange: p.textReferenceRange ?? p.TextReferenceRange ?? '',
              hasGenderRanges: Boolean(p.hasGenderRanges ?? p.HasGenderRanges ?? testHasGender),
              maleReferenceLow: p.maleReferenceLow ?? p.MaleReferenceLow ?? null,
              maleReferenceHigh: p.maleReferenceHigh ?? p.MaleReferenceHigh ?? null,
              femaleReferenceLow: p.femaleReferenceLow ?? p.FemaleReferenceLow ?? null,
              femaleReferenceHigh: p.femaleReferenceHigh ?? p.FemaleReferenceHigh ?? null,
              displayOrder: p.displayOrder ?? p.DisplayOrder ?? 1
            }))
            .sort((a: LabParameter, b: LabParameter) => (a.displayOrder ?? 1) - (b.displayOrder ?? 1));

          return {
            id: t.id || t.Id,
            code: t.testCode || t.TestCode || '',
            name: t.testName || t.TestName || '',
            category: t.category || t.Category || 'General Diagnostics',
            sampleType: t.sampleType || t.SampleType || 'Blood / Serum',
            turnaroundMinutes: t.turnaroundMinutes ?? t.TurnaroundMinutes ?? 60,
            price: parseFloat(t.price ?? t.Price ?? 0) || 0,
            displayOrder: t.displayOrder ?? t.DisplayOrder ?? 1,
            fastingRequired: false,
            isActive: true,
            hasGenderRanges: testHasGender,
            maleNormalRangeLow: t.maleNormalRangeLow ?? t.MaleNormalRangeLow ?? null,
            maleNormalRangeHigh: t.maleNormalRangeHigh ?? t.MaleNormalRangeHigh ?? null,
            femaleNormalRangeLow: t.femaleNormalRangeLow ?? t.FemaleNormalRangeLow ?? null,
            femaleNormalRangeHigh: t.femaleNormalRangeHigh ?? t.FemaleNormalRangeHigh ?? null,
            textReferenceRange: t.textReferenceRange ?? t.TextReferenceRange ?? '',
            parameters: params.length > 0 ? params : (
              (t.unit || t.Unit || t.normalRangeLow != null || t.normalRangeHigh != null || t.textReferenceRange || t.TextReferenceRange) ? [
                {
                  code: t.testCode || t.TestCode || 'ANALYTE',
                  name: t.testName || t.TestName || 'Primary Analyte',
                  unit: t.unit || t.Unit || '',
                  normalRangeLow: t.normalRangeLow ?? t.NormalRangeLow ?? null,
                  normalRangeHigh: t.normalRangeHigh ?? t.NormalRangeHigh ?? null,
                  textReferenceRange: t.textReferenceRange ?? t.TextReferenceRange ?? '',
                  hasGenderRanges: testHasGender,
                  maleReferenceLow: t.maleNormalRangeLow ?? t.MaleNormalRangeLow ?? null,
                  maleReferenceHigh: t.maleNormalRangeHigh ?? t.MaleNormalRangeHigh ?? null,
                  femaleReferenceLow: t.femaleNormalRangeLow ?? t.FemaleNormalRangeLow ?? null,
                  femaleReferenceHigh: t.femaleNormalRangeHigh ?? t.FemaleNormalRangeHigh ?? null,
                  displayOrder: 1
                }
              ] : []
            )
          };
        }).sort((a: LabTestMaster, b: LabTestMaster) => a.displayOrder - b.displayOrder));
      }
    } catch (err) {
      console.error('Failed to load services & categories:', err);
    }
  };

  useEffect(() => {
    loadBackendServicesAndCategories();
  }, []);

  const openAddServiceModal = () => {
    setEditingService(null);
    setFormCode(`SRV-${Math.floor(100 + Math.random() * 900)}`);
    setFormName('');
    setFormCategoryId(categories[0]?.id || 1);
    setFormDepartment('Dermatology');
    setFormStandardFee('500.0');
    setFormTaxable(false);
    setFormIsActive(true);
    setFormDescription('');
    setShowServiceModal(true);
  };

  const openEditServiceModal = (srv: ClinicalService) => {
    setEditingService(srv);
    setFormCode(srv.code);
    setFormName(srv.name);
    setFormCategoryId(srv.categoryId);
    setFormDepartment(srv.department);
    setFormStandardFee(String(srv.standardFee));
    setFormTaxable(srv.taxable);
    setFormIsActive(srv.isActive);
    setFormDescription(srv.description);
    setShowServiceModal(true);
  };

  const handleSaveService = async (e: React.FormEvent) => {
    e.preventDefault();
    const cat = categories.find(c => c.id === formCategoryId) || categories[0];
    const fee = parseFloat(formStandardFee) || 0;

    try {
      if (editingService) {
        const payload = {
          code: formCode,
          name: formName,
          category: cat.name,
          department: formDepartment,
          standardFee: fee,
          taxable: formTaxable,
          isActive: formIsActive,
          description: formDescription
        };
        await api.put(`/services/${editingService.id}`, payload);
        await logAudit({
          tableName: 'Services',
          recordId: editingService.id,
          operation: 'EDIT_CLINICAL_SERVICE',
          oldValues: { name: editingService.name, code: editingService.code, fee: editingService.standardFee, category: editingService.categoryName },
          newValues: payload
        });
        showToast(`Updated service: "${formName}"`);
      } else {
        const payload = {
          code: formCode,
          name: formName,
          category: cat.name,
          department: formDepartment,
          standardFee: fee,
          taxable: formTaxable,
          description: formDescription
        };
        const res: any = await api.post('/services', payload);
        await logAudit({
          tableName: 'Services',
          recordId: res?.id || formCode,
          operation: 'ADD_CLINICAL_SERVICE',
          oldValues: null,
          newValues: payload
        });
        showToast(`Created new clinical service: "${formName}"`);
      }
      await loadBackendServicesAndCategories();
    } catch (err) {
      console.error('Failed to save service:', err);
      showToast('Error saving service to database.');
    }
    setShowServiceModal(false);
  };

  const handleDeleteService = async (id: number) => {
    if (window.confirm('Are you sure you want to deactivate this clinical service?')) {
      try {
        await api.delete(`/services/${id}`);
        showToast('Clinical service deactivated in database.');
        await loadBackendServicesAndCategories();
      } catch (err) {
        console.error('Failed to deactivate service:', err);
        showToast('Error deactivating service.');
      }
    }
  };

  // Lab Test Handlers
  const openAddLabModal = () => {
    setEditingLab(null);
    setLabFormCode(`LAB-${Math.floor(100 + Math.random() * 900)}`);
    setLabFormName('');
    setLabFormCat('Biochemistry');
    setLabFormSample('Serum');
    setLabFormTat('60');
    setLabFormPrice('300.0');
    setLabFormFasting(false);
    setLabFormDisplayOrder(1);
    setLabFormParams([
      {
        code: 'PARAM-1',
        name: 'Primary Analyte',
        unit: 'mg/dL',
        normalRangeLow: 10,
        normalRangeHigh: 50,
        textReferenceRange: '',
        displayOrder: 1,
        hasGenderRanges: false,
        maleReferenceLow: null,
        maleReferenceHigh: null,
        femaleReferenceLow: null,
        femaleReferenceHigh: null
      }
    ]);
    setShowLabModal(true);
  };

  const openEditLabModal = (t: LabTestMaster) => {
    setEditingLab(t);
    setLabFormCode(t.code);
    setLabFormName(t.name);
    setLabFormCat(t.category);
    setLabFormSample(t.sampleType);
    setLabFormTat(String(t.turnaroundMinutes));
    setLabFormPrice(String(t.price));
    setLabFormFasting(t.fastingRequired);
    setLabFormDisplayOrder(t.displayOrder ?? 1);
    setLabFormParams(t.parameters && t.parameters.length > 0 
      ? t.parameters.map(p => ({
          ...p,
          hasGenderRanges: Boolean(p.hasGenderRanges ?? t.hasGenderRanges),
          maleReferenceLow: p.maleReferenceLow ?? (p.hasGenderRanges ? null : t.maleNormalRangeLow),
          maleReferenceHigh: p.maleReferenceHigh ?? (p.hasGenderRanges ? null : t.maleNormalRangeHigh),
          femaleReferenceLow: p.femaleReferenceLow ?? (p.hasGenderRanges ? null : t.femaleNormalRangeLow),
          femaleReferenceHigh: p.femaleReferenceHigh ?? (p.hasGenderRanges ? null : t.femaleNormalRangeHigh)
        })) 
      : [{
          code: `${t.code}-1`,
          name: t.name,
          unit: '',
          normalRangeLow: null,
          normalRangeHigh: null,
          textReferenceRange: t.textReferenceRange || '',
          displayOrder: 1,
          hasGenderRanges: Boolean(t.hasGenderRanges),
          maleReferenceLow: t.maleNormalRangeLow,
          maleReferenceHigh: t.maleNormalRangeHigh,
          femaleReferenceLow: t.femaleNormalRangeLow,
          femaleReferenceHigh: t.femaleNormalRangeHigh
        }]);
    setShowLabModal(true);
  };

  const handleAddParamRow = () => {
    setLabFormParams([
      ...labFormParams,
      {
        code: `PARAM-${labFormParams.length + 1}`,
        name: 'New Sub-Parameter',
        unit: '',
        normalRangeLow: null,
        normalRangeHigh: null,
        textReferenceRange: '',
        displayOrder: labFormParams.length + 1,
        hasGenderRanges: false,
        maleReferenceLow: null,
        maleReferenceHigh: null,
        femaleReferenceLow: null,
        femaleReferenceHigh: null
      }
    ]);
  };

  const handleRemoveParamRow = (idx: number) => {
    setLabFormParams(labFormParams.filter((_, i) => i !== idx));
  };

  const handleSaveLabTest = async (e: React.FormEvent) => {
    e.preventDefault();
    const priceNum = parseFloat(labFormPrice) || 0;
    const tatNum = parseInt(labFormTat) || 60;
    const anyParamHasGender = labFormParams.some(p => !!p.hasGenderRanges);
    const firstParam = labFormParams[0];

    const parametersPayload = labFormParams.map((p, idx) => ({
      code: p.code || `${labFormCode}-${idx + 1}`,
      name: p.name || 'Sub-Test Analyte',
      unit: p.unit || '',
      normalRangeLow: p.normalRangeLow != null && p.normalRangeLow !== ('' as any) && !isNaN(Number(p.normalRangeLow)) ? Number(p.normalRangeLow) : null,
      normalRangeHigh: p.normalRangeHigh != null && p.normalRangeHigh !== ('' as any) && !isNaN(Number(p.normalRangeHigh)) ? Number(p.normalRangeHigh) : null,
      textReferenceRange: p.textReferenceRange?.trim() || null,
      displayOrder: p.displayOrder ?? (idx + 1),
      hasGenderRanges: Boolean(p.hasGenderRanges),
      maleReferenceLow: p.hasGenderRanges && p.maleReferenceLow != null && p.maleReferenceLow !== ('' as any) && !isNaN(Number(p.maleReferenceLow)) ? Number(p.maleReferenceLow) : null,
      maleReferenceHigh: p.hasGenderRanges && p.maleReferenceHigh != null && p.maleReferenceHigh !== ('' as any) && !isNaN(Number(p.maleReferenceHigh)) ? Number(p.maleReferenceHigh) : null,
      femaleReferenceLow: p.hasGenderRanges && p.femaleReferenceLow != null && p.femaleReferenceLow !== ('' as any) && !isNaN(Number(p.femaleReferenceLow)) ? Number(p.femaleReferenceLow) : null,
      femaleReferenceHigh: p.hasGenderRanges && p.femaleReferenceHigh != null && p.femaleReferenceHigh !== ('' as any) && !isNaN(Number(p.femaleReferenceHigh)) ? Number(p.femaleReferenceHigh) : null
    }));

    const payload = {
      testCode: labFormCode,
      testName: labFormName,
      category: labFormCat,
      sampleType: labFormSample,
      turnaroundMinutes: tatNum,
      price: priceNum,
      displayOrder: labFormDisplayOrder,
      hasGenderRanges: anyParamHasGender,
      maleNormalRangeLow: firstParam?.hasGenderRanges && firstParam?.maleReferenceLow != null && !isNaN(Number(firstParam.maleReferenceLow)) ? Number(firstParam.maleReferenceLow) : null,
      maleNormalRangeHigh: firstParam?.hasGenderRanges && firstParam?.maleReferenceHigh != null && !isNaN(Number(firstParam.maleReferenceHigh)) ? Number(firstParam.maleReferenceHigh) : null,
      femaleNormalRangeLow: firstParam?.hasGenderRanges && firstParam?.femaleReferenceLow != null && !isNaN(Number(firstParam.femaleReferenceLow)) ? Number(firstParam.femaleReferenceLow) : null,
      femaleNormalRangeHigh: firstParam?.hasGenderRanges && firstParam?.femaleReferenceHigh != null && !isNaN(Number(firstParam.femaleReferenceHigh)) ? Number(firstParam.femaleReferenceHigh) : null,
      unit: firstParam?.unit || '',
      normalRangeLow: firstParam?.normalRangeLow != null && firstParam?.normalRangeLow !== ('' as any) ? Number(firstParam.normalRangeLow) : null,
      normalRangeHigh: firstParam?.normalRangeHigh != null && firstParam?.normalRangeHigh !== ('' as any) ? Number(firstParam.normalRangeHigh) : null,
      textReferenceRange: firstParam?.textReferenceRange?.trim() || null,
      parameters: parametersPayload
    };

    try {
      if (editingLab) {
        await api.put(`/lab/catalog/${editingLab.id}`, payload);
        await logAudit({
          tableName: 'LabTestCatalog',
          recordId: editingLab.id,
          operation: 'EDIT_LAB_TEST',
          oldValues: { name: editingLab.name, code: editingLab.code, price: editingLab.price, category: editingLab.category },
          newValues: { name: labFormName, code: labFormCode, price: priceNum, category: labFormCat }
        });
        showToast(`Updated Lab Test & Sub-Tests: "${labFormName}"`);
      } else {
        const res: any = await api.post('/lab/catalog', payload);
        await logAudit({
          tableName: 'LabTestCatalog',
          recordId: res?.id || labFormCode,
          operation: 'ADD_NEW_LAB_TEST',
          oldValues: null,
          newValues: { name: labFormName, code: labFormCode, price: priceNum, category: labFormCat }
        });
        showToast(`Created Lab Test & Sub-Tests: "${labFormName}"`);
      }
      await loadBackendServicesAndCategories();
    } catch (err) {
      console.error('Failed to save lab test to database:', err);
      showToast('Error saving lab test to database.');
    }
    setShowLabModal(false);
  };

  const handleDeleteLabTest = async (id: number) => {
    if (window.confirm('Are you sure you want to delete this Laboratory Test?')) {
      try {
        await api.delete(`/lab/catalog/${id}`);
        showToast('Lab Test deactivated in catalogue.');
        await loadBackendServicesAndCategories();
      } catch (err) {
        console.error('Failed to delete lab test:', err);
        showToast('Error deleting lab test from catalogue.');
      }
    }
  };

  const openAddCategoryModal = () => {
    setEditingCategory(null);
    setFormCatName('');
    setFormCatCode(`CAT-${Math.floor(10 + Math.random() * 90)}`);
    setFormCatDesc('');
    setShowCategoryModal(true);
  };

  const openEditCategoryModal = (cat: ServiceCategory) => {
    setEditingCategory(cat);
    setFormCatName(cat.name);
    setFormCatCode(cat.code);
    setFormCatDesc(cat.description);
    setShowCategoryModal(true);
  };

  const handleSaveCategory = (e: React.FormEvent) => {
    e.preventDefault();
    let updated: ServiceCategory[];
    if (editingCategory) {
      updated = categories.map(c => c.id === editingCategory.id ? {
        ...c,
        name: formCatName,
        code: formCatCode,
        description: formCatDesc
      } : c);
      showToast(`Updated category: "${formCatName}"`);
    } else {
      const newCat: ServiceCategory = {
        id: Date.now(),
        name: formCatName,
        code: formCatCode,
        description: formCatDesc,
        itemCount: 0
      };
      updated = [...categories, newCat];
      showToast(`Created new category: "${formCatName}"`);
    }
    setCategories(updated);
    try {
      localStorage.setItem('clinic_categories', JSON.stringify(updated));
    } catch {}
    setShowCategoryModal(false);
  };

  return (
    <div>
      {/* Toast Notification */}
      {toastMessage && (
        <div style={{ position: 'fixed', top: '20px', right: '20px', zIndex: 9999, padding: '12px 18px', borderRadius: '8px', background: '#059669', color: '#ffffff', boxShadow: '0 8px 24px rgba(0,0,0,0.18)', display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 600, fontSize: '0.85rem' }}>
          <CheckCircle2 size={18} /> {toastMessage}
        </div>
      )}

      {/* Header Banner */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '18px', flexWrap: 'wrap', gap: '14px' }}>
        <div>
          <h2 style={{ fontSize: '1.15rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--text-main)' }}>
            <Layers color="#0284c7" size={20} /> Service Management & Test Catalogues
          </h2>
          <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
            Configure clinical consultation tariffs, laboratory test parameters & reference ranges, procedure fees, and service categories.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '8px' }}>
          {activeTab === 'services' && (
            <button onClick={openAddServiceModal} className="btn-primary">
              <Plus size={15} /> + Add Clinical Service
            </button>
          )}
          {activeTab === 'lab_catalog' && (
            <button onClick={openAddLabModal} className="btn-primary">
              <FlaskConical size={15} /> + Add Laboratory Test & Analytes
            </button>
          )}
          {activeTab === 'categories' && (
            <button onClick={openAddCategoryModal} className="btn-primary">
              <Tag size={15} /> + Add Service Category
            </button>
          )}
        </div>
      </div>

      {/* Metric Cards */}
      <div className="grid-4" style={{ marginBottom: '18px' }}>
        <div className="glass-panel" style={{ padding: '12px 14px' }}>
          <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 700 }}>CLINICAL SERVICES</div>
          <div style={{ fontSize: '1.35rem', fontWeight: 800, color: 'var(--text-main)', marginTop: '2px' }}>{services.length}</div>
        </div>
        <div className="glass-panel" style={{ padding: '12px 14px', borderLeft: '3px solid #0284c7' }}>
          <div style={{ fontSize: '0.7rem', color: '#0369a1', fontWeight: 700 }}>LABORATORY TESTS</div>
          <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#0284c7', marginTop: '2px' }}>
            {labTests.length} ({labTests.reduce((sum, t) => sum + (t.parameters?.length || 1), 0)} Sub-Tests)
          </div>
        </div>
        <div className="glass-panel" style={{ padding: '12px 14px', borderLeft: '3px solid #059669' }}>
          <div style={{ fontSize: '0.7rem', color: '#059669', fontWeight: 700 }}>SERVICE CATEGORIES</div>
          <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#059669', marginTop: '2px' }}>
            {categories.length}
          </div>
        </div>
        <div className="glass-panel" style={{ padding: '12px 14px', borderLeft: '3px solid #d97706' }}>
          <div style={{ fontSize: '0.7rem', color: '#d97706', fontWeight: 700 }}>AVG CONSULTATION FEE</div>
          <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#d97706', marginTop: '2px' }}>
            Br 475.00
          </div>
        </div>
      </div>

      {/* Tabs for Services, Lab Catalogue, Categories */}
      <div style={{ display: 'flex', gap: '8px', marginBottom: '16px', overflowX: 'auto', WebkitOverflowScrolling: 'touch', paddingBottom: '4px' }}>
        <button
          onClick={() => setActiveTab('services')}
          className={activeTab === 'services' ? 'btn-primary' : 'btn-secondary'}
          style={{ whiteSpace: 'nowrap', flexShrink: 0 }}
        >
          <Layers size={15} /> Clinical Services ({services.length})
        </button>
        <button
          onClick={() => setActiveTab('lab_catalog')}
          className={activeTab === 'lab_catalog' ? 'btn-primary' : 'btn-secondary'}
          style={{ whiteSpace: 'nowrap', flexShrink: 0 }}
        >
          <FlaskConical size={15} /> Laboratory Test Catalogue & Sub-Tests ({labTests.length})
        </button>
        <button
          onClick={() => setActiveTab('categories')}
          className={activeTab === 'categories' ? 'btn-primary' : 'btn-secondary'}
          style={{ whiteSpace: 'nowrap', flexShrink: 0 }}
        >
          <Tag size={15} /> Service Categories ({categories.length})
        </button>
      </div>

      {/* Search & Filter Toolbar */}
      <div style={{
        background: 'var(--bg-card)', padding: '12px 16px', borderRadius: '10px',
        border: '1px solid var(--border-color)', marginBottom: '16px',
        display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap'
      }}>
        <div style={{ position: 'relative', flex: '1 1 280px' }}>
          <Search size={15} style={{ position: 'absolute', left: 12, top: 11, color: 'var(--text-muted)' }} />
          <input
            type="text"
            placeholder={
              activeTab === 'services'
                ? "Search clinical services by name, code, category, department..."
                : activeTab === 'lab_catalog'
                ? "Search laboratory tests, codes, categories, specimens, analytes..."
                : "Search service categories by name, code, description..."
            }
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            style={{
              width: '100%', padding: '8px 32px 8px 36px', borderRadius: 8,
              border: '1.5px solid var(--border-color)', background: 'var(--bg-input)',
              fontSize: '0.82rem', color: 'var(--text-main)', boxSizing: 'border-box'
            }}
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              style={{ position: 'absolute', right: 10, top: 9, background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)' }}
              title="Clear search"
            >
              <X size={14} />
            </button>
          )}
        </div>

        {activeTab === 'services' && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Filter size={14} color="var(--text-muted)" />
              <select
                value={selectedCategoryFilter}
                onChange={e => setSelectedCategoryFilter(e.target.value)}
                style={{
                  padding: '8px 12px', borderRadius: 8, border: '1.5px solid var(--border-color)',
                  background: 'var(--bg-input)', fontSize: '0.82rem', color: 'var(--text-main)'
                }}
              >
                <option value="ALL">All Categories</option>
                {availableCategories.map(cat => (
                  <option key={cat} value={cat}>{cat}</option>
                ))}
              </select>
            </div>
            <select
              value={statusFilter}
              onChange={e => setStatusFilter(e.target.value as any)}
              style={{
                padding: '8px 12px', borderRadius: 8, border: '1.5px solid var(--border-color)',
                background: 'var(--bg-input)', fontSize: '0.82rem', color: 'var(--text-main)'
              }}
              title="Filter active or inactive services"
            >
              <option value="ALL">All Status</option>
              <option value="ACTIVE">Active Services</option>
              <option value="INACTIVE">Inactive Services</option>
            </select>
          </div>
        )}

        {/* Match Count Badge */}
        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 6 }}>
          <span>
            {activeTab === 'services' && `Showing ${filteredServices.length} of ${services.length} services`}
            {activeTab === 'lab_catalog' && `Showing ${filteredLabTests.length} of ${labTests.length} tests`}
            {activeTab === 'categories' && `Showing ${filteredCategories.length} of ${categories.length} categories`}
          </span>
          {(searchQuery || selectedCategoryFilter !== 'ALL' || statusFilter !== 'ALL' || serviceSortOrder !== 'none') && (
            <button
              onClick={() => { setSearchQuery(''); setSelectedCategoryFilter('ALL'); setStatusFilter('ALL'); setServiceSortOrder('none'); }}
              style={{
                background: 'none', border: 'none', color: '#0284c7', fontSize: '0.72rem',
                cursor: 'pointer', textDecoration: 'underline', padding: 0
              }}
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {/* ========================================================================= */}
      {/* TAB 1: CLINICAL SERVICES CATALOGUE                                        */}
      {/* ========================================================================= */}
      {activeTab === 'services' && (
        <div className="glass-panel" style={{ padding: isMobile ? '12px' : '18px' }}>
          {filteredServices.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '36px 16px', color: 'var(--text-muted)' }}>
              <Search size={32} style={{ margin: '0 auto 8px', opacity: 0.35 }} />
              <div style={{ fontWeight: 700, fontSize: '0.95rem', color: 'var(--text-main)', marginBottom: 4 }}>
                No clinical services found
              </div>
              <div style={{ fontSize: '0.78rem', marginBottom: 12 }}>
                {searchQuery || selectedCategoryFilter !== 'ALL'
                  ? 'No services match your active search or category filter.'
                  : 'No clinical services configured yet.'}
              </div>
              {(searchQuery || selectedCategoryFilter !== 'ALL' || statusFilter !== 'ALL') && (
                <button
                  onClick={() => { setSearchQuery(''); setSelectedCategoryFilter('ALL'); setStatusFilter('ALL'); setServiceSortOrder('none'); }}
                  className="btn-secondary"
                  style={{ fontSize: '0.75rem', padding: '4px 10px' }}
                >
                  Clear search &amp; filter
                </button>
              )}
            </div>
          ) : (
            <div className="table-responsive">
              <table className="cms-table">
                <thead>
                  <tr>
                    <th>Service Code</th>
                    <th
                      onClick={() => setServiceSortOrder(prev => prev === 'asc' ? 'desc' : (prev === 'desc' ? 'none' : 'asc'))}
                      style={{ cursor: 'pointer', userSelect: 'none' }}
                      title="Click to sort by Service Name"
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        Service Name
                        <ArrowUpDown size={12} style={{ opacity: serviceSortOrder !== 'none' ? 1 : 0.4, color: serviceSortOrder !== 'none' ? '#0284c7' : 'inherit' }} />
                        {serviceSortOrder === 'asc' && <span style={{ fontSize: '0.65rem', color: '#0284c7' }}>▲</span>}
                        {serviceSortOrder === 'desc' && <span style={{ fontSize: '0.65rem', color: '#0284c7' }}>▼</span>}
                      </div>
                    </th>
                    <th>Category</th>
                    <th>Department</th>
                    <th>Standard Fee (Br)</th>
                    <th>Tax</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {sortedServices.map(s => (
                    <tr key={s.id}>
                      <td><span style={{ fontFamily: 'monospace', fontWeight: 700, color: '#0369a1' }}>{s.code}</span></td>
                      <td><strong>{s.name}</strong></td>
                      <td><span className="badge badge-info">{s.categoryName}</span></td>
                      <td>{s.department}</td>
                      <td><strong style={{ color: '#059669' }}>Br {s.standardFee.toFixed(2)}</strong></td>
                      <td>{s.taxable ? 'VAT 15%' : 'Exempt'}</td>
                      <td>
                        <span className={s.isActive ? "badge badge-normal" : "badge badge-critical"}>
                          {s.isActive ? "Active" : "Inactive"}
                        </span>
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: '5px' }}>
                          <button onClick={() => openEditServiceModal(s)} title="Edit service parameters" className="btn-secondary" style={{ padding: '3px 6px' }}><Edit2 size={12} /></button>
                          <button onClick={() => handleDeleteService(s.id)} title="Delete service" className="btn-secondary" style={{ padding: '3px 6px', color: '#b91c1c' }}><Trash2 size={12} /></button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 2: COMPLETE LABORATORY TEST CATALOGUE & SUB-TESTS / PARAMETERS        */}
      {/* ========================================================================= */}
      {activeTab === 'lab_catalog' && (
        <div className="glass-panel" style={{ padding: '18px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <h3 style={{ fontSize: '1rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '6px' }}>
                <FlaskConical size={16} color="#0284c7" /> Diagnostic Laboratory Test & Sub-Parameter Directory
              </h3>
              <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                Configure analyte units, normal range thresholds, specimens, TAT and tariffs
              </span>
            </div>
            <button onClick={openAddLabModal} className="btn-primary">
              <Plus size={14} /> + New Lab Test
            </button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {filteredLabTests.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)' }}>
                <FlaskConical size={32} style={{ opacity: 0.3, margin: '0 auto 10px' }} />
                <div style={{ fontSize: '0.9rem' }}>No lab tests match your search.</div>
              </div>
            ) : filteredLabTests.map(test => {
              const isExpanded = expandedLabId === test.id;
              return (
                <div
                  key={test.id}
                  style={{
                    border: '1px solid var(--border-color)',
                    borderRadius: '8px',
                    background: '#ffffff',
                    overflow: 'hidden'
                  }}
                >
                  {/* Test Master Header Row */}
                  <div
                    onClick={() => setExpandedLabId(isExpanded ? null : test.id)}
                    style={{
                      padding: isMobile ? '10px 12px' : '12px 16px',
                      background: isExpanded ? '#e0f2fe' : '#ffffff',
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: isMobile ? 'column' : 'row',
                      justifyContent: 'space-between',
                      alignItems: isMobile ? 'flex-start' : 'center',
                      gap: isMobile ? '10px' : '14px'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                      <FlaskConical size={18} color="#0284c7" style={{ flexShrink: 0 }} />
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                          <span style={{ fontFamily: 'monospace', fontWeight: 700, color: '#0369a1', fontSize: '0.85rem' }}>
                            {test.code}
                          </span>
                          <strong style={{ fontSize: '0.9rem', color: 'var(--text-main)' }}>{test.name}</strong>
                          <span className="badge badge-info" style={{ fontSize: '0.68rem' }}>{test.category}</span>
                          {test.fastingRequired && <span className="badge badge-warning" style={{ fontSize: '0.65rem' }}>Fasting Req.</span>}
                        </div>
                        <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                          Specimen: <strong>{test.sampleType}</strong> • Turnaround: <strong>{test.turnaroundMinutes} Mins</strong> • Sub-Tests: <strong>{test.parameters?.length || 1}</strong> • Order: <strong>#{test.displayOrder ?? 1}</strong>
                        </div>
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: isMobile ? 'space-between' : 'flex-end', width: isMobile ? '100%' : 'auto', gap: '14px' }}>
                      <strong style={{ color: '#059669', fontSize: '0.95rem' }}>Br {test.price.toFixed(2)}</strong>
                      <div style={{ display: 'flex', gap: '5px' }}>
                        <button
                          onClick={e => { e.stopPropagation(); openEditLabModal(test); }}
                          className="btn-secondary"
                          style={{ padding: '3px 8px', fontSize: '0.72rem' }}
                        >
                          <Edit2 size={12} /> Edit
                        </button>
                        <button
                          onClick={e => { e.stopPropagation(); handleDeleteLabTest(test.id); }}
                          className="btn-secondary"
                          style={{ padding: '3px 8px', fontSize: '0.72rem', color: '#b91c1c' }}
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                      {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                    </div>
                  </div>

                  {/* Sub-Parameters Table */}
                  {isExpanded && (
                    <div style={{ padding: isMobile ? '10px 12px' : '14px 20px', background: '#fcfbf8', borderTop: '1px solid var(--border-color)' }}>
                      <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#0369a1', marginBottom: '8px', textTransform: 'uppercase' }}>
                        Sub-Tests / Analyte Parameters & Biological Reference Ranges:
                      </div>

                      <div className="table-responsive">
                        <table className="cms-table" style={{ background: '#ffffff' }}>
                          <thead>
                            <tr>
                              <th style={{ width: '40px', textAlign: 'center' }}>#</th>
                              <th>Parameter Code</th>
                              <th>Analyte / Sub-Test Name</th>
                              <th>Measurement Unit</th>
                              <th>Reference Range</th>
                            </tr>
                          </thead>
                          <tbody>
                            {(test.parameters || []).map((p, idx) => {
                              const hasText = !!p.textReferenceRange?.trim();
                              const hasNumeric = (p.normalRangeLow != null || p.normalRangeHigh != null);
                              return (
                                <tr key={idx}>
                                  <td style={{ textAlign: 'center', color: '#94a3b8', fontSize: '0.75rem' }}>{p.displayOrder ?? (idx + 1)}</td>
                                  <td><span style={{ fontFamily: 'monospace', fontWeight: 700 }}>{p.code}</span></td>
                                  <td><strong>{p.name}</strong></td>
                                  <td>{p.unit || '—'}</td>
                                  <td>
                                    {p.hasGenderRanges ? (
                                      <span style={{ fontSize: '0.74rem' }}>
                                        <span style={{ color: '#0369a1', fontWeight: 600 }}>♂ M: {p.maleReferenceLow ?? p.normalRangeLow ?? '?'}–{p.maleReferenceHigh ?? p.normalRangeHigh ?? '?'}</span>
                                        {' | '}
                                        <span style={{ color: '#be185d', fontWeight: 600 }}>♀ F: {p.femaleReferenceLow ?? p.normalRangeLow ?? '?'}–{p.femaleReferenceHigh ?? p.normalRangeHigh ?? '?'}</span>
                                      </span>
                                    ) : hasText ? (
                                      <span style={{ color: '#0369a1', fontWeight: 700, background: '#e0f2fe', padding: '2px 8px', borderRadius: '4px', fontSize: '0.74rem' }}>
                                        {p.textReferenceRange}
                                      </span>
                                    ) : hasNumeric ? (
                                      <span style={{ color: '#059669', fontWeight: 600 }}>
                                        {p.normalRangeLow != null ? p.normalRangeLow : '0'} – {p.normalRangeHigh != null ? p.normalRangeHigh : '∞'}
                                      </span>
                                    ) : (
                                      <span style={{ color: 'var(--text-muted)' }}>—</span>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 3: SERVICE CATEGORIES                                                 */}
      {/* ========================================================================= */}
      {activeTab === 'categories' && (
        <div className="glass-panel" style={{ padding: '18px' }}>
          {filteredCategories.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)' }}>
              <div style={{ fontSize: '0.9rem' }}>No categories match your search.</div>
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '14px' }}>
              {filteredCategories.map(c => (
                <div key={c.id} style={{ padding: '16px', borderRadius: '8px', background: '#fdfcf9', border: '1px solid var(--border-color)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ fontFamily: 'monospace', fontWeight: 700, color: '#0369a1' }}>{c.code}</span>
                    <button onClick={() => openEditCategoryModal(c)} className="btn-secondary" style={{ padding: '2px 6px' }}><Edit2 size={11} /></button>
                  </div>
                  <h4 style={{ fontSize: '0.95rem', fontWeight: 700, marginTop: '4px' }}>{c.name}</h4>
                  <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '4px' }}>{c.description}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: ADD / EDIT LABORATORY TEST & ANALYTE BUILDER                       */}
      {/* ========================================================================= */}
      {showLabModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15, 23, 42, 0.55)', backdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: isMobile ? '8px' : '16px' }}>
          <div className="glass-panel" style={{ width: '100%', maxWidth: '880px', maxHeight: '92vh', overflowY: 'auto', padding: isMobile ? '16px' : '26px', background: 'rgba(255, 255, 255, 0.96)', backdropFilter: 'blur(20px)', border: '1px solid rgba(186, 230, 253, 0.8)', borderRadius: '16px', boxShadow: '0 25px 60px -15px rgba(2, 132, 199, 0.25), 0 0 0 1px rgba(186, 230, 253, 0.6)' }}>
            
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px', borderBottom: '1px solid var(--border-color)', paddingBottom: '10px' }}>
              <div>
                <h3 style={{ fontSize: '1.05rem', fontWeight: 700 }}>
                  {editingLab ? 'Edit Diagnostic Laboratory Test' : 'Add New Laboratory Test'}
                </h3>
                <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Define test tariff, specimen, and sub-parameters with optional gender-based reference ranges</span>
              </div>
              <button onClick={() => setShowLabModal(false)} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}><X size={18} /></button>
            </div>

            <form onSubmit={handleSaveLabTest} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '130px 1fr', gap: '10px' }}>
                <div>
                  <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600 }}>Test Code *</label>
                  <input type="text" value={labFormCode} onChange={e => setLabFormCode(e.target.value)} required style={{ fontFamily: 'monospace', fontWeight: 700 }} />
                </div>
                <div>
                  <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600 }}>Test Full Name *</label>
                  <input type="text" value={labFormName} onChange={e => setLabFormName(e.target.value)} placeholder="e.g. Complete Blood Count (CBC)" required />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr 1fr 80px', gap: '10px' }}>
                <div>
                  <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600 }}>Category</label>
                  <select value={labFormCat} onChange={e => setLabFormCat(e.target.value)}>
                    <option value="Hematology">Hematology</option>
                    <option value="Biochemistry">Biochemistry</option>
                    <option value="Clinical Pathology">Clinical Pathology</option>
                    <option value="Immunoassay">Immunoassay</option>
                    <option value="Microbiology">Microbiology</option>
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600 }}>Specimen Type</label>
                  <input type="text" value={labFormSample} onChange={e => setLabFormSample(e.target.value)} placeholder="Serum / Whole Blood" required />
                </div>
                <div>
                  <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600 }}>Price Tariff (Br) *</label>
                  <input type="number" step="0.5" value={labFormPrice} onChange={e => setLabFormPrice(e.target.value)} required />
                </div>
                <div>
                  <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600 }}>Display Order</label>
                  <input type="number" min={1} value={labFormDisplayOrder} onChange={e => setLabFormDisplayOrder(parseInt(e.target.value) || 1)} title="Controls the order tests appear in lists. Lower numbers appear first." />
                </div>
              </div>

              {/* Sub-Parameters Section */}
              <div style={{ padding: '12px', background: '#fdfcf9', borderRadius: '8px', border: '1px solid var(--border-color)', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '6px' }}>
                  <div>
                    <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#0369a1' }}>
                      Sub-Parameters & Analytes ({labFormParams.length})
                    </span>
                    <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginLeft: '8px' }}>
                      Tick "Gender Range" on any sub-test to specify separate ♂ Male & ♀ Female reference intervals.
                    </span>
                  </div>
                  <button type="button" onClick={handleAddParamRow} className="btn-secondary" style={{ padding: '3px 8px', fontSize: '0.7rem' }}>
                    <Plus size={12} /> Add Analyte Row
                  </button>
                </div>

                <div style={{ overflowX: 'auto', maxHeight: '350px' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', minWidth: '820px' }}>
                    <div style={{ display: 'grid', gridTemplateColumns: '36px 85px 1.2fr 65px 115px 1.8fr 32px', gap: '6px', fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', paddingBottom: '2px', borderBottom: '1px solid #e2e8f0' }}>
                      <span style={{ textAlign: 'center' }}>#</span>
                      <span>Code</span>
                      <span>Analyte Name *</span>
                      <span>Unit</span>
                      <span>Gender / Ref Type</span>
                      <span>Reference Range</span>
                      <span></span>
                    </div>
                    {labFormParams.map((p, idx) => {
                      const isTextType = !p.hasGenderRanges && (!!p.textReferenceRange?.trim() || (p.normalRangeLow == null && p.normalRangeHigh == null && p.textReferenceRange !== undefined));
                      return (
                        <div key={idx} style={{ display: 'grid', gridTemplateColumns: '36px 85px 1.2fr 65px 115px 1.8fr 32px', gap: '6px', alignItems: 'center', background: '#ffffff', padding: '6px', borderRadius: '6px', border: '1px solid #f1f5f9' }}>
                          <input type="number" min={1} placeholder="#" value={p.displayOrder ?? (idx + 1)} onChange={e => { const u = [...labFormParams]; u[idx].displayOrder = parseInt(e.target.value) || idx + 1; setLabFormParams(u); }} style={{ fontSize: '0.72rem', textAlign: 'center', padding: '4px' }} title="Display order" />
                          <input type="text" placeholder="Code" value={p.code} onChange={e => { const u = [...labFormParams]; u[idx].code = e.target.value; setLabFormParams(u); }} style={{ fontSize: '0.72rem', padding: '4px' }} />
                          <input type="text" placeholder="Analyte Name" value={p.name} onChange={e => { const u = [...labFormParams]; u[idx].name = e.target.value; setLabFormParams(u); }} style={{ fontSize: '0.72rem', padding: '4px' }} required />
                          <input type="text" placeholder="Unit" value={p.unit} onChange={e => { const u = [...labFormParams]; u[idx].unit = e.target.value; setLabFormParams(u); }} style={{ fontSize: '0.72rem', padding: '4px' }} />
                          
                          {/* Gender Range Checkbox & Ref Type Selector */}
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', cursor: 'pointer', fontSize: '0.69rem', fontWeight: 700, color: p.hasGenderRanges ? '#0284c7' : '#64748b' }} title="Enable separate male and female reference ranges for this sub-test">
                              <input
                                type="checkbox"
                                checked={!!p.hasGenderRanges}
                                onChange={e => {
                                  const u = [...labFormParams];
                                  u[idx].hasGenderRanges = e.target.checked;
                                  if (e.target.checked) {
                                    if (u[idx].maleReferenceLow == null && u[idx].normalRangeLow != null) u[idx].maleReferenceLow = u[idx].normalRangeLow;
                                    if (u[idx].maleReferenceHigh == null && u[idx].normalRangeHigh != null) u[idx].maleReferenceHigh = u[idx].normalRangeHigh;
                                    if (u[idx].femaleReferenceLow == null && u[idx].normalRangeLow != null) u[idx].femaleReferenceLow = u[idx].normalRangeLow;
                                    if (u[idx].femaleReferenceHigh == null && u[idx].normalRangeHigh != null) u[idx].femaleReferenceHigh = u[idx].normalRangeHigh;
                                  }
                                  setLabFormParams(u);
                                }}
                                style={{ accentColor: '#0284c7', width: '13px', height: '13px', cursor: 'pointer' }}
                              />
                              <span>Gender Range</span>
                            </label>
                            {!p.hasGenderRanges ? (
                              <select
                                value={isTextType ? 'text' : 'numeric'}
                                onChange={e => {
                                  const u = [...labFormParams];
                                  if (e.target.value === 'text') {
                                    u[idx].textReferenceRange = u[idx].textReferenceRange || 'Negative';
                                    u[idx].normalRangeLow = null;
                                    u[idx].normalRangeHigh = null;
                                  } else {
                                    u[idx].textReferenceRange = '';
                                    u[idx].normalRangeLow = 0;
                                    u[idx].normalRangeHigh = 100;
                                  }
                                  setLabFormParams(u);
                                }}
                                style={{ fontSize: '0.68rem', padding: '1px 3px', borderRadius: '4px', border: '1px solid var(--border-color)', background: isTextType ? '#f0f9ff' : '#f0fdf4', color: isTextType ? '#0369a1' : '#15803d', fontWeight: 600 }}
                              >
                                <option value="numeric">Numeric</option>
                                <option value="text">Text / Value</option>
                              </select>
                            ) : (
                              <span style={{ fontSize: '0.64rem', fontWeight: 800, color: '#0284c7', background: '#e0f2fe', padding: '1px 5px', borderRadius: '3px', textAlign: 'center' }}>
                                ♂ Male / ♀ Female
                              </span>
                            )}
                          </div>

                          {/* Range Inputs */}
                          {p.hasGenderRanges ? (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', background: '#f8fafc', padding: '4px 6px', borderRadius: '6px', border: '1px solid #cbd5e1' }}>
                              {/* Male Range */}
                              <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                                <span style={{ fontSize: '0.68rem', fontWeight: 800, color: '#0369a1', width: '38px', display: 'inline-flex', alignItems: 'center', gap: '2px' }}>
                                  ♂ M:
                                </span>
                                <input
                                  type="number"
                                  step="any"
                                  placeholder="M.Low"
                                  value={p.maleReferenceLow ?? ''}
                                  onChange={e => {
                                    const u = [...labFormParams];
                                    u[idx].maleReferenceLow = e.target.value !== '' ? parseFloat(e.target.value) : null;
                                    setLabFormParams(u);
                                  }}
                                  style={{ fontSize: '0.7rem', padding: '2px 4px', width: '68px', borderColor: '#93c5fd', borderRadius: '4px' }}
                                  title="Male normal low boundary"
                                />
                                <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>–</span>
                                <input
                                  type="number"
                                  step="any"
                                  placeholder="M.High"
                                  value={p.maleReferenceHigh ?? ''}
                                  onChange={e => {
                                    const u = [...labFormParams];
                                    u[idx].maleReferenceHigh = e.target.value !== '' ? parseFloat(e.target.value) : null;
                                    setLabFormParams(u);
                                  }}
                                  style={{ fontSize: '0.7rem', padding: '2px 4px', width: '68px', borderColor: '#93c5fd', borderRadius: '4px' }}
                                  title="Male normal high boundary"
                                />
                              </div>

                              {/* Female Range */}
                              <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                                <span style={{ fontSize: '0.68rem', fontWeight: 800, color: '#be185d', width: '38px', display: 'inline-flex', alignItems: 'center', gap: '2px' }}>
                                  ♀ F:
                                </span>
                                <input
                                  type="number"
                                  step="any"
                                  placeholder="F.Low"
                                  value={p.femaleReferenceLow ?? ''}
                                  onChange={e => {
                                    const u = [...labFormParams];
                                    u[idx].femaleReferenceLow = e.target.value !== '' ? parseFloat(e.target.value) : null;
                                    setLabFormParams(u);
                                  }}
                                  style={{ fontSize: '0.7rem', padding: '2px 4px', width: '68px', borderColor: '#fbcfe8', borderRadius: '4px' }}
                                  title="Female normal low boundary"
                                />
                                <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>–</span>
                                <input
                                  type="number"
                                  step="any"
                                  placeholder="F.High"
                                  value={p.femaleReferenceHigh ?? ''}
                                  onChange={e => {
                                    const u = [...labFormParams];
                                    u[idx].femaleReferenceHigh = e.target.value !== '' ? parseFloat(e.target.value) : null;
                                    setLabFormParams(u);
                                  }}
                                  style={{ fontSize: '0.7rem', padding: '2px 4px', width: '68px', borderColor: '#fbcfe8', borderRadius: '4px' }}
                                  title="Female normal high boundary"
                                />
                              </div>
                            </div>
                          ) : isTextType ? (
                            <input
                              type="text"
                              placeholder="e.g. Negative, Non-Reactive, >28, Normal"
                              value={p.textReferenceRange || ''}
                              onChange={e => {
                                const u = [...labFormParams];
                                u[idx].textReferenceRange = e.target.value;
                                u[idx].normalRangeLow = null;
                                u[idx].normalRangeHigh = null;
                                setLabFormParams(u);
                              }}
                              style={{ fontSize: '0.72rem', padding: '4px 8px', borderColor: '#0284c7', background: '#f8fafc', fontWeight: 600 }}
                              title="Enter qualitative or custom reference text (e.g. Negative, Positive, >28, Trace)"
                            />
                          ) : (
                            <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
                              <input
                                type="number"
                                step="any"
                                placeholder="Low"
                                value={p.normalRangeLow ?? ''}
                                onChange={e => {
                                  const u = [...labFormParams];
                                  u[idx].normalRangeLow = e.target.value !== '' ? parseFloat(e.target.value) : null;
                                  setLabFormParams(u);
                                }}
                                style={{ fontSize: '0.72rem', padding: '4px', width: '50%' }}
                                title="Normal low boundary"
                              />
                              <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>–</span>
                              <input
                                type="number"
                                step="any"
                                placeholder="High"
                                value={p.normalRangeHigh ?? ''}
                                onChange={e => {
                                  const u = [...labFormParams];
                                  u[idx].normalRangeHigh = e.target.value !== '' ? parseFloat(e.target.value) : null;
                                  setLabFormParams(u);
                                }}
                                style={{ fontSize: '0.72rem', padding: '4px', width: '50%' }}
                                title="Normal high boundary"
                              />
                            </div>
                          )}

                          <button type="button" onClick={() => handleRemoveParamRow(idx)} style={{ background: 'none', border: 'none', color: '#b91c1c', cursor: 'pointer', padding: '4px' }} title="Remove Analyte">
                            <Trash2 size={13} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '6px' }}>
                <button type="button" onClick={() => setShowLabModal(false)} className="btn-secondary">Cancel</button>
                <button type="submit" className="btn-primary">
                  <Check size={14} /> {editingLab ? 'Save Lab Test' : 'Create Lab Test'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: ADD / EDIT CLINICAL SERVICE (Every Parameter Editable)             */}
      {/* ========================================================================= */}
      {showServiceModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15, 23, 42, 0.55)', backdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: isMobile ? '8px' : '16px' }}>
          <div className="glass-panel" style={{ width: '100%', maxWidth: '640px', maxHeight: '92vh', overflowY: 'auto', padding: isMobile ? '16px' : '26px', background: 'rgba(255, 255, 255, 0.96)', backdropFilter: 'blur(20px)', border: '1px solid rgba(186, 230, 253, 0.8)', borderRadius: '16px', boxShadow: '0 25px 60px -15px rgba(2, 132, 199, 0.25), 0 0 0 1px rgba(186, 230, 253, 0.6)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px', borderBottom: '1px solid var(--border-color)', paddingBottom: '10px' }}>
              <div>
                <h3 style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--text-main)' }}>
                  {editingService ? `Edit Clinical Service — ${editingService.code}` : 'Add New Clinical Service'}
                </h3>
                <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                  Configure all service parameters: code, name, category, department, standard tariff, tax, and status
                </span>
              </div>
              <button onClick={() => setShowServiceModal(false)} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}><X size={18} /></button>
            </div>

            <form onSubmit={handleSaveService} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              {/* Row 1: Code & Name */}
              <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '150px 1fr', gap: '12px' }}>
                <div>
                  <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600, display: 'block', marginBottom: '4px' }}>Service Code *</label>
                  <input
                    type="text"
                    value={formCode}
                    onChange={e => setFormCode(e.target.value)}
                    required
                    placeholder="e.g. SRV-CON-01"
                    style={{ fontFamily: 'monospace', fontWeight: 700, width: '100%' }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600, display: 'block', marginBottom: '4px' }}>Service Name *</label>
                  <input
                    type="text"
                    value={formName}
                    onChange={e => setFormName(e.target.value)}
                    required
                    placeholder="e.g. General Dermatology Consultation"
                    style={{ width: '100%' }}
                  />
                </div>
              </div>

              {/* Row 2: Category & Department */}
              <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: '12px' }}>
                <div>
                  <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600, display: 'block', marginBottom: '4px' }}>Category *</label>
                  <select
                    value={formCategoryId}
                    onChange={e => setFormCategoryId(Number(e.target.value))}
                    style={{ width: '100%' }}
                  >
                    {categories.map(c => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.code})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600, display: 'block', marginBottom: '4px' }}>Department *</label>
                  <input
                    type="text"
                    value={formDepartment}
                    onChange={e => setFormDepartment(e.target.value)}
                    required
                    placeholder="e.g. Dermatology / Triage"
                    style={{ width: '100%' }}
                  />
                </div>
              </div>

              {/* Row 3: Standard Fee & Taxation & Status */}
              <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1.2fr 1fr 1fr', gap: '12px' }}>
                <div>
                  <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600, display: 'block', marginBottom: '4px' }}>Standard Fee (Br) *</label>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    value={formStandardFee}
                    onChange={e => setFormStandardFee(e.target.value)}
                    required
                    style={{ width: '100%', fontWeight: 700, color: '#059669' }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600, display: 'block', marginBottom: '4px' }}>Tax Treatment</label>
                  <select
                    value={formTaxable ? 'VAT15' : 'EXEMPT'}
                    onChange={e => setFormTaxable(e.target.value === 'VAT15')}
                    style={{ width: '100%' }}
                  >
                    <option value="EXEMPT">Exempt (0% VAT)</option>
                    <option value="VAT15">Taxable (15% VAT)</option>
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600, display: 'block', marginBottom: '4px' }}>Active Status</label>
                  <select
                    value={formIsActive ? 'ACTIVE' : 'INACTIVE'}
                    onChange={e => setFormIsActive(e.target.value === 'ACTIVE')}
                    style={{ width: '100%' }}
                  >
                    <option value="ACTIVE">Active</option>
                    <option value="INACTIVE">Inactive / Disabled</option>
                  </select>
                </div>
              </div>

              {/* Row 4: Description */}
              <div>
                <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600, display: 'block', marginBottom: '4px' }}>Clinical / Billing Description</label>
                <textarea
                  value={formDescription}
                  onChange={e => setFormDescription(e.target.value)}
                  rows={3}
                  placeholder="Detailed description of clinical scope, indications, or billing instructions..."
                  style={{ width: '100%', resize: 'vertical' }}
                />
              </div>

              {/* Footer Buttons */}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '6px', borderTop: '1px solid var(--border-color)', paddingTop: '12px' }}>
                <button type="button" onClick={() => setShowServiceModal(false)} className="btn-secondary">Cancel</button>
                <button type="submit" className="btn-primary">
                  <Check size={14} /> {editingService ? 'Update Clinical Service' : 'Create Clinical Service'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: ADD / EDIT CATEGORY                                                */}
      {/* ========================================================================= */}
      {showCategoryModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15, 23, 42, 0.55)', backdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: isMobile ? '8px' : '16px' }}>
          <div className="glass-panel" style={{ width: '100%', maxWidth: '520px', padding: isMobile ? '16px' : '26px', background: 'rgba(255, 255, 255, 0.96)', backdropFilter: 'blur(20px)', border: '1px solid rgba(186, 230, 253, 0.8)', borderRadius: '16px', boxShadow: '0 25px 60px -15px rgba(2, 132, 199, 0.25), 0 0 0 1px rgba(186, 230, 253, 0.6)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px', borderBottom: '1px solid var(--border-color)', paddingBottom: '10px' }}>
              <div>
                <h3 style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--text-main)' }}>
                  {editingCategory ? 'Edit Service Category' : 'Add New Service Category'}
                </h3>
                <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Group clinical and diagnostic services</span>
              </div>
              <button onClick={() => setShowCategoryModal(false)} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}><X size={18} /></button>
            </div>

            <form onSubmit={handleSaveCategory} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div>
                <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600, display: 'block', marginBottom: '4px' }}>Category Code *</label>
                <input
                  type="text"
                  value={formCatCode}
                  onChange={e => setFormCatCode(e.target.value)}
                  required
                  placeholder="e.g. CAT-CON"
                  style={{ fontFamily: 'monospace', fontWeight: 700, width: '100%' }}
                />
              </div>

              <div>
                <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600, display: 'block', marginBottom: '4px' }}>Category Name *</label>
                <input
                  type="text"
                  value={formCatName}
                  onChange={e => setFormCatName(e.target.value)}
                  required
                  placeholder="e.g. Consultation & Outpatient"
                  style={{ width: '100%' }}
                />
              </div>

              <div>
                <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600, display: 'block', marginBottom: '4px' }}>Description</label>
                <textarea
                  value={formCatDesc}
                  onChange={e => setFormCatDesc(e.target.value)}
                  rows={2}
                  placeholder="Brief description of the service category..."
                  style={{ width: '100%', resize: 'vertical' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '6px', borderTop: '1px solid var(--border-color)', paddingTop: '12px' }}>
                <button type="button" onClick={() => setShowCategoryModal(false)} className="btn-secondary">Cancel</button>
                <button type="submit" className="btn-primary">
                  <Check size={14} /> {editingCategory ? 'Save Category' : 'Create Category'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
