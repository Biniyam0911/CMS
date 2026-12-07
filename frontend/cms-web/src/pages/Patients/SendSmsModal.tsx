import React, { useEffect, useState } from 'react';
import { MessageSquare, Send, X, Loader2, CheckCircle2, AlertCircle, Phone, Clock } from 'lucide-react';
import { api, logAudit } from '../../api/apiClient';

interface SendSmsModalProps {
  patient: any;
  onClose: () => void;
  onSuccess?: (msg: string) => void;
}

export default function SendSmsModal({ patient, onClose, onSuccess }: SendSmsModalProps) {
  const fullName = patient.fullName || `${patient.firstName || ''} ${patient.lastName || ''}`.trim() || 'Patient';
  const [phone, setPhone] = useState<string>(patient.primaryPhone || '');
  const [message, setMessage] = useState<string>('');
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<{ success: boolean; msg: string } | null>(null);

  const [history, setHistory] = useState<any[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const templates = [
    {
      label: 'Appointment Reminder',
      text: `Dear ${fullName}, this is a reminder for your upcoming appointment at our clinic. Please arrive 15 minutes early.`
    },
    {
      label: 'Lab Results Ready',
      text: `Dear ${fullName}, your laboratory test results are ready. Please visit the clinic or contact reception for follow-up.`
    },
    {
      label: 'Follow-up Visit',
      text: `Dear ${fullName}, please schedule your follow-up visit with your doctor at your earliest convenience.`
    },
    {
      label: 'Prescription Ready',
      text: `Dear ${fullName}, your prescription is ready for pickup at the clinic pharmacy.`
    }
  ];

  const fetchPatientSmsHistory = async () => {
    if (!patient?.id) return;
    try {
      setLoadingHistory(true);
      const res: any = await api.get(`/sms/logs?patientId=${patient.id}&limit=10`);
      const rows = Array.isArray(res) ? res : (res?.data || res?.Data || []);
      setHistory(rows);
    } catch {
      setHistory([]);
    } finally {
      setLoadingHistory(false);
    }
  };

  useEffect(() => {
    fetchPatientSmsHistory();
  }, [patient?.id]);

  // Calculate SMS segments (GSM-7 vs Unicode/Amharic)
  const isUnicode = /[^\u0000-\u007F]/.test(message);
  const singleLimit = isUnicode ? 70 : 160;
  const multiLimit = isUnicode ? 67 : 153;
  const segments = message.length === 0
    ? 0
    : message.length <= singleLimit
      ? 1
      : Math.ceil(message.length / multiLimit);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!phone.trim() || !message.trim()) return;

    try {
      setSending(true);
      setResult(null);
      await api.post('/sms/send', {
        recipientPhone: phone.trim(),
        message: message.trim(),
        triggerEvent: 'PatientRegistry',
        patientId: patient.id
      });

      logAudit({
        tableName: 'SmsOutbox',
        recordId: String(patient.id),
        operation: 'SEND_PATIENT_SMS',
        newValues: { recipientPhone: phone.trim(), patientName: fullName }
      });

      setResult({ success: true, msg: `SMS sent to ${phone.trim()} via AfroMessage.` });
      setMessage('');
      await fetchPatientSmsHistory();
      if (onSuccess) onSuccess(`SMS sent to ${fullName} (${phone.trim()}).`);
    } catch (err: any) {
      const errMsg = err?.response?.data?.message || err?.message || 'Failed to send SMS. Check AfroMessage configuration in Integrations.';
      setResult({ success: false, msg: errMsg });
      await fetchPatientSmsHistory();
    } finally {
      setSending(false);
    }
  };

  return (
    <div style={{
      position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.65)', backdropFilter: 'blur(4px)',
      display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 110, padding: '16px'
    }}>
      <div className="glass-panel" style={{ width: '100%', maxWidth: '580px', maxHeight: '90vh', overflowY: 'auto', padding: '24px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
          <div>
            <h3 style={{ fontSize: '1.1rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '8px' }}>
              <MessageSquare size={18} color="#0284c7" /> Send SMS via AfroMessage
            </h3>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '2px' }}>
              Patient: <strong>{fullName}</strong> • MRN: <span style={{ fontFamily: 'monospace' }}>{patient.mrn}</span>
            </div>
          </div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}>
            <X size={18} />
          </button>
        </div>

        {result && (
          <div style={{
            padding: '10px 12px', borderRadius: 8, marginBottom: 14, fontSize: '0.78rem', fontWeight: 600,
            background: result.success ? '#d1fae5' : '#fef2f2',
            border: `1px solid ${result.success ? '#6ee7b7' : '#fecaca'}`,
            color: result.success ? '#065f46' : '#b91c1c',
            display: 'flex', alignItems: 'center', gap: 8
          }}>
            {result.success ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}
            <span>{result.msg}</span>
          </div>
        )}

        <form onSubmit={handleSend} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div>
            <label style={{ fontSize: '0.76rem', fontWeight: 600, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 4 }}>
              <Phone size={12} /> Recipient Phone Number *
            </label>
            <input
              type="tel"
              value={phone}
              onChange={e => setPhone(e.target.value)}
              placeholder="+2519xxxxxxxx or 09xxxxxxxx"
              required
            />
          </div>

          <div>
            <label style={{ fontSize: '0.76rem', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '6px', display: 'block' }}>
              Quick Templates
            </label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
              {templates.map(t => (
                <button
                  key={t.label}
                  type="button"
                  onClick={() => setMessage(t.text)}
                  className="btn-secondary"
                  style={{ padding: '4px 10px', fontSize: '0.72rem' }}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
              <label style={{ fontSize: '0.76rem', fontWeight: 600, color: 'var(--text-muted)' }}>Message *</label>
              <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                {message.length} chars • {segments} SMS {segments === 1 ? 'segment' : 'segments'} {isUnicode ? '(Unicode)' : '(GSM)'}
              </span>
            </div>
            <textarea
              rows={4}
              value={message}
              onChange={e => setMessage(e.target.value)}
              placeholder="Type your SMS message..."
              required
            />
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '4px' }}>
            <button type="button" onClick={onClose} className="btn-secondary">Cancel</button>
            <button type="submit" className="btn-primary" disabled={sending || !phone.trim() || !message.trim()}>
              {sending ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
              Send SMS
            </button>
          </div>
        </form>

        {/* Recent SMS History for this Patient */}
        <div style={{ marginTop: '20px', paddingTop: '14px', borderTop: '1px solid var(--border-color)' }}>
          <div style={{ fontSize: '0.8rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6, marginBottom: '10px' }}>
            <Clock size={14} color="var(--text-muted)" /> Recent SMS History
          </div>

          {loadingHistory ? (
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 6 }}>
              <Loader2 size={13} className="animate-spin" /> Loading history...
            </div>
          ) : history.length === 0 ? (
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
              No previous SMS messages recorded for this patient.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '180px', overflowY: 'auto' }}>
              {history.map((item, idx) => {
                const status = item.status || item.Status || 'Sent';
                const isOk = status === 'Sent' || status === 'Delivered';
                return (
                  <div key={item.id || item.Id || idx} style={{
                    padding: '8px 10px', borderRadius: 8, background: 'rgba(148, 163, 184, 0.08)',
                    border: '1px solid var(--border-color)', fontSize: '0.74rem'
                  }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                      <span style={{ fontFamily: 'monospace', color: 'var(--text-muted)' }}>
                        {item.recipientPhone || item.RecipientPhone} • {new Date(item.sentAt || item.SentAt || item.createdAt || item.CreatedAt).toLocaleString()}
                      </span>
                      <span className={isOk ? 'badge badge-normal' : 'badge badge-warning'} style={{ fontSize: '0.62rem' }}>
                        {status}
                      </span>
                    </div>
                    <div style={{ color: 'var(--text-main)' }}>{item.message || item.Message}</div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
