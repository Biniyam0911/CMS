import React, { useState, useEffect } from 'react';
import { Plug, CheckCircle2, AlertCircle, RefreshCw, X, Save, Loader2, Send, MessageSquare, Phone, Server } from 'lucide-react';
import { api, logAudit } from '../../api/apiClient';
import MachineIntegrationTab from './MachineIntegrationTab';

export default function IntegrationsPage() {
  const [mainTab, setMainTab] = useState<'external' | 'lab_machines'>('external');
  const [isMobile, setIsMobile] = useState(window.innerWidth <= 768);
  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth <= 768);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const defaultIntegrations = [
    { code: 'AFROMESSAGE', name: 'AfroMessage SMS Gateway', type: 'SMS', status: 'Unknown', active: false, config: 'Configure API Token & Sender ID' },
    { code: 'SMTP', name: 'Standard SMTP Mailer', type: 'Email', status: 'Healthy', active: true, config: 'Host: localhost, Port: 25' },
    { code: 'HL7_TCP', name: 'HL7 MLLP Analyzer Feeds (Port 2575)', type: 'LabInstrument', status: 'Healthy', active: true, config: 'TCP Port: 2575, MLLP Framing' },
    { code: 'ASTM_TCP', name: 'ASTM E1381 Analyzer Feeds (Port 2576)', type: 'LabInstrument', status: 'Healthy', active: true, config: 'TCP Port: 2576, Serial/Ethernet' },
    { code: 'OPENAI', name: 'OpenAI Clinical Assistant & Summarizer', type: 'AI', status: 'Healthy', active: true, config: 'ApiKey: sk-proj-123' },
    { code: 'TELEBIRR', name: 'TeleBirr Mobile Gateway', type: 'Payment', status: 'Healthy', active: true, config: 'AppId: TB_LIVE_9941' }
  ];

  const [integrations, setIntegrations] = useState<any[]>(defaultIntegrations);
  const [loading, setLoading] = useState(true);

  const [showConfigModal, setShowConfigModal] = useState<any>(null);
  const [configText, setConfigText] = useState('');
  const [isEnabled, setIsEnabled] = useState(false);

  // AfroMessage Specific Config Modal State
  const [showAfroModal, setShowAfroModal] = useState(false);
  const [afroConfig, setAfroConfig] = useState<any>(null);
  const [afroEnabled, setAfroEnabled] = useState(true);
  const [afroToken, setAfroToken] = useState('');
  const [afroIdentifierId, setAfroIdentifierId] = useState('');
  const [afroSenderName, setAfroSenderName] = useState('');
  const [afroCallbackUrl, setAfroCallbackUrl] = useState('');
  const [savingAfro, setSavingAfro] = useState(false);
  const [afroError, setAfroError] = useState<string | null>(null);

  // SMS Logs State
  const [smsLogs, setSmsLogs] = useState<any[]>([]);
  const [smsLogsLoading, setSmsLogsLoading] = useState(false);
  const [smsLogsError, setSmsLogsError] = useState<string | null>(null);

  // Test SMS Form State
  const [testPhone, setTestPhone] = useState('');
  const [testMessage, setTestMessage] = useState('');
  const [isSendingTestSms, setIsSendingTestSms] = useState(false);
  const [testSmsResult, setTestSmsResult] = useState<{ success: boolean; msg: string } | null>(null);

  const fetchAfroConfig = async () => {
    try {
      const cfg: any = await api.get('/sms/config');
      const data = cfg?.data || cfg?.Data || cfg;
      if (data) {
        setAfroConfig(data);
        setAfroEnabled(Boolean(data.isEnabled ?? data.IsEnabled));
        setAfroIdentifierId(data.identifierId ?? data.IdentifierId ?? '');
        setAfroSenderName(data.senderName ?? data.SenderName ?? '');
        setAfroCallbackUrl(data.callbackUrl ?? data.CallbackUrl ?? '');
      }
    } catch (err) {
      console.error('Failed to load AfroMessage config:', err);
    }
  };

  useEffect(() => {
    const fetchIntegrations = async () => {
      try {
        setLoading(true);
        const res: any = await api.get<any[]>('/integrations');
        const data = Array.isArray(res) ? res : (res?.data || res?.Data || []);
        if (data && data.length > 0) {
          const mapped = data.map((it: any) => ({
            code: it.providerCode || it.ProviderCode || it.integrationType || 'CUSTOM',
            name: it.displayName || it.DisplayName || it.providerName || 'Integration Provider',
            type: it.providerType || it.ProviderType || it.integrationType || 'General',
            status: it.healthStatus || it.HealthStatus || (it.isEnabled !== false ? 'Healthy' : 'Disabled'),
            active: Boolean(it.isEnabled !== false),
            config: it.credentialsJson || it.CredentialsJson || 'Configured'
          }));
          if (!mapped.some((m: any) => m.code === 'AFROMESSAGE')) {
            mapped.unshift(defaultIntegrations[0]);
          }
          setIntegrations(mapped);
        }
      } catch (err) {
        console.error('Failed to load integrations:', err);
      } finally {
        setLoading(false);
      }
    };
    fetchIntegrations();
    fetchAfroConfig();
    fetchSmsLogs();
  }, []);

  const fetchSmsLogs = async () => {
    try {
      setSmsLogsLoading(true);
      setSmsLogsError(null);
      const data: any = await api.get('/sms/logs');
      const rows = Array.isArray(data) ? data : (data?.data || data?.Data || []);
      setSmsLogs(rows.map((r: any) => ({
        id: r.id || r.Id,
        sentAt: r.sentAt || r.SentAt || r.createdAt || r.CreatedAt,
        recipient: r.recipientPhone || r.RecipientPhone || r.phoneNumber || '-',
        patientName: r.patientName || r.PatientName || 'General Recipient',
        eventType: r.triggerEvent || r.TriggerEvent || r.eventType || 'General',
        messagePreview: (r.message || r.Message || r.messageBody || '').substring(0, 80),
        status: r.status || r.Status || 'Sent',
        provider: r.gatewayProvider || r.GatewayProvider || r.provider || 'AfroMessage',
      })));
    } catch (err: any) {
      setSmsLogsError('Could not load SMS logs. Check API endpoint /sms/logs.');
    } finally {
      setSmsLogsLoading(false);
    }
  };

  const handleOpenConfig = (item: any) => {
    if (item.code === 'AFROMESSAGE') {
      setAfroToken('');
      setAfroError(null);
      if (afroConfig) {
        setAfroEnabled(Boolean(afroConfig.isEnabled ?? afroConfig.IsEnabled));
        setAfroIdentifierId(afroConfig.identifierId ?? afroConfig.IdentifierId ?? '');
        setAfroSenderName(afroConfig.senderName ?? afroConfig.SenderName ?? '');
        setAfroCallbackUrl(afroConfig.callbackUrl ?? afroConfig.CallbackUrl ?? '');
      }
      setShowAfroModal(true);
      return;
    }
    setShowConfigModal(item);
    setConfigText(item.config);
    setIsEnabled(item.active);
  };

  const handleSaveAfroConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSavingAfro(true);
      setAfroError(null);
      await api.post('/sms/config', {
        isEnabled: afroEnabled,
        apiToken: afroToken.trim() || null,
        identifierId: afroIdentifierId.trim(),
        senderName: afroSenderName.trim(),
        callbackUrl: afroCallbackUrl.trim()
      });
      await fetchAfroConfig();
      setIntegrations(prev => prev.map(i => i.code === 'AFROMESSAGE' ? {
        ...i,
        active: afroEnabled,
        status: afroEnabled ? 'Healthy' : 'Disabled'
      } : i));
      setShowAfroModal(false);
    } catch (err: any) {
      setAfroError(err?.response?.data?.message || err?.message || 'Failed to save AfroMessage configuration.');
    } finally {
      setSavingAfro(false);
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!showConfigModal) return;

    try {
      await api.post('/integrations/update', {
        integrationType: showConfigModal.type,
        providerName: showConfigModal.name,
        isEnabled,
        configJson: configText
      });
    } catch (err) {
      console.error('Update integration error:', err);
    }

    logAudit({
      tableName: 'Integrations',
      recordId: showConfigModal.code,
      operation: 'UPDATE_INTEGRATION_CONFIG',
      oldValues: { isEnabled: showConfigModal.active, configJson: showConfigModal.config },
      newValues: { isEnabled, configJson: configText }
    });

    setIntegrations(integrations.map(i => i.code === showConfigModal.code ? {
      ...i,
      active: isEnabled,
      config: configText,
      status: isEnabled ? 'Healthy' : 'Disabled'
    } : i));
    setShowConfigModal(null);
  };

  const handleSendTestSms = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!testPhone.trim() || !testMessage.trim()) return;
    try {
      setIsSendingTestSms(true);
      setTestSmsResult(null);
      await api.post('/sms/send', {
        recipientPhone: testPhone.trim(),
        message: testMessage.trim(),
        triggerEvent: 'TestMessage',
        patientId: null
      });
      setTestSmsResult({ success: true, msg: `SMS dispatched to ${testPhone} via AfroMessage.` });
      setTestPhone('');
      setTestMessage('');
      setTimeout(() => fetchSmsLogs(), 1000);
    } catch (err: any) {
      const errMsg = err?.response?.data?.message || err?.message || 'SMS send failed. Check AfroMessage credentials.';
      setTestSmsResult({ success: false, msg: errMsg });
      setTimeout(() => fetchSmsLogs(), 1000);
    } finally {
      setIsSendingTestSms(false);
      setTimeout(() => setTestSmsResult(null), 6000);
    }
  };

  const formatDate = (d: string) => {
    if (!d) return '-';
    try { return new Date(d).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }); }
    catch { return d; }
  };

  return (
    <div>
      {/* Tab Navigation */}
      <div style={{ display: 'flex', gap: '10px', marginBottom: '20px', borderBottom: '1px solid var(--border-color)', paddingBottom: '12px' }}>
        <button
          type="button"
          onClick={() => setMainTab('external')}
          className={mainTab === 'external' ? 'btn-primary' : 'btn-secondary'}
          style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 600, padding: '8px 16px' }}
        >
          <Plug size={16} /> External Services & APIs
        </button>
        <button
          type="button"
          onClick={() => setMainTab('lab_machines')}
          className={mainTab === 'lab_machines' ? 'btn-primary' : 'btn-secondary'}
          style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 600, padding: '8px 16px' }}
        >
          <Server size={16} /> Laboratory Machine Integrations
        </button>
      </div>

      {mainTab === 'lab_machines' ? (
        <MachineIntegrationTab />
      ) : (
        <>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
            <h3 style={{ fontSize: '1.1rem', fontWeight: 700 }}>3rd Party Integration Providers</h3>
            {loading && <Loader2 size={16} className="animate-spin" color="#06b6d4" />}
          </div>

      <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(3, 1fr)', gap: '16px' }}>
        {integrations.map((item, idx) => (
          <div key={idx} className="glass-panel" style={{ padding: '20px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '14px' }}>
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
                <span className="badge badge-info">{item.type}</span>
                <span className={item.active ? 'badge badge-normal' : 'badge badge-warning'}>
                  {item.active ? 'Active' : 'Disabled'}
                </span>
              </div>
              <h4 style={{ fontSize: '1.05rem', fontWeight: 700 }}>{item.name}</h4>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '4px' }}>Code: {item.code}</p>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid var(--border-color)', paddingTop: '12px' }}>
              <span style={{ fontSize: '0.75rem', color: item.status === 'Healthy' ? '#34d399' : 'var(--text-muted)' }}>
                â— {item.status}
              </span>
              <button onClick={() => handleOpenConfig(item)} className="btn-secondary" style={{ padding: '4px 10px', fontSize: '0.75rem' }}>
                Configure
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */}
      {/* SMS GATEWAY DELIVERY LOGS                                      */}
      {/* â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */}
      <div className="glass-panel" style={{ padding: '22px', marginTop: '28px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
          <div>
            <h3 style={{ fontSize: '1.05rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
              <MessageSquare color="#0071e3" size={18} /> SMS Gateway Delivery Logs
            </h3>
            <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: 3 }}>
              Recent outbound SMS messages dispatched via Ethio Telecom / Africa's Talking gateway.
            </p>
          </div>
          <button onClick={fetchSmsLogs} className="btn-secondary" style={{ padding: '5px 10px' }}>
            <RefreshCw size={13} className={smsLogsLoading ? 'animate-spin' : ''} /> Refresh
          </button>
        </div>

        {smsLogsError && (
          <div style={{ padding: '10px 14px', background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 8, fontSize: '0.78rem', color: '#b91c1c', marginBottom: 14, display: 'flex', alignItems: 'center', gap: 8 }}>
            <AlertCircle size={14} /> {smsLogsError}
          </div>
        )}

        <div className="table-responsive">
          <table className="cms-table" style={{ marginBottom: 0 }}>
          <thead>
            <tr>
              <th>Date / Time</th>
              <th>Recipient</th>
              <th>Patient</th>
              <th>Event Type</th>
              <th>Message Preview</th>
              <th>Status</th>
              <th>Gateway</th>
            </tr>
          </thead>
          <tbody>
            {smsLogsLoading ? (
              <tr>
                <td colSpan={7} style={{ textAlign: 'center', padding: '28px', color: 'var(--text-muted)' }}>
                  <Loader2 size={18} className="animate-spin" style={{ margin: '0 auto 6px' }} />
                  Loading SMS logsâ€¦
                </td>
              </tr>
            ) : smsLogs.length === 0 ? (
              <tr>
                <td colSpan={7} style={{ textAlign: 'center', padding: '28px', color: 'var(--text-muted)' }}>
                  No SMS logs yet. Send a test message below or trigger appointment reminders from the Appointments module.
                </td>
              </tr>
            ) : (
              smsLogs.map((log, i) => (
                <tr key={log.id || i}>
                  <td style={{ fontSize: '0.75rem', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>{formatDate(log.sentAt)}</td>
                  <td style={{ fontFamily: 'monospace', fontSize: '0.78rem' }}>{log.recipient}</td>
                  <td style={{ fontWeight: 600 }}>{log.patientName}</td>
                  <td>
                    <span className="badge badge-info" style={{ fontSize: '0.65rem' }}>{log.eventType}</span>
                  </td>
                  <td style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', maxWidth: 260 }}>{log.messagePreview}</td>
                  <td>
                    <span className={log.status === 'Sent' || log.status === 'Delivered' ? 'badge badge-normal' : 'badge badge-warning'} style={{ fontSize: '0.65rem' }}>
                      {log.status}
                    </span>
                  </td>
                  <td style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{log.provider}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
        </div>
      </div>

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* SEND TEST SMS FORM                                             */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      <div className="glass-panel" style={{ padding: '22px', marginTop: '16px' }}>
        <h3 style={{ fontSize: '1rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
          <Send color="#34c759" size={16} /> Send Test SMS Message
        </h3>

        {testSmsResult && (
          <div style={{
            padding: '10px 14px', borderRadius: 8, marginBottom: 14, fontSize: '0.78rem', fontWeight: 600,
            background: testSmsResult.success ? '#d1fae5' : '#fef2f2',
            border: `1px solid ${testSmsResult.success ? '#6ee7b7' : '#fecaca'}`,
            color: testSmsResult.success ? '#065f46' : '#b91c1c',
            display: 'flex', alignItems: 'center', gap: 8,
          }}>
            {testSmsResult.success ? <CheckCircle2 size={14} /> : <AlertCircle size={14} />}
            {testSmsResult.msg}
          </div>
        )}

        <form onSubmit={handleSendTestSms} style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '200px 1fr auto', gap: 10, alignItems: 'flex-end' }}>
          <div>
            <label style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 600 }}>
              <Phone size={11} style={{ display: 'inline', marginRight: 4 }} />
              Recipient Phone *
            </label>
            <input
              type="tel"
              value={testPhone}
              onChange={e => setTestPhone(e.target.value)}
              placeholder="09xxxxxxxx or +2519..."
              required
            />
          </div>
          <div>
            <label style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 600 }}>Test Message *</label>
            <input
              type="text"
              value={testMessage}
              onChange={e => setTestMessage(e.target.value)}
              placeholder="Test SMS from Specialty Clinic CMS gatewayâ€¦"
              required
              maxLength={160}
            />
          </div>
          <button type="submit" className="btn-primary" disabled={isSendingTestSms} style={{ padding: '8px 18px', whiteSpace: 'nowrap' }}>
            {isSendingTestSms ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
            Send Test SMS
          </button>
        </form>
        <div style={{ fontSize: '0.65rem', color: 'var(--text-muted)', marginTop: 8 }}>
          Message will be sent via the configured AfroMessage SMS gateway and logged in the table above.
        </div>
      </div>

      {/* Modal: Configure AfroMessage SMS Gateway */}
      {showAfroModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, padding: isMobile ? '8px' : '16px' }}>
          <div className="glass-panel" style={{ width: '100%', maxWidth: '520px', padding: '28px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <h3 style={{ fontSize: '1.1rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '8px' }}>
                <MessageSquare size={18} color="#0071e3" /> Configure AfroMessage SMS Gateway
              </h3>
              <button onClick={() => setShowAfroModal(false)} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}><X size={18} /></button>
            </div>

            {afroError && (
              <div style={{ padding: '10px 12px', borderRadius: 8, marginBottom: 14, fontSize: '0.78rem', background: '#fef2f2', border: '1px solid #fecaca', color: '#b91c1c', display: 'flex', alignItems: 'center', gap: 8 }}>
                <AlertCircle size={14} /> {afroError}
              </div>
            )}

            <form onSubmit={handleSaveAfroConfig} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <input type="checkbox" id="afroActiveCheck" checked={afroEnabled} onChange={e => setAfroEnabled(e.target.checked)} style={{ width: 'auto' }} />
                <label htmlFor="afroActiveCheck" style={{ fontSize: '0.85rem', fontWeight: 600 }}>Enable AfroMessage SMS Gateway</label>
              </div>

              <div>
                <label style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-muted)' }}>
                  API Token (Bearer) {afroConfig?.hasApiToken ? `(Saved: ${afroConfig.apiTokenMasked})` : '*'}
                </label>
                <input
                  type="password"
                  value={afroToken}
                  onChange={e => setAfroToken(e.target.value)}
                  placeholder={afroConfig?.hasApiToken ? 'Leave blank to keep existing token' : 'Paste your AfroMessage API Token'}
                  required={!afroConfig?.hasApiToken}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: '12px' }}>
                <div>
                  <label style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-muted)' }}>Identifier ID (from)</label>
                  <input
                    type="text"
                    value={afroIdentifierId}
                    onChange={e => setAfroIdentifierId(e.target.value)}
                    placeholder="Optional (uses default if empty)"
                  />
                </div>
                <div>
                  <label style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-muted)' }}>Sender Name (sender)</label>
                  <input
                    type="text"
                    value={afroSenderName}
                    onChange={e => setAfroSenderName(e.target.value)}
                    placeholder="e.g. SpecialtyClinic"
                  />
                </div>
              </div>

              <div>
                <label style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-muted)' }}>Delivery Callback URL (optional)</label>
                <input
                  type="url"
                  value={afroCallbackUrl}
                  onChange={e => setAfroCallbackUrl(e.target.value)}
                  placeholder="https://your-public-domain/api/v1/sms/callback"
                />
                <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', marginTop: 4 }}>
                  AfroMessage will POST delivery status updates to this webhook endpoint to update SmsOutbox status.
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '8px' }}>
                <button type="button" onClick={() => setShowAfroModal(false)} className="btn-secondary">Cancel</button>
                <button type="submit" className="btn-primary" disabled={savingAfro}>
                  {savingAfro ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
                  Save AfroMessage Config
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Configure Integration */}
      {showConfigModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, padding: isMobile ? '8px' : '16px' }}>
          <div className="glass-panel" style={{ width: '100%', maxWidth: '480px', padding: '28px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '16px' }}>
              <h3 style={{ fontSize: '1.1rem', fontWeight: 700 }}>Configure {showConfigModal.name}</h3>
              <button onClick={() => setShowConfigModal(null)} style={{ background: 'none', border: 'none', color: '#fff', cursor: 'pointer' }}><X size={18} /></button>
            </div>

            <form onSubmit={handleSaveConfig} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <input type="checkbox" id="intActiveCheck" checked={isEnabled} onChange={e => setIsEnabled(e.target.checked)} style={{ width: 'auto' }} />
                <label htmlFor="intActiveCheck" style={{ fontSize: '0.85rem', fontWeight: 600 }}>Enable Integration Provider</label>
              </div>

              <div>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Credentials / Settings String</label>
                <textarea rows={3} value={configText} onChange={e => setConfigText(e.target.value)} required />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '10px' }}>
                <button type="button" onClick={() => setShowConfigModal(null)} className="btn-secondary">Cancel</button>
                <button type="submit" className="btn-primary"><Save size={16} /> Save Credentials</button>
              </div>
            </form>
          </div>
        </div>
      )}
        </>
      )}
    </div>
  );
}
