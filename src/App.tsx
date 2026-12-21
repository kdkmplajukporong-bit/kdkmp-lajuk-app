import React, { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import {
  CheckCircle2,
  ClipboardCheck,
  Eye,
  Info,
  Layers,
  LayoutDashboard,
  LogOut,
  Package,
  ShoppingBag,
  Store,
  UserCircle2,
  Volume2,
  VolumeX,
  Wallet,
  XCircle,
} from 'lucide-react';
import { AccountModal } from './components/AccountModal';
import { BarcodePrintModal } from './components/BarcodePrintModal';
import { BarcodeScannerModal } from './components/BarcodeScannerModal';
import { CashClosingView } from './components/CashClosingView';
import { CategoriesView } from './components/CategoriesView';
import { DashboardView } from './components/DashboardView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { EmailVerificationView, LoginView } from './components/LoginView';
import { GoodsReceiptView } from './components/GoodsReceiptView';
import { ProductFormModal } from './components/ProductFormModal';
import { ProductsView } from './components/ProductsView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { SalesView } from './components/SalesView';
import { auth } from './firebase';
import { isEmailAllowed, UNAUTHORIZED_EMAIL_MESSAGE } from './config/allowedEmails';
import { ImportedProductRow } from './lib/excelUtils';
import {
  checkIsStoreAuthorized,
  createCategory,
  createProduct,
  deleteCategory,
  deleteProduct,
  deleteSale,
  ensureUserProfileAndCategories,
  importProductsBatch,
  ProductInput,
  recordSaleBatch,
  RecordSaleOptions,
  subscribeCategories,
  subscribeProducts,
  subscribeSales,
  updateCategory,
  updateProduct,
} from './services/storeService';
import {
  DEACTIVATED_ACCOUNT_MESSAGE,
  getMyAccountAccess,
  subscribeMyAccountAccess,
} from './services/accountService';
import {
  bicara,
  cancelPreviewSpeech,
  formatPreviewVisitorName,
  getIndonesianVoiceOptions,
  getSelectedPreviewVoiceUri,
  hasPreviewWelcomeSpoken,
  isPreviewVoiceMuted,
  isSpeechSupported,
  markPreviewWelcomeSpoken,
  PreviewVoiceOption,
  resetPreviewSpeechSession,
  setPreviewVoiceMuted,
  setSelectedPreviewVoiceUri,
} from './lib/previewSpeech';
import {
  clearPreviewName,
  getSavedPreviewName,
} from './services/previewService';
import { subscribeCashClosings } from './services/cashClosingService';
import { subscribeGoodsReceipts } from './services/goodsReceiptService';
import {
  AccountAccess,
  ADMIN_EMAIL,
  CashClosing,
  Category,
  GoodsReceipt,
  Product,
  Sale,
  StockSource,
  TabId,
  ToastMessage,
  UserRole,
} from './types';

function AppContent() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [accountAccess, setAccountAccess] = useState<AccountAccess | null>(null);
  const [previewName, setPreviewName] = useState<string>(() =>
    formatPreviewVisitorName(getSavedPreviewName())
  );
  const [previewVoiceMuted, setPreviewVoiceMutedState] = useState<boolean>(() =>
    isPreviewVoiceMuted()
  );
  const [indonesianVoices, setIndonesianVoices] = useState<PreviewVoiceOption[]>([]);
  const [noIndonesianVoice, setNoIndonesianVoice] = useState(false);
  const [selectedVoiceUri, setSelectedVoiceUri] = useState<string>(() =>
    getSelectedPreviewVoiceUri()
  );
  const speechSupported = isSpeechSupported();
  const [accessDeniedMessage, setAccessDeniedMessage] = useState<string | null>(null);
  const [isStoreAuthorized, setIsStoreAuthorized] = useState(false);
  const [verificationTick, setVerificationTick] = useState(0);

  const [activeTab, setActiveTab] = useState<TabId>('dashboard');
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [receipts, setReceipts] = useState<GoodsReceipt[]>([]);
  const [cashClosings, setCashClosings] = useState<CashClosing[]>([]);
  const [dataLoading, setDataLoading] = useState(false);
  const [asyncError, setAsyncError] = useState<Error | null>(null);

  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [accountOpen, setAccountOpen] = useState(false);
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [printModalOpen, setPrintModalOpen] = useState(false);

  const [scannerOpen, setScannerOpen] = useState(false);
  const [scannerCallback, setScannerCallback] = useState<((code: string) => void) | null>(
    null
  );

  if (asyncError) {
    throw asyncError;
  }

  const notify = useCallback(
    (type: 'success' | 'error' | 'info', message: string) => {
      const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-2), { id, type, message }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3600);
    },
    []
  );

  const isPreviewSession = Boolean(user && user.isAnonymous);
  const isAdmin = Boolean(
    user && !isPreviewSession && user.email?.trim().toLowerCase() === ADMIN_EMAIL && user.emailVerified
  );
  const isViewer = Boolean(
    isPreviewSession || (user && !isAdmin && accountAccess?.role === 'viewer')
  );
  const userRole: UserRole = isAdmin ? 'admin' : isViewer ? 'viewer' : 'staff';
  const canExport = isPreviewSession ? false : !isViewer || Boolean(accountAccess?.allowExport);
  const hasAllowedAccess = Boolean(
    user && (isPreviewSession || isEmailAllowed(user.email) || (accountAccess && accountAccess.active))
  );
  const needsEmailVerification = Boolean(user && !isViewer && !user.emailVerified);
  const displayViewerName =
    formatPreviewVisitorName(
      previewName || user?.displayName || accountAccess?.displayName || ''
    ) || 'Peninjau';

  useEffect(() => {
    let active = true;
    const unsub = onAuthStateChanged(auth, async (currentUser) => {
      if (!currentUser) {
        if (!active) return;
        setUser(null);
        setAccountAccess(null);
        setPreviewName('');
        setAuthReady(true);
        return;
      }

      if (currentUser.isAnonymous) {
        if (!active) return;
        setAccessDeniedMessage(null);
        setAccountAccess(null);
        setPreviewName(
          formatPreviewVisitorName(getSavedPreviewName() || currentUser.displayName || '') ||
            'Peninjau'
        );
        setUser(currentUser);
        setAuthReady(true);
        return;
      }

      const isAdminEmail = currentUser.email?.trim().toLowerCase() === ADMIN_EMAIL;
      if (isAdminEmail) {
        if (!active) return;
        setAccessDeniedMessage(null);
        setAccountAccess(null);
        setUser(currentUser);
        setAuthReady(true);
        return;
      }

      let access: AccountAccess | null = null;
      try {
        access = await getMyAccountAccess(currentUser);
      } catch {
        access = null;
      }

      if (!active) return;

      if (access && !access.active) {
        setAccessDeniedMessage(DEACTIVATED_ACCOUNT_MESSAGE);
        setUser(null);
        setAccountAccess(null);
        setAuthReady(true);
        try {
          await signOut(auth);
        } catch {
          // Ignore signOut errors
        }
        return;
      }

      if (!isEmailAllowed(currentUser.email) && !access) {
        setAccessDeniedMessage(UNAUTHORIZED_EMAIL_MESSAGE);
        setUser(null);
        setAccountAccess(null);
        setAuthReady(true);
        try {
          await signOut(auth);
        } catch {
          // Ignore signOut errors
        }
        return;
      }

      setAccessDeniedMessage(null);
      setAccountAccess(access);
      setUser(currentUser);
      setAuthReady(true);
    });
    return () => {
      active = false;
      unsub();
    };
  }, []);

  useEffect(() => {
    if (!isPreviewSession || !speechSupported) {
      setIndonesianVoices([]);
      setNoIndonesianVoice(false);
      return;
    }

    const syncVoices = () => {
      const options = getIndonesianVoiceOptions();
      setIndonesianVoices(options);
      const rawCount = (() => {
        try {
          return window.speechSynthesis.getVoices().length;
        } catch {
          return 0;
        }
      })();
      // Only flag "no Indonesian voice" when the browser actually lists voices and none are id-ID
      setNoIndonesianVoice(rawCount > 0 && options.length === 0);
      if (options.length > 0) {
        setSelectedVoiceUri((prev) => {
          const valid = prev && options.some((v) => v.uri === prev);
          return valid ? prev : options[0].uri;
        });
      }
    };

    syncVoices();
    try {
      window.speechSynthesis.addEventListener('voiceschanged', syncVoices);
    } catch {
      // Ignore listener errors
    }
    const timer = window.setTimeout(syncVoices, 600);

    return () => {
      window.clearTimeout(timer);
      try {
        window.speechSynthesis.removeEventListener('voiceschanged', syncVoices);
      } catch {
        // Ignore listener errors
      }
    };
  }, [isPreviewSession, speechSupported]);

  // Pantau perubahan role / penonaktifan akun secara real-time (kecuali sesi pratinjau anonim)
  useEffect(() => {
    if (!authReady || !user || isAdmin || isPreviewSession) return;
    const unsub = subscribeMyAccountAccess(user.uid, async (latest) => {
      if (latest && !latest.active) {
        setAccessDeniedMessage(DEACTIVATED_ACCOUNT_MESSAGE);
        setAccountAccess(null);
        setUser(null);
        try {
          await signOut(auth);
        } catch {
          // Ignore signOut errors
        }
        return;
      }
      if (!latest && !isEmailAllowed(user.email)) {
        setAccessDeniedMessage(DEACTIVATED_ACCOUNT_MESSAGE);
        setAccountAccess(null);
        setUser(null);
        try {
          await signOut(auth);
        } catch {
          // Ignore signOut errors
        }
        return;
      }
      setAccountAccess(latest);
    });
    return unsub;
  }, [authReady, user, isAdmin, isPreviewSession]);

  useEffect(() => {
    if (!authReady || !user || !hasAllowedAccess || needsEmailVerification) {
      setProducts([]);
      setCategories([]);
      setSales([]);
      setReceipts([]);
      setCashClosings([]);
      setIsStoreAuthorized(false);
      return;
    }

    let cancelled = false;
    let unsubCats: (() => void) | undefined;
    let unsubProds: (() => void) | undefined;
    let unsubSales: (() => void) | undefined;
    let unsubReceipts: (() => void) | undefined;
    let unsubCashClosings: (() => void) | undefined;

    const init = async () => {
      setDataLoading(true);
      try {
        let authorized = false;
        if (isViewer) {
          // Peninjau aktif boleh membaca seluruh data toko, tanpa pernah menulis profil/kategori
          authorized = true;
        } else {
          await ensureUserProfileAndCategories(user);
          authorized = await checkIsStoreAuthorized(user);
        }
        if (cancelled) return;
        setIsStoreAuthorized(authorized);

        unsubCats = subscribeCategories(
          user,
          authorized,
          (items) => setCategories(items),
          (err) => setAsyncError(err)
        );
        unsubProds = subscribeProducts(
          user,
          authorized,
          (items) => {
            setProducts(items);
            setDataLoading(false);
          },
          (err) => setAsyncError(err)
        );
        unsubSales = subscribeSales(
          user,
          authorized,
          (items) => setSales(items),
          (err) => setAsyncError(err)
        );
        unsubReceipts = subscribeGoodsReceipts(
          user,
          authorized,
          (items) => setReceipts(items),
          (err) => setAsyncError(err)
        );
        unsubCashClosings = subscribeCashClosings(
          user,
          authorized,
          (items) => setCashClosings(items),
          (err) => setAsyncError(err)
        );
      } catch (err) {
        if (!cancelled && err instanceof Error) {
          setAsyncError(err);
        }
      }
    };

    init();

    return () => {
      cancelled = true;
      unsubCats?.();
      unsubProds?.();
      unsubSales?.();
      unsubReceipts?.();
      unsubCashClosings?.();
    };
  }, [authReady, user, hasAllowedAccess, needsEmailVerification, isViewer, verificationTick]);

  const openScanner = useCallback((onDetected: (code: string) => void) => {
    setScannerCallback(() => onDetected);
    setScannerOpen(true);
  }, []);

  const guardWrite = () => {
    if (isViewer) {
      notify('error', 'Mode Pratinjau — hanya bisa melihat, tidak bisa mengubah data.');
      return false;
    }
    return true;
  };

  const handleSaveProduct = async (data: ProductInput, productId?: string) => {
    if (!user || !guardWrite()) return;
    if (productId) {
      await updateProduct(productId, data);
      notify('success', `Barang "${data.name}" diperbarui.`);
    } else {
      await createProduct(user, data);
      notify('success', `Barang "${data.name}" ditambahkan.`);
    }
  };

  const handleDeleteProduct = async (product: Product) => {
    if (!guardWrite()) return;
    await deleteProduct(product.id);
  };

  const handleImportExcel = async (rows: ImportedProductRow[]) => {
    if (!user || !guardWrite()) return { created: 0, updated: 0 };
    return importProductsBatch(user, rows, products, categories);
  };

  const handleCreateCategory = async (data: { name: string; description: string }) => {
    if (!user || !guardWrite()) return;
    await createCategory(user, data);
  };

  const handleUpdateCategory = async (
    id: string,
    data: { name: string; description: string }
  ) => {
    if (!guardWrite()) return;
    await updateCategory(id, data);
  };

  const handleDeleteCategory = async (id: string) => {
    if (!guardWrite()) return;
    await deleteCategory(id);
  };

  const handleRecordSale = async (
    product: Product,
    qty: number,
    stockSource: StockSource,
    note: string,
    options?: RecordSaleOptions
  ) => {
    if (!user || !guardWrite()) return;
    await recordSaleBatch(user, product, qty, stockSource, note, options);
  };

  const handleDeleteSale = async (sale: Sale) => {
    if (!guardWrite()) return;
    await deleteSale(sale.id);
  };

  const handlePreviewEntered = (rawName: string) => {
    const cleanName = formatPreviewVisitorName(rawName);
    if (!cleanName) return;
    setPreviewName(cleanName);
    if (!hasPreviewWelcomeSpoken()) {
      markPreviewWelcomeSpoken();
      if (!isPreviewVoiceMuted() && speechSupported) {
        bicara(cleanName, selectedVoiceUri || undefined);
      }
    }
  };

  const handleSelectPreviewVoice = (uri: string) => {
    setSelectedVoiceUri(uri);
    setSelectedPreviewVoiceUri(uri);
    const chosen = indonesianVoices.find((v) => v.uri === uri);
    if (chosen) {
      notify('info', `Suara dipilih: ${chosen.name}. Tekan "Ulangi Suara" untuk mencoba.`);
    }
  };

  const handleTogglePreviewVoice = () => {
    const nextMuted = !previewVoiceMuted;
    setPreviewVoiceMuted(nextMuted);
    setPreviewVoiceMutedState(nextMuted);
    if (nextMuted) {
      cancelPreviewSpeech();
      notify('info', 'Suara pratinjau dimatikan.');
    } else {
      notify('info', 'Suara pratinjau dinyalakan.');
    }
  };

  const handleExitPreview = async () => {
    clearPreviewName();
    resetPreviewSpeechSession();
    setPreviewVoiceMutedState(false);
    setSelectedVoiceUri('');
    setPreviewName('');
    try {
      await signOut(auth);
    } catch {
      // Ignore signOut errors
    }
    setAccountOpen(false);
    setActiveTab('dashboard');
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-white flex flex-col items-center justify-center p-4">
        <div className="w-12 h-12 rounded-2xl bg-red-600 text-white flex items-center justify-center mb-3 animate-pulse">
          <Store className="w-6 h-6" />
        </div>
        <p className="text-sm font-bold text-slate-900">KDKMP GLAGAHARUM</p>
        <p className="text-xs text-slate-500 mt-1">Memuat sesi aplikasi...</p>
      </div>
    );
  }

  return (
    <>
      {/* Toast Notifications */}
      <div className="fixed top-16 right-4 left-4 sm:left-auto sm:w-96 z-50 space-y-2 pointer-events-none no-print">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto px-4 py-3 rounded-2xl border shadow-md flex items-center gap-2.5 text-xs font-semibold bg-white ${
              t.type === 'success'
                ? 'border-emerald-200 text-emerald-800'
                : t.type === 'error'
                ? 'border-red-200 text-red-800'
                : 'border-slate-200 text-slate-800'
            }`}
          >
            {t.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : t.type === 'error' ? (
              <XCircle className="w-4 h-4 text-red-600 shrink-0" />
            ) : (
              <Info className="w-4 h-4 text-red-600 shrink-0" />
            )}
            <span>{t.message}</span>
          </div>
        ))}
      </div>

      {!user || !hasAllowedAccess ? (
        <LoginView
          externalError={accessDeniedMessage}
          onClearExternalError={() => setAccessDeniedMessage(null)}
          onPreviewEntered={handlePreviewEntered}
          onNotify={notify}
        />
      ) : needsEmailVerification ? (
        <EmailVerificationView
          user={user}
          onVerified={() => setVerificationTick((v) => v + 1)}
          onNotify={notify}
        />
      ) : (
        <div className="min-h-screen bg-slate-50 pb-24">
          {/* Mobile-First Top App Bar (Red & White) */}
          <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200 no-print">
            <div className="max-w-6xl mx-auto h-[52px] px-4 flex items-center justify-between gap-2 sm:gap-4">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-red-600 text-white flex items-center justify-center shrink-0">
                  <Store className="w-4 h-4" />
                </div>
                <span className="text-sm sm:text-base font-extrabold tracking-tight text-slate-900 whitespace-nowrap truncate">
                  KDKMP GLAGAHARUM
                </span>
              </div>

              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                {!isPreviewSession && <PWAInstallButton />}
                {isPreviewSession && (
                  <button
                    type="button"
                    onClick={handleExitPreview}
                    className="min-h-[36px] px-2.5 sm:px-3 rounded-xl bg-amber-400 hover:bg-amber-500 text-amber-950 text-[11px] sm:text-xs font-extrabold inline-flex items-center gap-1 whitespace-nowrap transition-colors"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Keluar Pratinjau</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setAccountOpen(true)}
                  className="min-h-[40px] px-2 rounded-xl hover:bg-slate-100 text-slate-700 inline-flex items-center gap-1.5 shrink-0"
                >
                  {isViewer && !isPreviewSession && (
                    <span className="px-2 py-0.5 rounded-md bg-amber-100 border border-amber-300 text-amber-900 text-[10px] font-extrabold uppercase tracking-wide">
                      Peninjau
                    </span>
                  )}
                  <span className="hidden sm:inline text-xs font-semibold text-slate-700 max-w-[180px] truncate">
                    {isPreviewSession
                      ? `Pratinjau: ${displayViewerName}`
                      : accountAccess?.displayName || user.displayName || user.email}
                  </span>
                  <UserCircle2 className={`w-6 h-6 ${isViewer ? 'text-amber-600' : 'text-red-600'}`} />
                </button>
              </div>
            </div>

            {isViewer && (
              <div
                role="status"
                className="w-full bg-amber-400 border-t border-amber-500/40 text-amber-950 px-3 py-2 text-center text-[11px] sm:text-sm font-extrabold flex flex-wrap items-center justify-center gap-x-2 gap-y-1.5"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Eye className="w-4 h-4 shrink-0" />
                  <span>Mode Pratinjau - Hanya bisa melihat, tidak bisa mengubah data</span>
                </span>
                {isPreviewSession && (
                  <span className="text-[11px] sm:text-xs font-bold bg-amber-200/80 px-2 py-0.5 rounded-md sm:hidden">
                    Pratinjau: {displayViewerName}
                  </span>
                )}
                {isPreviewSession && (
                  <span className="inline-flex flex-wrap items-center justify-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        if (!speechSupported) {
                          notify('info', 'Browser ini tidak mendukung fitur suara.');
                          return;
                        }
                        if (previewVoiceMuted) {
                          notify('info', 'Suara sedang dimatikan. Aktifkan "Suara Nyala" untuk memutar sambutan.');
                          return;
                        }
                        if (noIndonesianVoice) {
                          notify('info', 'Suara Bahasa Indonesia belum tersedia di perangkat ini.');
                          return;
                        }
                        bicara(displayViewerName, selectedVoiceUri || undefined);
                      }}
                      title="Ulangi suara sambutan"
                      aria-label="Ulangi suara sambutan"
                      className="min-h-[30px] px-2.5 rounded-lg bg-amber-50 hover:bg-white border border-amber-700/40 text-amber-950 text-[11px] sm:text-xs font-extrabold inline-flex items-center gap-1 shadow-xs transition-colors"
                    >
                      <span>🔊 Ulangi Suara</span>
                    </button>
                    {speechSupported && !noIndonesianVoice ? (
                      <>
                        <button
                          type="button"
                          onClick={handleTogglePreviewVoice}
                          aria-pressed={!previewVoiceMuted}
                          title={previewVoiceMuted ? 'Nyalakan suara pratinjau' : 'Matikan suara pratinjau'}
                          aria-label={previewVoiceMuted ? 'Nyalakan suara pratinjau' : 'Matikan suara pratinjau'}
                          className={`min-h-[28px] px-2 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 transition-colors ${
                            previewVoiceMuted
                              ? 'bg-amber-900/15 hover:bg-amber-900/25 border-amber-800/30 text-amber-950/80'
                              : 'bg-amber-50 hover:bg-white border-amber-600/30 text-amber-950'
                          }`}
                        >
                          {previewVoiceMuted ? (
                            <>
                              <VolumeX className="w-3.5 h-3.5 shrink-0" />
                              <span>Suara Mati</span>
                            </>
                          ) : (
                            <>
                              <Volume2 className="w-3.5 h-3.5 shrink-0" />
                              <span>Suara Nyala</span>
                            </>
                          )}
                        </button>
                        {indonesianVoices.length > 1 && (
                          <select
                            value={selectedVoiceUri || indonesianVoices[0].uri}
                            onChange={(e) => handleSelectPreviewVoice(e.target.value)}
                            aria-label="Pilih suara Indonesia"
                            title="Pilih suara Bahasa Indonesia"
                            className="min-h-[28px] max-w-[180px] sm:max-w-[220px] px-2 rounded-lg bg-amber-50 hover:bg-white border border-amber-600/30 text-amber-950 text-[11px] font-semibold focus:outline-none focus:ring-2 focus:ring-amber-600"
                          >
                            {indonesianVoices.map((voice) => (
                              <option key={voice.uri} value={voice.uri}>
                                {voice.name}
                              </option>
                            ))}
                          </select>
                        )}
                      </>
                    ) : (
                      <span className="text-[11px] sm:text-xs font-bold bg-amber-100/90 border border-amber-600/25 px-2.5 py-0.5 rounded-md">
                        Selamat datang {displayViewerName}
                      </span>
                    )}
                  </span>
                )}
              </div>
            )}
          </header>

          {/* Main Content Container */}
          <main className="max-w-6xl mx-auto px-4 py-4 sm:py-6">
            {dataLoading && products.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center">
                <p className="text-sm font-semibold text-slate-700">
                  Menghubungkan ke database Firestore...
                </p>
              </div>
            ) : (
              <>
                {activeTab === 'dashboard' && (
                  <DashboardView
                    products={products}
                    sales={sales}
                    isReadOnly={isViewer}
                    onNavigate={setActiveTab}
                    onAddProduct={() => {
                      if (!guardWrite()) return;
                      setEditingProduct(null);
                      setProductModalOpen(true);
                    }}
                    onEditProduct={(product) => {
                      if (!guardWrite()) return;
                      setEditingProduct(product);
                      setProductModalOpen(true);
                    }}
                  />
                )}

                {activeTab === 'barang' && (
                  <ProductsView
                    products={products}
                    categories={categories}
                    isReadOnly={isViewer}
                    canExport={canExport}
                    onAddProduct={() => {
                      if (!guardWrite()) return;
                      setEditingProduct(null);
                      setProductModalOpen(true);
                    }}
                    onEditProduct={(product) => {
                      if (!guardWrite()) return;
                      setEditingProduct(product);
                      setProductModalOpen(true);
                    }}
                    onDeleteProduct={handleDeleteProduct}
                    onImportExcel={handleImportExcel}
                    onOpenScanner={openScanner}
                    onOpenBarcodePrint={() => {
                      if (!canExport) {
                        notify('error', 'Akun Peninjau tidak diizinkan mencetak / mengekspor data.');
                        return;
                      }
                      setPrintModalOpen(true);
                    }}
                    onNotify={notify}
                  />
                )}

                {activeTab === 'kategori' && (
                  <CategoriesView
                    categories={categories}
                    products={products}
                    isReadOnly={isViewer}
                    onCreateCategory={handleCreateCategory}
                    onUpdateCategory={handleUpdateCategory}
                    onDeleteCategory={handleDeleteCategory}
                    onNotify={notify}
                  />
                )}

                {activeTab === 'penjualan' && (
                  <SalesView
                    products={products}
                    sales={sales}
                    cashClosings={cashClosings}
                    isAdmin={isAdmin}
                    isReadOnly={isViewer}
                    onRecordSale={handleRecordSale}
                    onDeleteSale={handleDeleteSale}
                    onOpenScanner={openScanner}
                    onNotify={notify}
                  />
                )}

                {activeTab === 'penerimaan' && (
                  <GoodsReceiptView
                    user={user}
                    isStoreAuthorized={isStoreAuthorized}
                    isReadOnly={isViewer}
                    canExport={canExport}
                    products={products}
                    categories={categories}
                    receipts={receipts}
                    onNotify={notify}
                  />
                )}

                {activeTab === 'tutup_kas' && (
                  <CashClosingView
                    user={user}
                    isStoreAuthorized={isStoreAuthorized}
                    isReadOnly={isViewer}
                    canExport={canExport}
                    sales={sales}
                    cashClosings={cashClosings}
                    onNotify={notify}
                  />
                )}
              </>
            )}
          </main>

          {/* Fixed Bottom Navigation Bar */}
          <nav
            aria-label="Navigasi utama"
            className="fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe no-print"
          >
            <div className="max-w-5xl mx-auto grid grid-cols-6 h-[62px]">
              {(
                [
                  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
                  { id: 'barang', label: 'Barang', icon: Package },
                  { id: 'kategori', label: 'Kategori', icon: Layers },
                  { id: 'penjualan', label: 'Penjualan', icon: ShoppingBag },
                  { id: 'penerimaan', label: 'Penerimaan', icon: ClipboardCheck },
                  { id: 'tutup_kas', label: 'Tutup Kas', icon: Wallet },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`relative flex flex-col items-center justify-center min-h-[44px] px-0.5 transition-colors ${
                      active ? 'text-red-600' : 'text-slate-500 hover:text-slate-900'
                    }`}
                  >
                    {active && (
                      <span className="absolute top-0 w-7 h-0.5 bg-red-600 rounded-b-full" />
                    )}
                    <Icon className="w-[19px] h-[19px]" strokeWidth={active ? 2.4 : 1.9} />
                    <span
                      className={`text-[10px] sm:text-[11px] mt-0.5 tracking-tight whitespace-nowrap ${
                        active ? 'font-bold' : 'font-medium'
                      }`}
                    >
                      {tab.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </nav>

          {/* Modals */}
          {!isViewer && (
            <ProductFormModal
              open={productModalOpen}
              editingProduct={editingProduct}
              categories={categories}
              onClose={() => {
                setProductModalOpen(false);
                setEditingProduct(null);
              }}
              onSave={handleSaveProduct}
              onOpenScanner={openScanner}
            />
          )}

          {canExport && (
            <BarcodePrintModal
              open={printModalOpen}
              products={products}
              onClose={() => setPrintModalOpen(false)}
            />
          )}

          <BarcodeScannerModal
            open={scannerOpen}
            onClose={() => {
              setScannerOpen(false);
              setScannerCallback(null);
            }}
            onDetected={(code) => {
              if (scannerCallback) {
                scannerCallback(code);
              }
            }}
          />

          <AccountModal
            open={accountOpen}
            user={user}
            userRole={userRole}
            isPreviewSession={isPreviewSession}
            previewName={displayViewerName}
            accountAccess={accountAccess}
            onExitPreview={handleExitPreview}
            onClose={() => setAccountOpen(false)}
            onNotify={notify}
          />
        </div>
      )}
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppContent />
    </ErrorBoundary>
  );
}
