import React, { useState, useEffect, useRef } from 'react';
import {
  Bell, Clock, LucideIcon, Check, CheckCheck, X, AlertTriangle,
  Flame, Pill, FlaskConical, DollarSign, Activity, ChevronRight,
  Settings, HeartPulse, Stethoscope, FileHeart, ShieldCheck, Building, Cross, Menu, ShoppingCart, Star
} from 'lucide-react';
import { api } from '../api/apiClient';
import { ModuleKey } from './Sidebar';
import { NOTIFICATION_EVENTS, isUserSubscribedToEvent, initRoleNotificationRules } from '../utils/notificationRules';
import { playNotificationTone } from '../utils/audioAnnouncer';

interface HeaderProps {
  title: string;
  subtitle: string;
  user: { username: string; roles: string[]; tenantId: number } | null;
  clinicName?: string;
  appIconName?: string;
  onNavigateModule?: (module: ModuleKey) => void;
  onToggleMobileMenu?: () => void;
  activeModule?: ModuleKey;
}

const ICON_MAP: Record<string, LucideIcon> = {
  HeartPulse,
  Stethoscope,
  FileHeart,
  Activity,
  ShieldCheck,
  Building,
  Cross,
  FlaskConical,
};

interface NotificationItem {
  id: number;
  subject: string;
  body: string;
  priority: number;
  notificationType: string;
  statusId: number; // 1 = unread, 2 = read
  createdAt: string;
  targetRole?: string;
}

export default function Header({ title, subtitle, user, clinicName, appIconName = 'FileHeart', onNavigateModule, onToggleMobileMenu, activeModule }: HeaderProps) {
  const [time, setTime] = useState(new Date().toLocaleTimeString());
  const [showDropdown, setShowDropdown] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [filter, setFilter] = useState<'all' | 'unread' | 'critical'>('all');
  const [activeToast, setActiveToast] = useState<NotificationItem | null>(null);
  const [emrPatient, setEmrPatient] = useState<any>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleEmrPatient = (e: Event) => {
      setEmrPatient((e as CustomEvent).detail || null);
    };
    window.addEventListener('emr_patient_state', handleEmrPatient);
    return () => window.removeEventListener('emr_patient_state', handleEmrPatient);
  }, []);

  useEffect(() => {
    const timer = setInterval(() => setTime(new Date().toLocaleTimeString()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Fetch notifications
  const loadNotifications = async () => {
    try {
      const data = await api.get<any[]>('/notifications');
      let items: NotificationItem[] = [];
      if (Array.isArray(data)) {
        items = data.map((n: any) => ({
          id: n.id || n.Id,
          subject: n.subject || n.Subject || 'Notification',
          body: n.body || n.Body || '',
          priority: n.priority || n.Priority || 2,
          notificationType: n.notificationType || n.NotificationType || 'General',
          statusId: n.statusId || n.StatusId || 1,
          createdAt: n.createdAt || n.CreatedAt || new Date().toISOString(),
          targetRole: n.targetRole || n.TargetRole
        }));
      }

      // Filter by role subscription and target role
      const userRoles = user?.roles || ['Doctor'];
      const isSuperAdmin = userRoles.includes('SuperAdmin');
      const filtered = items.filter(n => {
        if (n.targetRole && n.targetRole !== 'All' && !isSuperAdmin) {
          const allowedRoles = n.targetRole.split(',').map((r: string) => r.trim().toLowerCase());
          const matchesRole = userRoles.some(ur => allowedRoles.includes(ur.toLowerCase()));
          if (!matchesRole) return false;
        }
        return isUserSubscribedToEvent(n.notificationType, userRoles);
      });
      setNotifications(filtered);
    } catch {
      // Real notifications only; do not set mock fallback data on error
    }
  };

  useEffect(() => {
    initRoleNotificationRules().then(() => loadNotifications());
    const interval = setInterval(loadNotifications, 60000);

    const handleNewNotification = (e: any) => {
      const notif = e.detail;
      if (notif) {
        const userRoles = user?.roles || ['Doctor'];
        const isSuperAdmin = userRoles.includes('SuperAdmin');
        let roleMatches = true;
        if (notif.targetRole && notif.targetRole !== 'All' && !isSuperAdmin) {
          const allowedRoles = notif.targetRole.split(',').map((r: string) => r.trim().toLowerCase());
          roleMatches = userRoles.some(ur => allowedRoles.includes(ur.toLowerCase()));
        }
        if (roleMatches && isUserSubscribedToEvent(notif.notificationType, userRoles)) {
          setNotifications(prev => [notif, ...prev]);
          setActiveToast(notif);
          playNotificationTone();
          setTimeout(() => setActiveToast(null), 6000);
        }
      } else {
        loadNotifications();
      }
    };

    window.addEventListener('cms_new_notification', handleNewNotification);
    window.addEventListener('cms_notification_rules_changed', loadNotifications);

    return () => {
      clearInterval(interval);
      window.removeEventListener('cms_new_notification', handleNewNotification);
      window.removeEventListener('cms_notification_rules_changed', loadNotifications);
    };
  }, [user]);

  // Click outside to close dropdown
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setShowDropdown(false);
      }
    };
    if (showDropdown) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [showDropdown]);

  const handleMarkAsRead = async (id: number) => {
    try {
      await api.put(`/notifications/${id}/read`, {});
    } catch {}
    setNotifications(prev => prev.map(n => n.id === id ? { ...n, statusId: 2 } : n));
  };

  const handleMarkAllAsRead = async () => {
    try {
      await api.post('/notifications/mark-all-read', {});
    } catch {}
    setNotifications(prev => prev.map(n => ({ ...n, statusId: 2 })));
  };

  const handleNotificationClick = (item: NotificationItem) => {
    handleMarkAsRead(item.id);
    setShowDropdown(false);

    // Find target module
    const eventDef = NOTIFICATION_EVENTS.find(e => e.key === item.notificationType);
    if (eventDef && onNavigateModule) {
      onNavigateModule(eventDef.targetModule);
    }
  };

  const unreadCount = notifications.filter(n => n.statusId === 1).length;

  const filteredNotifications = notifications.filter(n => {
    if (filter === 'unread') return n.statusId === 1;
    if (filter === 'critical') return n.priority === 1;
    return true;
  });

  const getEventIcon = (type: string, priority: number) => {
    if (priority === 1 || type.toLowerCase().includes('emergency') || type.toLowerCase().includes('critical')) {
      return <Flame size={15} color="#ff3b30" />;
    }
    if (type.toLowerCase().includes('prescription') || type.toLowerCase().includes('drug')) {
      return <Pill size={15} color="#34c759" />;
    }
    if (type.toLowerCase().includes('lab')) {
      return <FlaskConical size={15} color="#af52de" />;
    }
    if (type.toLowerCase().includes('invoice') || type.toLowerCase().includes('billing') || type.toLowerCase().includes('payment')) {
      return <DollarSign size={15} color="#f59e0b" />;
    }
    return <Activity size={15} color="var(--accent-primary, #0d9488)" />;
  };

  const formatRelativeTime = (dateStr: string) => {
    try {
      const diffSec = Math.floor((Date.now() - new Date(dateStr).getTime()) / 1000);
      if (diffSec < 60) return 'Just now';
      const diffMin = Math.floor(diffSec / 60);
      if (diffMin < 60) return `${diffMin}m ago`;
      const diffHr = Math.floor(diffMin / 60);
      if (diffHr < 24) return `${diffHr}h ago`;
      return `${Math.floor(diffHr / 24)}d ago`;
    } catch {
      return 'Recent';
    }
  };

  const ClinicIcon = ICON_MAP[appIconName] || FileHeart;
  const isEmrMode = activeModule === 'EMR';

  return (
    <>
      <header
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '12px',
          marginBottom: isEmrMode ? '14px' : '24px',
          padding: '14px 20px',
          borderRadius: '14px',
          background: 'var(--bg-card)',
          backdropFilter: 'blur(20px) saturate(180%)',
          border: '1px solid var(--border-color)',
          boxShadow: '0 2px 10px rgba(0, 0, 0, 0.03)',
          position: 'relative',
          zIndex: showDropdown ? 9999 : 30
        }}
      >
        <div style={{ minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            {onToggleMobileMenu && (
              <button
                onClick={onToggleMobileMenu}
                className="mobile-only"
                style={{
                  background: 'none',
                  border: 'none',
                  padding: '4px',
                  cursor: 'pointer',
                  color: 'var(--text-main)',
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderRadius: '6px'
                }}
                title="Open Navigation"
              >
                <Menu size={22} />
              </button>
            )}
            {isEmrMode && emrPatient && (
              <div style={{ display: 'flex', gap: '14px', fontSize: '0.8rem', flexWrap: 'wrap', alignItems: 'center' }}>
                <div><span style={{ color: 'var(--text-muted)' }}>Card No:</span> <strong style={{ color: '#0369a1', fontFamily: 'monospace' }}>{emrPatient.mrn}</strong></div>
                <div><span style={{ color: 'var(--text-muted)' }}>Age/Gender:</span> <strong>{emrPatient.age !== null && emrPatient.age !== undefined && emrPatient.age !== '' ? `${emrPatient.age} yrs` : 'N/A'} / {emrPatient.gender || 'N/A'}</strong></div>
                {emrPatient.blood ? (
                  <div><span style={{ color: 'var(--text-muted)' }}>Blood:</span> <strong style={{ color: '#e11d48' }}>{emrPatient.blood}</strong></div>
                ) : null}
                <div><span style={{ color: 'var(--text-muted)' }}>Allergies:</span> <span className="badge badge-critical">{emrPatient.allergies}</span></div>
                <div><span style={{ color: 'var(--text-muted)' }}>Payment:</span> <span className="badge badge-info">{emrPatient.insurance}</span></div>
                {(emrPatient.isVip || (emrPatient.serviceName && emrPatient.serviceName.toLowerCase().includes('vip'))) && (
                  <div>
                    <span className="badge" style={{ background: 'linear-gradient(135deg, #7c3aed, #4f46e5)', color: '#ffffff', fontWeight: 800, padding: '3px 8px', borderRadius: '6px', fontSize: '0.72rem', display: 'inline-flex', alignItems: 'center', gap: '4px', boxShadow: '0 1px 3px rgba(124,58,237,0.3)' }}>
                      <Star size={11} fill="#fbbf24" stroke="#fbbf24" /> VIP Patient {emrPatient.serviceName ? `• ${emrPatient.serviceName}` : ''}
                    </span>
                  </div>
                )}
              </div>
            )}
            {!isEmrMode && (
              <>
                <div
                  style={{
                    width: '30px',
                    height: '30px',
                    borderRadius: '8px',
                    background: 'linear-gradient(135deg, #0284c7 0%, #14b8a6 100%)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    boxShadow: '0 2px 8px rgba(2, 132, 199, 0.25)',
                    flexShrink: 0
                  }}
                >
                  <ClinicIcon size={16} color="#ffffff" />
                </div>
                <h1 style={{ fontSize: '1.2rem', fontWeight: 600, color: 'var(--text-main)', letterSpacing: '-0.015em', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{title}</h1>
                {clinicName && (
                  <span
                    className="desktop-only"
                    style={{
                      fontSize: '0.7rem',
                      fontWeight: 600,
                      padding: '3px 9px',
                      borderRadius: '20px',
                      background: 'rgba(2, 132, 199, 0.05)',
                      color: '#0284c7',
                      border: '1.5px solid #bae6fd',
                      whiteSpace: 'nowrap'
                    }}
                  >
                    {clinicName}
                  </span>
                )}
              </>
            )}
          </div>
          {!isEmrMode && (
            <p className="desktop-only" style={{ color: 'var(--text-muted)', fontSize: '0.78rem', marginTop: '3px', paddingLeft: '40px' }}>{subtitle}</p>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexShrink: 0, flexWrap: 'wrap' }}>
          {isEmrMode && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <button
                onClick={() => window.dispatchEvent(new CustomEvent('emr_open_prescribe'))}
                className="btn-primary"
                style={{
                  fontWeight: 700,
                  fontSize: '0.82rem',
                  padding: '7px 14px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px'
                }}
              >
                <Pill size={15} /> + Prescribe
              </button>
              <button
                onClick={() => window.dispatchEvent(new CustomEvent('emr_open_order'))}
                className="btn-primary"
                style={{
                  fontWeight: 700,
                  fontSize: '0.82rem',
                  padding: '7px 14px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px'
                }}
              >
                <ShoppingCart size={15} /> + Order (Lab &amp; Procedures)
              </button>
            </div>
          )}
          {/* Real-time Clock (Desktop only) */}
          <div
            className="desktop-only"
            style={{
              alignItems: 'center',
              gap: '6px',
              fontSize: '0.75rem',
              color: 'var(--text-secondary)',
              background: '#ffffff',
              padding: '5px 12px',
              borderRadius: '20px',
              border: '1.5px solid var(--border-color)',
              boxShadow: '0 1px 2px rgba(12, 35, 56, 0.03)'
            }}
          >
            <Clock size={13} color="var(--accent-aqua, #14b8a6)" />
            <span style={{ fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{time}</span>
          </div>

          {/* Notifications Center Bell with Dynamic Badge */}
          <div ref={dropdownRef} style={{ position: 'relative', zIndex: showDropdown ? 10000 : 'auto' }}>
            <button
              onClick={() => setShowDropdown(!showDropdown)}
              title="Notifications"
              style={{
                position: 'relative',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: '36px',
                height: '36px',
                borderRadius: '50%',
                background: showDropdown ? 'rgba(2, 132, 199, 0.08)' : 'transparent',
                border: showDropdown ? '1.5px solid #0284c7' : '1.5px solid var(--border-color)',
                transition: 'all 0.15s ease',
                outline: 'none'
              }}
            >
              <Bell size={17} color={showDropdown ? '#0284c7' : 'var(--text-secondary)'} />
              {unreadCount > 0 && (
                <span
                  style={{
                    position: 'absolute',
                    top: '-3px',
                    right: '-3px',
                    minWidth: '18px',
                    height: '18px',
                    padding: '0 4px',
                    borderRadius: '9px',
                    background: '#ff3b30',
                    color: '#ffffff',
                    fontSize: '0.65rem',
                    fontWeight: 700,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    boxShadow: '0 2px 5px rgba(255, 59, 48, 0.4)',
                    border: '2px solid var(--bg-card)'
                  }}
                >
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </button>

            {/* Notification Center Dropdown Panel */}
            {showDropdown && (
              <div
                style={{
                  position: 'absolute',
                  top: '46px',
                  right: 0,
                  width: 'min(380px, calc(100vw - 32px))',
                  maxHeight: '480px',
                  borderRadius: '16px',
                  background: 'var(--bg-card)',
                  border: '1px solid var(--border-color)',
                  boxShadow: '0 20px 50px rgba(0, 0, 0, 0.22), 0 4px 14px rgba(0, 0, 0, 0.08)',
                  zIndex: 10001,
                  display: 'flex',
                  flexDirection: 'column',
                  overflow: 'hidden',
                  animation: 'fadeIn 0.15s ease-out'
                }}
              >
                {/* Header */}
                <div
                  style={{
                    padding: '14px 18px',
                    borderBottom: '1px solid var(--border-color)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    background: 'var(--bg-dark)'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span style={{ fontWeight: 700, fontSize: '0.92rem', color: 'var(--text-main)' }}>Notifications</span>
                    {unreadCount > 0 && (
                      <span
                        style={{
                          fontSize: '0.68rem',
                          fontWeight: 700,
                          padding: '2px 8px',
                          borderRadius: '12px',
                          background: 'rgba(255, 59, 48, 0.12)',
                          color: '#d70015'
                        }}
                      >
                        {unreadCount} new
                      </span>
                    )}
                  </div>
                  {unreadCount > 0 && (
                    <button
                      onClick={handleMarkAllAsRead}
                      style={{
                        background: 'none',
                        border: 'none',
                        fontSize: '0.72rem',
                        color: '#0284c7',
                        fontWeight: 600,
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '4px'
                      }}
                    >
                      <CheckCheck size={13} /> Mark all read
                    </button>
                  )}
                </div>

                {/* Filter Tabs (Border-Only Pills) */}
                <div style={{ display: 'flex', padding: '8px 14px', gap: '6px', borderBottom: '1px solid var(--border-color)', background: 'var(--bg-card)' }}>
                  <button
                    onClick={() => setFilter('all')}
                    style={{
                      padding: '4px 10px',
                      borderRadius: '12px',
                      border: filter === 'all' ? '1.5px solid #0284c7' : '1.5px solid transparent',
                      fontSize: '0.72rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                      background: filter === 'all' ? 'rgba(2, 132, 199, 0.08)' : 'transparent',
                      color: filter === 'all' ? '#0284c7' : 'var(--text-secondary)'
                    }}
                  >
                    All ({notifications.length})
                  </button>
                  <button
                    onClick={() => setFilter('unread')}
                    style={{
                      padding: '4px 10px',
                      borderRadius: '12px',
                      border: filter === 'unread' ? '1.5px solid #0284c7' : '1.5px solid transparent',
                      fontSize: '0.72rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                      background: filter === 'unread' ? 'rgba(2, 132, 199, 0.08)' : 'transparent',
                      color: filter === 'unread' ? '#0284c7' : 'var(--text-secondary)'
                    }}
                  >
                    Unread ({unreadCount})
                  </button>
                  <button
                    onClick={() => setFilter('critical')}
                    style={{
                      padding: '4px 10px',
                      borderRadius: '12px',
                      border: filter === 'critical' ? '1.5px solid #f43f5e' : '1.5px solid transparent',
                      fontSize: '0.72rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                      background: filter === 'critical' ? 'rgba(244, 63, 94, 0.08)' : 'transparent',
                      color: filter === 'critical' ? '#e11d48' : 'var(--text-secondary)'
                    }}
                  >
                    Critical ({notifications.filter(n => n.priority === 1).length})
                  </button>
                </div>

                {/* Notifications List */}
                <div style={{ flex: 1, overflowY: 'auto', padding: '6px' }}>
                  {filteredNotifications.length === 0 ? (
                    <div style={{ padding: '36px 20px', textAlign: 'center', color: 'var(--text-muted)' }}>
                      <Bell size={28} style={{ opacity: 0.3, marginBottom: '8px' }} />
                      <div style={{ fontSize: '0.82rem', fontWeight: 600 }}>All caught up!</div>
                      <div style={{ fontSize: '0.72rem', marginTop: '4px' }}>No notifications matching filter</div>
                    </div>
                  ) : (
                    filteredNotifications.map(n => (
                      <div
                        key={n.id}
                        onClick={() => handleNotificationClick(n)}
                        style={{
                          padding: '10px 12px',
                          borderRadius: '10px',
                          marginBottom: '4px',
                          cursor: 'pointer',
                          background: n.statusId === 1 ? 'rgba(0, 113, 227, 0.04)' : 'transparent',
                          border: n.statusId === 1 ? '1px solid rgba(0, 113, 227, 0.12)' : '1px solid transparent',
                          display: 'flex',
                          gap: '10px',
                          alignItems: 'flex-start',
                          transition: 'background 0.15s'
                        }}
                      >
                        <div
                          style={{
                            width: '28px',
                            height: '28px',
                            borderRadius: '8px',
                            background: n.priority === 1 ? 'rgba(255, 59, 48, 0.1)' : 'rgba(0, 113, 227, 0.08)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                            marginTop: '2px'
                          }}
                        >
                          {getEventIcon(n.notificationType, n.priority)}
                        </div>

                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <span style={{ fontWeight: 600, fontSize: '0.82rem', color: 'var(--text-main)' }}>
                              {n.subject}
                            </span>
                            <span style={{ fontSize: '0.67rem', color: 'var(--text-muted)' }}>
                              {formatRelativeTime(n.createdAt)}
                            </span>
                          </div>
                          <p style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', marginTop: '2px', lineHeight: 1.35 }}>
                            {n.body}
                          </p>
                        </div>

                        {n.statusId === 1 && (
                          <span
                            style={{
                              width: '6px',
                              height: '6px',
                              borderRadius: '50%',
                              background: 'var(--accent-primary, #0d9488)',
                              flexShrink: 0,
                              marginTop: '8px'
                            }}
                          />
                        )}
                      </div>
                    ))
                  )}
                </div>

                {/* Footer with Notification Manager Link */}
                <div
                  style={{
                    padding: '10px 16px',
                    borderTop: '1px solid var(--border-color)',
                    background: 'var(--bg-dark)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center'
                  }}
                >
                  <button
                    onClick={() => {
                      setShowDropdown(false);
                      if (onNavigateModule) onNavigateModule('USER_MGMT');
                    }}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: 'var(--accent-primary, #0d9488)',
                      fontSize: '0.74rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '5px'
                    }}
                  >
                    <Settings size={13} /> Configure Role Rules in RBAC <ChevronRight size={12} />
                  </button>
                  <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>
                    {user?.roles?.[0] || 'Doctor'}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* User Profile Badge (hidden in EMR mode) */}
          {!isEmrMode && (
            <div
              onClick={() => onNavigateModule?.('CHANGE_PASSWORD')}
              title={`Logged in as ${user?.username || 'user'} — Click to Change Password`}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '9px',
                padding: '4px 12px 4px 5px',
                borderRadius: '24px',
                background: 'var(--bg-card)',
                border: '1px solid var(--border-color)',
                boxShadow: '0 1px 3px rgba(0,0,0,0.03)',
                cursor: 'pointer',
                transition: 'all 0.15s ease'
              }}
            >
              <div
                style={{
                  width: '28px',
                  height: '28px',
                  borderRadius: '50%',
                  background: 'linear-gradient(135deg, #0284c7, #0369a1)',
                  border: '1.5px solid #bae6fd',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontWeight: 600,
                  fontSize: '0.75rem',
                  color: '#fff'
                }}
              >
                {user?.username?.substring(0, 2).toUpperCase() || 'SA'}
              </div>
              <div>
                <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-main)', lineHeight: 1.1 }}>
                  {user?.username || 'SuperAdmin'}
                </div>
                <div style={{ fontSize: '0.67rem', color: 'var(--text-muted)' }}>
                  {user?.roles?.[0] || 'Doctor'}
                </div>
              </div>
            </div>
          )}
        </div>
      </header>

      {/* Floating Animated Toast Banner */}
      {activeToast && (
        <div
          style={{
            position: 'fixed',
            top: '20px',
            right: '24px',
            zIndex: 9999,
            width: '360px',
            background: 'var(--bg-card)',
            border: activeToast.priority === 1 ? '1px solid #ff3b30' : '1px solid var(--border-color)',
            borderRadius: '14px',
            boxShadow: '0 12px 32px rgba(0, 0, 0, 0.15)',
            padding: '14px 16px',
            display: 'flex',
            gap: '12px',
            alignItems: 'flex-start',
            cursor: 'pointer',
            animation: 'slideIn 0.25s ease-out'
          }}
          onClick={() => handleNotificationClick(activeToast)}
        >
          <div
            style={{
              width: '32px',
              height: '32px',
              borderRadius: '8px',
              background: activeToast.priority === 1 ? 'rgba(255, 59, 48, 0.12)' : 'rgba(13, 148, 136, 0.12)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0
            }}
          >
            {getEventIcon(activeToast.notificationType, activeToast.priority)}
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ fontSize: '0.84rem', color: 'var(--text-main)' }}>{activeToast.subject}</strong>
              <button
                onClick={(e) => { e.stopPropagation(); setActiveToast(null); }}
                style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}
              >
                <X size={14} />
              </button>
            </div>
            <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '3px', lineHeight: 1.35 }}>
              {activeToast.body}
            </p>
            <div style={{ display: 'flex', alignItems: 'center', gap: '4px', marginTop: '6px', fontSize: '0.7rem', color: 'var(--accent-primary, #0d9488)', fontWeight: 600 }}>
              Click to view details <ChevronRight size={11} />
            </div>
          </div>
        </div>
      )}
    </>
  );
}