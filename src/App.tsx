import React, { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import {
  CheckCircle2,
  ClipboardCheck,
  Info,
  Layers,
  LayoutDashboard,
  Package,
  ShoppingBag,
  Store,
  UserCircle2,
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
import { subscribeCashClosings } from './services/cashClosingService';
import { subscribeGoodsReceipts } from './services/goodsReceiptService';
import { ADMIN_EMAIL, CashClosing, Category, GoodsReceipt, Product, Sale, StockSource, TabId, ToastMessage } from './types';

function AppContent() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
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

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (currentUser) => {
      if (currentUser && !isEmailAllowed(currentUser.email)) {
        setAccessDeniedMessage(UNAUTHORIZED_EMAIL_MESSAGE);
        setUser(null);
        setAuthReady(true);
        try {
          await signOut(auth);
        } catch {
          // Ignore signOut errors
        }
        return;
      }
      if (currentUser && isEmailAllowed(currentUser.email)) {
        setAccessDeniedMessage(null);
      }
      setUser(currentUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!authReady || !user || !isEmailAllowed(user.email) || !user.emailVerified) {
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
        await ensureUserProfileAndCategories(user);
        const authorized = await checkIsStoreAuthorized(user);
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
  }, [authReady, user, verificationTick]);

  const openScanner = useCallback((onDetected: (code: string) => void) => {
    setScannerCallback(() => onDetected);
    setScannerOpen(true);
  }, []);

  const handleSaveProduct = async (data: ProductInput, productId?: string) => {
    if (!user) return;
    if (productId) {
      await updateProduct(productId, data);
      notify('success', `Barang "${data.name}" diperbarui.`);
    } else {
      await createProduct(user, data);
      notify('success', `Barang "${data.name}" ditambahkan.`);
    }
  };

  const handleDeleteProduct = async (product: Product) => {
    await deleteProduct(product.id);
  };

  const handleImportExcel = async (rows: ImportedProductRow[]) => {
    if (!user) return { created: 0, updated: 0 };
    return importProductsBatch(user, rows, products, categories);
  };

  const handleCreateCategory = async (data: { name: string; description: string }) => {
    if (!user) return;
    await createCategory(user, data);
  };

  const handleUpdateCategory = async (
    id: string,
    data: { name: string; description: string }
  ) => {
    await updateCategory(id, data);
  };

  const handleDeleteCategory = async (id: string) => {
    await deleteCategory(id);
  };

  const handleRecordSale = async (
    product: Product,
    qty: number,
    stockSource: StockSource,
    note: string,
    options?: RecordSaleOptions
  ) => {
    if (!user) return;
    await recordSaleBatch(user, product, qty, stockSource, note, options);
  };

  const handleDeleteSale = async (sale: Sale) => {
    await deleteSale(sale.id);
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

      {!user || !isEmailAllowed(user.email) ? (
        <LoginView
          externalError={accessDeniedMessage}
          onClearExternalError={() => setAccessDeniedMessage(null)}
          onNotify={notify}
        />
      ) : !user.emailVerified ? (
        <EmailVerificationView
          user={user}
          onVerified={() => setVerificationTick((v) => v + 1)}
          onNotify={notify}
        />
      ) : (
        <div className="min-h-screen bg-slate-50 pb-24">
          {/* Mobile-First Top App Bar (Red & White) */}
          <header className="sticky top-0 z-30 h-[52px] bg-white/95 backdrop-blur-md border-b border-slate-200 no-print">
            <div className="max-w-6xl mx-auto h-full px-4 flex items-center justify-between gap-4">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-red-600 text-white flex items-center justify-center shrink-0">
                  <Store className="w-4 h-4" />
                </div>
                <span className="text-sm sm:text-base font-extrabold tracking-tight text-slate-900 whitespace-nowrap truncate">
                  KDKMP GLAGAHARUM
                </span>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <PWAInstallButton />
                <button
                  type="button"
                  onClick={() => setAccountOpen(true)}
                  className="min-h-[40px] px-2.5 rounded-xl hover:bg-slate-100 text-slate-700 inline-flex items-center gap-2 shrink-0"
                >
                  <span className="hidden sm:inline text-xs font-semibold text-slate-600 max-w-[160px] truncate">
                    {user.displayName || user.email}
                  </span>
                  <UserCircle2 className="w-6 h-6 text-red-600" />
                </button>
              </div>
            </div>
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
                    onNavigate={setActiveTab}
                    onAddProduct={() => {
                      setEditingProduct(null);
                      setProductModalOpen(true);
                    }}
                    onEditProduct={(product) => {
                      setEditingProduct(product);
                      setProductModalOpen(true);
                    }}
                  />
                )}

                {activeTab === 'barang' && (
                  <ProductsView
                    products={products}
                    categories={categories}
                    onAddProduct={() => {
                      setEditingProduct(null);
                      setProductModalOpen(true);
                    }}
                    onEditProduct={(product) => {
                      setEditingProduct(product);
                      setProductModalOpen(true);
                    }}
                    onDeleteProduct={handleDeleteProduct}
                    onImportExcel={handleImportExcel}
                    onOpenScanner={openScanner}
                    onOpenBarcodePrint={() => setPrintModalOpen(true)}
                    onNotify={notify}
                  />
                )}

                {activeTab === 'kategori' && (
                  <CategoriesView
                    categories={categories}
                    products={products}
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
                    isAdmin={user.email === ADMIN_EMAIL && user.emailVerified}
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

          <BarcodePrintModal
            open={printModalOpen}
            products={products}
            onClose={() => setPrintModalOpen(false)}
          />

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
