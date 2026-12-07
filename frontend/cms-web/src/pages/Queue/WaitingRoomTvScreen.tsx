import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Tv, Maximize2, Minimize2, X, Clock, Wifi, Activity,
  Volume2, VolumeX, Search, Play, RefreshCw, Stethoscope, FlaskConical,
  Globe, Film, FolderOpen, ArrowLeft, ArrowRight, RotateCw, ExternalLink, Music, HeartPulse,
  Columns, Rows, ChevronLeft, ChevronRight, ChevronUp, ChevronDown, RotateCcw
} from 'lucide-react';
import { api } from '../../api/apiClient';
import { playTicketChimeAndSpeech, extractMrnNumber } from '../../utils/audioAnnouncer';

interface TvScreenProps {
  onExit: () => void;
}

interface CalledTicketInfo {
  mrnNumber: string;
  patientName: string;
  service: string;
  counter: string;
  callTime?: string;
  isDoctor?: boolean;
  isProcedure?: boolean;
  isLab?: boolean;
}

type TvMediaTab = 'youtube' | 'browser' | 'mediaplayer';

function parseYouTubeEmbedUrl(input: string, muted: boolean): string {
  const trimmed = (input || '').trim();
  const muteParam = muted ? '1' : '0';
  const base = 'https://www.youtube-nocookie.com/embed';
  const extra = `autoplay=1&mute=${muteParam}&controls=1&rel=0&modestbranding=1`;

  if (!trimmed || trimmed === 'default') {
    return `${base}?listType=search&list=relaxing+clinic+waiting+room+music&${extra}`;
  }

  // Direct 11-char video ID
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) {
    return `${base}/${trimmed}?${extra}`;
  }

  // youtu.be/ID
  const shortMatch = trimmed.match(/youtu\.be\/([a-zA-Z0-9_-]{11})/);
  if (shortMatch) return `${base}/${shortMatch[1]}?${extra}`;

  // youtube.com/watch?v=ID
  const watchMatch = trimmed.match(/[?&]v=([a-zA-Z0-9_-]{11})/);
  if (watchMatch) return `${base}/${watchMatch[1]}?${extra}`;

  // youtube.com/embed/ID
  const embedMatch = trimmed.match(/embed\/([a-zA-Z0-9_-]{11})/);
  if (embedMatch) return `${base}/${embedMatch[1]}?${extra}`;

  // Treat as search query
  return `${base}?listType=search&list=${encodeURIComponent(trimmed)}&${extra}`;
}

export default function WaitingRoomTvScreen({ onExit }: TvScreenProps) {
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [currentTime, setCurrentTime] = useState(new Date());

  // 60/40 Split Screen Layout State (0% = 100% Queue, 60% = Default, 100% = 100% Media)
  const [splitRatio, setSplitRatio] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('cms_tv_split_ratio');
      if (saved !== null) {
        const val = Number(saved);
        if (!isNaN(val) && val >= 0 && val <= 100) return val;
      }
    } catch {}
    return 60;
  });

  // Vertical (Stacked) vs Horizontal (Side-by-Side) Orientation
  const [isOrientationVertical, setIsOrientationVertical] = useState<boolean>(() => {
    try {
      return localStorage.getItem('cms_tv_orientation_vertical') === 'true';
    } catch {
      return false;
    }
  });

  const [isDraggingDivider, setIsDraggingDivider] = useState(false);
  const mainSplitRef = useRef<HTMLDivElement>(null);

  const handleSetSplitRatio = (ratio: number) => {
    const clamped = Math.max(0, Math.min(100, Math.round(ratio)));
    setSplitRatio(clamped);
    try {
      localStorage.setItem('cms_tv_split_ratio', String(clamped));
    } catch {}
  };

  const maximizeMedia = () => handleSetSplitRatio(100);
  const maximizeQueue = () => handleSetSplitRatio(0);
  const resetDefault = () => handleSetSplitRatio(60);

  const toggleOrientation = () => {
    setIsOrientationVertical(prev => {
      const next = !prev;
      try {
        localStorage.setItem('cms_tv_orientation_vertical', String(next));
      } catch {}
      return next;
    });
  };

  const handleDividerMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    setIsDraggingDivider(true);
  };

  useEffect(() => {
    if (!isDraggingDivider) return;

    const handleMouseMove = (e: MouseEvent) => {
      if (!mainSplitRef.current) return;
      const rect = mainSplitRef.current.getBoundingClientRect();
      let ratio = 60;
      if (isOrientationVertical) {
        const y = e.clientY - rect.top;
        ratio = (y / rect.height) * 100;
      } else {
        const x = e.clientX - rect.left;
        ratio = (x / rect.width) * 100;
      }

      if (ratio < 8) ratio = 0;
      else if (ratio > 92) ratio = 100;
      else ratio = Math.max(15, Math.min(85, ratio));

      handleSetSplitRatio(ratio);
    };

    const handleMouseUp = () => {
      setIsDraggingDivider(false);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDraggingDivider, isOrientationVertical]);

  // Media Tabs: 'youtube' | 'browser' | 'mediaplayer'
  const [activeMediaTab, setActiveMediaTab] = useState<TvMediaTab>(
    () => (localStorage.getItem('cms_tv_active_tab') as TvMediaTab) || 'youtube'
  );

  // YouTube State
  const [youtubeQuery, setYoutubeQuery] = useState(() => localStorage.getItem('cms_tv_yt_query') || 'relaxing clinic music');
  const [isYoutubeMuted, setIsYoutubeMuted] = useState(true);
  const [youtubeEmbedSrc, setYoutubeEmbedSrc] = useState(() =>
    parseYouTubeEmbedUrl(localStorage.getItem('cms_tv_yt_query') || 'relaxing clinic music', true)
  );

  // Browser State
  const [browserUrl, setBrowserUrl] = useState(() => localStorage.getItem('cms_tv_browser_url') || 'https://www.wikipedia.org');
  const [browserInput, setBrowserInput] = useState(() => localStorage.getItem('cms_tv_browser_url') || 'https://www.wikipedia.org');
  const [useProxy, setUseProxy] = useState<boolean>(() => localStorage.getItem('cms_tv_use_proxy') !== 'false');
  const [edgeMode, setEdgeMode] = useState<boolean>(() => localStorage.getItem('cms_tv_edge_mode') === 'true');
  const [edgeLaunched, setEdgeLaunched] = useState<{ url: string; ts: number } | null>(null);
  const [browserKey, setBrowserKey] = useState(0);

  const getEffectiveBrowserUrl = (targetUrl: string, proxyEnabled: boolean) => {
    if (!targetUrl) return '';
    if (proxyEnabled) {
      return `/api/v1/queue/web-proxy?url=${encodeURIComponent(targetUrl)}`;
    }
    return targetUrl;
  };

  // Media Player State
  const [localMediaUrl, setLocalMediaUrl] = useState<string | null>(null);
  const [localMediaName, setLocalMediaName] = useState<string>('');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const videoPlayerRef = useRef<HTMLVideoElement>(null);

  // Queue State
  const [lastCalled, setLastCalled] = useState<CalledTicketInfo | null>(() => {
    try {
      const stored = localStorage.getItem('cms_queue_current_called');
      return stored ? JSON.parse(stored) : null;
    } catch {
      return null;
    }
  });
  const [doctorQueue, setDoctorQueue] = useState<any[]>([]);
  const [labQueue, setLabQueue] = useState<any[]>([]);
  const [isPulsing, setIsPulsing] = useState(false);
  const prevCalledNumberRef = useRef<string | null>(lastCalled?.mrnNumber || null);

  // Clock interval
  useEffect(() => {
    const t = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  // Screen WakeLock to prevent TV display from sleeping
  useEffect(() => {
    let wakeLock: any = null;
    const requestWakeLock = async () => {
      try {
        if ('wakeLock' in navigator) {
          wakeLock = await (navigator as any).wakeLock.request('screen');
        }
      } catch {}
    };
    requestWakeLock();
    return () => {
      if (wakeLock) wakeLock.release().catch(() => {});
    };
  }, []);

  // Fullscreen listener
  useEffect(() => {
    const onChange = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  };

  const handleTabChange = (tab: TvMediaTab) => {
    setActiveMediaTab(tab);
    localStorage.setItem('cms_tv_active_tab', tab);
  };

  // YouTube Helpers
  const handleApplyYouTube = (queryOrUrl?: string) => {
    const q = queryOrUrl !== undefined ? queryOrUrl : youtubeQuery;
    setYoutubeQuery(q);
    localStorage.setItem('cms_tv_yt_query', q);
    setYoutubeEmbedSrc(parseYouTubeEmbedUrl(q, isYoutubeMuted));
  };

  const toggleYoutubeMute = () => {
    const nextMuted = !isYoutubeMuted;
    setIsYoutubeMuted(nextMuted);
    setYoutubeEmbedSrc(parseYouTubeEmbedUrl(youtubeQuery, nextMuted));
  };

  // Browser Navigation Helpers
  const handleNavigateBrowser = async (urlToGo: string) => {
    let clean = urlToGo.trim();
    if (clean && !clean.startsWith('http://') && !clean.startsWith('https://')) {
      if (clean.includes('.') && !clean.includes(' ')) {
        clean = 'https://' + clean;
      } else {
        clean = `https://www.google.com/search?q=${encodeURIComponent(clean)}`;
      }
    }
    setBrowserUrl(clean);
    setBrowserInput(clean);
    localStorage.setItem('cms_tv_browser_url', clean);

    if (edgeMode) {
      // Launch external Microsoft Edge window
      try {
        await api.post('/queue/launch-browser', { url: clean, browser: 'edge', mode: 'app' });
        setEdgeLaunched({ url: clean, ts: Date.now() });
      } catch {
        window.open(clean, '_blank', 'noopener,noreferrer');
        setEdgeLaunched({ url: clean, ts: Date.now() });
      }
    } else {
      // Navigate inside the TV screen app display
      setBrowserKey(k => k + 1);
    }
  };

  // Local Media Picker
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (localMediaUrl) URL.revokeObjectURL(localMediaUrl);
    const objUrl = URL.createObjectURL(file);
    setLocalMediaUrl(objUrl);
    setLocalMediaName(file.name);
  };

  useEffect(() => {
    return () => {
      if (localMediaUrl) URL.revokeObjectURL(localMediaUrl);
    };
  }, [localMediaUrl]);

  // Main Queue Fetching
  const fetchQueue = useCallback(async () => {
    try {
      const todayIsoDate = new Date().toISOString().split('T')[0];
      const [liveData, triageData, labData, procData] = await Promise.all([
        Promise.resolve(api.get<any[]>(`/queue/live?date=${todayIsoDate}`)).catch(() => []),
        Promise.resolve(api.get<any>(`/triage/queue?date=${todayIsoDate}`)).catch(() => []),
        Promise.resolve(api.get<any>(`/lab/orders?date=${todayIsoDate}`)).catch(() =>
          Promise.resolve(api.get<any>(`/lab/worklist?date=${todayIsoDate}`)).catch(() => [])),
        Promise.resolve(api.get<any>(`/procedures/queue?date=${todayIsoDate}`)).catch(() => []),
      ]);

      const now = new Date();
      const isToday = (d: any) => {
        if (!d) return false;
        const dt = new Date(d);
        return !isNaN(dt.getTime()) &&
          dt.getFullYear() === now.getFullYear() &&
          dt.getMonth() === now.getMonth() &&
          dt.getDate() === now.getDate();
      };

      // 1. Live PatientQueues tickets (strictly today's waiting or called tickets)
      const rawLive = Array.isArray(liveData) ? liveData : ((liveData as any)?.data || []);
      const liveTickets = rawLive
        .filter((q: any) => isToday(q.checkInTime || q.CheckInTime || q.callTime || q.CallTime))
        .filter((q: any) => {
          const st = q.statusId ?? q.StatusId;
          return st === 1 || st === 2 || st === 3; // 1: Waiting, 2: Called, 3: InProgress
        })
        .map((q: any) => {
          const mrnNum = extractMrnNumber(q.mrnNumber || q.MrnNumber || q.mrn || q.MRN, q.patientId || q.id);
          const sType = q.serviceType || q.ServiceType || 'Consultation';
          return {
            id: q.id || q.Id,
            mrnNumber: mrnNum,
            patientName: q.patientName || q.PatientName || `Patient #${mrnNum}`,
            service: sType,
            counter: q.counterName || q.CounterName || 'Station 1',
            status: (q.statusId ?? q.StatusId) === 2 ? 'Called' : 'Waiting',
            callTime: q.callTime || q.CallTime || null,
            isProcedure: sType.toLowerCase().includes('procedure'),
            isLab: sType.toLowerCase().includes('lab') || sType.toLowerCase().includes('phleb'),
            isTriage: sType.toLowerCase().includes('triage')
          };
        });

      // 2. Triage & Consultation Queue (strictly active: exclude completed / cancelled)
      const rawTriage = Array.isArray(triageData) ? triageData : (triageData?.data || []);
      const triageTickets = rawTriage
        .filter((t: any) => isToday(t.triagedAt || t.createdAt || t.updatedAt || t.UpdatedAt))
        .filter((t: any) => {
          const st = String(t.status || t.Status || '').toLowerCase();
          return st !== 'completed' && st !== 'cancelled' && st !== 'discharged';
        })
        .map((t: any, idx: number) => {
          const mrnNum = extractMrnNumber(t.mrn || t.MRN, t.patientId || t.id);
          const tid = t.id || t.Id || t.triageId || t.TriageId || mrnNum;
          const rawStatus = String(t.status || t.Status || '');
          const isWaitingTriage = rawStatus.toLowerCase().includes('wait') || rawStatus === 'WaitingTriage';
          const assignedDoctor = t.assignedDoctorName && t.assignedDoctorName !== 'Unassigned'
            ? `Dr. ${t.assignedDoctorName}`
            : (t.assignedRoomName && t.assignedRoomName !== 'Not Assigned' ? t.assignedRoomName : null);
          return {
            id: tid ? `trg-${tid}-${idx}` : `trg-row-${idx}`,
            mrnNumber: mrnNum,
            patientName: t.patientName || t.PatientName || `Patient #${mrnNum}`,
            service: isWaitingTriage ? 'Triage & Vitals' : (t.consultationServiceName || 'Consultation'),
            counter: isWaitingTriage ? 'Triage Station' : (assignedDoctor || 'Doctor Room 1'),
            status: 'Waiting',
            isProcedure: false,
            isLab: false,
            isTriage: isWaitingTriage
          };
        });

      // 3. Clinical Procedure Queue (strictly active: exclude completed / cancelled)
      const rawProc = Array.isArray(procData) ? procData : (procData?.data || []);
      const procTickets = rawProc
        .filter((p: any) => isToday(p.createdAt || p.orderedAt))
        .filter((p: any) => {
          const st = String(p.status || p.Status || '').toLowerCase();
          return st !== 'completed' && st !== 'cancelled';
        })
        .map((p: any, idx: number) => {
          const mrnNum = extractMrnNumber(p.mrn || p.MRN, p.patientId || p.id);
          const pid = p.id || p.Id || p.orderId || p.OrderId || mrnNum;
          return {
            id: pid ? `prc-${pid}-${idx}` : `prc-row-${idx}`,
            mrnNumber: mrnNum,
            patientName: p.patientName || p.PatientName || `Patient #${mrnNum}`,
            service: p.procedureName || 'Clinical Procedure',
            counter: p.doctorName ? `Dr. ${p.doctorName}` : 'Procedure Room',
            status: 'Waiting',
            isProcedure: true,
            isLab: false,
            isTriage: false
          };
        });

      // 4. Lab Queue (strictly active laboratory orders only)
      const rawLab = Array.isArray(labData) ? labData : (labData?.data || []);
      const labTickets = rawLab
        .filter((l: any) => isToday(l.orderedAt || l.createdAt || l.orderDate || l.OrderDate))
        .filter((l: any) => {
          const st = String(l.status || l.statusName || l.Status || l.StatusName || '').toLowerCase();
          const itemStatus = Number(l.itemStatus ?? l.ItemStatus ?? 0);
          // Strictly exclude verified, approved, completed, cancelled, or archived orders:
          if (st === 'completed' || st === 'cancelled' || st === 'verified' || st === 'archived' || st === 'approved') return false;
          if (itemStatus === 5 || itemStatus === 6) return false; // 5: Approved/Verified, 6: Cancelled
          return true;
        })
        .map((l: any, idx: number) => {
          const mrnNum = extractMrnNumber(l.mrn || l.MRN, l.patientId || l.id);
          const itemStatus = Number(l.itemStatus ?? l.ItemStatus ?? 0);
          const isResultReady = itemStatus === 4 || l.status === 'Resulted';
          const lid = l.id || l.Id || l.orderId || l.OrderId || l.orderItemId || l.OrderItemId || mrnNum;
          return {
            id: lid ? `lab-${lid}-${idx}` : `lab-row-${idx}`,
            mrnNumber: mrnNum,
            patientName: l.patientName || l.PatientName || `Patient #${mrnNum}`,
            service: isResultReady ? 'Lab Results Ready' : 'Phlebotomy / Sample Collection',
            counter: isResultReady ? 'Lab Results Desk' : 'Lab Phlebotomy Counter 1',
            status: 'Waiting',
            isProcedure: false,
            isLab: true,
            isTriage: false
          };
        });

      // Check DB for active Called ticket (take the most recently called one by callTime or ID)
      const allCalled = liveTickets
        .filter((t: any) => t.status === 'Called')
        .sort((a: any, b: any) => {
          const tA = a.callTime ? new Date(a.callTime).getTime() : 0;
          const tB = b.callTime ? new Date(b.callTime).getTime() : 0;
          return tB - tA;
        });
      const activeDbCalled = allCalled[0] || null;

      let localCalled: CalledTicketInfo | null = null;
      try {
        const stored = localStorage.getItem('cms_queue_current_called');
        if (stored) localCalled = JSON.parse(stored);
      } catch {}

      const resolved = activeDbCalled
        ? {
            mrnNumber: activeDbCalled.mrnNumber,
            patientName: activeDbCalled.patientName,
            service: activeDbCalled.service,
            counter: activeDbCalled.counter,
            isDoctor: !activeDbCalled.isLab,
            isProcedure: activeDbCalled.isProcedure,
            isLab: activeDbCalled.isLab,
            isTriage: activeDbCalled.isTriage
          }
        : localCalled;

      if (resolved && resolved.mrnNumber !== prevCalledNumberRef.current) {
        prevCalledNumberRef.current = resolved.mrnNumber;
        setLastCalled(resolved);
        setIsPulsing(true);
        playTicketChimeAndSpeech(resolved.mrnNumber, resolved.counter, resolved.patientName);
        setTimeout(() => setIsPulsing(false), 5000);
      }

      // Build Doctor Queue (Consultation & Procedure) — INCLUDE both Called and Waiting!
      const seenDoctorMrns = new Set<string>();
      const combinedDoctorList: any[] = [];
      [
        ...liveTickets.filter((t: any) => !t.isLab),
        ...procTickets,
        ...triageTickets
      ].forEach((item: any) => {
        if (!seenDoctorMrns.has(item.mrnNumber)) {
          seenDoctorMrns.add(item.mrnNumber);
          combinedDoctorList.push(item);
        }
      });

      // Build Lab Queue — INCLUDE both Called and Waiting!
      const seenLabMrns = new Set<string>();
      const combinedLabList: any[] = [];
      [
        ...liveTickets.filter((t: any) => t.isLab),
        ...labTickets
      ].forEach((item: any) => {
        if (!seenLabMrns.has(item.mrnNumber)) {
          seenLabMrns.add(item.mrnNumber);
          combinedLabList.push(item);
        }
      });

      setDoctorQueue(combinedDoctorList);
      setLabQueue(combinedLabList);
    } catch (err) {
      console.error('TV Queue sync error:', err);
    }
  }, []);

  // Polling every 2 seconds for rapid cross-PC response
  useEffect(() => {
    fetchQueue();
    const interval = setInterval(fetchQueue, 2000);
    return () => clearInterval(interval);
  }, [fetchQueue]);

  // Instant Cross-Tab Sync via BroadcastChannel & Storage Event
  useEffect(() => {
    let bc: BroadcastChannel | null = null;
    try {
      bc = new BroadcastChannel('cms_queue_events');
      bc.onmessage = (ev) => {
        if (ev.data?.type === 'CALL_PATIENT' && ev.data?.ticket) {
          const t = ev.data.ticket;
          const called: CalledTicketInfo = {
            mrnNumber: t.mrnNumber,
            patientName: t.patientName,
            service: t.service,
            counter: t.counter,
            isLab: t.isLabService,
            isProcedure: t.serviceCategory === 'Procedure',
            isDoctor: !t.isLabService
          };
          prevCalledNumberRef.current = called.mrnNumber;
          setLastCalled(called);
          setIsPulsing(true);
          playTicketChimeAndSpeech(called.mrnNumber, called.counter, called.patientName);
          setTimeout(() => setIsPulsing(false), 5000);
        }
        fetchQueue();
      };
    } catch {}

    const onStorage = (e: StorageEvent) => {
      if (e.key === 'cms_queue_last_event' || e.key === 'cms_queue_current_called') {
        if (e.key === 'cms_queue_current_called' && e.newValue) {
          try {
            const called: CalledTicketInfo = JSON.parse(e.newValue);
            prevCalledNumberRef.current = called.mrnNumber;
            setLastCalled(called);
            setIsPulsing(true);
            playTicketChimeAndSpeech(called.mrnNumber, called.counter, called.patientName);
            setTimeout(() => setIsPulsing(false), 5000);
          } catch {}
        }
        fetchQueue();
      }
    };
    window.addEventListener('storage', onStorage);

    return () => {
      bc?.close();
      window.removeEventListener('storage', onStorage);
    };
  }, [fetchQueue]);

  const fmtTime = (d: Date) =>
    d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true });
  const fmtDate = (d: Date) =>
    d.toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });

  const totalWaiting = doctorQueue.length + labQueue.length;

  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 9999,
      background: 'radial-gradient(circle at 85% 15%, rgba(224, 242, 254, 0.45) 0%, transparent 60%), radial-gradient(circle at 15% 85%, rgba(241, 245, 249, 0.7) 0%, transparent 60%), linear-gradient(155deg, #fafaf8 0%, #f4f4f0 45%, #ecece6 100%)',
      color: '#1e293b', display: 'flex', flexDirection: 'column',
      fontFamily: "'Urbanist', -apple-system, BlinkMacSystemFont, sans-serif",
      overflow: 'hidden', userSelect: 'none'
    }}>
      {/* TOP HEADER BAR */}
      <div style={{
        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        padding: '10px 24px',
        background: 'linear-gradient(90deg, #fdfdfc 0%, #f7f7f4 100%)',
        borderBottom: '1px solid #e2e8f0',
        backdropFilter: 'blur(20px)',
        height: '62px', boxSizing: 'border-box'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <div style={{
            width: 38, height: 38, borderRadius: 12,
            background: 'linear-gradient(135deg, #0284c7 0%, #06b6d4 100%)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            boxShadow: '0 4px 14px rgba(2, 132, 199, 0.25)'
          }}>
            <Tv size={20} color="#fff" />
          </div>
          <div>
            <div style={{ fontWeight: 800, fontSize: '1.02rem', letterSpacing: '0.03em', color: '#0f172a' }}>
              HUDERMA SPECIALIZED CLINIC &amp; CENTRAL LABORATORY — LIVE QUEUE
            </div>
            <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: 1 }}>
              Smart Waiting Room Display • Real-Time Audio Announcer
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.78rem', color: '#475569' }}>
            <Wifi size={14} color="#0284c7" />
            <span>Wi-Fi: <strong style={{ color: '#0284c7' }}>HudermaGuest</strong></span>
          </div>

          <div style={{
            padding: '5px 14px', borderRadius: 10,
            background: totalWaiting > 0 ? '#e0f2fe' : '#f1f5f9',
            border: totalWaiting > 0 ? '1.5px dotted #0284c7' : '1px solid #cbd5e1',
            fontSize: '0.8rem', fontWeight: 700, color: totalWaiting > 0 ? '#0284c7' : '#94a3b8',
            display: 'flex', alignItems: 'center', gap: 6
          }}>
            <Activity size={13} />
            {totalWaiting} Patients In Queue
          </div>

          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: '1.4rem', fontWeight: 800, fontFamily: "'Urbanist', monospace", fontVariantNumeric: 'tabular-nums', lineHeight: 1, color: '#0f172a' }}>
              {fmtTime(currentTime)}
            </div>
            <div style={{ fontSize: '0.64rem', color: '#64748b', marginTop: 2 }}>
              {fmtDate(currentTime)}
            </div>
          </div>

          {/* Split Screen Layout Presets (100% Media | 60:40 Default | 100% Queue) */}
          <div
            data-testid="tv-split-controls-toolbar"
            style={{
              display: 'flex', alignItems: 'center', gap: 4,
              padding: '3px 6px', borderRadius: 10,
              background: '#f1f5f9',
              border: '1px solid #e2e8f0'
            }}
          >
            <button
              onClick={maximizeMedia}
              title="Maximize Media (100% Media, Minimize Queue)"
              data-testid="tv-layout-max-media"
              style={{
                background: splitRatio === 100 ? '#e0f2fe' : 'transparent',
                border: splitRatio === 100 ? '1.5px dotted #0284c7' : '1px solid transparent',
                borderRadius: 8, padding: '5px 10px',
                color: splitRatio === 100 ? '#0284c7' : '#64748b',
                cursor: 'pointer', fontSize: '0.74rem', fontWeight: 700,
                display: 'flex', alignItems: 'center', gap: 4,
                fontFamily: "'Urbanist', sans-serif", transition: 'all 0.2s'
              }}
            >
              Media (100%)
            </button>
            <button
              onClick={resetDefault}
              title="Reset to default 60:40 arrangement"
              data-testid="tv-layout-default-split"
              style={{
                background: (splitRatio > 0 && splitRatio < 100) ? '#e0f2fe' : 'transparent',
                border: (splitRatio > 0 && splitRatio < 100) ? '1.5px dotted #0284c7' : '1px solid transparent',
                borderRadius: 8, padding: '5px 10px',
                color: (splitRatio > 0 && splitRatio < 100) ? '#0284c7' : '#64748b',
                cursor: 'pointer', fontSize: '0.74rem', fontWeight: 700,
                display: 'flex', alignItems: 'center', gap: 4,
                fontFamily: "'Urbanist', sans-serif", transition: 'all 0.2s'
              }}
            >
              60 : 40 Default
            </button>
            <button
              onClick={maximizeQueue}
              title="Maximize Queue Board (100% Queue, Minimize Media)"
              data-testid="tv-layout-max-queue"
              style={{
                background: splitRatio === 0 ? '#e0f2fe' : 'transparent',
                border: splitRatio === 0 ? '1.5px dotted #0284c7' : '1px solid transparent',
                borderRadius: 8, padding: '5px 10px',
                color: splitRatio === 0 ? '#0284c7' : '#64748b',
                cursor: 'pointer', fontSize: '0.74rem', fontWeight: 700,
                display: 'flex', alignItems: 'center', gap: 4,
                fontFamily: "'Urbanist', sans-serif", transition: 'all 0.2s'
              }}
            >
              Queue (100%)
            </button>
          </div>

          {/* Orientation Toggle: Horizontal Side-by-Side vs Vertical Stacked */}
          <button
            onClick={toggleOrientation}
            title={isOrientationVertical ? 'Switch to Horizontal (Side-by-Side) Layout' : 'Switch to Vertical (Stacked Top/Bottom) Layout'}
            data-testid="tv-layout-orientation-toggle"
            style={{
              background: isOrientationVertical ? '#f3e8ff' : '#e0f2fe',
              border: `1.5px dotted ${isOrientationVertical ? '#a855f7' : '#0284c7'}`,
              borderRadius: 10, padding: '7px 12px',
              color: isOrientationVertical ? '#7e22ce' : '#0284c7',
              cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6,
              fontSize: '0.74rem', fontWeight: 700,
              fontFamily: "'Urbanist', sans-serif", transition: 'all 0.2s'
            }}
          >
            {isOrientationVertical ? <Rows size={14} color="#7e22ce" /> : <Columns size={14} color="#0284c7" />}
            {isOrientationVertical ? 'Vertical Stack' : 'Horizontal Split'}
          </button>

          <div style={{ display: 'flex', gap: 8 }}>
            <button
              onClick={toggleFullscreen}
              style={{
                background: '#f8fafc', border: '1.5px dotted #0284c7',
                borderRadius: 10, padding: '7px 14px', color: '#0284c7', cursor: 'pointer',
                display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.76rem', fontWeight: 700,
                fontFamily: "'Urbanist', sans-serif", transition: 'all 0.2s'
              }}
            >
              {isFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
              {isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
            </button>
            <button
              onClick={onExit}
              style={{
                background: '#fef2f2', border: '1.5px dotted #ef4444',
                borderRadius: 10, padding: '7px 14px', color: '#dc2626', cursor: 'pointer',
                display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.76rem', fontWeight: 700,
                fontFamily: "'Urbanist', sans-serif", transition: 'all 0.2s'
              }}
            >
              <X size={14} /> Exit
            </button>
          </div>
        </div>
      </div>

      {/* MAIN SCREEN SPLIT: 60/40 RESIZABLE & MAXIMIZABLE (HORIZONTAL OR VERTICAL) */}
      <div
        ref={mainSplitRef}
        data-testid="tv-main-split-container"
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: isOrientationVertical ? 'column' : 'row',
          overflow: 'hidden',
          position: 'relative'
        }}
      >
        {/* COLLAPSED MEDIA STRIP (WHEN MINIMIZED / QUEUE MAXIMIZED) */}
        {splitRatio === 0 && (
          <div
            data-testid="media-collapsed-strip"
            onClick={resetDefault}
            title="Click to restore Media Panel (60%)"
            style={{
              flex: isOrientationVertical ? '0 0 38px' : '0 0 38px',
              width: isOrientationVertical ? '100%' : '38px',
              height: isOrientationVertical ? '38px' : '100%',
              background: 'linear-gradient(180deg, #fbfbf9 0%, #f1f1eb 100%)',
              borderRight: isOrientationVertical ? 'none' : '1.5px dotted #0284c7',
              borderBottom: isOrientationVertical ? '1.5px dotted #0284c7' : 'none',
              cursor: 'pointer',
              display: 'flex',
              flexDirection: isOrientationVertical ? 'row' : 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              padding: 6,
              zIndex: 20,
              boxShadow: '0 0 14px rgba(2, 132, 199, 0.15)',
              transition: 'background 0.2s'
            }}
          >
            {isOrientationVertical ? (
              <>
                <ChevronDown size={14} color="#0284c7" />
                <span style={{ fontSize: '0.74rem', fontWeight: 800, color: '#0284c7', letterSpacing: '0.05em' }}>
                  SHOW MEDIA &amp; AMBIENT STREAM (CLICK TO RESTORE 60:40)
                </span>
                <ChevronDown size={14} color="#0284c7" />
              </>
            ) : (
              <>
                <ChevronRight size={16} color="#0284c7" />
                <span style={{
                  writingMode: 'vertical-rl', transform: 'rotate(180deg)',
                  fontSize: '0.74rem', fontWeight: 800, color: '#0284c7', letterSpacing: '0.05em', whiteSpace: 'nowrap'
                }}>
                  SHOW MEDIA STREAM
                </span>
                <ChevronRight size={16} color="#0284c7" />
              </>
            )}
          </div>
        )}

        {/* ======================================================== */}
        {/* MEDIA / BROWSER PANEL (RESIZABLE & MAXIMIZABLE)          */}
        {/* ======================================================== */}
        {splitRatio > 0 && (
          <div
            data-testid="tv-media-panel"
            style={{
              flex: isOrientationVertical
                ? (splitRatio === 100 ? '1 1 100%' : `0 0 ${splitRatio}%`)
                : (splitRatio === 100 ? '1 1 100%' : `0 0 ${splitRatio}%`),
              width: isOrientationVertical ? '100%' : (splitRatio === 100 ? '100%' : `${splitRatio}%`),
              height: isOrientationVertical ? (splitRatio === 100 ? '100%' : `${splitRatio}%`) : '100%',
              display: 'flex',
              flexDirection: 'column',
              borderRight: (!isOrientationVertical && splitRatio < 100) ? '1px solid #e2e8f0' : 'none',
              borderBottom: (isOrientationVertical && splitRatio < 100) ? '1px solid #e2e8f0' : 'none',
              background: '#f8f8f6',
              position: 'relative',
              overflow: 'hidden'
            }}
          >
            {/* Mode Switcher Tabs + Maximize/Minimize Controls */}
            <div style={{
              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
              padding: '8px 16px',
              background: '#f1f1ed', borderBottom: '1px solid #e2e8f0',
              backdropFilter: 'blur(16px)', flexWrap: 'wrap', gap: 8
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <button
                  onClick={() => handleTabChange('youtube')}
                  style={{
                    padding: '7px 16px', borderRadius: 10, fontSize: '0.8rem', fontWeight: 700,
                    cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6,
                    background: activeMediaTab === 'youtube' ? '#ffffff' : 'transparent',
                    border: activeMediaTab === 'youtube' ? '1.5px dotted #0284c7' : '1px solid #cbd5e1',
                    color: activeMediaTab === 'youtube' ? '#0284c7' : '#64748b',
                    fontFamily: "'Urbanist', sans-serif",
                    transition: 'all 0.2s',
                    boxShadow: activeMediaTab === 'youtube' ? '0 2px 8px rgba(2, 132, 199, 0.15)' : 'none'
                  }}
                >
                  <Play size={13} fill={activeMediaTab === 'youtube' ? '#0284c7' : 'currentColor'} /> YouTube &amp; Music
                </button>

                <button
                  onClick={() => handleTabChange('browser')}
                  style={{
                    padding: '7px 16px', borderRadius: 10, fontSize: '0.8rem', fontWeight: 700,
                    cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6,
                    background: activeMediaTab === 'browser' ? '#ffffff' : 'transparent',
                    border: activeMediaTab === 'browser' ? '1.5px dotted #0284c7' : '1px solid #cbd5e1',
                    color: activeMediaTab === 'browser' ? '#0284c7' : '#64748b',
                    fontFamily: "'Urbanist', sans-serif",
                    transition: 'all 0.2s',
                    boxShadow: activeMediaTab === 'browser' ? '0 2px 8px rgba(2, 132, 199, 0.15)' : 'none'
                  }}
                >
                  <Globe size={13} /> Web Browser
                </button>

                <button
                  onClick={() => handleTabChange('mediaplayer')}
                  style={{
                    padding: '7px 16px', borderRadius: 10, fontSize: '0.8rem', fontWeight: 700,
                    cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6,
                    background: activeMediaTab === 'mediaplayer' ? '#ffffff' : 'transparent',
                    border: activeMediaTab === 'mediaplayer' ? '1.5px dotted #0284c7' : '1px solid #cbd5e1',
                    color: activeMediaTab === 'mediaplayer' ? '#0284c7' : '#64748b',
                    fontFamily: "'Urbanist', sans-serif",
                    transition: 'all 0.2s',
                    boxShadow: activeMediaTab === 'mediaplayer' ? '0 2px 8px rgba(2, 132, 199, 0.15)' : 'none'
                  }}
                >
                  <Film size={13} /> Local Media Player
                </button>
              </div>

              {/* Panel Maximize / Minimize Controls */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                {splitRatio < 100 ? (
                  <button
                    onClick={maximizeMedia}
                    title="Maximize Media Stream to 100%"
                    data-testid="media-panel-maximize-btn"
                    style={{
                      background: '#e0f2fe', border: '1.5px dotted #0284c7',
                      borderRadius: 8, padding: '5px 12px', color: '#0284c7',
                      cursor: 'pointer', fontSize: '0.74rem', fontWeight: 700,
                      display: 'flex', alignItems: 'center', gap: 5,
                      fontFamily: "'Urbanist', sans-serif", transition: 'all 0.2s'
                    }}
                  >
                    <Maximize2 size={12} /> Maximize Media
                  </button>
                ) : (
                  <button
                    onClick={resetDefault}
                    title="Restore default 60:40 Split"
                    data-testid="media-panel-restore-btn"
                    style={{
                      background: '#e0f2fe', border: '1.5px dotted #0284c7',
                      borderRadius: 8, padding: '5px 12px', color: '#0284c7',
                      cursor: 'pointer', fontSize: '0.74rem', fontWeight: 700,
                      display: 'flex', alignItems: 'center', gap: 5,
                      fontFamily: "'Urbanist', sans-serif", transition: 'all 0.2s'
                    }}
                  >
                    <Minimize2 size={12} /> Restore (60:40)
                  </button>
                )}
                <button
                  onClick={maximizeQueue}
                  title="Minimize Media Stream (Show 100% Queue Board)"
                  data-testid="media-panel-minimize-btn"
                  style={{
                    background: '#ffffff', border: '1px solid #cbd5e1',
                    borderRadius: 8, padding: '5px 10px', color: '#64748b',
                    cursor: 'pointer', fontSize: '0.74rem', fontWeight: 600,
                    display: 'flex', alignItems: 'center', gap: 4,
                    fontFamily: "'Urbanist', sans-serif", transition: 'all 0.2s'
                  }}
                >
                  — Minimize
                </button>
              </div>
            </div>

          {/* ======================================================== */}
          {/* TAB 1: YOUTUBE & AMBIENT STREAM (NEVER REFUSES TO CONNECT)*/}
          {/* ======================================================== */}
          {activeMediaTab === 'youtube' && (
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', background: '#000' }}>
              {/* YouTube Control Bar */}
              <div style={{
                display: 'flex', alignItems: 'center', gap: 8, padding: '8px 14px',
                background: '#f8f8f6', borderBottom: '1px solid #e2e8f0',
                fontSize: '0.78rem'
              }}>
                <form
                  onSubmit={(e) => { e.preventDefault(); handleApplyYouTube(); }}
                  style={{ flex: 1, display: 'flex', gap: 6 }}
                >
                  <div style={{
                    flex: 1, display: 'flex', alignItems: 'center', gap: 8,
                    background: '#ffffff', border: '1px solid #cbd5e1',
                    borderRadius: 10, padding: '5px 12px'
                  }}>
                    <Search size={14} color="#0284c7" />
                    <input
                      type="text"
                      value={youtubeQuery}
                      onChange={(e) => setYoutubeQuery(e.target.value)}
                      placeholder="Search YouTube or paste video URL (e.g. relaxing music, nature 4k)..."
                      style={{
                        flex: 1, background: 'transparent', border: 'none',
                        color: '#1e293b', fontSize: '0.78rem', outline: 'none',
                        fontFamily: "'Urbanist', sans-serif"
                      }}
                    />
                  </div>
                  <button
                    type="submit"
                    style={{
                      background: '#e0f2fe', border: '1.5px dotted #0284c7', borderRadius: 10, padding: '5px 16px',
                      color: '#0284c7', cursor: 'pointer', fontWeight: 700, fontSize: '0.78rem',
                      display: 'flex', alignItems: 'center', gap: 6, fontFamily: "'Urbanist', sans-serif",
                      transition: 'all 0.2s'
                    }}
                  >
                    <Play size={12} fill="#0284c7" /> Play
                  </button>
                </form>

                {/* Preset Pills */}
                <button
                  onClick={() => handleApplyYouTube('relaxing clinic waiting room music')}
                  style={{
                    background: '#ffffff', border: '1px solid #cbd5e1',
                    borderRadius: 10, padding: '6px 12px', color: '#0369a1', cursor: 'pointer',
                    fontSize: '0.74rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 5, whiteSpace: 'nowrap',
                    fontFamily: "'Urbanist', sans-serif", transition: 'all 0.2s'
                  }}
                  title="Play Clinic Relaxing Music"
                >
                  <Music size={12} color="#0284c7" /> Relaxing Music
                </button>

                <button
                  onClick={() => handleApplyYouTube('health wellness medical tips')}
                  style={{
                    background: '#ffffff', border: '1px solid #cbd5e1',
                    borderRadius: 10, padding: '6px 12px', color: '#0369a1', cursor: 'pointer',
                    fontSize: '0.74rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 5, whiteSpace: 'nowrap',
                    fontFamily: "'Urbanist', sans-serif", transition: 'all 0.2s'
                  }}
                  title="Play Health & Medical Education"
                >
                  <HeartPulse size={12} color="#0284c7" /> Health Tips
                </button>

                {/* Mute Toggle */}
                <button
                  onClick={toggleYoutubeMute}
                  style={{
                    background: isYoutubeMuted ? '#f1f5f9' : '#e0f2fe',
                    border: isYoutubeMuted ? '1px solid #cbd5e1' : '1.5px dotted #0284c7',
                    borderRadius: 10, padding: '6px 12px', color: isYoutubeMuted ? '#64748b' : '#0284c7',
                    cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 5, fontSize: '0.74rem', fontWeight: 700,
                    fontFamily: "'Urbanist', sans-serif", transition: 'all 0.2s'
                  }}
                  title={isYoutubeMuted ? 'Unmute Video Audio' : 'Mute Video Audio'}
                >
                  {isYoutubeMuted ? <VolumeX size={13} /> : <Volume2 size={13} />}
                  {isYoutubeMuted ? 'Muted' : 'Sound On'}
                </button>
              </div>

              {/* YouTube Embedded Iframe */}
              <div style={{ flex: 1, position: 'relative', overflow: 'hidden' }}>
                <iframe
                  key={youtubeEmbedSrc}
                  src={youtubeEmbedSrc}
                  title="Waiting Room YouTube Stream"
                  style={{
                    width: '100%', height: '100%', border: 'none', position: 'absolute', inset: 0,
                    pointerEvents: isDraggingDivider ? 'none' : 'auto'
                  }}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                />
              </div>
            </div>
          )}

          {/* ======================================================== */}
          {/* TAB 2: GENERAL WEB BROWSER (POWERED BY WEB PROXY)        */}
          {/* ======================================================== */}
          {activeMediaTab === 'browser' && (
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', background: '#000' }}>
              {/* ── Toolbar ── */}
              <div style={{
                display: 'flex', alignItems: 'center', gap: 8, padding: '8px 14px',
                background: '#f8f8f6', borderBottom: '1px solid #e2e8f0',
                fontSize: '0.78rem', flexWrap: 'wrap'
              }}>
                {/* URL Bar + Go */}
                <form
                  onSubmit={(e) => { e.preventDefault(); handleNavigateBrowser(browserInput); }}
                  style={{ flex: '1 1 280px', display: 'flex', gap: 6 }}
                >
                  <div style={{
                    flex: 1, display: 'flex', alignItems: 'center', gap: 8,
                    background: '#ffffff', border: '1px solid #cbd5e1',
                    borderRadius: 10, padding: '5px 12px'
                  }}>
                    {/* Edge logo (SVG) */}
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
                      <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2z" fill="#0284c7"/>
                      <path d="M17.5 9c-.5-3-3-5-6-5C8 4 5.5 7 5.5 10.5c0 2 .8 3.7 2 5C5.5 15 4 13.5 4 11.5 4 8 7 5 11 5c3 0 5.5 1.7 6.5 4z" fill="#38bdf8"/>
                      <path d="M12 20c2.5 0 4.5-1 5.8-2.5-1 .5-2.3.8-3.8.8-3.3 0-6-2.7-6-6 0-1.5.5-2.8 1.4-3.8C7.5 9.5 7 11 7 12.7c0 4 2.7 7.3 5 7.3z" fill="#0284c7"/>
                    </svg>
                    <input
                      type="text"
                      value={browserInput}
                      onChange={(e) => setBrowserInput(e.target.value)}
                      placeholder="Type web address (e.g. wikipedia.org, bbc.com)..."
                      style={{
                        flex: 1, background: 'transparent', border: 'none',
                        color: '#1e293b', fontSize: '0.78rem', outline: 'none',
                        fontFamily: "'Urbanist', sans-serif"
                      }}
                    />
                  </div>
                  <button
                    type="submit"
                    style={{
                      background: '#e0f2fe', border: '1.5px dotted #0284c7', borderRadius: 10, padding: '5px 16px',
                      color: '#0284c7', cursor: 'pointer', fontWeight: 700, fontSize: '0.78rem',
                      display: 'flex', alignItems: 'center', gap: 6, fontFamily: "'Urbanist', sans-serif",
                      transition: 'all 0.2s'
                    }}
                  >
                    {edgeMode ? '🚀 Open' : 'Go'}
                  </button>
                </form>

                {/* Quick Presets */}
                <button
                  type="button"
                  onClick={() => handleNavigateBrowser('https://www.wikipedia.org')}
                  style={{
                    background: '#ffffff', border: '1px solid #cbd5e1',
                    borderRadius: 10, padding: '6px 12px', color: '#0369a1', cursor: 'pointer', fontSize: '0.74rem',
                    fontWeight: 600, fontFamily: "'Urbanist', sans-serif", transition: 'all 0.2s'
                  }}
                  title="Wikipedia"
                >Wikipedia</button>

                <button
                  type="button"
                  onClick={() => handleNavigateBrowser('https://www.who.int/emergencies/disease-outbreak-news')}
                  style={{
                    background: '#ffffff', border: '1px solid #cbd5e1',
                    borderRadius: 10, padding: '6px 12px', color: '#0369a1', cursor: 'pointer', fontSize: '0.74rem',
                    fontWeight: 600, fontFamily: "'Urbanist', sans-serif", transition: 'all 0.2s'
                  }}
                  title="WHO Health Updates"
                >WHO Health</button>

                {/* Edge / Proxy toggle */}
                <button
                  type="button"
                  onClick={() => {
                    const next = !edgeMode;
                    setEdgeMode(next);
                    localStorage.setItem('cms_tv_edge_mode', String(next));
                    setEdgeLaunched(null);
                    setBrowserKey(k => k + 1);
                  }}
                  style={{
                    background: edgeMode ? '#e0f2fe' : '#dcfce7',
                    border: `1.5px dotted ${edgeMode ? '#0284c7' : '#16a34a'}`,
                    borderRadius: 10, padding: '6px 12px',
                    color: edgeMode ? '#0284c7' : '#15803d',
                    cursor: 'pointer', fontSize: '0.74rem', fontWeight: 700,
                    display: 'flex', alignItems: 'center', gap: 6,
                    fontFamily: "'Urbanist', sans-serif", transition: 'all 0.2s'
                  }}
                  title={edgeMode ? 'Using Microsoft Edge (click to switch to Proxy iframe)' : 'Using Proxy iframe (click to switch to Edge)'}
                >
                  <span style={{ width: 7, height: 7, borderRadius: '50%', background: edgeMode ? '#0284c7' : '#16a34a' }} />
                  {edgeMode ? '⊞ Edge Browser' : '🛡 Proxy Shield'}
                </button>

                {/* Reload (only relevant for proxy mode) */}
                {!edgeMode && (
                  <button
                    onClick={() => setBrowserKey(k => k + 1)}
                    style={{
                      background: '#ffffff', border: '1px solid #cbd5e1',
                      borderRadius: 10, padding: '6px 10px', color: '#334155', cursor: 'pointer',
                      transition: 'all 0.2s'
                    }}
                    title="Reload webpage"
                  >
                    <RotateCw size={13} />
                  </button>
                )}

                {/* Open in browser tab */}
                <a
                  href={browserUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    background: '#ffffff', border: '1px solid #cbd5e1',
                    borderRadius: 10, padding: '6px 12px', color: '#0284c7', textDecoration: 'none',
                    display: 'flex', alignItems: 'center', gap: 5, fontSize: '0.74rem', fontWeight: 600,
                    fontFamily: "'Urbanist', sans-serif", whiteSpace: 'nowrap', transition: 'all 0.2s'
                  }}
                  title="Open site in full browser tab"
                >
                  <ExternalLink size={12} /> Open in Tab
                </a>
              </div>

              {/* Status Banner */}
              <div style={{
                padding: '4px 12px', background: edgeMode ? '#f0f9ff' : '#f0fdf4',
                borderBottom: `1px solid ${edgeMode ? '#bae6fd' : '#bbf7d0'}`,
                fontSize: '0.68rem', color: edgeMode ? '#0369a1' : '#166534',
                display: 'flex', justifyContent: 'space-between', alignItems: 'center'
              }}>
                <span>
                  {edgeMode ? '⊞' : '🌐'} Viewing: <strong style={{ color: '#0f172a' }}>{browserUrl}</strong>
                  {edgeMode
                    ? <span style={{ color: '#0284c7', marginLeft: 8 }}>• Opens in Microsoft Edge window (on this machine)</span>
                    : <span style={{ color: '#16a34a', marginLeft: 8 }}>• Clean Web Proxy active (strips X-Frame-Options)</span>
                  }
                </span>
                <span style={{ color: '#64748b', fontSize: '0.65rem' }}>
                  {edgeMode ? 'Edge Browser Mode' : 'Proxy Iframe Mode'}
                </span>
              </div>

              {/* Content Area */}
              <div style={{ flex: 1, position: 'relative', overflow: 'hidden', background: edgeMode ? '#f8f8f6' : '#f1f1ed' }}>
                {edgeMode ? (
                  /* ── Edge Launcher Placeholder ── */
                  <div style={{
                    width: '100%', height: '100%', display: 'flex', flexDirection: 'column',
                    alignItems: 'center', justifyContent: 'center', gap: 20, padding: 32
                  }}>
                    {/* Edge Logo large */}
                    <div style={{ position: 'relative' }}>
                      <svg width="80" height="80" viewBox="0 0 24 24" fill="none" style={{ filter: 'drop-shadow(0 4px 16px rgba(0, 120, 212, 0.25))' }}>
                        <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2z" fill="#0078d4"/>
                        <path d="M17.5 9c-.5-3-3-5-6-5C8 4 5.5 7 5.5 10.5c0 2 .8 3.7 2 5C5.5 15 4 13.5 4 11.5 4 8 7 5 11 5c3 0 5.5 1.7 6.5 4z" fill="#50e6ff"/>
                        <path d="M12 20c2.5 0 4.5-1 5.8-2.5-1 .5-2.3.8-3.8.8-3.3 0-6-2.7-6-6 0-1.5.5-2.8 1.4-3.8C7.5 9.5 7 11 7 12.7c0 4 2.7 7.3 5 7.3z" fill="#0078d4"/>
                      </svg>
                    </div>

                    {edgeLaunched ? (
                      <>
                        <div style={{ textAlign: 'center' }}>
                          <div style={{ fontSize: '1.5rem', fontWeight: 900, color: '#0284c7', marginBottom: 6 }}>
                            ✓ Launched in Microsoft Edge
                          </div>
                          <div style={{ fontSize: '0.85rem', color: '#475569', maxWidth: 460, wordBreak: 'break-all' }}>
                            {edgeLaunched.url}
                          </div>
                          <div style={{ fontSize: '0.72rem', color: '#94a3b8', marginTop: 8 }}>
                            Edge opened in a dedicated app window on this machine.
                          </div>
                        </div>

                        {/* Re-launch button */}
                        <button
                          onClick={() => handleNavigateBrowser(browserUrl)}
                          style={{
                            background: '#e0f2fe', border: '1.5px dotted #0284c7', borderRadius: 10, padding: '10px 28px',
                            color: '#0284c7', cursor: 'pointer', fontWeight: 800, fontSize: '0.88rem',
                            display: 'flex', alignItems: 'center', gap: 8,
                            boxShadow: '0 2px 12px rgba(2, 132, 199, 0.2)',
                            fontFamily: "'Urbanist', sans-serif"
                          }}
                        >
                          <ExternalLink size={16} /> Re-launch in Edge
                        </button>
                      </>
                    ) : (
                      <>
                        <div style={{ textAlign: 'center' }}>
                          <div style={{ fontSize: '1.4rem', fontWeight: 900, color: '#0f172a', marginBottom: 8, fontFamily: "'Urbanist', sans-serif" }}>
                            Microsoft Edge Browser
                          </div>
                          <div style={{ fontSize: '0.85rem', color: '#475569', maxWidth: 420, lineHeight: 1.6, fontFamily: "'Urbanist', sans-serif" }}>
                            Enter a URL above and click <strong style={{ color: '#0284c7' }}>🚀 Open</strong> to launch any website in a
                            dedicated Edge app window — no iframe restrictions, no proxy, full speed.
                          </div>
                        </div>

                        {/* Quick presets as cards */}
                        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', justifyContent: 'center' }}>
                          {[
                            { label: '📖 Wikipedia', url: 'https://www.wikipedia.org' },
                            { label: '🌍 WHO Health', url: 'https://www.who.int' },
                            { label: '📰 BBC News', url: 'https://www.bbc.com/news' },
                            { label: '🔬 PubMed', url: 'https://pubmed.ncbi.nlm.nih.gov' },
                          ].map(({ label, url }) => (
                            <button
                              key={url}
                              onClick={() => handleNavigateBrowser(url)}
                              style={{
                                background: '#ffffff', border: '1.5px dotted #0284c7',
                                borderRadius: 10, padding: '10px 18px', color: '#0284c7',
                                cursor: 'pointer', fontWeight: 700, fontSize: '0.82rem',
                                fontFamily: "'Urbanist', sans-serif",
                                boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
                                transition: 'all 0.2s'
                              }}
                            >{label}</button>
                          ))}
                        </div>

                        <div style={{
                          fontSize: '0.68rem', color: '#64748b', textAlign: 'center',
                          padding: '8px 24px', borderTop: '1px solid #e2e8f0', width: '100%', marginTop: 8
                        }}>
                          💡 Switch to <strong style={{ color: '#16a34a' }}>🛡 Proxy Shield</strong> mode (top toolbar) to embed pages directly inside this TV display panel.
                        </div>
                      </>
                    )}
                  </div>
                ) : (
                  /* ── Proxy Iframe ── */
                  <iframe
                    key={`${browserUrl}-${useProxy}-${browserKey}`}
                    src={getEffectiveBrowserUrl(browserUrl, useProxy)}
                    title="Waiting Room Web Browser"
                    style={{
                      width: '100%', height: '100%', border: 'none', position: 'absolute', inset: 0, background: '#ffffff',
                      pointerEvents: isDraggingDivider ? 'none' : 'auto'
                    }}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                )}
              </div>
            </div>
          )}


          {/* ======================================================== */}
          {/* TAB 3: LOCAL MEDIA PLAYER                                */}
          {/* ======================================================== */}
          {activeMediaTab === 'mediaplayer' && (
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', background: '#000' }}>
              <div style={{
                display: 'flex', alignItems: 'center', gap: 10, padding: '8px 16px',
                background: '#f8f8f6', borderBottom: '1px solid #e2e8f0'
              }}>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="video/*,audio/*"
                  style={{ display: 'none' }}
                  onChange={handleFileChange}
                />
                <button
                  onClick={() => fileInputRef.current?.click()}
                  style={{
                    background: '#e0f2fe', border: '1.5px dotted #0284c7', borderRadius: 10, padding: '7px 18px',
                    color: '#0284c7', cursor: 'pointer', fontWeight: 700, fontSize: '0.8rem',
                    display: 'flex', alignItems: 'center', gap: 7, fontFamily: "'Urbanist', sans-serif",
                    transition: 'all 0.2s'
                  }}
                >
                  <FolderOpen size={15} /> Browse &amp; Open Video / Audio File
                </button>

                {localMediaName && (
                  <span style={{ fontSize: '0.8rem', color: '#0284c7', fontWeight: 600, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    🎬 Playing: {localMediaName}
                  </span>
                )}
              </div>

              <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
                {localMediaUrl ? (
                  <video
                    ref={videoPlayerRef}
                    src={localMediaUrl}
                    controls
                    autoPlay
                    loop
                    style={{ width: '100%', height: '100%', objectFit: 'contain', borderRadius: 12 }}
                  />
                ) : (
                  <div style={{ textAlign: 'center', color: '#64748b', padding: 24 }}>
                    <Film size={54} color="#0284c7" style={{ margin: '0 auto 16px', opacity: 0.8 }} />
                    <div style={{ fontSize: '1.15rem', fontWeight: 800, color: '#0f172a', marginBottom: 6 }}>
                      No Local Media File Loaded
                    </div>
                    <div style={{ fontSize: '0.82rem', color: '#475569', maxWidth: 440, marginBottom: 20, lineHeight: 1.5 }}>
                      Click <strong>Browse &amp; Open Video / Audio File</strong> to select and stream clinic informational videos, promotional content, or relaxing media from your computer.
                    </div>
                    <button
                      onClick={() => fileInputRef.current?.click()}
                      style={{
                        background: '#e0f2fe', border: '1.5px dotted #0284c7',
                        borderRadius: 10, padding: '10px 22px', color: '#0284c7', cursor: 'pointer',
                        fontWeight: 700, fontSize: '0.84rem', display: 'inline-flex', alignItems: 'center', gap: 8,
                        fontFamily: "'Urbanist', sans-serif", transition: 'all 0.2s'
                      }}
                    >
                      <FolderOpen size={16} /> Select Media File
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* INTERACTIVE RESIZE & MINIMIZE/MAXIMIZE DIVIDER */}
      {splitRatio > 0 && splitRatio < 100 && (
        <div
          data-testid="tv-split-divider"
          onMouseDown={handleDividerMouseDown}
          title={isOrientationVertical ? "Drag vertically to resize or click arrows to collapse/maximize" : "Drag horizontally to resize or click arrows to collapse/maximize"}
          style={{
            flex: isOrientationVertical ? '0 0 14px' : '0 0 14px',
            width: isOrientationVertical ? '100%' : '14px',
            height: isOrientationVertical ? '14px' : '100%',
            background: isDraggingDivider ? '#0284c7' : '#e2e8f0',
            borderLeft: isOrientationVertical ? 'none' : '1px solid #cbd5e1',
            borderRight: isOrientationVertical ? 'none' : '1px solid #cbd5e1',
            borderTop: isOrientationVertical ? '1px solid #cbd5e1' : 'none',
            borderBottom: isOrientationVertical ? '1px solid #cbd5e1' : 'none',
            cursor: isOrientationVertical ? 'row-resize' : 'col-resize',
            display: 'flex',
            flexDirection: isOrientationVertical ? 'row' : 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 4,
            zIndex: 15,
            userSelect: 'none',
            transition: 'background 0.15s',
            boxShadow: '0 0 10px rgba(0, 0, 0, 0.06)'
          }}
        >
          <button
            onClick={(e) => { e.stopPropagation(); maximizeQueue(); }}
            title={isOrientationVertical ? "Minimize Media / Maximize Queue (▲)" : "Minimize Media / Maximize Queue (◀)"}
            data-testid="tv-divider-collapse-first"
            style={{
              background: '#ffffff', border: '1px solid #cbd5e1', borderRadius: 4,
              padding: 2, color: '#0284c7', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center'
            }}
          >
            {isOrientationVertical ? <ChevronUp size={12} /> : <ChevronLeft size={12} />}
          </button>

          <button
            onClick={(e) => { e.stopPropagation(); resetDefault(); }}
            title="Reset to 60:40 Split"
            data-testid="tv-divider-reset"
            style={{
              background: '#ffffff', border: '1px solid #cbd5e1', borderRadius: 4,
              padding: 2, color: '#475569', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center'
            }}
          >
            <RotateCcw size={10} />
          </button>

          <button
            onClick={(e) => { e.stopPropagation(); maximizeMedia(); }}
            title={isOrientationVertical ? "Maximize Media / Minimize Queue (▼)" : "Maximize Media / Minimize Queue (▶)"}
            data-testid="tv-divider-collapse-second"
            style={{
              background: '#ffffff', border: '1px solid #cbd5e1', borderRadius: 4,
              padding: 2, color: '#0284c7', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center'
            }}
          >
            {isOrientationVertical ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
          </button>
        </div>
      )}

      {/* COLLAPSED QUEUE STRIP (WHEN MINIMIZED / MEDIA MAXIMIZED) */}
      {splitRatio === 100 && (
        <div
          data-testid="queue-collapsed-strip"
          onClick={resetDefault}
          title="Click to restore Queue Board (40%)"
          style={{
            flex: isOrientationVertical ? '0 0 38px' : '0 0 38px',
            width: isOrientationVertical ? '100%' : '38px',
            height: isOrientationVertical ? '38px' : '100%',
            background: 'linear-gradient(180deg, #fbfbf9 0%, #f1f1eb 100%)',
            borderLeft: isOrientationVertical ? 'none' : '1.5px dotted #0284c7',
            borderTop: isOrientationVertical ? '1.5px dotted #0284c7' : 'none',
            cursor: 'pointer',
            display: 'flex',
            flexDirection: isOrientationVertical ? 'row' : 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            padding: 6,
            zIndex: 20,
            boxShadow: '0 0 14px rgba(2, 132, 199, 0.15)',
            transition: 'background 0.2s'
          }}
        >
          {isOrientationVertical ? (
            <>
              <ChevronUp size={14} color="#0284c7" />
              <span style={{ fontSize: '0.74rem', fontWeight: 800, color: '#0284c7', letterSpacing: '0.05em' }}>
                SHOW QUEUE BOARD ({totalWaiting} Waiting • CLICK TO RESTORE 60:40)
              </span>
              <ChevronUp size={14} color="#0284c7" />
            </>
          ) : (
            <>
              <ChevronLeft size={16} color="#0284c7" />
              <span style={{
                writingMode: 'vertical-rl', transform: 'rotate(180deg)',
                fontSize: '0.74rem', fontWeight: 800, color: '#0284c7', letterSpacing: '0.05em', whiteSpace: 'nowrap'
              }}>
                SHOW QUEUE BOARD ({totalWaiting})
              </span>
              <ChevronLeft size={16} color="#0284c7" />
            </>
          )}
        </div>
      )}

      {/* ======================================================== */}
      {/* QUEUE BOARD PANEL (RESIZABLE & MAXIMIZABLE)              */}
      {/* ======================================================== */}
      {splitRatio < 100 && (
        <div
          data-testid="tv-queue-panel"
          style={{
            flex: isOrientationVertical
              ? (splitRatio === 0 ? '1 1 100%' : `0 0 ${100 - splitRatio}%`)
              : (splitRatio === 0 ? '1 1 100%' : `0 0 ${100 - splitRatio}%`),
            width: isOrientationVertical ? '100%' : (splitRatio === 0 ? '100%' : `${100 - splitRatio}%`),
            height: isOrientationVertical ? (splitRatio === 0 ? '100%' : `${100 - splitRatio}%`) : '100%',
            display: 'flex',
            flexDirection: 'column',
            background: 'linear-gradient(180deg, #fcfbf9 0%, #f6f5f1 100%)',
            borderLeft: (!isOrientationVertical && splitRatio > 0) ? '1px solid #e2e8f0' : 'none',
            borderTop: (isOrientationVertical && splitRatio > 0) ? '1px solid #e2e8f0' : 'none',
            backdropFilter: 'blur(24px)',
            overflow: 'hidden'
          }}
        >
          {/* Queue Board Panel Sizing Header Bar */}
          <div style={{
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            padding: '8px 16px', background: '#f2f1ed',
            borderBottom: '1px solid #e2e8f0'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.8rem', fontWeight: 800, color: '#0284c7' }}>
              <Tv size={14} /> LIVE PATIENT QUEUE BOARD
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              {splitRatio > 0 ? (
                <button
                  onClick={maximizeQueue}
                  title="Maximize Queue Board to 100%"
                  data-testid="queue-panel-maximize-btn"
                  style={{
                    background: '#e0f2fe', border: '1.5px dotted #0284c7',
                    borderRadius: 8, padding: '5px 12px', color: '#0284c7',
                    cursor: 'pointer', fontSize: '0.74rem', fontWeight: 700,
                    display: 'flex', alignItems: 'center', gap: 5,
                    fontFamily: "'Urbanist', sans-serif", transition: 'all 0.2s'
                  }}
                >
                  <Maximize2 size={12} /> Maximize Queue
                </button>
              ) : (
                <button
                  onClick={resetDefault}
                  title="Restore default 60:40 Split"
                  data-testid="queue-panel-restore-btn"
                  style={{
                    background: '#e0f2fe', border: '1.5px dotted #0284c7',
                    borderRadius: 8, padding: '5px 12px', color: '#0284c7',
                    cursor: 'pointer', fontSize: '0.74rem', fontWeight: 700,
                    display: 'flex', alignItems: 'center', gap: 5,
                    fontFamily: "'Urbanist', sans-serif", transition: 'all 0.2s'
                  }}
                >
                  <Minimize2 size={12} /> Restore (60:40)
                </button>
              )}
              <button
                onClick={maximizeMedia}
                title="Minimize Queue Board (Show 100% Media Stream)"
                data-testid="queue-panel-minimize-btn"
                style={{
                  background: '#ffffff', border: '1px solid #cbd5e1',
                  borderRadius: 8, padding: '5px 10px', color: '#64748b',
                  cursor: 'pointer', fontSize: '0.74rem', fontWeight: 600,
                  display: 'flex', alignItems: 'center', gap: 4,
                  fontFamily: "'Urbanist', sans-serif", transition: 'all 0.2s'
                }}
              >
                — Minimize
              </button>
            </div>
          </div>

          {/* HERO BANNER: NOW CALLING */}
          <div style={{
            padding: '22px 20px',
            borderBottom: '1px solid #e2e8f0',
            background: isPulsing
              ? 'radial-gradient(ellipse at top, #ecfeff 0%, #f4f7f4 80%)'
              : 'radial-gradient(ellipse at top, #f0f9ff 0%, #f7f7f4 80%)',
            display: 'flex', flexDirection: 'column', alignItems: 'center',
            position: 'relative', transition: 'background 0.3s ease'
          }}>
            <div style={{
              fontSize: '0.74rem', fontWeight: 800, letterSpacing: '0.22em',
              color: '#0284c7', marginBottom: 6, textTransform: 'uppercase',
              fontFamily: "'Urbanist', sans-serif"
            }}>
              — NOW CALLING —
            </div>

            {lastCalled ? (
              <>
                {/* Large MRN Number */}
                <div style={{
                  fontSize: '5.5rem', fontWeight: 900,
                  fontFamily: "'Urbanist', monospace", fontVariantNumeric: 'tabular-nums',
                  lineHeight: 1, color: '#0284c7',
                  textShadow: isPulsing
                    ? '0 0 25px rgba(2, 132, 199, 0.45)'
                    : 'none',
                  transition: 'text-shadow 0.3s ease',
                  textAlign: 'center', margin: '4px 0 8px'
                }}>
                  #{lastCalled.mrnNumber}
                </div>

                <div style={{
                  fontSize: '1.4rem', fontWeight: 800, color: '#0f172a',
                  textAlign: 'center', maxWidth: '90%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                  fontFamily: "'Urbanist', sans-serif"
                }}>
                  {lastCalled.patientName}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 12, flexWrap: 'wrap', justifyContent: 'center' }}>
                  <span style={{
                    padding: '5px 14px', borderRadius: 10,
                    background: '#ffffff',
                    border: `1.5px dotted ${lastCalled.isLab ? '#a855f7' : ((lastCalled as any).isTriage ? '#eab308' : '#0284c7')}`,
                    fontSize: '0.8rem', fontWeight: 800,
                    color: lastCalled.isLab ? '#7e22ce' : ((lastCalled as any).isTriage ? '#a16207' : '#0369a1'),
                    boxShadow: '0 2px 6px rgba(0,0,0,0.06)',
                    fontFamily: "'Urbanist', sans-serif"
                  }}>
                    {lastCalled.isLab ? '🔬 Laboratory' : ((lastCalled as any).isTriage ? '🌡️ Triage & Vitals' : (lastCalled.isProcedure ? '💉 Procedure' : '🩺 Consultation'))}
                  </span>

                  <span style={{
                    padding: '5px 16px', borderRadius: 10,
                    background: '#0284c7',
                    border: '1px solid #0284c7',
                    fontSize: '0.88rem', fontWeight: 900, color: '#ffffff',
                    boxShadow: '0 2px 8px rgba(2, 132, 199, 0.25)',
                    fontFamily: "'Urbanist', sans-serif"
                  }}>
                    ➜ {lastCalled.counter}
                  </span>
                </div>

                {isPulsing && (
                  <div style={{
                    marginTop: 10, fontSize: '0.82rem', fontWeight: 800, color: '#0284c7',
                    letterSpacing: '0.08em', animation: 'tvBlink 0.6s steps(1) infinite',
                    fontFamily: "'Urbanist', sans-serif"
                  }}>
                    🔊 PLEASE PROCEED TO STATION
                  </div>
                )}
              </>
            ) : (
              <div style={{ padding: '24px 0', textAlign: 'center', color: '#94a3b8' }}>
                <Clock size={38} style={{ margin: '0 auto 10px', opacity: 0.5, color: '#0284c7' }} />
                <div style={{ fontSize: '0.9rem', fontFamily: "'Urbanist', sans-serif" }}>Awaiting first patient call...</div>
              </div>
            )}
          </div>

          {/* LOWER SECTION: UPCOMING QUEUE MATRIX (FULLY SCROLLABLE, NO SLICE) */}
          <div style={{ flex: 1, display: 'grid', gridTemplateRows: '1fr 1fr', overflow: 'hidden' }}>

            {/* ROW 1: CLINICAL & DOCTOR ROOMS (TRIAGE, CONSULTATION & PROCEDURE) */}
            <div style={{
              padding: '12px 16px', display: 'flex', flexDirection: 'column',
              borderBottom: '1px solid #e2e8f0', overflow: 'hidden'
            }}>
              <div style={{
                display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8,
                paddingBottom: 6, borderBottom: '2px solid #bae6fd'
              }}>
                <Stethoscope size={16} color="#0284c7" />
                <span style={{ fontSize: '0.82rem', fontWeight: 800, color: '#0284c7', letterSpacing: '0.04em', fontFamily: "'Urbanist', sans-serif" }}>
                  CLINICAL &amp; DOCTOR ROOMS (TRIAGE • CONSULTATION • PROCEDURE)
                </span>
                <span style={{
                  marginLeft: 'auto', padding: '3px 10px', borderRadius: 10,
                  background: '#e0f2fe', border: '1.5px dotted #0284c7',
                  fontSize: '0.72rem', fontWeight: 800, color: '#0284c7',
                  fontFamily: "'Urbanist', sans-serif"
                }}>
                  {doctorQueue.length} Waiting
                </span>
              </div>

              {/* Scrollable list */}
              <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
                {doctorQueue.length === 0 ? (
                  <div style={{ textAlign: 'center', color: '#94a3b8', fontSize: '0.78rem', paddingTop: 18, fontFamily: "'Urbanist', sans-serif" }}>
                    No patients currently waiting for triage, consultation or procedure
                  </div>
                ) : (
                  doctorQueue.map((t, idx) => {
                    const isCalled = lastCalled && (
                      String(lastCalled.mrnNumber).trim() === String(t.mrnNumber).trim()
                    );
                    return (
                      <div
                        key={t.id ? `doc-${t.id}-${idx}` : `doc-row-${idx}`}
                        style={{
                          display: 'flex', alignItems: 'center', gap: 10,
                          padding: '8px 12px', borderRadius: 10,
                          background: isCalled
                            ? 'linear-gradient(90deg, #e0f2fe 0%, #bae6fd 100%)'
                            : idx === 0 ? '#f0f9ff' : '#ffffff',
                          border: isCalled
                            ? '1.5px solid #0284c7'
                            : `1px solid ${idx === 0 ? '#bae6fd' : '#e2e8f0'}`,
                          boxShadow: isCalled ? '0 4px 14px rgba(2, 132, 199, 0.25)' : '0 1px 3px rgba(0,0,0,0.04)',
                          transition: 'all 0.3s ease'
                        }}
                      >
                        <span style={{
                          fontFamily: "'Urbanist', monospace", fontVariantNumeric: 'tabular-nums',
                          fontWeight: 900, fontSize: '1.05rem',
                          color: isCalled ? '#0284c7' : idx === 0 ? '#0284c7' : '#0369a1', minWidth: 68
                        }}>
                          #{t.mrnNumber}
                        </span>
                        <span style={{
                          fontSize: '0.8rem', fontWeight: isCalled ? 800 : 600,
                          color: isCalled ? '#0f172a' : '#1e293b', flex: 1,
                          overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                          fontFamily: "'Urbanist', sans-serif"
                        }}>
                          {t.patientName}
                        </span>
                        {isCalled ? (
                          <span style={{
                            fontSize: '0.64rem', fontWeight: 800, color: '#ffffff',
                            background: '#0284c7',
                            padding: '3px 9px', borderRadius: 8,
                            whiteSpace: 'nowrap', letterSpacing: '0.04em',
                            fontFamily: "'Urbanist', sans-serif"
                          }}>
                            📢 NOW CALLING
                          </span>
                        ) : (
                          <>
                            <span style={{
                              fontSize: '0.64rem', fontWeight: 700, padding: '3px 8px', borderRadius: 8,
                              background: t.isProcedure
                                ? '#cffafe'
                                : (t.isTriage ? '#fef9c3' : '#e0f2fe'),
                              border: `1px solid ${t.isProcedure
                                ? '#a5f3fc'
                                : (t.isTriage ? '#fde047' : '#bae6fd')}`,
                              color: t.isProcedure
                                ? '#0e7490'
                                : (t.isTriage ? '#a16207' : '#0369a1'),
                              fontFamily: "'Urbanist', sans-serif"
                            }}>
                              {t.isProcedure ? 'Procedure' : (t.isTriage ? 'Triage & Vitals' : 'Consultation')}
                            </span>
                            {t.counter && (
                              <span style={{
                                fontSize: '0.68rem', fontWeight: 600, color: '#64748b',
                                whiteSpace: 'nowrap', fontFamily: "'Urbanist', sans-serif"
                              }}>
                                ➜ {t.counter}
                              </span>
                            )}
                            {idx === 0 && (
                              <span style={{ fontSize: '0.64rem', color: '#0284c7', fontWeight: 800, fontFamily: "'Urbanist', sans-serif" }}>NEXT›</span>
                            )}
                          </>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* ROW 2: CENTRAL LABORATORY (PHLEBOTOMY & RESULTS) */}
            <div style={{
              padding: '12px 16px', display: 'flex', flexDirection: 'column', overflow: 'hidden'
            }}>
              <div style={{
                display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8,
                paddingBottom: 6, borderBottom: '2px solid #e9d5ff'
              }}>
                <FlaskConical size={16} color="#9333ea" />
                <span style={{ fontSize: '0.82rem', fontWeight: 800, color: '#9333ea', letterSpacing: '0.04em', fontFamily: "'Urbanist', sans-serif" }}>
                  CENTRAL LABORATORY (PHLEBOTOMY &amp; RESULTS)
                </span>
                <span style={{
                  marginLeft: 'auto', padding: '3px 10px', borderRadius: 10,
                  background: '#f3e8ff', border: '1.5px dotted #c084fc',
                  fontSize: '0.72rem', fontWeight: 800, color: '#7e22ce',
                  fontFamily: "'Urbanist', sans-serif"
                }}>
                  {labQueue.length} Waiting
                </span>
              </div>

              {/* Scrollable list */}
              <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
                {labQueue.length === 0 ? (
                  <div style={{ textAlign: 'center', color: '#94a3b8', fontSize: '0.78rem', paddingTop: 18, fontFamily: "'Urbanist', sans-serif" }}>
                    No patients currently waiting in laboratory queue
                  </div>
                ) : (
                  labQueue.map((l, idx) => {
                    const isCalled = lastCalled && (
                      String(lastCalled.mrnNumber).trim() === String(l.mrnNumber).trim()
                    );
                    return (
                      <div
                        key={l.id ? `lab-${l.id}-${idx}` : `lab-row-${idx}`}
                        style={{
                          display: 'flex', alignItems: 'center', gap: 10,
                          padding: '8px 12px', borderRadius: 10,
                          background: isCalled
                            ? 'linear-gradient(90deg, #f3e8ff 0%, #e9d5ff 100%)'
                            : idx === 0 ? '#faf5ff' : '#ffffff',
                          border: isCalled
                            ? '1.5px solid #9333ea'
                            : `1px solid ${idx === 0 ? '#e9d5ff' : '#e2e8f0'}`,
                          boxShadow: isCalled ? '0 4px 14px rgba(147, 51, 234, 0.25)' : '0 1px 3px rgba(0,0,0,0.04)',
                          transition: 'all 0.3s ease'
                        }}
                      >
                        <span style={{
                          fontFamily: "'Urbanist', monospace", fontVariantNumeric: 'tabular-nums',
                          fontWeight: 900, fontSize: '1.05rem',
                          color: isCalled ? '#7e22ce' : idx === 0 ? '#7e22ce' : '#6b21a8', minWidth: 68
                        }}>
                          #{l.mrnNumber}
                        </span>
                        <span style={{
                          fontSize: '0.8rem', fontWeight: isCalled ? 800 : 600,
                          color: isCalled ? '#0f172a' : '#1e293b', flex: 1,
                          overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                          fontFamily: "'Urbanist', sans-serif"
                        }}>
                          {l.patientName}
                        </span>
                        {isCalled ? (
                          <span style={{
                            fontSize: '0.64rem', fontWeight: 800, color: '#ffffff',
                            background: '#9333ea',
                            padding: '3px 9px', borderRadius: 8,
                            whiteSpace: 'nowrap', letterSpacing: '0.04em',
                            fontFamily: "'Urbanist', sans-serif"
                          }}>
                            📢 NOW CALLING
                          </span>
                        ) : (
                          <>
                            <span style={{
                              fontSize: '0.64rem', fontWeight: 700, padding: '3px 8px', borderRadius: 8,
                              background: l.service.includes('Result') ? '#e0f2fe' : '#f3e8ff',
                              border: `1px solid ${l.service.includes('Result') ? '#bae6fd' : '#e9d5ff'}`,
                              color: l.service.includes('Result') ? '#0369a1' : '#7e22ce',
                              fontFamily: "'Urbanist', sans-serif"
                            }}>
                              {l.service.includes('Result') ? 'Results' : 'Sample Collection'}
                            </span>
                            {idx === 0 && (
                              <span style={{ fontSize: '0.64rem', color: '#9333ea', fontWeight: 800, fontFamily: "'Urbanist', sans-serif" }}>NEXT›</span>
                            )}
                          </>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>

          </div>
        </div>
      )}

      </div>

      {/* BOTTOM MARQUEE TICKER */}
      <div style={{
        borderTop: '1px solid #e2e8f0',
        background: 'linear-gradient(90deg, #fbfbf9 0%, #f4f4f0 100%)',
        backdropFilter: 'blur(16px)',
        padding: '8px 0', overflow: 'hidden'
      }}>
        <div style={{
          display: 'flex', gap: '80px', whiteSpace: 'nowrap',
          animation: 'tvMarquee 38s linear infinite', fontSize: '0.78rem',
          color: '#475569', fontWeight: 600, paddingLeft: '100%',
          fontFamily: "'Urbanist', sans-serif"
        }}>
          {[
            '🏥 Welcome to Huderma Specialized Clinic & Central Laboratory — Dedicated to Excellence in Healthcare.',
            '🔔 Please listen for your Card Number announcement and proceed to the indicated station.',
            '📶 Free High-Speed Wi-Fi: HudermaGuest (No password required).',
            '💉 Clinical Procedures & Minor Surgeries: Located in Minor Procedure Room.',
            '🔬 Laboratory Blood & Sample Collection: Counters 1 & 2 • Central Diagnostic Wing.',
            '📋 Medical Records, Invoicing & Pharmacy: Reception Front Desk.',
          ].map((msg, i) => <span key={i}>{msg}</span>)}
        </div>
      </div>

      <style>{`
        @keyframes tvMarquee { 0% { transform: translateX(0); } 100% { transform: translateX(-100%); } }
        @keyframes tvBlink { 0%, 100% { opacity: 1; } 50% { opacity: 0; } }
      `}</style>
    </div>
  );
}
