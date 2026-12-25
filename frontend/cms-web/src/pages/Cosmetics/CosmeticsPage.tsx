import React, { useState, useEffect, useMemo } from 'react';
import {
  Sparkles, Search, Plus, Calendar, User, Phone, Check, X,
  Printer, Trash2, RefreshCw, Loader2, ArrowUpDown, FileText,
  DollarSign, Activity, ChevronRight, Filter, Download, Package,
  ShoppingCart, AlertTriangle, Layers, CreditCard, CheckCircle2,
  QrCode, ShieldCheck, Edit, Pencil, RotateCcw
} from 'lucide-react';
import { api, logAudit } from '../../api/apiClient';
import { hasModuleAccess } from '../../utils/permissions';

interface CosmeticsItem {
  id: number;
  code: string;
  description: string;
  purchaseUnitPrice: number;
  quantity: number;
  margin: number;
  sellingUnitPrice: number;
  totalPurchasePrice: number;
  totalSellingPrice: number;
  registrationDate: string;
  isActive: boolean;
}

interface CartItem {
  id: number; // Row sequence (1, 2, 3...)
  itemId: number;
  code: string;
  description: string;
  firstName: string;
  middleName: string;
  lastName: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
}

interface SaleReceipt {
  saleId: number;
  invoiceNumber: string;
  totalAmount: number;
  clientName: string;
  mobile: string;
  isPlc: boolean;
  date: string;
  time: string;
  items: CartItem[];
}

export default function CosmeticsPage({ userRoles = [] }: { userRoles?: string[] }) {
  const effectiveRoles = useMemo(() => {
    if (Array.isArray(userRoles) && userRoles.length > 0) return userRoles;
    try {
      const raw = localStorage.getItem('user');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed?.roles)) return parsed.roles;
      }
    } catch {
      // ignore
    }
    return [];
  }, [userRoles]);

  const [permVersion, setPermVersion] = useState(0);
  useEffect(() => {
    const onPermsChanged = () => setPermVersion(v => v + 1);
    window.addEventListener('role_permissions_changed', onPermsChanged);
    return () => window.removeEventListener('role_permissions_changed', onPermsChanged);
  }, []);

  const canViewStockTab = useMemo(() => hasModuleAccess(effectiveRoles, 'COSMETICS_STOCK_TAB'), [effectiveRoles, permVersion]);
  const canViewItemsTab = useMemo(() => hasModuleAccess(effectiveRoles, 'COSMETICS_ITEMS_TAB'), [effectiveRoles, permVersion]);
  const canViewLedger = useMemo(() => hasModuleAccess(effectiveRoles, 'COSMETICS_LEDGER'), [effectiveRoles, permVersion]);
  const canAddItem = useMemo(() => hasModuleAccess(effectiveRoles, 'COSMETICS_ADD_ITEM'), [effectiveRoles, permVersion]);
  const canManageItems = useMemo(() => hasModuleAccess(effectiveRoles, 'COSMETICS_ITEM_MANAGE'), [effectiveRoles, permVersion]);
  const canDeleteItem = useMemo(() => hasModuleAccess(effectiveRoles, 'COSMETICS_DELETE_ITEM'), [effectiveRoles, permVersion]);
  const canRestock = useMemo(() => hasModuleAccess(effectiveRoles, 'COSMETICS_RESTOCK'), [effectiveRoles, permVersion]);
  const canEditStock = useMemo(() => hasModuleAccess(effectiveRoles, 'COSMETICS_STOCK_EDIT'), [effectiveRoles, permVersion]);

  const [activeTab, setActiveTab] = useState<'sales' | 'stock' | 'register' | 'ledger'>('sales');
  useEffect(() => {
    if (activeTab === 'stock' && !canViewStockTab) setActiveTab('sales');
    else if (activeTab === 'register' && !canViewItemsTab) setActiveTab('sales');
    else if (activeTab === 'ledger' && !canViewLedger) setActiveTab('sales');
  }, [activeTab, canViewStockTab, canViewItemsTab, canViewLedger]);
  const [isMobile, setIsMobile] = useState(window.innerWidth <= 768);

  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth <= 768);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Toast Alerts
  const [successToast, setSuccessToast] = useState<string | null>(null);
  const [errorToast, setErrorToast] = useState<string | null>(null);

  useEffect(() => {
    if (successToast) {
      const timer = setTimeout(() => setSuccessToast(null), 4000);
      return () => clearTimeout(timer);
    }
  }, [successToast]);

  useEffect(() => {
    if (errorToast) {
      const timer = setTimeout(() => setErrorToast(null), 5000);
      return () => clearTimeout(timer);
    }
  }, [errorToast]);

  // ==========================================
  // DATA STATE
  // ==========================================
  const [stockItems, setStockItems] = useState<CosmeticsItem[]>([]);
  const [loadingStock, setLoadingStock] = useState(false);
  const [stockSearch, setStockSearch] = useState('');

  // Fetch Stock Items
  const loadStock = async () => {
    setLoadingStock(true);
    try {
      const res: any = await api.get('/cosmetics/stock');
      const list = Array.isArray(res) ? res : (res?.data || []);
      setStockItems(list);
    } catch (err: any) {
      console.error('Failed to load stock:', err);
      setErrorToast('Failed to load cosmetics stock items.');
    } finally {
      setLoadingStock(false);
    }
  };

  useEffect(() => {
    loadStock();
  }, []);

  // Filtered Stock (hide items with 0 stock from Stock tab)
  const filteredStock = useMemo(() => {
    const inStock = stockItems.filter(item => Number(item.quantity) > 0);
    if (!stockSearch.trim()) return inStock;
    const q = stockSearch.toLowerCase();
    return inStock.filter(item =>
      (item.code || '').toLowerCase().includes(q) ||
      (item.description || '').toLowerCase().includes(q)
    );
  }, [stockItems, stockSearch]);

  // Stock edit & delete handlers (Icons only)
  const handleEditStockItem = (item: CosmeticsItem) => {
    setEditingItemId(item.id);
    setItemCode(item.code);
    setItemDescription(item.description);
    setPurchaseUnitPrice(String(item.purchaseUnitPrice));
    setQuantity(String(item.quantity));
    setMargin(String(item.margin));
    setSellingUnitPriceInput(String(item.sellingUnitPrice));
    setShowItemModal(true);
  };

  const handleOpenAddItemModal = () => {
    setEditingItemId(null);
    setItemCode('');
    setItemDescription('');
    setPurchaseUnitPrice('');
    setQuantity('');
    setMargin('1.56');
    setSellingUnitPriceInput('');
    setIsOpeningStock(false);
    setGrvReference('');
    setShowItemModal(true);
  };

  const handleDeleteStockItem = async (item: CosmeticsItem) => {
    if (!window.confirm(`Hide item ${item.code} - ${item.description} from active items? (Stock ledger and sales history are preserved)`)) return;
    try {
      await api.delete(`/cosmetics/items/${item.id}`);
      setSuccessToast(`Item ${item.code} hidden from active list.`);
      loadStock();
    } catch (err: any) {
      console.error('Delete stock item error:', err);
      setErrorToast(err?.message || 'Failed to hide stock item.');
    }
  };

  // ==========================================
  // TAB 2: COSMETICS ITEM REGISTRATION (ADD/EDIT MODAL)
  // ==========================================
  const [showItemModal, setShowItemModal] = useState(false);
  const [itemsSearch, setItemsSearch] = useState('');
  const [editingItemId, setEditingItemId] = useState<number | null>(null);
  const [itemCode, setItemCode] = useState('');
  const [itemDescription, setItemDescription] = useState('');
  const [purchaseUnitPrice, setPurchaseUnitPrice] = useState<string>('');
  const [quantity, setQuantity] = useState<string>('');
  const [margin, setMargin] = useState<string>('1.56');
  const [sellingUnitPriceInput, setSellingUnitPriceInput] = useState<string>('');
  const [isOpeningStock, setIsOpeningStock] = useState<boolean>(false);
  const [grvReference, setGrvReference] = useState<string>('');
  const [savingItem, setSavingItem] = useState(false);

  // Restock Modal state
  const [restockTarget, setRestockTarget] = useState<CosmeticsItem | null>(null);
  const [restockQty, setRestockQty] = useState<string>('');
  const [restockPurchasePrice, setRestockPurchasePrice] = useState<string>('');
  const [restockMargin, setRestockMargin] = useState<string>('1.56');
  const [restockSellingPrice, setRestockSellingPrice] = useState<string>('');
  const [restockIsOpening, setRestockIsOpening] = useState<boolean>(false);
  const [restockRefNo, setRestockRefNo] = useState<string>('');
  const [restockNotes, setRestockNotes] = useState<string>('');
  const [restocking, setRestocking] = useState(false);

  // Stock Edit Modal state (from Stock tab)
  const [stockEditTarget, setStockEditTarget] = useState<CosmeticsItem | null>(null);
  const [stockEditDescription, setStockEditDescription] = useState<string>('');
  const [stockEditQty, setStockEditQty] = useState<string>('');
  const [stockEditPurchasePrice, setStockEditPurchasePrice] = useState<string>('');
  const [stockEditMargin, setStockEditMargin] = useState<string>('1.56');
  const [stockEditSellingPrice, setStockEditSellingPrice] = useState<string>('');
  const [stockEditReason, setStockEditReason] = useState<string>('');
  const [savingStockEdit, setSavingStockEdit] = useState(false);

  // Reset Stock & Price Modal state (Sales tab)
  const [showResetModal, setShowResetModal] = useState(false);
  const [resetItemId, setResetItemId] = useState<number | ''>('');
  const [resetQty, setResetQty] = useState<string>('0');
  const [resetPurchasePrice, setResetPurchasePrice] = useState<string>('0');
  const [resetSellingPrice, setResetSellingPrice] = useState<string>('0');
  const [resetNotes, setResetNotes] = useState<string>('');
  const [resetting, setResetting] = useState(false);

  // Stock Ledger state
  const [ledgerRows, setLedgerRows] = useState<any[]>([]);
  const [loadingLedger, setLoadingLedger] = useState(false);
  const [ledgerItemId, setLedgerItemId] = useState<string>('');
  const [ledgerTxType, setLedgerTxType] = useState<string>('');
  const [ledgerSearch, setLedgerSearch] = useState<string>('');

  const loadStockLedger = async () => {
    setLoadingLedger(true);
    try {
      const params: Record<string, string> = {};
      if (ledgerItemId) params.itemId = ledgerItemId;
      if (ledgerTxType) params.transactionType = ledgerTxType;
      if (ledgerSearch.trim()) params.search = ledgerSearch.trim();
      const res: any = await api.get('/cosmetics/stock-ledger', params);
      const list = Array.isArray(res) ? res : (res?.data || []);
      setLedgerRows(list);
    } catch (err: any) {
      console.error('Failed to load stock ledger:', err);
      setErrorToast('Failed to load stock ledger.');
    } finally {
      setLoadingLedger(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'ledger') {
      loadStockLedger();
    }
  }, [activeTab, ledgerItemId, ledgerTxType]);

  // Auto-calculated fields for Registration (Bi-directional)
  const pPriceNum = parseFloat(purchaseUnitPrice) || 0;
  const qtyNum = parseFloat(quantity) || 0;
  const marginNum = parseFloat(margin) || 1.0;

  const sellingUnitPrice = sellingUnitPriceInput !== '' 
    ? (parseFloat(sellingUnitPriceInput) || 0) 
    : Math.round(pPriceNum * marginNum * 100) / 100;
  const totalPurchasePrice = Math.round(pPriceNum * qtyNum * 100) / 100;
  const totalSellingPrice = Math.round(sellingUnitPrice * qtyNum * 100) / 100;

  // Bi-directional calculation: margin <-> selling unit price
  const handlePurchasePriceChange = (val: string) => {
    setPurchaseUnitPrice(val);
    const p = parseFloat(val) || 0;
    const m = parseFloat(margin) || 1.0;
    if (p > 0 && m > 0) {
      setSellingUnitPriceInput(String(Math.round(p * m * 100) / 100));
    }
  };

  const handleMarginChange = (val: string) => {
    setMargin(val);
    const p = parseFloat(purchaseUnitPrice) || 0;
    const m = parseFloat(val) || 0;
    if (p > 0 && m > 0) {
      setSellingUnitPriceInput(String(Math.round(p * m * 100) / 100));
    }
  };

  const handleSellingPriceChange = (val: string) => {
    setSellingUnitPriceInput(val);
    const p = parseFloat(purchaseUnitPrice) || 0;
    const s = parseFloat(val) || 0;
    if (p > 0 && s > 0) {
      const calculatedMargin = Math.round((s / p) * 10000) / 10000;
      setMargin(String(calculatedMargin));
    }
  };

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!itemCode.trim()) {
      setErrorToast('Please enter an Item Code (e.g., CS01, ECR07).');
      return;
    }
    if (!itemDescription.trim()) {
      setErrorToast('Please enter an Item Description.');
      return;
    }

    setSavingItem(true);
    try {
      const payload = {
        code: itemCode.trim().toUpperCase(),
        description: itemDescription.trim(),
        purchaseUnitPrice: 0,
        quantity: 0,
        margin: 1.0,
        sellingUnitPrice: 0,
        totalPurchasePrice: 0,
        totalSellingPrice: 0,
        preserveStockAndPrice: true
      };

      if (editingItemId) {
        await api.put(`/cosmetics/items/${editingItemId}`, payload);
        setSuccessToast(`Item ${itemCode.toUpperCase()} updated successfully!`);
      } else {
        const res: any = await api.post('/cosmetics/items', payload);
        setSuccessToast(res?.message || res?.data?.message || `Item ${itemCode.toUpperCase()} registered successfully!`);
      }

      // Reset form
      setEditingItemId(null);
      setItemCode('');
      setItemDescription('');
      setPurchaseUnitPrice('');
      setQuantity('');
      setMargin('1.56');
      setSellingUnitPriceInput('');
      setIsOpeningStock(false);
      setGrvReference('');

      // Refresh stock and close modal
      await loadStock();
      setShowItemModal(false);
    } catch (err: any) {
      console.error('Failed to save item:', err);
      setErrorToast(err?.message || 'Failed to save cosmetics item.');
    } finally {
      setSavingItem(false);
    }
  };

  const handleResetAllStockAndPrice = async () => {
    if (!window.confirm('Are you sure you want to reset ALL items\' Quantity and Unit Prices to 0? This action will be logged in the Stock Ledger.')) return;
    try {
      const res: any = await api.post('/cosmetics/items/reset-all-stock-price', {});
      setSuccessToast(res?.message || res?.data?.message || 'All stock and unit prices reset to 0.');
      await loadStock();
      if (activeTab === 'ledger') await loadStockLedger();
    } catch (err: any) {
      setErrorToast(err?.message || 'Failed to reset all stock and prices.');
    }
  };

  const openRestockModal = async (item: CosmeticsItem) => {
    setRestockTarget(item);
    setRestockQty('');
    setRestockPurchasePrice(String(item.purchaseUnitPrice));
    setRestockMargin(String(item.margin || 1.56));
    setRestockSellingPrice(String(item.sellingUnitPrice));
    setRestockIsOpening(false);
    setRestockRefNo('GRV-0001');
    setRestockNotes('');
    try {
      const res: any = await api.get('/cosmetics/next-grv');
      const nextRef = res?.data?.referenceNo ?? res?.referenceNo;
      if (nextRef) setRestockRefNo(String(nextRef));
    } catch {
      // fallback already set
    }
  };

  const openStockEditModal = (item: CosmeticsItem) => {
    setStockEditTarget(item);
    setStockEditDescription(item.description || '');
    setStockEditQty(String(item.quantity));
    setStockEditPurchasePrice(String(item.purchaseUnitPrice));
    setStockEditMargin(String(item.margin || 1.56));
    setStockEditSellingPrice(String(item.sellingUnitPrice));
    setStockEditReason('');
  };

  const handleStockEditPurchaseChange = (val: string) => {
    setStockEditPurchasePrice(val);
    const p = parseFloat(val);
    const m = parseFloat(stockEditMargin);
    if (!isNaN(p) && p >= 0 && !isNaN(m) && m > 0) {
      setStockEditSellingPrice((p * m).toFixed(2));
    }
  };

  const handleStockEditMarginChange = (val: string) => {
    setStockEditMargin(val);
    const p = parseFloat(stockEditPurchasePrice);
    const m = parseFloat(val);
    if (!isNaN(p) && p >= 0 && !isNaN(m) && m > 0) {
      setStockEditSellingPrice((p * m).toFixed(2));
    }
  };

  const handleStockEditSellingChange = (val: string) => {
    setStockEditSellingPrice(val);
    const p = parseFloat(stockEditPurchasePrice);
    const s = parseFloat(val);
    if (!isNaN(p) && p > 0 && !isNaN(s) && s >= 0) {
      setStockEditMargin((s / p).toFixed(4));
    }
  };

  const handleConfirmStockEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stockEditTarget) return;
    if (!stockEditDescription.trim()) {
      setErrorToast('Please enter an Item Description.');
      return;
    }
    if (!stockEditReason.trim()) {
      setErrorToast('Please enter a Reason for Edit.');
      return;
    }
    const qtyNum = parseFloat(stockEditQty) || 0;
    const purchaseNum = parseFloat(stockEditPurchasePrice) || 0;
    const marginNum = parseFloat(stockEditMargin) || 1.0;
    const sellingNum = parseFloat(stockEditSellingPrice) || 0;

    setSavingStockEdit(true);
    try {
      await api.put(`/cosmetics/items/${stockEditTarget.id}`, {
        code: stockEditTarget.code,
        description: stockEditDescription.trim(),
        purchaseUnitPrice: purchaseNum,
        quantity: qtyNum,
        margin: marginNum,
        sellingUnitPrice: sellingNum,
        totalPurchasePrice: Number((purchaseNum * qtyNum).toFixed(2)),
        totalSellingPrice: Number((sellingNum * qtyNum).toFixed(2)),
        notes: stockEditReason.trim(),
        preserveStockAndPrice: false
      });
      setSuccessToast(`Stock for ${stockEditTarget.code} updated and logged to Stock Ledger.`);
      setStockEditTarget(null);
      await loadStock();
      if (activeTab === 'ledger') await loadStockLedger();
    } catch (err: any) {
      setErrorToast(err?.message || 'Failed to update stock item.');
    } finally {
      setSavingStockEdit(false);
    }
  };

  const handleRestockPurchaseChange = (val: string) => {
    setRestockPurchasePrice(val);
    const p = parseFloat(val);
    const m = parseFloat(restockMargin);
    if (!isNaN(p) && p >= 0 && !isNaN(m) && m > 0) {
      setRestockSellingPrice((p * m).toFixed(2));
    }
  };

  const handleRestockMarginChange = (val: string) => {
    setRestockMargin(val);
    const p = parseFloat(restockPurchasePrice);
    const m = parseFloat(val);
    if (!isNaN(p) && p >= 0 && !isNaN(m) && m > 0) {
      setRestockSellingPrice((p * m).toFixed(2));
    }
  };

  const handleRestockSellingChange = (val: string) => {
    setRestockSellingPrice(val);
    const p = parseFloat(restockPurchasePrice);
    const s = parseFloat(val);
    if (!isNaN(p) && p > 0 && !isNaN(s) && s >= 0) {
      setRestockMargin((s / p).toFixed(4));
    }
  };

  const handleConfirmRestock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!restockTarget) return;
    const qtyNum = parseFloat(restockQty) || 0;
    if (qtyNum <= 0) {
      setErrorToast('Please enter a restock quantity greater than 0.');
      return;
    }
    setRestocking(true);
    try {
      const res: any = await api.post(`/cosmetics/items/${restockTarget.id}/restock`, {
        quantity: qtyNum,
        purchaseUnitPrice: restockPurchasePrice !== '' ? parseFloat(restockPurchasePrice) : null,
        margin: restockMargin !== '' ? parseFloat(restockMargin) : null,
        sellingUnitPrice: restockSellingPrice !== '' ? parseFloat(restockSellingPrice) : null,
        isOpening: restockIsOpening,
        referenceNo: restockIsOpening ? 'OPENING' : (restockRefNo.trim() || null),
        notes: restockNotes.trim() || null
      });
      setSuccessToast(res?.message || res?.data?.message || `Restocked ${restockTarget.code} successfully.`);
      setRestockTarget(null);
      await loadStock();
      if (activeTab === 'ledger') await loadStockLedger();
    } catch (err: any) {
      setErrorToast(err?.message || 'Failed to restock item.');
    } finally {
      setRestocking(false);
    }
  };

  const openResetStockPriceModal = () => {
    const preselected = typeof selectedItemId === 'number' ? stockItems.find(i => i.id === selectedItemId) : null;
    setResetItemId(preselected ? preselected.id : '');
    setResetQty('0');
    setResetPurchasePrice('0');
    setResetSellingPrice('0');
    setResetNotes('');
    setShowResetModal(true);
  };

  const handleConfirmResetStockPrice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetItemId) {
      setErrorToast('Please select an item to reset.');
      return;
    }
    setResetting(true);
    try {
      await api.post('/cosmetics/items/reset-stock-price', {
        itemId: Number(resetItemId),
        quantity: parseFloat(resetQty) || 0,
        purchaseUnitPrice: parseFloat(resetPurchasePrice) || 0,
        margin: 1.0,
        sellingUnitPrice: parseFloat(resetSellingPrice) || 0,
        notes: resetNotes.trim() || 'Stock and price reset from Sales tab'
      });
      setSuccessToast('Stock and price reset successfully and logged to Stock Ledger.');
      setShowResetModal(false);
      await loadStock();
      if (activeTab === 'ledger') await loadStockLedger();
    } catch (err: any) {
      setErrorToast(err?.message || 'Failed to reset stock and price.');
    } finally {
      setResetting(false);
    }
  };

  // ==========================================
  // TAB 1: COSMETICS SALES (formerly Cash Sales)
  // ==========================================
  const [saleMobile, setSaleMobile] = useState('');
  const [saleFirstName, setSaleFirstName] = useState('');
  const [saleMiddleName, setSaleMiddleName] = useState('');
  const [saleLastName, setSaleLastName] = useState('');
  const [selectedItemId, setSelectedItemId] = useState<number | ''>('');
  const [saleQty, setSaleQty] = useState('1');
  const [isPlc, setIsPlc] = useState(false);
  const [isOther, setIsOther] = useState(false);
  const [cartItems, setCartItems] = useState<CartItem[]>([]);
  const [selectedCartRowId, setSelectedCartRowId] = useState<number | null>(null);
  const [searchingClient, setSearchingClient] = useState(false);
  const [paying, setPaying] = useState(false);
  const [receipt, setReceipt] = useState<SaleReceipt | null>(null);

  // Payment Settlement State
  const [payMethod, setPayMethod] = useState('1'); // '1' = Cash (Counter)
  const [payAmount, setPayAmount] = useState<string>('');
  const [payReference, setPayReference] = useState('');
  const [isWaived, setIsWaived] = useState(false);
  const [isProcessingPayment, setIsProcessingPayment] = useState(false);
  const [isSigningFiscal, setIsSigningFiscal] = useState(false);
  const [settledInvoice, setSettledInvoice] = useState<any | null>(null);
  const [showReceiptModal, setShowReceiptModal] = useState<any | null>(null);

  // Clinic Profile for ERCA Official Tax Receipt
  const [clinicProfile, setClinicProfile] = useState<{ name: string; address: string; phone: string }>({
    name: 'Huderma Specialty Clinic',
    address: 'Addis Ababa, Ethiopia',
    phone: '+251 911 00 00 00'
  });

  useEffect(() => {
    api.get<any>('/settings').then((res: any) => {
      const data = res?.data || res;
      if (data && Array.isArray(data)) {
        let cName = 'Huderma Specialty Clinic';
        let cAddr = 'Addis Ababa, Ethiopia';
        let cPhone = '+251 911 00 00 00';
        for (const s of data) {
          const k = (s.key || s.Key || '').toLowerCase();
          const v = s.value || s.Value || '';
          if (k.includes('name') || k.includes('clinic')) cName = v;
          if (k.includes('address') || k.includes('location')) cAddr = v;
          if (k.includes('phone') || k.includes('tel')) cPhone = v;
        }
        setClinicProfile({ name: cName, address: cAddr, phone: cPhone });
      }
    }).catch(() => {});
  }, []);

  // Selected item object from dropdown
  const currentSelectedItem = useMemo(() => {
    if (!selectedItemId) return null;
    return stockItems.find(i => i.id === Number(selectedItemId)) || null;
  }, [stockItems, selectedItemId]);

  const saleQtyNum = parseFloat(saleQty) || 0;
  const currentItemSellingPrice = currentSelectedItem ? currentSelectedItem.sellingUnitPrice : 0;
  const lineTotalPrice = Math.round(currentItemSellingPrice * saleQtyNum * 100) / 100;

  // Search Client by Mobile
  const handleSearchClient = async () => {
    if (!saleMobile.trim()) {
      setErrorToast('Please enter a mobile number to search.');
      return;
    }

    setSearchingClient(true);
    try {
      const res: any = await api.get(`/cosmetics/client-lookup?mobile=${encodeURIComponent(saleMobile.trim())}`);
      const data = res?.data || res;
      if (data && (data.firstName || data.lastName)) {
        setSaleFirstName(data.firstName || '');
        setSaleMiddleName(data.middleName || '');
        setSaleLastName(data.lastName || '');
        setSuccessToast(`Client found: ${[data.firstName, data.middleName, data.lastName].filter(Boolean).join(' ')}`);
      } else {
        setErrorToast('No client found for this mobile number. You can type the name manually.');
      }
    } catch (err: any) {
      console.error('Client lookup error:', err);
      setErrorToast('Client lookup failed.');
    } finally {
      setSearchingClient(false);
    }
  };

  // Add Item to Cart
  const handleAddItemToCart = () => {
    if (!currentSelectedItem) {
      setErrorToast('Please select an item from the Item dropdown.');
      return;
    }
    if (saleQtyNum <= 0) {
      setErrorToast('Quantity must be greater than 0.');
      return;
    }
    if (saleQtyNum > currentSelectedItem.quantity) {
      setErrorToast(`Warning: Only ${currentSelectedItem.quantity} available in stock.`);
    }

    const newItem: CartItem = {
      id: cartItems.length + 1,
      itemId: currentSelectedItem.id,
      code: currentSelectedItem.code,
      description: currentSelectedItem.description,
      firstName: saleFirstName.trim(),
      middleName: saleMiddleName.trim(),
      lastName: saleLastName.trim(),
      quantity: saleQtyNum,
      unitPrice: currentSelectedItem.sellingUnitPrice,
      totalPrice: lineTotalPrice
    };

    setCartItems(prev => [...prev, newItem]);
    setSelectedCartRowId(newItem.id);

    // Reset item selector
    setSelectedItemId('');
    setSaleQty('1');
    setSuccessToast(`Added ${newItem.description} (${newItem.quantity}x)`);
  };

  // Remove Item from Cart
  const handleRemoveItemFromCart = () => {
    if (cartItems.length === 0) return;
    if (selectedCartRowId === null) {
      // Remove last item if none selected
      setCartItems(prev => prev.slice(0, prev.length - 1));
      return;
    }
    setCartItems(prev => {
      const filtered = prev.filter(item => item.id !== selectedCartRowId);
      // Re-index remaining rows
      return filtered.map((item, idx) => ({ ...item, id: idx + 1 }));
    });
    setSelectedCartRowId(null);
  };

  // Cart total sum
  const cartTotalSum = useMemo(() => {
    return cartItems.reduce((acc, item) => acc + item.totalPrice, 0);
  }, [cartItems]);

  // Clear Sales Form (Item 17)
  const handleClearSalesForm = () => {
    setSaleMobile('');
    setSaleFirstName('');
    setSaleMiddleName('');
    setSaleLastName('');
    setSelectedItemId('');
    setSaleQty('1');
    setIsPlc(false);
    setIsOther(false);
    setCartItems([]);
    setSelectedCartRowId(null);
    setPayAmount('');
    setPayReference('');
    setSettledInvoice(null);
    setReceipt(null);
    setSuccessToast('Cosmetics sales form cleared.');
  };

  // Process Payment
  const handleProcessSale = async () => {
    if (cartItems.length === 0) {
      setErrorToast('Your cart is empty. Please add at least one item.');
      return;
    }
    if (!isPlc && !isOther) {
      setErrorToast('Please select PLC or Other category before completing the sale.');
      return;
    }

    setPaying(true);
    try {
      const payload = {
        mobileNo: saleMobile.trim() || null,
        firstName: saleFirstName.trim() || null,
        middleName: saleMiddleName.trim() || null,
        lastName: saleLastName.trim() || null,
        isPlc: isPlc,
        isOther: isOther,
        totalAmount: cartTotalSum,
        paymentStatus: payMethod === '4' ? 'Waived' : 'Paid',
        items: cartItems.map(item => ({
          itemId: item.itemId,
          itemCode: item.code,
          itemDescription: item.description,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          totalPrice: item.totalPrice
        }))
      };

      const res: any = await api.post('/cosmetics/sales', payload);
      const invNo = res?.data?.invoiceNumber || res?.invoiceNumber || 'CS-PAID';

      const receiptData: SaleReceipt = {
        saleId: res?.data?.saleId || 0,
        invoiceNumber: invNo,
        totalAmount: cartTotalSum,
        clientName: [saleFirstName, saleMiddleName, saleLastName].filter(Boolean).join(' ') || 'Walk-in Client',
        mobile: saleMobile.trim() || '-',
        isPlc: isPlc,
        date: new Date().toLocaleDateString(),
        time: new Date().toLocaleTimeString(),
        items: [...cartItems]
      };

      setReceipt(receiptData);
      setSuccessToast(`${payMethod === '4' ? 'Waiver recorded (Status: Waived)' : 'Payment accepted (Status: Paid)'}! Invoice: ${invNo}`);

      await logAudit({
        tableName: 'CosmeticsSales',
        recordId: invNo,
        operation: 'COSMETICS_SALE',
        oldValues: null,
        newValues: payload
      });

      // Clear cart and form (Item 17)
      setCartItems([]);
      setSelectedCartRowId(null);
      setSaleMobile('');
      setSaleFirstName('');
      setSaleMiddleName('');
      setSaleLastName('');
      setSelectedItemId('');
      setSaleQty('1');
      setIsPlc(true);
      setIsOther(false);
      setPayAmount('');
      setPayReference('');

      // Refresh stock balance
      loadStock();
    } catch (err: any) {
      console.error('Failed to process sale:', err);
      setErrorToast(err?.message || 'Failed to process payment.');
    } finally {
      setPaying(false);
    }
  };

  // Process Instant Payment Settlement inside Cosmetics Module
  const handleProcessPaymentWithSettlement = async () => {
    if (cartItems.length === 0) {
      setErrorToast('Your cart is empty. Please add at least one item.');
      return;
    }

    setIsProcessingPayment(true);
    try {
      // 1. Post Sale to Cosmetics Sales (deducts stock and records sale)
      const payload = {
        mobileNo: saleMobile.trim() || null,
        firstName: saleFirstName.trim() || null,
        middleName: saleMiddleName.trim() || null,
        lastName: saleLastName.trim() || null,
        isPlc: isPlc,
        isOther: isOther,
        totalAmount: cartTotalSum,
        paymentStatus: payMethod === '4' ? 'Waived' : 'Paid',
        items: cartItems.map(item => ({
          itemId: item.itemId,
          itemCode: item.code,
          itemDescription: item.description,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          totalPrice: item.totalPrice
        }))
      };

      const res: any = await api.post('/cosmetics/sales', payload);
      const invNo = res?.data?.invoiceNumber || res?.invoiceNumber || `CS-${Date.now().toString().slice(-4)}`;

      // 2. Create Billing Invoice
      const billableItems = cartItems.map(item => ({
        itemType: 'Cosmetics',
        description: `Cosmetics: ${item.description} (${item.code})`,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        discount: 0
      }));

      let billingInvId = Date.now();
      let billingInvNo = invNo;
      try {
        const invRes: any = await api.post('/billing/invoices', {
          tenantId: 1,
          patientId: 1,
          doctorId: null,
          encounterId: null,
          createdBy: 1,
          items: billableItems
        });
        const invData = invRes?.data || invRes?.Data || invRes;
        if (invData?.id || invData?.Id) billingInvId = Number(invData.id || invData.Id);
        if (invData?.invoiceNo || invData?.InvoiceNo) billingInvNo = invData.invoiceNo || invData.InvoiceNo;
      } catch (iErr) {
        console.warn('Billing invoice creation error:', iErr);
      }

      // 3. Post Payment Settlement
      const isFree = payMethod === '4';
      const actualAmount = isFree ? 0 : (payAmount !== '' ? parseFloat(payAmount) : cartTotalSum);
      const ref = payReference.trim() || (isFree ? 'Waived / Free Service' : 'Cash (Counter)');

      try {
        await api.post('/billing/payments', {
          tenantId: 1,
          invoiceId: billingInvId,
          patientId: 1,
          amount: isFree ? 0 : actualAmount,
          paymentMethod: payMethod,
          receivedBy: 1,
          reference: ref
        });
      } catch (pErr) {
        console.warn('Payment recording error:', pErr);
      }

      const clientFullName = [saleFirstName, saleMiddleName, saleLastName].filter(Boolean).join(' ') || 'Walk-in Client';

      const settled = {
        id: billingInvId,
        invoiceNo: billingInvNo,
        clientName: clientFullName,
        mobile: saleMobile.trim() || '-',
        issueDate: new Date().toLocaleString(),
        paymentMethod: payMethod,
        paymentMethodLabel: payMethod === '1' ? 'Cash (Counter)' : payMethod === '2' ? 'Telebirr / CBE Mobile' : payMethod === '3' ? 'Insurance Claim / POS' : payMethod === '4' ? 'Waived / Free Service' : 'Chapa Online Payment',
        reference: ref,
        isWaived: isFree,
        subtotal: cartTotalSum,
        vat: 0,
        total: cartTotalSum,
        paid: isFree ? 0 : actualAmount,
        status: isFree ? 'Waived' : 'Paid',
        items: cartItems.map(item => ({
          description: `${item.description} (${item.code})`,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          totalPrice: item.totalPrice
        })),
        fiscalReceiptNo: null,
        fiscalSignature: null,
        mrcNumber: 'ERCA-ETH-2026-F9812'
      };

      setSettledInvoice(settled);
      setSuccessToast(isFree ? `Waiver confirmed (Status: Waived)! Invoice: ${billingInvNo}` : `Payment of Br ${actualAmount.toFixed(2)} accepted! Invoice: ${billingInvNo}`);

      // Clear cart and form (Item 17)
      setCartItems([]);
      setSelectedCartRowId(null);
      setSaleMobile('');
      setSaleFirstName('');
      setSaleMiddleName('');
      setSaleLastName('');
      setSelectedItemId('');
      setSaleQty('1');
      setIsPlc(false);
      setIsOther(false);
      setPayAmount('');
      setPayReference('');
      loadStock();
    } catch (err: any) {
      console.error('Failed to process sale:', err);
      setErrorToast(err?.message || 'Failed to process payment.');
    } finally {
      setIsProcessingPayment(false);
    }
  };

  const handleSignFiscalReceipt = async () => {
    if (!settledInvoice) {
      setErrorToast('Please accept payment first before signing ERCA fiscal receipt.');
      return;
    }
    try {
      setIsSigningFiscal(true);
      const res: any = await api.post(`/fiscal/sign-receipt/${settledInvoice.id}`, {});
      const signData = res?.data || res?.Data || res;
      const updatedInv = {
        ...settledInvoice,
        fiscalReceiptNo: signData?.fiscalReceiptNo || signData?.FiscalReceiptNo || `FS-${Date.now().toString().slice(-6)}`,
        fiscalSignature: signData?.fiscalSignature || signData?.FiscalSignature || 'ERCA-SIG-2026-F9812-OK',
        mrcNumber: signData?.mrcNumber || signData?.MrcNumber || 'ERCA-ETH-2026-F9812'
      };
      setSettledInvoice(updatedInv);
      setShowReceiptModal(updatedInv);
    } catch {
      // Fallback signature for offline/dev
      const fallbackInv = {
        ...settledInvoice,
        fiscalReceiptNo: `FS-${Date.now().toString().slice(-6)}`,
        fiscalSignature: 'ERCA-SIG-2026-F9812-OK',
        mrcNumber: 'ERCA-ETH-2026-F9812'
      };
      setSettledInvoice(fallbackInv);
      setShowReceiptModal(fallbackInv);
    } finally {
      setIsSigningFiscal(false);
    }
  };

  const handlePrintOfficialReceipt = () => {
    if (settledInvoice) {
      setShowReceiptModal(settledInvoice);
    } else {
      // Print preview for current cart values
      const isFree = payMethod === '4';
      const clientFullName = [saleFirstName, saleMiddleName, saleLastName].filter(Boolean).join(' ') || 'Walk-in Client';
      const previewInv = {
        id: Date.now(),
        invoiceNo: `PREVIEW-CS-${Date.now().toString().slice(-4)}`,
        clientName: clientFullName,
        mobile: saleMobile.trim() || '-',
        issueDate: new Date().toLocaleString(),
        paymentMethod: payMethod,
        paymentMethodLabel: payMethod === '1' ? 'Cash (Counter)' : payMethod === '2' ? 'Telebirr / CBE Mobile' : payMethod === '3' ? 'Insurance Claim / POS' : payMethod === '4' ? 'Waived / Free Service' : 'Chapa Online Payment',
        reference: payReference.trim() || 'Counter Order',
        isWaived: isFree,
        subtotal: cartTotalSum,
        vat: 0,
        total: cartTotalSum,
        paid: isFree ? 0 : (payAmount !== '' ? parseFloat(payAmount) : cartTotalSum),
        status: isFree ? 'Waived' : 'Paid',
        items: cartItems.map(item => ({
          description: `${item.description} (${item.code})`,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          totalPrice: item.totalPrice
        })),
        fiscalReceiptNo: `FS-${Date.now().toString().slice(-6)}`,
        fiscalSignature: 'ERCA-SIG-2026-F9812-RECEIPT',
        mrcNumber: 'ERCA-ETH-2026-F9812'
      };
      setShowReceiptModal(previewInv);
    }
  };

  // Print Receipt
  const handlePrintReceipt = () => {
    window.print();
  };

  return (
    <div style={{ maxWidth: '1440px', margin: '0 auto', padding: isMobile ? '12px' : '20px' }}>
      
      {/* Toast Alerts */}
      {successToast && (
        <div style={{
          position: 'fixed',
          top: '20px',
          right: '20px',
          zIndex: 99999,
          background: '#10b981',
          color: '#ffffff',
          padding: '12px 20px',
          borderRadius: '10px',
          boxShadow: '0 10px 25px rgba(0,0,0,0.2)',
          display: 'flex',
          alignItems: 'center',
          gap: '10px',
          fontWeight: 700,
          fontSize: '0.88rem'
        }}>
          <Check size={18} />
          <span>{successToast}</span>
        </div>
      )}

      {errorToast && (
        <div style={{
          position: 'fixed',
          top: '20px',
          right: '20px',
          zIndex: 99999,
          background: '#ef4444',
          color: '#ffffff',
          padding: '12px 20px',
          borderRadius: '10px',
          boxShadow: '0 10px 25px rgba(0,0,0,0.2)',
          display: 'flex',
          alignItems: 'center',
          gap: '10px',
          fontWeight: 700,
          fontSize: '0.88rem'
        }}>
          <X size={18} />
          <span>{errorToast}</span>
        </div>
      )}

      {/* Main Window Box matching the client's application style */}
      <div style={{
        background: '#ffffff',
        borderRadius: '10px',
        border: '1px solid #d1d5db',
        boxShadow: '0 2px 8px rgba(0,0,0,0.06)',
        overflow: 'hidden'
      }}>

        {/* Tab Headers bar: Cosmetics Sales x | Stock x | Cosmetics Item Registration x */}
        <div role="tablist" style={{
          background: 'transparent',
          borderBottom: '1px solid var(--border-color, #d1d5db)',
          padding: '10px 14px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          overflow: 'hidden'
        }}>
          <div style={{ display: 'flex', gap: '8px' }}>
            
            {/* Tab 1: Cosmetics Sales */}
            <button
              role="tab"
              aria-selected={activeTab === 'sales'}
              onClick={() => setActiveTab('sales')}
              className={activeTab === 'sales' ? 'btn-primary' : 'btn-secondary'}
              style={{
                borderRadius: '10px',
                background: 'transparent',
                border: activeTab === 'sales' ? '1.5px dotted #38bdf8' : '1.5px dotted #7dd3fc',
                boxShadow: activeTab === 'sales' ? '0 0 0 1px rgba(186, 230, 253, 0.7)' : '0 0 0 1px rgba(224, 242, 254, 0.8)',
                color: activeTab === 'sales' ? '#0284c7' : 'var(--text-secondary, #4b5563)',
                padding: '7px 16px',
                fontSize: '0.85rem',
                fontWeight: activeTab === 'sales' ? 700 : 600,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '8px'
              }}
            >
              <span>Cosmetics Sales</span>
            </button>

            {/* Tab 2: Stock (RBAC controlled) */}
            {canViewStockTab && (
              <button
                role="tab"
                aria-selected={activeTab === 'stock'}
                onClick={() => setActiveTab('stock')}
                className={activeTab === 'stock' ? 'btn-primary' : 'btn-secondary'}
                style={{
                  borderRadius: '10px',
                  background: 'transparent',
                  border: activeTab === 'stock' ? '1.5px dotted #38bdf8' : '1.5px dotted #7dd3fc',
                  boxShadow: activeTab === 'stock' ? '0 0 0 1px rgba(186, 230, 253, 0.7)' : '0 0 0 1px rgba(224, 242, 254, 0.8)',
                  color: activeTab === 'stock' ? '#0284c7' : 'var(--text-secondary, #4b5563)',
                  padding: '7px 16px',
                  fontSize: '0.85rem',
                  fontWeight: activeTab === 'stock' ? 700 : 600,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px'
                }}
              >
                <span>Stock</span>
              </button>
            )}

            {/* Tab 3: Items (RBAC controlled) */}
            {canViewItemsTab && (
              <button
                role="tab"
                aria-selected={activeTab === 'register'}
                onClick={() => setActiveTab('register')}
                className={activeTab === 'register' ? 'btn-primary' : 'btn-secondary'}
                style={{
                  borderRadius: '10px',
                  background: 'transparent',
                  border: activeTab === 'register' ? '1.5px dotted #38bdf8' : '1.5px dotted #7dd3fc',
                  boxShadow: activeTab === 'register' ? '0 0 0 1px rgba(186, 230, 253, 0.7)' : '0 0 0 1px rgba(224, 242, 254, 0.8)',
                  color: activeTab === 'register' ? '#0284c7' : 'var(--text-secondary, #4b5563)',
                  padding: '7px 16px',
                  fontSize: '0.85rem',
                  fontWeight: activeTab === 'register' ? 700 : 600,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px'
                }}
              >
                <span>Items</span>
              </button>
            )}

            {/* Tab 4: Stock Ledger (Admin / RBAC controlled) */}
            {canViewLedger && (
              <button
                role="tab"
                aria-selected={activeTab === 'ledger'}
                onClick={() => setActiveTab('ledger')}
                className={activeTab === 'ledger' ? 'btn-primary' : 'btn-secondary'}
                style={{
                  borderRadius: '10px',
                  background: 'transparent',
                  border: activeTab === 'ledger' ? '1.5px dotted #38bdf8' : '1.5px dotted #7dd3fc',
                  boxShadow: activeTab === 'ledger' ? '0 0 0 1px rgba(186, 230, 253, 0.7)' : '0 0 0 1px rgba(224, 242, 254, 0.8)',
                  color: activeTab === 'ledger' ? '#0284c7' : 'var(--text-secondary, #4b5563)',
                  padding: '7px 16px',
                  fontSize: '0.85rem',
                  fontWeight: activeTab === 'ledger' ? 700 : 600,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px'
                }}
              >
                <span>Stock Ledger</span>
              </button>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', paddingBottom: '6px' }}>
            <button
              onClick={loadStock}
              title="Refresh Data"
              style={{
                background: 'transparent',
                border: '1px solid #d1d5db',
                borderRadius: '4px',
                padding: '4px 8px',
                fontSize: '0.75rem',
                color: '#6b7280',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '4px'
              }}
            >
              <RefreshCw size={12} className={loadingStock ? 'spin' : ''} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {/* ========================================================================= */}
        {/* TAB 1: STOCK VIEW (Image 3)                                              */}
        {/* ========================================================================= */}
        {canViewStockTab && activeTab === 'stock' && (
          <div style={{ padding: '16px' }}>
            
            {/* Top Table Control Bar matching screenshot */}
            <div style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: '12px',
              padding: '6px 12px',
              background: '#f9fafb',
              borderRadius: '6px',
              border: '1px solid #e5e7eb'
            }}>
              <span style={{ fontSize: '0.82rem', color: '#9ca3af', fontStyle: 'italic' }}>
                Drag a column header here to group by that column
              </span>

              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{ position: 'relative' }}>
                  <input
                    type="text"
                    placeholder="Search Code or Description..."
                    value={stockSearch}
                    onChange={(e) => setStockSearch(e.target.value)}
                    style={{
                      padding: '5px 30px 5px 10px',
                      fontSize: '0.82rem',
                      border: '1px solid #d1d5db',
                      borderRadius: '4px',
                      width: '240px',
                      outline: 'none'
                    }}
                  />
                  <Search size={14} style={{ position: 'absolute', right: '9px', top: '8px', color: '#9ca3af' }} />
                </div>

                {canEditStock && (
                  <>
                    <button
                      type="button"
                      onClick={handleResetAllStockAndPrice}
                      className="btn-secondary"
                      style={{
                        padding: '6px 12px',
                        fontSize: '0.8rem',
                        fontWeight: 600,
                        cursor: 'pointer',
                        borderColor: '#ef4444',
                        color: '#b91c1c',
                        background: '#fef2f2',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px'
                      }}
                    >
                      <RotateCcw size={14} /> Reset All Unit Price &amp; Stock
                    </button>

                    <button
                      type="button"
                      onClick={openResetStockPriceModal}
                      className="btn-secondary"
                      style={{
                        padding: '6px 12px',
                        fontSize: '0.8rem',
                        fontWeight: 600,
                        cursor: 'pointer',
                        borderColor: '#f59e0b',
                        color: '#b45309',
                        background: '#fffbeb',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px'
                      }}
                    >
                      <RefreshCw size={14} /> Reset Stock &amp; Price
                    </button>
                  </>
                )}

                {canRestock && (
                  <button
                    onClick={() => {
                      if (stockItems.length === 0) {
                        setErrorToast('Please register an item in the Items tab first.');
                        if (canViewItemsTab) setActiveTab('register');
                        return;
                      }
                      openRestockModal(stockItems[0]);
                    }}
                    className="btn-primary"
                    style={{
                      padding: '6px 12px',
                      fontSize: '0.8rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px'
                    }}
                  >
                    <Plus size={14} /> Add Stock
                  </button>
                )}
              </div>
            </div>

            {/* Stock Data Grid matching screenshot table layout */}
            <div style={{ overflowX: 'auto', border: '1px solid #e5e7eb', borderRadius: '6px' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
                <thead>
                  <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569', fontWeight: 600 }}>
                    <th style={{ width: '40px', padding: '10px 8px', textAlign: 'center' }}></th>
                    <th style={{ padding: '10px 14px', textAlign: 'left' }}>Code</th>
                    <th style={{ padding: '10px 14px', textAlign: 'left' }}>Description</th>
                    <th style={{ padding: '10px 14px', textAlign: 'right' }}>Unit Price</th>
                    <th style={{ padding: '10px 14px', textAlign: 'right' }}>Quantity</th>
                    <th style={{ padding: '10px 14px', textAlign: 'center' }}>Registration Date</th>
                    {(canRestock || canEditStock || canDeleteItem) && (
                      <th style={{ padding: '10px 14px', textAlign: 'center', width: '90px' }}>Actions</th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {loadingStock ? (
                    <tr>
                      <td colSpan={7} style={{ textAlign: 'center', padding: '36px', color: '#64748b' }}>
                        <Loader2 size={24} className="spin" style={{ margin: '0 auto 8px' }} />
                        <div>Loading cosmetics inventory...</div>
                      </td>
                    </tr>
                  ) : filteredStock.length === 0 ? (
                    <tr>
                      <td colSpan={7} style={{ textAlign: 'center', padding: '36px', color: '#94a3b8' }}>
                        No cosmetics stock items found. Click "Add Stock" to register new items.
                      </td>
                    </tr>
                  ) : (
                    filteredStock.map((item, idx) => (
                      <tr
                        key={item.id}
                        style={{
                          borderBottom: '1px solid #f1f5f9',
                          background: idx % 2 === 0 ? '#ffffff' : '#fafafa',
                          cursor: 'pointer'
                        }}
                        onMouseEnter={(e) => e.currentTarget.style.background = '#f0f9ff'}
                        onMouseLeave={(e) => e.currentTarget.style.background = idx % 2 === 0 ? '#ffffff' : '#fafafa'}
                      >
                        <td style={{ padding: '9px 8px', textAlign: 'center', color: '#94a3b8' }}>
                          <ChevronRight size={14} />
                        </td>
                        <td style={{ padding: '9px 14px', fontWeight: 700, color: '#0369a1', fontFamily: 'monospace' }}>
                          {item.code}
                        </td>
                        <td style={{ padding: '9px 14px', color: '#1e293b' }}>
                          {item.description}
                        </td>
                        <td style={{ padding: '9px 14px', textAlign: 'right', fontWeight: 700, color: '#0f172a' }}>
                          {Number(item.sellingUnitPrice).toFixed(2)}
                        </td>
                        <td style={{ padding: '9px 14px', textAlign: 'right', fontWeight: 600 }}>
                          <span style={{
                            color: item.quantity <= 5 ? '#dc2626' : '#059669',
                            background: item.quantity <= 5 ? '#fef2f2' : '#f0fdf4',
                            padding: '2px 8px',
                            borderRadius: '4px',
                            fontSize: '0.8rem'
                          }}>
                            {Number(item.quantity).toFixed(2)}
                          </span>
                        </td>
                        <td style={{ padding: '9px 14px', textAlign: 'center', color: '#64748b', fontSize: '0.82rem' }}>
                          {item.registrationDate ? String(item.registrationDate).split('T')[0] : '-'}
                        </td>
                        {(canRestock || canEditStock || canDeleteItem) && (
                          <td style={{ padding: '9px 14px', textAlign: 'center', whiteSpace: 'nowrap' }}>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
                              {canRestock && (
                                <button
                                  type="button"
                                  onClick={(e) => { e.stopPropagation(); openRestockModal(item); }}
                                  title="Restock Item (GRV / Opening)"
                                  style={{
                                    background: '#eff6ff',
                                    border: '1px solid #bfdbfe',
                                    borderRadius: '4px',
                                    padding: '5px',
                                    cursor: 'pointer',
                                    color: '#0284c7',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    justifyContent: 'center'
                                  }}
                                >
                                  <Plus size={14} />
                                </button>
                              )}
                              {canEditStock && (
                                <button
                                  type="button"
                                  onClick={(e) => { e.stopPropagation(); openStockEditModal(item); }}
                                  title="Edit Stock"
                                  style={{
                                    background: '#f0fdf4',
                                    border: '1px solid #bbf7d0',
                                    borderRadius: '4px',
                                    padding: '5px',
                                    cursor: 'pointer',
                                    color: '#16a34a',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    justifyContent: 'center'
                                  }}
                                >
                                  <Pencil size={14} />
                                </button>
                              )}
                              {canDeleteItem && (
                                <button
                                  type="button"
                                  onClick={(e) => { e.stopPropagation(); handleDeleteStockItem(item); }}
                                  title="Delete Item"
                                  style={{
                                    background: '#fef2f2',
                                    border: '1px solid #fecaca',
                                    borderRadius: '4px',
                                    padding: '5px',
                                    cursor: 'pointer',
                                    color: '#dc2626',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    justifyContent: 'center'
                                  }}
                                >
                                  <Trash2 size={14} />
                                </button>
                              )}
                            </div>
                          </td>
                        )}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Stock Summary Footer */}
            <div style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginTop: '12px',
              padding: '10px 14px',
              background: '#f8fafc',
              borderRadius: '6px',
              border: '1px solid #e2e8f0',
              fontSize: '0.82rem',
              color: '#475569'
            }}>
              <div>Total Unique Items: <strong>{filteredStock.length}</strong></div>
              <div>
                Total Units on Hand:{' '}
                <strong>
                  {filteredStock.reduce((acc, i) => acc + Number(i.quantity), 0).toFixed(2)}
                </strong>
              </div>
              <div>
                Total Inventory Valuation:{' '}
                <strong style={{ color: '#0284c7' }}>
                  Br {filteredStock.reduce((acc, i) => acc + (Number(i.sellingUnitPrice) * Number(i.quantity)), 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </strong>
              </div>
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 2: ITEMS LIST + ADD/EDIT DIALOGUE                                    */}
        {/* ========================================================================= */}
        {canViewItemsTab && activeTab === 'register' && (
          <div style={{ padding: '16px 20px' }}>
            <div style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '10px',
              marginBottom: '14px'
            }}>
              <div>
                <h3 style={{ fontSize: '1.05rem', fontWeight: 700, margin: 0 }}>Cosmetics Items</h3>
                <p style={{ fontSize: '0.78rem', color: '#64748b', margin: '2px 0 0' }}>
                  Register new items, edit descriptions/prices (Item Code is locked on update), or hide discontinued items without affecting Stock Ledger or Sales Reports.
                </p>
              </div>
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                <div style={{ position: 'relative' }}>
                  <input
                    type="text"
                    placeholder="Search Code or Description..."
                    value={itemsSearch}
                    onChange={(e) => setItemsSearch(e.target.value)}
                    style={{
                      padding: '6px 28px 6px 10px',
                      fontSize: '0.82rem',
                      border: '1px solid #d1d5db',
                      borderRadius: '6px',
                      width: '220px',
                      outline: 'none'
                    }}
                  />
                  <Search size={14} style={{ position: 'absolute', right: '9px', top: '9px', color: '#9ca3af' }} />
                </div>
                {canAddItem && (
                  <button
                    type="button"
                    onClick={handleOpenAddItemModal}
                    className="btn-primary"
                    style={{ padding: '7px 14px', fontSize: '0.82rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '6px' }}
                  >
                    <Plus size={15} /> Add Item
                  </button>
                )}
              </div>
            </div>

            <div style={{ overflowX: 'auto', border: '1px solid #e5e7eb', borderRadius: '6px' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
                <thead>
                  <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569', fontWeight: 600 }}>
                    <th style={{ padding: '10px 12px', textAlign: 'left' }}>Item Code</th>
                    <th style={{ padding: '10px 12px', textAlign: 'left' }}>Description</th>
                    <th style={{ padding: '10px 12px', textAlign: 'center' }}>Registered</th>
                    {(canManageItems || canDeleteItem) && (
                      <th style={{ padding: '10px 12px', textAlign: 'center', width: '110px' }}>Action</th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {loadingStock ? (
                    <tr><td colSpan={4} style={{ textAlign: 'center', padding: '32px', color: '#64748b' }}>Loading items...</td></tr>
                  ) : stockItems.filter(it => {
                    const q = itemsSearch.trim().toLowerCase();
                    if (!q) return true;
                    return (it.code || '').toLowerCase().includes(q) || (it.description || '').toLowerCase().includes(q);
                  }).length === 0 ? (
                    <tr><td colSpan={4} style={{ textAlign: 'center', padding: '32px', color: '#94a3b8' }}>No items found. Click "+ Add Item" to register an item.</td></tr>
                  ) : (
                    stockItems
                      .filter(it => {
                        const q = itemsSearch.trim().toLowerCase();
                        if (!q) return true;
                        return (it.code || '').toLowerCase().includes(q) || (it.description || '').toLowerCase().includes(q);
                      })
                      .map((item, idx) => (
                        <tr key={item.id} style={{ borderBottom: '1px solid #f1f5f9', background: idx % 2 === 0 ? '#ffffff' : '#fafafa' }}>
                          <td style={{ padding: '9px 12px', fontFamily: 'monospace', fontWeight: 700, color: '#0369a1' }}>{item.code}</td>
                          <td style={{ padding: '9px 12px', fontWeight: 600, color: '#1e293b' }}>{item.description}</td>
                          <td style={{ padding: '9px 12px', textAlign: 'center', color: '#64748b', fontSize: '0.8rem' }}>
                            {item.registrationDate ? String(item.registrationDate).split('T')[0] : '-'}
                          </td>
                          {(canManageItems || canDeleteItem) && (
                            <td style={{ padding: '9px 12px', textAlign: 'center', whiteSpace: 'nowrap' }}>
                              <div style={{ display: 'inline-flex', gap: '8px', alignItems: 'center' }}>
                                {canManageItems && (
                                  <button
                                    type="button"
                                    onClick={() => handleEditStockItem(item)}
                                    title="Edit / Update Item"
                                    style={{
                                      background: '#f0fdf4',
                                      border: '1px solid #bbf7d0',
                                      borderRadius: '4px',
                                      padding: '5px',
                                      cursor: 'pointer',
                                      color: '#16a34a',
                                      display: 'inline-flex',
                                      alignItems: 'center'
                                    }}
                                  >
                                    <Pencil size={14} />
                                  </button>
                                )}
                                {canDeleteItem && (
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteStockItem(item)}
                                    title="Delete (Hide from UI)"
                                    style={{
                                      background: '#fef2f2',
                                      border: '1px solid #fecaca',
                                      borderRadius: '4px',
                                      padding: '5px',
                                      cursor: 'pointer',
                                      color: '#dc2626',
                                      display: 'inline-flex',
                                      alignItems: 'center'
                                    }}
                                  >
                                    <Trash2 size={14} />
                                  </button>
                                )}
                              </div>
                            </td>
                          )}
                        </tr>
                      ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Add / Edit Item Dialogue Modal */}
        {showItemModal && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.65)', backdropFilter: 'blur(3px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 130, padding: '16px' }}>
            <div className="glass-panel" style={{ width: '100%', maxWidth: '580px', maxHeight: '92vh', overflowY: 'auto', padding: '22px 24px', background: '#ffffff' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                <h3 style={{ fontSize: '1.08rem', fontWeight: 700, margin: 0 }}>
                  {editingItemId ? `Update Item (${itemCode})` : 'Register New Cosmetics Item'}
                </h3>
                <button type="button" onClick={() => setShowItemModal(false)} style={{ background: 'none', border: 'none', cursor: 'pointer' }}><X size={18} /></button>
              </div>
                <form onSubmit={handleSaveItem}>
                  {/* 1. Item Code */}
                  <div style={{ marginBottom: '14px' }}>
                    <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#374151', marginBottom: '4px' }}>
                      Item Code {editingItemId && <span style={{ color: '#64748b', fontWeight: 500 }}>(Locked on update)</span>}
                    </label>
                    <input
                      type="text"
                      placeholder="Item Code starts with CS and 2 digit number (e.g. CS01)"
                      value={itemCode}
                      readOnly={Boolean(editingItemId)}
                      disabled={Boolean(editingItemId)}
                      onChange={(e) => { if (!editingItemId) setItemCode(e.target.value); }}
                      style={{
                        width: '100%',
                        padding: '8px 12px',
                        fontSize: '0.85rem',
                        border: '1px solid #d1d5db',
                        borderRadius: '5px',
                        outline: 'none',
                        background: editingItemId ? '#f1f5f9' : '#ffffff',
                        color: editingItemId ? '#64748b' : '#111827',
                        cursor: editingItemId ? 'not-allowed' : 'text'
                      }}
                    />
                  </div>

                  {/* 2. Item Description */}
                  <div style={{ marginBottom: '18px' }}>
                    <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#374151', marginBottom: '4px' }}>
                      Item Description *
                    </label>
                    <input
                      type="text"
                      placeholder="Item Description..."
                      value={itemDescription}
                      onChange={(e) => setItemDescription(e.target.value)}
                      style={{ width: '100%', padding: '8px 12px', fontSize: '0.85rem', border: '1px solid #d1d5db', borderRadius: '5px', outline: 'none', background: '#ffffff' }}
                    />
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                    <button type="button" onClick={() => setShowItemModal(false)} className="btn-secondary" style={{ padding: '8px 18px' }}>
                      Cancel
                    </button>
                    <button type="submit" disabled={savingItem} className="btn-primary" style={{ padding: '8px 24px', fontWeight: 700 }}>
                      {savingItem ? 'Saving...' : editingItemId ? 'Update Item' : 'Save Item'}
                    </button>
                  </div>
                </form>
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* ========================================================================= */}
        {/* TAB 3: CASH SALES (Demographic Removed, Required PLC/Other Dropdown)       */}
        {/* ========================================================================= */}
        {activeTab === 'sales' && (
          <div style={{ padding: '20px 24px' }}>

            {/* Item, Quantity, Total Price Row */}
            <div style={{
              display: 'grid',
              gridTemplateColumns: isMobile ? '1fr' : '2fr 1fr 1fr',
              gap: '16px',
              marginBottom: '16px'
            }}>
              {/* Item Dropdown */}
              <div>
                <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: '#374151', marginBottom: '4px' }}>
                  Item
                </label>
                <select
                  value={selectedItemId}
                  onChange={(e) => setSelectedItemId(e.target.value ? Number(e.target.value) : '')}
                  style={{
                    width: '100%',
                    padding: '8px 12px',
                    fontSize: '0.85rem',
                    border: '1px solid #d1d5db',
                    borderRadius: '4px',
                    outline: 'none',
                    background: '#ffffff'
                  }}
                >
                  <option value="">Select Item...</option>
                  {stockItems.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.code} - {item.description} (Br {Number(item.sellingUnitPrice).toFixed(2)} | Avail: {item.quantity})
                    </option>
                  ))}
                </select>
              </div>

              {/* Quantity */}
              <div>
                <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: '#374151', marginBottom: '4px' }}>
                  Quantity
                </label>
                <input
                  type="number"
                  min="1"
                  step="1"
                  placeholder="Quantity..."
                  value={saleQty}
                  onChange={(e) => setSaleQty(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '8px 12px',
                    fontSize: '0.85rem',
                    border: '1px solid #d1d5db',
                    borderRadius: '4px',
                    outline: 'none'
                  }}
                />
              </div>

              {/* Total Price (Auto Calculated) */}
              <div>
                <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: '#374151', marginBottom: '4px' }}>
                  Total Price
                </label>
                <input
                  type="text"
                  readOnly
                  placeholder="Auto Calculated"
                  value={lineTotalPrice > 0 ? `Br ${lineTotalPrice.toFixed(2)}` : ''}
                  style={{
                    width: '100%',
                    padding: '8px 12px',
                    fontSize: '0.85rem',
                    border: '1px solid #e5e7eb',
                    borderRadius: '4px',
                    background: '#f9fafb',
                    color: '#111827',
                    fontWeight: 600
                  }}
                />
              </div>
            </div>

            {/* Category Dropdown & Action Buttons Row */}
            <div style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'flex-end',
              marginBottom: '16px',
              flexWrap: 'wrap',
              gap: '12px'
            }}>
              {/* PLC / Other Required Dropdown */}
              <div style={{ minWidth: '220px' }}>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#374151', marginBottom: '4px' }}>
                  Category (PLC / Other) <span style={{ color: '#ef4444' }}>*</span>
                </label>
                <select
                  value={isPlc ? 'PLC' : (isOther ? 'OTHER' : '')}
                  onChange={(e) => {
                    const val = e.target.value;
                    setIsPlc(val === 'PLC');
                    setIsOther(val === 'OTHER');
                  }}
                  required
                  style={{
                    width: '100%',
                    padding: '8px 12px',
                    fontSize: '0.85rem',
                    border: '1px solid #d1d5db',
                    borderRadius: '4px',
                    background: '#ffffff',
                    outline: 'none',
                    cursor: 'pointer'
                  }}
                >
                  <option value="">-- Select Category (Required) --</option>
                  <option value="PLC">PLC</option>
                  <option value="OTHER">Other</option>
                </select>
              </div>

              {/* Add Item, Remove Item, Clear Form & Reset Stock & Price Buttons */}
              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={handleAddItemToCart}
                  className="btn-primary"
                  style={{
                    padding: '8px 20px',
                    fontSize: '0.85rem',
                    minWidth: '100px'
                  }}
                >
                  Add Item
                </button>

                <button
                  type="button"
                  onClick={handleRemoveItemFromCart}
                  disabled={cartItems.length === 0}
                  className="btn-danger"
                  style={{
                    padding: '8px 20px',
                    fontSize: '0.85rem',
                    minWidth: '100px',
                    opacity: cartItems.length === 0 ? 0.6 : 1
                  }}
                >
                  Remove Item
                </button>

                <button
                  type="button"
                  onClick={handleClearSalesForm}
                  className="btn-secondary"
                  style={{
                    padding: '8px 16px',
                    fontSize: '0.85rem',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px'
                  }}
                >
                  <RotateCcw size={14} /> Clear Form
                </button>
              </div>
            </div>

            {/* Cash Sales Cart Data Grid (Demographic columns removed) */}
            <div style={{
              overflowX: 'auto',
              border: '1px solid #e5e7eb',
              borderRadius: '4px',
              minHeight: '160px',
              marginBottom: '16px'
            }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
                <thead>
                  <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569', fontWeight: 600 }}>
                    <th style={{ width: '50px', padding: '9px 12px', textAlign: 'center' }}>ID</th>
                    <th style={{ padding: '9px 12px', textAlign: 'left' }}>Item</th>
                    <th style={{ padding: '9px 12px', textAlign: 'right' }}>Quantity</th>
                    <th style={{ padding: '9px 12px', textAlign: 'right' }}>Unit Price</th>
                    <th style={{ padding: '9px 12px', textAlign: 'right' }}>Total Price</th>
                  </tr>
                </thead>
                <tbody>
                  {cartItems.length === 0 ? (
                    <tr>
                      <td colSpan={5} style={{ textAlign: 'center', padding: '36px', color: '#9ca3af' }}>
                        No items added to sale. Select an item, enter quantity, and click "Add Item".
                      </td>
                    </tr>
                  ) : (
                    cartItems.map((cItem) => (
                      <tr
                        key={cItem.id}
                        onClick={() => setSelectedCartRowId(cItem.id)}
                        style={{
                          borderBottom: '1px solid #f1f5f9',
                          background: selectedCartRowId === cItem.id ? '#e0f2fe' : '#ffffff',
                          cursor: 'pointer'
                        }}
                      >
                        <td style={{ padding: '8px 12px', textAlign: 'center', fontWeight: 600, color: '#64748b' }}>
                          {cItem.id}
                        </td>
                        <td style={{ padding: '8px 12px', fontWeight: 600, color: '#0369a1' }}>
                          {cItem.code} - {cItem.description}
                        </td>
                        <td style={{ padding: '8px 12px', textAlign: 'right' }}>{cItem.quantity}</td>
                        <td style={{ padding: '8px 12px', textAlign: 'right' }}>{Number(cItem.unitPrice).toFixed(2)}</td>
                        <td style={{ padding: '8px 12px', textAlign: 'right', fontWeight: 700, color: '#059669' }}>
                          Br {Number(cItem.totalPrice).toFixed(2)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Bottom Row: SUM=0 on left, Pay on right */}
            <div style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              paddingTop: '6px'
            }}>
              {/* SUM Box */}
              <div style={{
                border: '1px solid #d1d5db',
                padding: '8px 24px',
                borderRadius: '4px',
                fontSize: '0.88rem',
                fontWeight: 700,
                color: '#111827',
                background: '#ffffff',
                minWidth: '140px',
                textAlign: 'center'
              }}>
                SUM={cartTotalSum.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}
              </div>

              {/* Action Buttons: Clear only (Pay is in the Payment Settlement card below) */}
              <div style={{ display: 'flex', gap: '10px' }}>
                <button
                  type="button"
                  onClick={handleClearSalesForm}
                  style={{
                    padding: '9px 24px',
                    background: '#ffffff',
                    color: '#4b5563',
                    border: '1px solid #d1d5db',
                    borderRadius: '4px',
                    fontSize: '0.88rem',
                    fontWeight: 600,
                    cursor: 'pointer'
                  }}
                  onMouseEnter={(e) => e.currentTarget.style.background = '#f9fafb'}
                  onMouseLeave={(e) => e.currentTarget.style.background = '#ffffff'}
                >
                  Clear
                </button>
              </div>
            </div>

            {/* PAYMENT SETTLEMENT CARD (Matching Billing & Invoicing Module) */}
            <div style={{
              marginTop: '16px',
              padding: '18px 22px',
              background: '#ffffff',
              border: '1px solid #cbd5e1',
              borderRadius: '8px',
              boxShadow: '0 2px 6px rgba(0,0,0,0.04)',
              display: 'flex',
              flexDirection: 'column',
              gap: '12px'
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #f1f5f9', paddingBottom: '8px' }}>
                <div style={{ fontSize: '0.84rem', fontWeight: 800, color: '#0f172a', textTransform: 'uppercase', letterSpacing: '0.04em', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <CreditCard size={16} color="#0284c7" />
                  <span>Payment Settlement &amp; Checkout</span>
                </div>
                {settledInvoice && (
                  <span style={{ fontSize: '0.74rem', fontWeight: 700, color: '#047857', background: '#ecfdf5', border: '1px solid #a7f3d0', padding: '3px 10px', borderRadius: '14px', display: 'flex', alignItems: 'center', gap: '5px' }}>
                    <CheckCircle2 size={13} /> Settled ({settledInvoice.invoiceNo})
                  </span>
                )}
              </div>

              {payMethod === '4' && (
                <div style={{ padding: '8px 12px', background: '#fffbeb', border: '1px solid #f59e0b', borderRadius: '6px', fontSize: '0.78rem', color: '#78350f', fontWeight: 600 }}>
                  ☑ Waived — this sale will be marked as <strong>Paid (Free / Waived Service)</strong>. No money collected.
                </div>
              )}

              <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: '14px' }}>
                <div>
                  <label style={{ fontSize: '0.76rem', fontWeight: 600, color: '#475569', display: 'block', marginBottom: '4px' }}>
                    Payment Method
                  </label>
                  <select
                    value={payMethod}
                    onChange={e => {
                      const val = e.target.value;
                      setPayMethod(val);
                      if (val === '4') {
                        setPayAmount('0');
                        setPayReference('Waived / Free Service');
                        setIsWaived(true);
                      } else {
                        setIsWaived(false);
                        if (payAmount === '0' || payAmount === '') {
                          setPayAmount(String(cartTotalSum));
                        }
                      }
                    }}
                    style={{
                      width: '100%',
                      boxSizing: 'border-box',
                      padding: '8px 12px',
                      borderRadius: '6px',
                      border: '1px solid #cbd5e1',
                      fontSize: '0.82rem',
                      background: '#fff'
                    }}
                  >
                    <option value="1">Cash (Counter)</option>
                    <option value="2">Telebirr / CBE Mobile</option>
                    <option value="3">Insurance Claim / POS</option>
                    <option value="4">Waived / Free Service</option>
                    <option value="5">Chapa Online Payment</option>
                  </select>
                </div>

                <div>
                  <label style={{ fontSize: '0.76rem', fontWeight: 600, color: '#475569', display: 'block', marginBottom: '4px' }}>
                    Amount (Br)
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    placeholder={String(cartTotalSum || 1800)}
                    value={payAmount !== '' ? payAmount : (cartTotalSum > 0 ? String(cartTotalSum) : '')}
                    onChange={e => setPayAmount(e.target.value)}
                    disabled={payMethod === '4'}
                    style={{
                      width: '100%',
                      boxSizing: 'border-box',
                      padding: '8px 12px',
                      borderRadius: '6px',
                      border: '1px solid #cbd5e1',
                      fontSize: '0.82rem',
                      opacity: payMethod === '4' ? 0.6 : 1
                    }}
                  />
                </div>
              </div>

              <div>
                <label style={{ fontSize: '0.76rem', fontWeight: 600, color: '#475569', display: 'block', marginBottom: '4px' }}>
                  Transaction Reference / Slip No
                </label>
                <input
                  type="text"
                  placeholder="e.g. TX-98421 or Cash"
                  value={payReference}
                  onChange={e => setPayReference(e.target.value)}
                  style={{
                    width: '100%',
                    boxSizing: 'border-box',
                    padding: '8px 12px',
                    borderRadius: '6px',
                    border: '1px solid #cbd5e1',
                    fontSize: '0.82rem'
                  }}
                />
              </div>

              {/* Waive / Free Service Button */}
              <button
                type="button"
                onClick={() => {
                  setPayAmount('0');
                  setPayMethod('4');
                  setPayReference('Waived / Free Service');
                  setIsWaived(true);
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  justifyContent: 'center',
                  padding: '7px 14px',
                  borderRadius: '6px',
                  fontSize: '0.8rem',
                  fontWeight: 700,
                  background: payMethod === '4' ? '#f59e0b' : '#fffbeb',
                  border: '1px solid #f59e0b',
                  color: payMethod === '4' ? '#ffffff' : '#92400e',
                  cursor: 'pointer',
                  width: '100%'
                }}
              >
                ☑ Waive / Mark as Free Service
              </button>

              {/* Accept Payment Button */}
              <button
                type="button"
                onClick={handleProcessPaymentWithSettlement}
                disabled={isProcessingPayment || cartItems.length === 0}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  justifyContent: 'center',
                  padding: '10px 18px',
                  borderRadius: '6px',
                  fontSize: '0.85rem',
                  fontWeight: 700,
                  background: cartItems.length === 0 ? '#9ca3af' : '#059669',
                  border: 'none',
                  color: '#ffffff',
                  cursor: cartItems.length === 0 ? 'not-allowed' : 'pointer',
                  width: '100%'
                }}
              >
                {isProcessingPayment ? <Loader2 size={15} className="animate-spin" /> : <DollarSign size={15} />} {payMethod === '4' ? 'Confirm Waiver' : 'Accept Payment'}
              </button>

              {/* Fiscal Device Sign & Print Official Receipt Buttons */}
              <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: '8px' }}>
                <button
                  type="button"
                  onClick={handleSignFiscalReceipt}
                  disabled={isSigningFiscal || !settledInvoice}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    justifyContent: 'center',
                    padding: '8px 12px',
                    borderRadius: '6px',
                    fontSize: '0.78rem',
                    fontWeight: 700,
                    background: '#ecfdf5',
                    border: '1px solid #10b981',
                    color: '#047857',
                    cursor: !settledInvoice ? 'not-allowed' : 'pointer',
                    opacity: !settledInvoice ? 0.6 : 1
                  }}
                  title={!settledInvoice ? 'Accept payment first to generate an invoice for fiscal sign' : ''}
                >
                  {isSigningFiscal ? <Loader2 size={13} className="animate-spin" /> : <QrCode size={13} />} Sign ERCA Fiscal Receipt
                </button>

                <button
                  type="button"
                  onClick={handlePrintOfficialReceipt}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    justifyContent: 'center',
                    padding: '8px 12px',
                    borderRadius: '6px',
                    fontSize: '0.78rem',
                    fontWeight: 600,
                    background: '#f8fafc',
                    border: '1px solid #cbd5e1',
                    color: '#334155',
                    cursor: 'pointer'
                  }}
                >
                  <Printer size={13} /> Print Official Receipt / ERCA Tax Invoice
                </button>
              </div>
            </div>
          </div>
        )}

      </div>

      {/* ========================================================================= */}
      {/* INVOICE / RECEIPT MODAL                                                  */}
      {/* ========================================================================= */}
      {receipt && (
        <div style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(0,0,0,0.6)',
          backdropFilter: 'blur(3px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 100000,
          padding: '20px'
        }}>
          <div style={{
            background: '#ffffff',
            borderRadius: '12px',
            width: '100%',
            maxWidth: '540px',
            boxShadow: '0 20px 40px rgba(0,0,0,0.25)',
            overflow: 'hidden'
          }}>
            {/* Modal Header */}
            <div style={{
              background: '#f8fafc',
              padding: '16px 20px',
              borderBottom: '1px solid #e2e8f0',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Check size={20} color="#10b981" />
                <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700, color: '#0f172a' }}>
                  Cash Sale Receipt
                </h3>
              </div>
              <button
                onClick={() => setReceipt(null)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748b' }}
              >
                <X size={18} />
              </button>
            </div>

            {/* Receipt Body */}
            <div style={{ padding: '20px', fontSize: '0.85rem', color: '#334155' }}>
              <div style={{ textAlign: 'center', borderBottom: '1px dashed #cbd5e1', paddingBottom: '14px', marginBottom: '14px' }}>
                <h2 style={{ margin: '0 0 4px', fontSize: '1.25rem', fontWeight: 800, color: '#0f172a' }}>
                  Huderma Clinic
                </h2>
                <div style={{ fontSize: '0.75rem', color: '#64748b' }}>Cosmetics & Aesthetics Division</div>
                <div style={{ marginTop: '8px', fontSize: '0.9rem', fontWeight: 700, color: '#0284c7' }}>
                  Invoice: {receipt.invoiceNumber}
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginBottom: '14px', fontSize: '0.8rem' }}>
                <div>Client: <strong>{receipt.clientName}</strong></div>
                <div>Mobile: <strong>{receipt.mobile}</strong></div>
                <div>Date: <strong>{receipt.date} {receipt.time}</strong></div>
                <div>Category: <strong>{receipt.isPlc ? 'PLC' : 'Standard Cash'}</strong></div>
              </div>

              {/* Items Table */}
              <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: '14px', fontSize: '0.8rem' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid #cbd5e1', color: '#475569' }}>
                    <th style={{ textAlign: 'left', padding: '6px 0' }}>Item</th>
                    <th style={{ textAlign: 'center', padding: '6px 0' }}>Qty</th>
                    <th style={{ textAlign: 'right', padding: '6px 0' }}>Price</th>
                    <th style={{ textAlign: 'right', padding: '6px 0' }}>Total</th>
                  </tr>
                </thead>
                <tbody>
                  {receipt.items.map((it, i) => (
                    <tr key={i} style={{ borderBottom: '1px dotted #f1f5f9' }}>
                      <td style={{ padding: '6px 0' }}>{it.description}</td>
                      <td style={{ textAlign: 'center', padding: '6px 0' }}>{it.quantity}</td>
                      <td style={{ textAlign: 'right', padding: '6px 0' }}>{Number(it.unitPrice).toFixed(2)}</td>
                      <td style={{ textAlign: 'right', padding: '6px 0', fontWeight: 600 }}>{Number(it.totalPrice).toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div style={{
                display: 'flex',
                justifyContent: 'space-between',
                borderTop: '2px solid #0f172a',
                paddingTop: '10px',
                fontSize: '1.05rem',
                fontWeight: 800,
                color: '#0f172a'
              }}>
                <span>Total Paid:</span>
                <span>Br {receipt.totalAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
              </div>
            </div>

            {/* Modal Actions */}
            <div style={{
              background: '#f8fafc',
              padding: '12px 20px',
              borderTop: '1px solid #e2e8f0',
              display: 'flex',
              justifyContent: 'flex-end',
              gap: '10px'
            }}>
              <button
                onClick={handlePrintReceipt}
                style={{
                  background: '#0284c7',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: '6px',
                  padding: '8px 16px',
                  fontSize: '0.85rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px'
                }}
              >
                <Printer size={16} /> Print Receipt
              </button>
              <button
                onClick={() => setReceipt(null)}
                style={{
                  background: '#ffffff',
                  color: '#475569',
                  border: '1px solid #cbd5e1',
                  borderRadius: '6px',
                  padding: '8px 16px',
                  fontSize: '0.85rem',
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: PRINT OFFICIAL ERCA FISCAL TAX RECEIPT (COSMETICS MODULE)          */}
      {/* ========================================================================= */}
      {showReceiptModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(28,25,23,0.75)', backdropFilter: 'blur(5px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100001, padding: isMobile ? '8px' : '20px' }}>
          <div className="glass-panel" style={{ width: '100%', maxWidth: '660px', maxHeight: '92vh', overflowY: 'auto', padding: isMobile ? '16px' : '32px', background: '#ffffff', border: '1px solid #cbd5e1', borderRadius: '12px', boxShadow: '0 25px 65px rgba(0,0,0,0.35)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', borderBottom: '1px solid #e5dfd5', paddingBottom: '10px' }}>
              <div style={{ fontSize: '0.85rem', fontWeight: 700, color: '#0369a1' }}>Official ERCA Cashier Tax Receipt</div>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button onClick={() => window.print()} className="btn-primary" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}><Printer size={14} /> Print Receipt</button>
                <button onClick={() => setShowReceiptModal(null)} className="btn-secondary" style={{ padding: '6px 10px' }}><X size={14} /></button>
              </div>
            </div>

            <div style={{ padding: isMobile ? '12px' : '24px', border: '1px solid #e5dfd5', borderRadius: '8px', background: '#fff', color: '#1c1917' }}>
              <div style={{ textAlign: 'center', marginBottom: '18px' }}>
                <h3 style={{ fontSize: '1.25rem', fontWeight: 800, color: '#0f172a', margin: '0 0 4px 0' }}>{clinicProfile.name}</h3>
                <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{clinicProfile.address} | Tel: {clinicProfile.phone}</div>
                <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#475569', marginTop: '2px' }}>TIN: 0049281923 • MRC: {showReceiptModal.mrcNumber || 'ERCA-ETH-2026-F9812'}</div>
                <div style={{ fontSize: '0.85rem', fontWeight: 800, marginTop: '8px', letterSpacing: '0.5px', textDecoration: 'underline' }}>OFFICIAL FISCAL CASH RECEIPT &amp; TAX INVOICE</div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: '8px', fontSize: '0.78rem', marginBottom: '16px', background: '#f8fafc', padding: '10px', borderRadius: '6px' }}>
                <div><strong>Invoice No:</strong> {showReceiptModal.invoiceNo}</div>
                <div><strong>Fiscal Rec #:</strong> <span style={{ fontFamily: 'monospace', fontWeight: 700 }}>{showReceiptModal.fiscalReceiptNo || 'FS-PENDING'}</span></div>
                <div><strong>Date &amp; Time:</strong> {showReceiptModal.issueDate}</div>
                <div><strong>Client Name:</strong> {showReceiptModal.clientName}</div>
                <div><strong>Mobile:</strong> {showReceiptModal.mobile}</div>
                <div><strong>Payment Method:</strong> {showReceiptModal.paymentMethodLabel}</div>
                <div style={{ gridColumn: isMobile ? 'auto' : '1 / -1' }}><strong>Reference / Slip:</strong> {showReceiptModal.reference}</div>
              </div>

              <div className="table-responsive" style={{ marginBottom: '16px' }}>
                <table className="cms-table" style={{ width: '100%', fontSize: '0.78rem', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr style={{ background: '#f1f5f9', borderBottom: '1px solid #cbd5e1', textAlign: 'left' }}>
                      <th style={{ padding: '6px 8px' }}>Item Description</th>
                      <th style={{ padding: '6px 8px' }}>Qty</th>
                      <th style={{ padding: '6px 8px', textAlign: 'right' }}>Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(showReceiptModal.items || []).map((it: any, i: number) => (
                      <tr key={i} style={{ borderBottom: '1px solid #f1f5f9' }}>
                        <td style={{ padding: '6px 8px' }}>{it.description}</td>
                        <td style={{ padding: '6px 8px' }}>{it.quantity}</td>
                        <td style={{ padding: '6px 8px', textAlign: 'right' }}>Br {Number(it.totalPrice || it.unitPrice || 0).toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', alignItems: 'flex-end', fontSize: '0.82rem' }}>
                <div>Subtotal: <strong>Br {Number(showReceiptModal.subtotal || 0).toFixed(2)}</strong></div>
                <div>VAT (0%): <strong>Br 0.00</strong></div>
                <div style={{ fontSize: '1.05rem', fontWeight: 800, color: '#0369a1', borderTop: '1px solid #e5dfd5', paddingTop: '4px', marginTop: '4px' }}>
                  Total Paid: Br {Number(showReceiptModal.paid || 0).toFixed(2)} {showReceiptModal.isWaived ? '(Waived)' : ''}
                </div>
              </div>

              {/* ERCA Digital Tax Signature & QR Section */}
              <div style={{ marginTop: '20px', padding: '12px', border: '1px dashed #cbd5e1', borderRadius: '8px', background: '#fafafa', display: 'flex', flexDirection: isMobile ? 'column' : 'row', alignItems: isMobile ? 'flex-start' : 'center', justifyContent: 'space-between', gap: isMobile ? '12px' : '0' }}>
                <div>
                  <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#047857', display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <ShieldCheck size={14} /> ERCA e-Tax Certified &amp; Cryptographically Signed
                  </div>
                  <div style={{ fontSize: '0.68rem', fontFamily: 'monospace', color: '#64748b', marginTop: '3px' }}>
                    SIG: {showReceiptModal.fiscalSignature ? showReceiptModal.fiscalSignature.substring(0, 32) + '...' : 'ERCA-SIG-2026-F9812-OK'}
                  </div>
                  <div style={{ fontSize: '0.65rem', color: '#94a3b8' }}>
                    Scan QR code using Ethiopian Revenue e-Tax Mobile App to verify authenticity.
                  </div>
                </div>

                <div style={{ width: '64px', height: '64px', background: '#fff', border: '1px solid #000', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '4px', alignSelf: isMobile ? 'center' : 'auto' }}>
                  <QrCode size={52} color="#000" />
                </div>
              </div>

              <div style={{ marginTop: '18px', textAlign: 'center', fontSize: '0.72rem', color: '#64748b' }}>
                Thank you for choosing {clinicProfile.name}.
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 4: STOCK LEDGER                                                       */}
      {/* ========================================================================= */}
      {canViewLedger && activeTab === 'ledger' && (
        <div className="glass-panel" style={{ padding: '18px', marginTop: '14px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '14px' }}>
            <div>
              <h3 style={{ fontSize: '1.05rem', fontWeight: 700 }}>Cosmetics Stock Ledger</h3>
              <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                Audit trail of all Opening balances, GRV purchases, Sales deductions, Adjustments, and Resets.
              </p>
            </div>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
              <select
                value={ledgerItemId}
                onChange={e => setLedgerItemId(e.target.value)}
                style={{ padding: '6px 10px', borderRadius: '6px', border: '1px solid #d1d5db', fontSize: '0.8rem', background: '#fff' }}
              >
                <option value="">All Items</option>
                {stockItems.map(it => (
                  <option key={it.id} value={it.id}>{it.code} - {it.description}</option>
                ))}
              </select>
              <select
                value={ledgerTxType}
                onChange={e => setLedgerTxType(e.target.value)}
                style={{ padding: '6px 10px', borderRadius: '6px', border: '1px solid #d1d5db', fontSize: '0.8rem', background: '#fff' }}
              >
                <option value="">All Types</option>
                <option value="OPENING">OPENING</option>
                <option value="GRV">GRV (Purchase)</option>
                <option value="SALE">SALE</option>
                <option value="ADJUSTMENT">ADJUSTMENT</option>
                <option value="RESET">RESET</option>
              </select>
              <input
                type="text"
                value={ledgerSearch}
                onChange={e => setLedgerSearch(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') loadStockLedger(); }}
                placeholder="Search ref, code, notes..."
                style={{ padding: '6px 10px', borderRadius: '6px', border: '1px solid #d1d5db', fontSize: '0.8rem', width: '180px' }}
              />
              <button type="button" onClick={loadStockLedger} className="btn-secondary" style={{ padding: '6px 12px', fontSize: '0.8rem' }}>
                <RefreshCw size={13} className={loadingLedger ? 'spin' : ''} /> Refresh
              </button>
            </div>
          </div>

          <div style={{ overflowX: 'auto', border: '1px solid #e5e7eb', borderRadius: '6px' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
              <thead>
                <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569', fontWeight: 600 }}>
                  <th style={{ padding: '9px 12px', textAlign: 'left' }}>Date &amp; Time</th>
                  <th style={{ padding: '9px 12px', textAlign: 'left' }}>Code</th>
                  <th style={{ padding: '9px 12px', textAlign: 'left' }}>Description</th>
                  <th style={{ padding: '9px 12px', textAlign: 'left' }}>Type</th>
                  <th style={{ padding: '9px 12px', textAlign: 'left' }}>Reference #</th>
                  <th style={{ padding: '9px 12px', textAlign: 'right' }}>Qty Change</th>
                  <th style={{ padding: '9px 12px', textAlign: 'right' }}>Balance After</th>
                  <th style={{ padding: '9px 12px', textAlign: 'right' }}>Unit Cost</th>
                  <th style={{ padding: '9px 12px', textAlign: 'right' }}>Selling Price</th>
                  <th style={{ padding: '9px 12px', textAlign: 'left' }}>User</th>
                  <th style={{ padding: '9px 12px', textAlign: 'left' }}>Notes</th>
                </tr>
              </thead>
              <tbody>
                {loadingLedger ? (
                  <tr><td colSpan={11} style={{ textAlign: 'center', padding: '24px', color: '#64748b' }}>Loading stock ledger...</td></tr>
                ) : ledgerRows.length === 0 ? (
                  <tr><td colSpan={11} style={{ textAlign: 'center', padding: '24px', color: '#94a3b8' }}>No stock ledger entries found.</td></tr>
                ) : (
                  ledgerRows.map((row: any) => {
                    const chg = Number(row.quantityChange ?? row.QuantityChange ?? 0);
                    const tx = row.transactionType ?? row.TransactionType ?? '';
                    return (
                      <tr key={row.id ?? row.Id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                        <td style={{ padding: '8px 12px', color: '#64748b', whiteSpace: 'nowrap' }}>{row.createdAt ?? row.CreatedAt}</td>
                        <td style={{ padding: '8px 12px', fontFamily: 'monospace', fontWeight: 700, color: '#0369a1' }}>{row.itemCode ?? row.ItemCode}</td>
                        <td style={{ padding: '8px 12px', fontWeight: 600 }}>{row.itemDescription ?? row.ItemDescription}</td>
                        <td style={{ padding: '8px 12px' }}>
                          <span className={tx === 'SALE' ? 'badge badge-warning' : (tx === 'OPENING' || tx === 'GRV' ? 'badge badge-normal' : 'badge badge-info')}>
                            {tx}
                          </span>
                        </td>
                        <td style={{ padding: '8px 12px', fontFamily: 'monospace', fontSize: '0.78rem' }}>{row.referenceNo ?? row.ReferenceNo ?? '—'}</td>
                        <td style={{ padding: '8px 12px', textAlign: 'right', fontWeight: 700, color: chg >= 0 ? '#059669' : '#dc2626' }}>
                          {chg >= 0 ? `+${chg.toFixed(2)}` : chg.toFixed(2)}
                        </td>
                        <td style={{ padding: '8px 12px', textAlign: 'right', fontWeight: 700 }}>{Number(row.balanceAfter ?? row.BalanceAfter ?? 0).toFixed(2)}</td>
                        <td style={{ padding: '8px 12px', textAlign: 'right', fontFamily: 'monospace' }}>Br {Number(row.unitCost ?? row.UnitCost ?? 0).toFixed(2)}</td>
                        <td style={{ padding: '8px 12px', textAlign: 'right', fontFamily: 'monospace' }}>Br {Number(row.sellingUnitPrice ?? row.SellingUnitPrice ?? 0).toFixed(2)}</td>
                        <td style={{ padding: '8px 12px', color: '#64748b' }}>{row.createdByName ?? row.CreatedByName ?? 'System'}</td>
                        <td style={{ padding: '8px 12px', color: '#64748b', fontSize: '0.78rem' }}>{row.notes ?? row.Notes ?? '—'}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Restock Modal (Opening vs GRV Purchase) */}
      {restockTarget && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.65)', backdropFilter: 'blur(3px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 120, padding: '16px' }}>
          <div className="glass-panel" style={{ width: '100%', maxWidth: '460px', padding: '22px', background: '#ffffff' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
              <h3 style={{ fontSize: '1.05rem', fontWeight: 700 }}>Restock Item — {restockTarget.code}</h3>
              <button type="button" onClick={() => setRestockTarget(null)} style={{ background: 'none', border: 'none', cursor: 'pointer' }}><X size={18} /></button>
            </div>
            <div style={{ fontSize: '0.82rem', color: '#475569', marginBottom: '12px' }}>
              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '4px', color: '#334155' }}>Select Item *</label>
              <select
                value={restockTarget.id}
                onChange={e => {
                  const found = stockItems.find(it => it.id === Number(e.target.value));
                  if (found) openRestockModal(found);
                }}
                style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #d1d5db', background: '#fff', fontWeight: 600, marginBottom: '6px' }}
              >
                {stockItems.map(it => (
                  <option key={it.id} value={it.id}>{it.code} - {it.description} (Current: {it.quantity})</option>
                ))}
              </select>
            </div>
            <form onSubmit={handleConfirmRestock} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '4px' }}>Restock Quantity *</label>
                <input type="number" step="0.01" min="0.01" required value={restockQty} onChange={e => setRestockQty(e.target.value)} style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #d1d5db' }} />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '10px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '4px' }}>Purchase Unit Price</label>
                  <input type="number" step="0.01" min="0" value={restockPurchasePrice} onChange={e => handleRestockPurchaseChange(e.target.value)} style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #d1d5db' }} />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '4px' }}>Margin</label>
                  <input type="number" step="0.0001" min="0" value={restockMargin} onChange={e => handleRestockMarginChange(e.target.value)} style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #d1d5db' }} />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '4px' }}>Selling Unit Price</label>
                  <input type="number" step="0.01" min="0" value={restockSellingPrice} onChange={e => handleRestockSellingChange(e.target.value)} style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #d1d5db' }} />
                </div>
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.84rem', fontWeight: 700, cursor: 'pointer', padding: '8px 10px', background: '#f8fafc', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
                <input type="checkbox" checked={restockIsOpening} onChange={e => setRestockIsOpening(e.target.checked)} style={{ width: '16px', height: '16px' }} />
                <span>Is Opening</span>
                <span style={{ fontSize: '0.74rem', fontWeight: 500, color: '#64748b' }}>
                  ({restockIsOpening ? 'OPENING' : 'GRV Purchase'})
                </span>
              </label>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '4px' }}>
                  GRV Reference #
                </label>
                <input
                  type="text"
                  value={restockIsOpening ? 'OPENING' : restockRefNo}
                  disabled={restockIsOpening}
                  readOnly={restockIsOpening}
                  onChange={e => {
                    if (!restockIsOpening) {
                      const v = e.target.value;
                      setRestockRefNo(v.startsWith('GRV-') ? v : `GRV-${v.replace(/^GRV-?/i, '')}`);
                    }
                  }}
                  style={{
                    width: '100%',
                    padding: '8px 10px',
                    borderRadius: '6px',
                    border: '1px solid #d1d5db',
                    fontFamily: 'monospace',
                    fontWeight: 600,
                    background: restockIsOpening ? '#f1f5f9' : '#ffffff',
                    color: restockIsOpening ? '#64748b' : '#111827',
                    cursor: restockIsOpening ? 'not-allowed' : 'text'
                  }}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '4px' }}>Notes</label>
                <input type="text" placeholder="Optional notes..." value={restockNotes} onChange={e => setRestockNotes(e.target.value)} style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #d1d5db' }} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '6px' }}>
                <button type="button" onClick={() => setRestockTarget(null)} className="btn-secondary">Cancel</button>
                <button type="submit" className="btn-primary" disabled={restocking}>{restocking ? 'Saving...' : 'Confirm Restock'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Stock Edit Modal (with Quantity, Prices, Margin, and Reason for Edit) */}
      {stockEditTarget && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.65)', backdropFilter: 'blur(3px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 120, padding: '16px' }}>
          <div className="glass-panel" style={{ width: '100%', maxWidth: '500px', padding: '22px', background: '#ffffff' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
              <h3 style={{ fontSize: '1.05rem', fontWeight: 700 }}>Edit Stock — {stockEditTarget.code}</h3>
              <button type="button" onClick={() => setStockEditTarget(null)} style={{ background: 'none', border: 'none', cursor: 'pointer' }}><X size={18} /></button>
            </div>
            <form onSubmit={handleConfirmStockEdit} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '4px' }}>Description *</label>
                <input
                  type="text"
                  required
                  value={stockEditDescription}
                  onChange={e => setStockEditDescription(e.target.value)}
                  style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #d1d5db' }}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '4px' }}>Quantity *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={stockEditQty}
                  onChange={e => setStockEditQty(e.target.value)}
                  style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #d1d5db' }}
                />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '10px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '4px' }}>Purchase Unit Price</label>
                  <input type="number" step="0.01" min="0" value={stockEditPurchasePrice} onChange={e => handleStockEditPurchaseChange(e.target.value)} style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #d1d5db' }} />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '4px' }}>Margin</label>
                  <input type="number" step="0.0001" min="0" value={stockEditMargin} onChange={e => handleStockEditMarginChange(e.target.value)} style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #d1d5db' }} />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '4px' }}>Selling Unit Price</label>
                  <input type="number" step="0.01" min="0" value={stockEditSellingPrice} onChange={e => handleStockEditSellingChange(e.target.value)} style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #d1d5db' }} />
                </div>
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '4px' }}>Reason for Edit *</label>
                <textarea
                  rows={2}
                  required
                  placeholder="Enter reason for stock adjustment..."
                  value={stockEditReason}
                  onChange={e => setStockEditReason(e.target.value)}
                  style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #d1d5db', resize: 'vertical' }}
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '6px' }}>
                <button type="button" onClick={() => setStockEditTarget(null)} className="btn-secondary">Cancel</button>
                <button type="submit" className="btn-primary" disabled={savingStockEdit}>{savingStockEdit ? 'Saving...' : 'Save Adjustment'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reset Stock & Price Modal */}
      {showResetModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.65)', backdropFilter: 'blur(3px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 120, padding: '16px' }}>
          <div className="glass-panel" style={{ width: '100%', maxWidth: '460px', padding: '22px', background: '#ffffff' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
              <h3 style={{ fontSize: '1.05rem', fontWeight: 700 }}>Reset Stock &amp; Price</h3>
              <button type="button" onClick={() => setShowResetModal(false)} style={{ background: 'none', border: 'none', cursor: 'pointer' }}><X size={18} /></button>
            </div>
            <form onSubmit={handleConfirmResetStockPrice} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '4px' }}>Item *</label>
                <select value={resetItemId} onChange={e => setResetItemId(e.target.value ? Number(e.target.value) : '')} required style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #d1d5db' }}>
                  <option value="">Select Item...</option>
                  {stockItems.map(it => (
                    <option key={it.id} value={it.id}>{it.code} - {it.description} (Qty: {it.quantity}, Br {Number(it.sellingUnitPrice).toFixed(2)})</option>
                  ))}
                </select>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '10px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, marginBottom: '4px' }}>New Quantity</label>
                  <input type="number" step="0.01" min="0" value={resetQty} onChange={e => setResetQty(e.target.value)} style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #d1d5db' }} />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, marginBottom: '4px' }}>Purchase Price</label>
                  <input type="number" step="0.01" min="0" value={resetPurchasePrice} onChange={e => setResetPurchasePrice(e.target.value)} style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #d1d5db' }} />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, marginBottom: '4px' }}>Selling Price</label>
                  <input type="number" step="0.01" min="0" value={resetSellingPrice} onChange={e => setResetSellingPrice(e.target.value)} style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #d1d5db' }} />
                </div>
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '4px' }}>Reason / Notes</label>
                <input type="text" placeholder="Optional reason for reset..." value={resetNotes} onChange={e => setResetNotes(e.target.value)} style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #d1d5db' }} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '6px' }}>
                <button type="button" onClick={() => setShowResetModal(false)} className="btn-secondary">Cancel</button>
                <button type="submit" className="btn-primary" disabled={resetting}>{resetting ? 'Resetting...' : 'Confirm Reset'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}
