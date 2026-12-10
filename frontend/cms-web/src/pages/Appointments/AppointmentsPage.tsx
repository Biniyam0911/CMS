import React, { useState, useEffect, useCallback } from 'react';
import { Calendar as CalendarIcon, Clock, User, Plus, X, Check, Search, Loader2 } from 'lucide-react';
import { api } from '../../api/apiClient';

interface DoctorOption {
  id: string;
  name: string;
  spec: string;
  fee: number;
}

interface PatientOption {
  id: number;
  mrn: string;
  firstName: string;
  lastName: string;
  primaryPhone?: string;
}

interface AppointmentItem {
  id: number;
  appointmentNumber: string;
  patientId: number;
  patientMrn: string;
  patientName: string;
  doctorId: number | null;
  doctorName: string;
  slotDateTime: string;
  durationMinutes: number;
  statusId: number;
  statusName: string;
  reasonForVisit?: string;
  notes?: string;
  createdAt?: string;
}

const isAppointmentLocked = (appt: AppointmentItem): boolean => {
  const ref = appt.createdAt || appt.slotDateTime;
  if (!ref) return false;
  const ms = new Date(ref).getTime();
  if (Number.isNaN(ms)) return false;
  return (Date.now() - ms) > 24 * 60 * 60 * 1000;
};

const cleanErrorMessage = (err: any, fallback: string): string => {
  const raw =
    err?.response?.data?.message ||
    err?.response?.data?.title ||
    err?.data?.message ||
    err?.message ||
    fallback;
  if (!raw || typeof raw !== 'string') return fallback;
  let cleaned = raw
    .replace(/^Error:\s*/i, '')
    .replace(/^Request failed with status code \d+\s*/i, '')
    .replace(/^System\.[A-Za-z0-9_.]+:\s*/i, '')
    .split(/\r?\n/)[0]
    .split(/\s+at\s+[A-Z]/)[0]
    .trim();
  if (!cleaned) return fallback;
  if (/duplicate|unique key|cannot insert duplicate/i.test(cleaned)) {
    return 'A record with these details already exists.';
  }
  return cleaned;
};

const getStatusBadgeClass = (statusId: number, statusName: string) => {
  const name = (statusName || '').toLowerCase();
  if (statusId === 3 || name.includes('check')) return 'badge badge-info';
  if (statusId === 4 || name.includes('cancel')) return 'badge badge-danger';
  if (statusId === 5 || name.includes('complet')) return 'badge badge-normal';
  if (statusId === 2 || name.includes('confirm')) return 'badge badge-normal';
  return 'badge badge-warning';
};

const formatTime = (iso: string) => {
  if (!iso) return '--:--';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '--:--';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
};

export default function AppointmentsPage() {
  const [isMobile, setIsMobile] = useState(window.innerWidth <= 768);
  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth <= 768);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const todayStr = new Date().toISOString().split('T')[0];

  const [doctors, setDoctors] = useState<DoctorOption[]>([]);
  const [selectedDoctor, setSelectedDoctor] = useState<string>('ALL');
  const [selectedDate, setSelectedDate] = useState<string>(todayStr);
  const [searchQuery, setSearchQuery] = useState<string>('');

  const [appointments, setAppointments] = useState<AppointmentItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string>('');

  // Booking modal state
  const [showBookingModal, setShowBookingModal] = useState<boolean>(false);
  const [patientSearch, setPatientSearch] = useState<string>('');
  const [patientResults, setPatientResults] = useState<PatientOption[]>([]);
  const [searchingPatients, setSearchingPatients] = useState<boolean>(false);
  const [selectedPatient, setSelectedPatient] = useState<PatientOption | null>(null);
  const [registerMode, setRegisterMode] = useState<boolean>(false);
  const [regFirstName, setRegFirstName] = useState<string>('');
  const [regMiddleName, setRegMiddleName] = useState<string>('');
  const [regLastName, setRegLastName] = useState<string>('');
  const [regPhone, setRegPhone] = useState<string>('');
  const [duplicatePhoneMatch, setDuplicatePhoneMatch] = useState<{ name: string; mrn: string } | null>(null);
  const [regDob, setRegDob] = useState<string>('1995-01-01');
  const [regGender, setRegGender] = useState<string>('2');
  const [registeringPatient, setRegisteringPatient] = useState<boolean>(false);
  const [bookingDoctorId, setBookingDoctorId] = useState<string>('');
  const [appointmentType, setAppointmentType] = useState<'Clinic' | 'Facial'>('Clinic');
  const [bookingDate, setBookingDate] = useState<string>(todayStr);
  const [bookingTime, setBookingTime] = useState<string>('09:00');
  const [bookingReason, setBookingReason] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [bookingError, setBookingError] = useState<string>('');

  // Reschedule modal state
  const [rescheduleTarget, setRescheduleTarget] = useState<AppointmentItem | null>(null);
  const [rescheduleDate, setRescheduleDate] = useState<string>(todayStr);
  const [rescheduleTime, setRescheduleTime] = useState<string>('09:00');
  const [rescheduling, setRescheduling] = useState<boolean>(false);
  const [rescheduleError, setRescheduleError] = useState<string>('');

  // Load doctors
  useEffect(() => {
    const loadDoctors = async () => {
      try {
        const docData = await api.get<any[]>('/staff/doctors');
        if (docData && docData.length > 0) {
          const mapped: DoctorOption[] = docData.map((d: any) => ({
            id: String(d.id ?? d.Id),
            name:
              d.doctorName ||
              d.DoctorName ||
              d.name ||
              d.Name ||
              `Dr. ${d.firstName || d.FirstName || ''} ${d.lastName || d.LastName || ''}`.trim() ||
              'Dr. Specialist',
            spec: d.specializationName || d.SpecializationName || d.specialty || d.Specialty || 'General Practice',
            fee: Number(d.consultationFee ?? d.ConsultationFee ?? 300)
          }));
          setDoctors(mapped);
          setBookingDoctorId(mapped[0].id);
        } else {
          setDoctors([]);
        }
      } catch (err) {
        console.error('Failed to fetch doctors:', err);
        setDoctors([]);
      }
    };
    loadDoctors();
  }, []);

  // Load appointments for selected date (and optional doctor filter)
  const loadAppointments = useCallback(async () => {
    try {
      setLoading(true);
      setErrorMsg('');
      const params: Record<string, string | number> = {
        startDate: selectedDate,
        endDate: selectedDate,
        limit: 200
      };
      if (selectedDoctor !== 'ALL') {
        params.doctorId = selectedDoctor;
      }

      const data = await api.get<any[]>('/appointments', params);
      const list: AppointmentItem[] = (Array.isArray(data) ? data : []).map((a: any) => ({
        id: a.id ?? a.Id,
        appointmentNumber: a.appointmentNumber ?? a.AppointmentNumber ?? `APT-${String(a.id ?? a.Id).padStart(4, '0')}`,
        patientId: a.patientId ?? a.PatientId,
        patientMrn: a.patientMRN ?? a.PatientMRN ?? a.patientMrn ?? '',
        patientName: a.patientName ?? a.PatientName ?? `Patient #${a.patientId ?? a.PatientId}`,
        doctorId: a.doctorId ?? a.DoctorId ?? null,
        doctorName: a.doctorName ?? a.DoctorName ?? '',
        slotDateTime: a.slotDateTime ?? a.SlotDateTime,
        durationMinutes: a.durationMinutes ?? a.DurationMinutes ?? 30,
        statusId: a.statusId ?? a.StatusId ?? 1,
        statusName: a.statusName ?? a.StatusName ?? 'Scheduled',
        reasonForVisit: a.reasonForVisit ?? a.ReasonForVisit ?? '',
        notes: a.notes ?? a.Notes ?? '',
        createdAt: a.createdAt ?? a.CreatedAt ?? ''
      }));

      list.sort((a, b) => new Date(a.slotDateTime).getTime() - new Date(b.slotDateTime).getTime());
      setAppointments(list);
    } catch (err: any) {
      console.error('Failed to load appointments:', err);
      setErrorMsg(cleanErrorMessage(err, 'Failed to load appointments.'));
      setAppointments([]);
    } finally {
      setLoading(false);
    }
  }, [selectedDate, selectedDoctor]);

  useEffect(() => {
    loadAppointments();
  }, [loadAppointments]);

  // Search patients for booking modal
  useEffect(() => {
    if (!showBookingModal) return;
    const timer = setTimeout(async () => {
      try {
        setSearchingPatients(true);
        const res = await api.get<any>('/patients/search', {
          q: patientSearch.trim(),
          page: 1,
          pageSize: 15
        });
        const rawList = Array.isArray(res) ? res : (res?.data || res?.Data || []);
        const mapped: PatientOption[] = rawList.map((p: any) => ({
          id: p.id ?? p.Id,
          mrn: p.mrn ?? p.MRN ?? '',
          firstName: p.firstName ?? p.FirstName ?? '',
          lastName: p.lastName ?? p.LastName ?? '',
          primaryPhone: p.primaryPhone ?? p.PrimaryPhone ?? ''
        }));
        setPatientResults(mapped);
      } catch (err) {
        console.error('Failed to search patients:', err);
        setPatientResults([]);
      } finally {
        setSearchingPatients(false);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [patientSearch, showBookingModal]);

  const openBookingModal = () => {
    setBookingError('');
    setSelectedPatient(null);
    setRegisterMode(false);
    setRegFirstName('');
    setRegMiddleName('');
    setRegLastName('');
    setRegPhone('');
    setDuplicatePhoneMatch(null);
    setRegDob('1995-01-01');
    setRegGender('2');
    setPatientSearch('');
    setBookingDate(selectedDate);
    setBookingTime('09:00');
    setBookingReason('');
    setAppointmentType('Clinic');
    if (selectedDoctor !== 'ALL') {
      setBookingDoctorId(selectedDoctor);
    } else {
      setBookingDoctorId('');
    }
    setShowBookingModal(true);
  };

  useEffect(() => {
    if (!registerMode) {
      setDuplicatePhoneMatch(null);
      return;
    }
    const digits = regPhone.replace(/\D/g, '');
    if (digits.length < 7) {
      setDuplicatePhoneMatch(null);
      return;
    }
    const tail = digits.slice(-9);
    const timer = setTimeout(async () => {
      try {
        const res = await api.get<any[]>('/patients', { search: tail, limit: 10 });
        const rows = Array.isArray(res) ? res : [];
        const match = rows.find((p: any) => {
          const pDigits = String(p.primaryPhone ?? p.PrimaryPhone ?? '').replace(/\D/g, '');
          return pDigits.length >= 7 && (pDigits.endsWith(tail) || tail.endsWith(pDigits.slice(-9)));
        });
        if (match) {
          const fullName = `${match.firstName ?? match.FirstName ?? ''} ${match.lastName ?? match.LastName ?? ''}`.trim();
          setDuplicatePhoneMatch({
            name: fullName || 'Existing Patient',
            mrn: match.mrn ?? match.MRN ?? ''
          });
        } else {
          setDuplicatePhoneMatch(null);
        }
      } catch {
        setDuplicatePhoneMatch(null);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [regPhone, registerMode]);

  const registerAndSelectPatient = async (apptMode?: 'Clinic' | 'Facial'): Promise<PatientOption | null> => {
    if (!regFirstName.trim() || !regLastName.trim() || !regPhone.trim()) {
      setBookingError('First name, last name, and phone number are required to register a patient.');
      return null;
    }

    const effectiveMode = apptMode || appointmentType;

    try {
      setRegisteringPatient(true);
      setBookingError('');
      const payload = {
        tenantId: 1,
        mrn: effectiveMode === 'Facial' ? 'AP-' : '',
        firstName: regFirstName.trim(),
        middleName: regMiddleName.trim() || null,
        lastName: regLastName.trim(),
        dateOfBirth: regDob || '1995-01-01',
        gender: parseInt(regGender, 10) || 2,
        primaryPhone: regPhone.trim(),
        email: null,
        address: null,
        insuranceProvider: 'Cash',
        insuranceCopayPercent: 0,
        allergies: 'None',
        nationalId: `ETH-${Math.floor(100000 + Math.random() * 900000)}`
      };

      const res: any = await api.post('/patients', payload);
      const created: PatientOption = {
        id: res?.patientId ?? res?.PatientId ?? res?.id,
        mrn: res?.mrn ?? res?.MRN ?? '',
        firstName: payload.firstName,
        lastName: payload.lastName,
        primaryPhone: payload.primaryPhone
      };

      setSelectedPatient(created);
      setRegisterMode(false);
      return created;
    } catch (err: any) {
      console.error('Inline patient registration failed:', err);
      setBookingError(cleanErrorMessage(err, 'Failed to register patient.'));
      return null;
    } finally {
      setRegisteringPatient(false);
    }
  };

  const openRescheduleModal = (appt: AppointmentItem) => {
    setRescheduleError('');
    setRescheduleTarget(appt);
    const dt = new Date(appt.slotDateTime);
    if (!Number.isNaN(dt.getTime())) {
      const yyyy = dt.getFullYear();
      const mm = String(dt.getMonth() + 1).padStart(2, '0');
      const dd = String(dt.getDate()).padStart(2, '0');
      const hh = String(dt.getHours()).padStart(2, '0');
      const min = String(dt.getMinutes()).padStart(2, '0');
      setRescheduleDate(`${yyyy}-${mm}-${dd}`);
      setRescheduleTime(`${hh}:${min}`);
    } else {
      setRescheduleDate(selectedDate);
      setRescheduleTime('09:00');
    }
  };

  const handleRescheduleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rescheduleTarget) return;

    try {
      setRescheduling(true);
      setRescheduleError('');
      const newSlotIso = `${rescheduleDate}T${rescheduleTime}:00`;
      await api.put(`/appointments/${rescheduleTarget.id}/reschedule`, {
        newSlotDateTime: newSlotIso,
        durationMinutes: rescheduleTarget.durationMinutes || 30
      });
      setRescheduleTarget(null);
      if (rescheduleDate !== selectedDate) {
        setSelectedDate(rescheduleDate);
      } else {
        await loadAppointments();
      }
    } catch (err: any) {
      console.error('Reschedule failed:', err);
      setRescheduleError(cleanErrorMessage(err, 'Failed to reschedule appointment.'));
    } finally {
      setRescheduling(false);
    }
  };

  const handleStatusChange = async (appointmentId: number, statusId: number, statusName: string, cancelReason?: string) => {
    setAppointments(prev =>
      prev.map(a => (a.id === appointmentId ? { ...a, statusId, statusName } : a))
    );
    try {
      await api.put(`/appointments/${appointmentId}/status`, {
        statusId,
        cancelReason: cancelReason ?? null
      });
    } catch (err: any) {
      console.warn('Backend appointment status sync error:', err);
      setErrorMsg(cleanErrorMessage(err, 'Unable to update appointment status.'));
      loadAppointments();
    }
  };

  const handleBookSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    let patientToBook = selectedPatient;
    if (!patientToBook && registerMode) {
      patientToBook = await registerAndSelectPatient(appointmentType);
      if (!patientToBook) return;
    }
    if (!patientToBook) {
      setBookingError('Please select an existing patient or register a new patient.');
      return;
    }

    try {
      setSubmitting(true);
      setBookingError('');
      const slotIso = `${bookingDate}T${bookingTime}:00`;

      await api.post('/appointments', {
        tenantId: 1,
        patientId: patientToBook.id,
        doctorId: bookingDoctorId ? parseInt(bookingDoctorId, 10) : null,
        slotDateTime: slotIso,
        durationMinutes: 30,
        reasonForVisit: bookingReason.trim() || (appointmentType === 'Facial' ? 'Facial Treatment' : 'Consultation'),
        appointmentType
      });

      setShowBookingModal(false);
      if (bookingDate !== selectedDate) {
        setSelectedDate(bookingDate);
      } else {
        await loadAppointments();
      }
    } catch (err: any) {
      console.error('Booking failed:', err);
      setBookingError(cleanErrorMessage(err, 'Failed to book appointment.'));
    } finally {
      setSubmitting(false);
    }
  };

  const filteredAppointments = appointments.filter(a => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      a.patientName.toLowerCase().includes(q) ||
      a.patientMrn.toLowerCase().includes(q) ||
      a.appointmentNumber.toLowerCase().includes(q) ||
      a.doctorName.toLowerCase().includes(q) ||
      (a.reasonForVisit || '').toLowerCase().includes(q)
    );
  });

  const activeCount = filteredAppointments.filter(a => a.statusId !== 4).length;
  const checkedInCount = filteredAppointments.filter(a => a.statusId === 3).length;
  const cancelledCount = filteredAppointments.filter(a => a.statusId === 4).length;

  return (
    <div>
      {/* Top Filter & Actions */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: '20px', flexWrap: 'wrap', gap: '14px' }}>
        <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-end', flexWrap: 'wrap', flex: 1 }}>
          <div style={{ flex: '0 1 180px' }}>
            <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
              Selected Date
            </label>
            <input
              type="date"
              value={selectedDate}
              onChange={e => setSelectedDate(e.target.value)}
              style={{ width: '100%' }}
            />
          </div>

          <div style={{ flex: '1 1 220px' }}>
            <label style={{ fontSize: '0.75rem', color: '#06b6d4', fontWeight: 700, display: 'block', marginBottom: '4px' }}>
              Doctor
            </label>
            <select
              value={selectedDoctor}
              onChange={e => setSelectedDoctor(e.target.value)}
              style={{ width: '100%', padding: '8px 12px', fontWeight: 600 }}
            >
              <option value="ALL">All Doctors</option>
              {doctors.map(d => (
                <option key={d.id} value={d.id}>{d.name} ({d.spec})</option>
              ))}
            </select>
          </div>

          <div style={{ flex: '1 1 220px', position: 'relative' }}>
            <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
              Search Appointments
            </label>
            <div style={{ position: 'relative' }}>
              <Search size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
              <input
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="Patient, doctor, or reason..."
                style={{ width: '100%', paddingLeft: '32px' }}
              />
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '8px' }}>
          {selectedDate !== todayStr && (
            <button onClick={() => setSelectedDate(todayStr)} className="btn-secondary">
              Today
            </button>
          )}
          <button onClick={openBookingModal} className="btn-primary" style={{ whiteSpace: 'nowrap' }}>
            <Plus size={16} /> Hold Appointment
          </button>
        </div>
      </div>

      {/* Date Summary Card */}
      <div
        className="glass-panel"
        style={{
          padding: '18px 22px',
          marginBottom: '20px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '16px',
          background: 'linear-gradient(135deg, rgba(6,182,212,0.1), rgba(59,130,246,0.1))'
        }}
      >
        <div>
          <h3 style={{ fontSize: '1.15rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '8px' }}>
            <CalendarIcon size={18} color="#06b6d4" />
            Appointments for {new Date(`${selectedDate}T00:00:00`).toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'short', day: 'numeric' })}
          </h3>
          <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '3px' }}>
            {selectedDoctor === 'ALL'
              ? 'Showing appointments across all doctors'
              : `Filtered to ${doctors.find(d => d.id === selectedDoctor)?.name || 'selected doctor'}`}
          </p>
        </div>

        <div style={{ display: 'flex', gap: '20px', textAlign: 'right' }}>
          <div>
            <div style={{ fontSize: '1.25rem', fontWeight: 700, color: '#38bdf8' }}>{activeCount}</div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Active</div>
          </div>
          <div>
            <div style={{ fontSize: '1.25rem', fontWeight: 700, color: '#34d399' }}>{checkedInCount}</div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Checked In</div>
          </div>
          <div>
            <div style={{ fontSize: '1.25rem', fontWeight: 700, color: '#f87171' }}>{cancelledCount}</div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Cancelled</div>
          </div>
        </div>
      </div>

      {/* Appointments List */}
      <div className="glass-panel" style={{ padding: '20px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
          <h3 style={{ fontSize: '1.05rem', fontWeight: 700 }}>Appointment List</h3>
          {loading && <Loader2 size={16} className="animate-spin" color="#06b6d4" />}
        </div>

        {errorMsg && (
          <div style={{ padding: '10px 14px', borderRadius: '8px', background: 'rgba(239,68,68,0.12)', color: '#f87171', marginBottom: '14px', fontSize: '0.85rem' }}>
            {errorMsg}
          </div>
        )}

        {!loading && filteredAppointments.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '40px 16px', color: 'var(--text-muted)' }}>
            <CalendarIcon size={32} style={{ margin: '0 auto 10px', opacity: 0.5 }} />
            <div style={{ fontWeight: 600, marginBottom: '4px' }}>No appointments found for {selectedDate}</div>
            <div style={{ fontSize: '0.82rem', marginBottom: '14px' }}>Hold an appointment for a patient using the button above.</div>
            <button onClick={openBookingModal} className="btn-primary">
              <Plus size={15} /> Hold Appointment
            </button>
          </div>
        ) : isMobile ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {filteredAppointments.map(appt => (
              <div
                key={appt.id}
                style={{
                  padding: '14px',
                  borderRadius: '10px',
                  border: '1px solid var(--border-color)',
                  background: 'rgba(255,255,255,0.02)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontWeight: 700, fontFamily: 'monospace', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <Clock size={13} color="#06b6d4" /> {formatTime(appt.slotDateTime)}
                    <span style={{ fontSize: '0.75rem', color: '#0284c7' }}>• {appt.appointmentNumber}</span>
                  </span>
                  <span className={getStatusBadgeClass(appt.statusId, appt.statusName)}>{appt.statusName}</span>
                </div>
                <div style={{ fontWeight: 600, fontSize: '0.95rem', display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                  <User size={14} color="var(--text-muted)" /> {appt.patientName}
                  {appt.patientMrn && <span style={{ fontSize: '0.75rem', fontFamily: 'monospace', color: '#0369a1' }}>({appt.patientMrn})</span>}
                </div>
                <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  Doctor / Employee: {appt.doctorName || 'Unassigned'}{appt.reasonForVisit ? ` • ${appt.reasonForVisit}` : ''}
                </div>
                {appt.statusId !== 4 && (
                  isAppointmentLocked(appt) ? (
                    <div style={{ fontSize: '0.74rem', color: '#92400e', background: '#fef3c7', border: '1px solid #f59e0b', padding: '4px 8px', borderRadius: '6px', display: 'inline-block', width: 'fit-content', fontWeight: 600 }}>
                      Locked (&gt;24h)
                    </div>
                  ) : (
                    <div style={{ display: 'flex', gap: '8px', marginTop: '4px', flexWrap: 'wrap' }}>
                      {appt.statusId !== 3 && (
                        <button
                          onClick={() => handleStatusChange(appt.id, 3, 'CheckedIn')}
                          className="btn-primary"
                          style={{ padding: '5px 10px', fontSize: '0.75rem' }}
                        >
                          Check In
                        </button>
                      )}
                      {appt.statusId !== 5 && (
                        <button
                          onClick={() => openRescheduleModal(appt)}
                          className="btn-secondary"
                          style={{ padding: '5px 10px', fontSize: '0.75rem' }}
                        >
                          Reschedule
                        </button>
                      )}
                      <button
                        onClick={() => handleStatusChange(appt.id, 4, 'Cancelled', 'Clinic / Patient requested cancellation')}
                        className="btn-secondary"
                        style={{ padding: '5px 10px', fontSize: '0.75rem', color: '#f87171' }}
                      >
                        Cancel
                      </button>
                    </div>
                  )
                )}
              </div>
            ))}
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border-color)', textAlign: 'left', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                  <th style={{ padding: '10px 12px' }}>Appointment No</th>
                  <th style={{ padding: '10px 12px' }}>Card No</th>
                  <th style={{ padding: '10px 12px' }}>Time</th>
                  <th style={{ padding: '10px 12px' }}>Patient</th>
                  <th style={{ padding: '10px 12px' }}>Doctor / Employee</th>
                  <th style={{ padding: '10px 12px' }}>Reason for Visit</th>
                  <th style={{ padding: '10px 12px' }}>Status</th>
                  <th style={{ padding: '10px 12px', textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredAppointments.map(appt => (
                  <tr key={appt.id} style={{ borderBottom: '1px solid var(--border-color)' }}>
                    <td style={{ padding: '12px', fontFamily: 'monospace', fontWeight: 700, color: '#0284c7', whiteSpace: 'nowrap' }}>
                      {appt.appointmentNumber}
                    </td>
                    <td style={{ padding: '12px', fontFamily: 'monospace', fontWeight: 600, color: '#0369a1', whiteSpace: 'nowrap' }}>
                      {appt.patientMrn || '—'}
                    </td>
                    <td style={{ padding: '12px', fontFamily: 'monospace', fontWeight: 600, whiteSpace: 'nowrap' }}>
                      {formatTime(appt.slotDateTime)}
                    </td>
                    <td style={{ padding: '12px', fontWeight: 600 }}>{appt.patientName}</td>
                    <td style={{ padding: '12px', color: 'var(--text-muted)', fontSize: '0.88rem' }}>{appt.doctorName || '—'}</td>
                    <td style={{ padding: '12px', fontSize: '0.88rem' }}>{appt.reasonForVisit || '—'}</td>
                    <td style={{ padding: '12px' }}>
                      <span className={getStatusBadgeClass(appt.statusId, appt.statusName)}>{appt.statusName}</span>
                    </td>
                    <td style={{ padding: '12px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                      {isAppointmentLocked(appt) && appt.statusId !== 4 ? (
                        <span style={{ fontSize: '0.74rem', color: '#92400e', background: '#fef3c7', border: '1px solid #f59e0b', padding: '3px 8px', borderRadius: '6px', fontWeight: 600 }}>
                          Locked (&gt;24h)
                        </span>
                      ) : (
                        <div style={{ display: 'inline-flex', gap: '8px', alignItems: 'center' }}>
                          {appt.statusId === 3 ? (
                            <span style={{ fontSize: '0.78rem', color: '#38bdf8', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                              <Check size={13} /> Checked In
                            </span>
                          ) : appt.statusId !== 4 ? (
                            <button
                              onClick={() => handleStatusChange(appt.id, 3, 'CheckedIn')}
                              className="btn-primary"
                              style={{ padding: '5px 10px', fontSize: '0.75rem' }}
                            >
                              Check In
                            </button>
                          ) : null}
                          {appt.statusId !== 4 && appt.statusId !== 5 && (
                            <button
                              onClick={() => openRescheduleModal(appt)}
                              className="btn-secondary"
                              style={{ padding: '5px 10px', fontSize: '0.75rem' }}
                            >
                              Reschedule
                            </button>
                          )}
                          {appt.statusId !== 4 && (
                            <button
                              onClick={() => handleStatusChange(appt.id, 4, 'Cancelled', 'Clinic / Patient requested cancellation')}
                              className="btn-secondary"
                              style={{ padding: '5px 10px', fontSize: '0.75rem', color: '#f87171' }}
                            >
                              Cancel
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Hold Appointment Modal */}
      {showBookingModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, padding: '16px' }}>
          <div className="glass-panel" style={{ width: '100%', maxWidth: '500px', padding: '24px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '18px' }}>
              <h3 style={{ fontSize: '1.15rem', fontWeight: 700 }}>Hold Appointment for Patient</h3>
              <button onClick={() => setShowBookingModal(false)} style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer' }}>
                <X size={18} />
              </button>
            </div>

            {bookingError && (
              <div style={{ padding: '8px 12px', borderRadius: '8px', background: 'rgba(239,68,68,0.12)', color: '#f87171', marginBottom: '12px', fontSize: '0.82rem' }}>
                {bookingError}
              </div>
            )}

            <form onSubmit={handleBookSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              {/* Appointment Type Buttons: Clinic vs Facial */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => setAppointmentType('Clinic')}
                  className={appointmentType === 'Clinic' ? 'btn-primary' : 'btn-secondary'}
                  style={{ padding: '9px 12px', fontSize: '0.82rem', fontWeight: 700, justifyContent: 'center' }}
                >
                  Register Clinic Appointment
                </button>
                <button
                  type="button"
                  onClick={() => setAppointmentType('Facial')}
                  className={appointmentType === 'Facial' ? 'btn-primary' : 'btn-secondary'}
                  style={{
                    padding: '9px 12px',
                    fontSize: '0.82rem',
                    fontWeight: 700,
                    justifyContent: 'center',
                    background: appointmentType === 'Facial' ? '#0284c7' : undefined
                  }}
                >
                  Register Facial Appointment
                </button>
              </div>
              {appointmentType === 'Facial' && (
                <div style={{ padding: '7px 12px', borderRadius: '8px', background: 'rgba(2, 132, 199, 0.08)', border: '1px solid #bae6fd', fontSize: '0.78rem', color: '#0369a1', fontWeight: 600 }}>
                  Facial Appointment Mode: New client card numbers will automatically start with <strong>AP-</strong> and Facial Appointment SMS will be sent.
                </div>
              )}

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                  <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                    {registerMode ? 'Register New Patient *' : 'Select Patient *'}
                  </label>
                  {!selectedPatient && (
                    <button
                      type="button"
                      onClick={() => {
                        setBookingError('');
                        setRegisterMode(!registerMode);
                      }}
                      style={{ background: 'none', border: 'none', color: '#06b6d4', fontSize: '0.78rem', fontWeight: 600, cursor: 'pointer', padding: 0 }}
                    >
                      {registerMode ? 'Search Existing Patient' : '+ Register New Patient'}
                    </button>
                  )}
                </div>

                {selectedPatient ? (
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 12px', borderRadius: '8px', border: '1px solid rgba(6,182,212,0.4)', background: 'rgba(6,182,212,0.08)' }}>
                    <div>
                      <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>
                        {selectedPatient.firstName} {selectedPatient.lastName}
                      </div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                        {selectedPatient.mrn}{selectedPatient.primaryPhone ? ` • ${selectedPatient.primaryPhone}` : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedPatient(null)}
                      className="btn-secondary"
                      style={{ padding: '4px 8px', fontSize: '0.75rem' }}
                    >
                      Change
                    </button>
                  </div>
                ) : registerMode ? (
                  <div style={{ padding: '12px', borderRadius: '8px', border: '1px solid rgba(6,182,212,0.35)', background: 'rgba(6,182,212,0.05)', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px' }}>
                      <input
                        type="text"
                        value={regFirstName}
                        onChange={e => setRegFirstName(e.target.value)}
                        placeholder="First Name *"
                        required
                      />
                      <input
                        type="text"
                        value={regMiddleName}
                        onChange={e => setRegMiddleName(e.target.value)}
                        placeholder="Middle Name"
                      />
                      <input
                        type="text"
                        value={regLastName}
                        onChange={e => setRegLastName(e.target.value)}
                        placeholder="Last Name *"
                        required
                      />
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr 0.8fr', gap: '8px' }}>
                      <div>
                        <input
                          type="tel"
                          value={regPhone}
                          onChange={e => setRegPhone(e.target.value)}
                          placeholder="Phone (+251...) *"
                          required
                          style={duplicatePhoneMatch ? {
                            width: '100%',
                            border: '2px solid #dc2626',
                            background: '#fef2f2',
                            color: '#991b1b',
                            boxShadow: '0 0 0 3px rgba(220,38,38,0.15)'
                          } : { width: '100%' }}
                        />
                        {duplicatePhoneMatch && (
                          <div style={{ fontSize: '0.72rem', color: '#dc2626', fontWeight: 700, marginTop: '4px' }}>
                            Phone exists: {duplicatePhoneMatch.name}{duplicatePhoneMatch.mrn ? ` (${duplicatePhoneMatch.mrn})` : ''}
                          </div>
                        )}
                      </div>
                      <input
                        type="date"
                        value={regDob}
                        onChange={e => setRegDob(e.target.value)}
                        required
                      />
                      <select value={regGender} onChange={e => setRegGender(e.target.value)}>
                        <option value="2">Female</option>
                        <option value="1">Male</option>
                      </select>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                      <button
                        type="button"
                        onClick={() => registerAndSelectPatient(appointmentType)}
                        className="btn-secondary"
                        disabled={registeringPatient}
                        style={{ padding: '5px 10px', fontSize: '0.78rem' }}
                      >
                        {registeringPatient ? 'Registering...' : `Register & Select (${appointmentType === 'Facial' ? 'AP- Card' : 'Clinic Card'})`}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div>
                    <input
                      type="text"
                      value={patientSearch}
                      onChange={e => setPatientSearch(e.target.value)}
                      placeholder="Search by patient name, card number (MRN), or phone..."
                      style={{ width: '100%' }}
                    />
                    <div style={{ maxHeight: '150px', overflowY: 'auto', marginTop: '6px', border: '1px solid var(--border-color)', borderRadius: '8px' }}>
                      {searchingPatients ? (
                        <div style={{ padding: '10px', fontSize: '0.8rem', color: 'var(--text-muted)', textAlign: 'center' }}>Searching...</div>
                      ) : patientResults.length === 0 ? (
                        <div style={{ padding: '12px', fontSize: '0.8rem', color: 'var(--text-muted)', textAlign: 'center' }}>
                          <div>No matching patients found.</div>
                          <button
                            type="button"
                            onClick={() => setRegisterMode(true)}
                            className="btn-secondary"
                            style={{ marginTop: '8px', padding: '4px 10px', fontSize: '0.75rem' }}
                          >
                            + Register New Patient
                          </button>
                        </div>
                      ) : (
                        patientResults.map(p => (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => setSelectedPatient(p)}
                            style={{
                              width: '100%',
                              textAlign: 'left',
                              padding: '8px 12px',
                              background: 'transparent',
                              border: 'none',
                              borderBottom: '1px solid var(--border-color)',
                              color: 'inherit',
                              cursor: 'pointer',
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center'
                            }}
                          >
                            <span style={{ fontWeight: 600, fontSize: '0.85rem' }}>{p.firstName} {p.lastName}</span>
                            <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{p.mrn}</span>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                  Attending Doctor (Optional)
                </label>
                <select value={bookingDoctorId} onChange={e => setBookingDoctorId(e.target.value)} style={{ width: '100%' }}>
                  <option value="">-- Blank / Unassigned --</option>
                  {doctors.map(d => (
                    <option key={d.id} value={d.id}>{d.name} ({d.spec})</option>
                  ))}
                </select>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                    Appointment Date *
                  </label>
                  <input
                    type="date"
                    value={bookingDate}
                    onChange={e => setBookingDate(e.target.value)}
                    required
                    style={{ width: '100%' }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                    Time *
                  </label>
                  <input
                    type="time"
                    value={bookingTime}
                    onChange={e => setBookingTime(e.target.value)}
                    required
                    style={{ width: '100%' }}
                  />
                </div>
              </div>

              <div>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                  Reason for Visit *
                </label>
                <input
                  type="text"
                  value={bookingReason}
                  onChange={e => setBookingReason(e.target.value)}
                  placeholder="e.g. Follow-up, Skin Consultation"
                  required
                  style={{ width: '100%' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '8px' }}>
                <button type="button" onClick={() => setShowBookingModal(false)} className="btn-secondary">
                  Cancel
                </button>
                <button type="submit" className="btn-primary" disabled={submitting}>
                  {submitting ? 'Saving...' : (appointmentType === 'Facial' ? 'Confirm Facial Appointment' : 'Confirm Clinic Appointment')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reschedule Appointment Modal */}
      {rescheduleTarget && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, padding: '16px' }}>
          <div className="glass-panel" style={{ width: '100%', maxWidth: '440px', padding: '24px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <h3 style={{ fontSize: '1.15rem', fontWeight: 700 }}>Reschedule Appointment</h3>
              <button onClick={() => setRescheduleTarget(null)} style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer' }}>
                <X size={18} />
              </button>
            </div>

            <div style={{ padding: '10px 12px', borderRadius: '8px', background: 'rgba(6,182,212,0.08)', border: '1px solid rgba(6,182,212,0.3)', marginBottom: '14px', fontSize: '0.85rem' }}>
              <div style={{ fontWeight: 600 }}>{rescheduleTarget.patientName}</div>
              <div style={{ color: 'var(--text-muted)', fontSize: '0.78rem', marginTop: '2px' }}>
                {rescheduleTarget.doctorName} • {rescheduleTarget.reasonForVisit || 'Consultation'}
              </div>
            </div>

            {rescheduleError && (
              <div style={{ padding: '8px 12px', borderRadius: '8px', background: 'rgba(239,68,68,0.12)', color: '#f87171', marginBottom: '12px', fontSize: '0.82rem' }}>
                {rescheduleError}
              </div>
            )}

            <form onSubmit={handleRescheduleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                    New Date *
                  </label>
                  <input
                    type="date"
                    value={rescheduleDate}
                    onChange={e => setRescheduleDate(e.target.value)}
                    required
                    style={{ width: '100%' }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                    New Time *
                  </label>
                  <input
                    type="time"
                    value={rescheduleTime}
                    onChange={e => setRescheduleTime(e.target.value)}
                    required
                    style={{ width: '100%' }}
                  />
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '6px' }}>
                <button type="button" onClick={() => setRescheduleTarget(null)} className="btn-secondary">
                  Cancel
                </button>
                <button type="submit" className="btn-primary" disabled={rescheduling}>
                  {rescheduling ? 'Saving...' : 'Confirm Reschedule'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
