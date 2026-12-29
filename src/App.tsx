import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  collection,
  onSnapshot,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  serverTimestamp,
  query,
  orderBy,
  limit,
  getDocs,
  getDocFromServer,
  writeBatch,
  deleteField,
  type QueryDocumentSnapshot,
  type DocumentData,
} from 'firebase/firestore';
import { onAuthStateChanged, User } from 'firebase/auth';
import { db, auth } from './lib/firebase';
import { Store, Category, Area } from './types';
import {
  OperationType,
  handleFirestoreError,
  normalizeName,
  readLocalCache,
  writeLocalCache,
} from './lib/utils';
import Header from './components/Header';
import Sidebar from './components/Sidebar';
import StoreList from './components/StoreList';
import StoreModal, { type SaveResult } from './components/StoreModal';
import SimpleModal from './components/SimpleModal';
import SuccessToast, { type ToastState } from './components/SuccessToast';
import { Plus, ChefHat } from 'lucide-react';

function mapStoreDoc(d: QueryDocumentSnapshot<DocumentData>): Store {
  const data = d.data();
  const categoryIds = data.categoryIds || (data.categoryId ? [data.categoryId] : []);
  return {
    id: d.id,
    ...data,
    categoryIds,
  } as Store;
}

function sortCategories(docs: QueryDocumentSnapshot<DocumentData>[]): Category[] {
  const cats = docs.map((d) => ({ id: d.id, ...d.data() } as Category));
  return cats.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}

function sortAreas(docs: QueryDocumentSnapshot<DocumentData>[]): Area[] {
  const ars = docs.map((d) => ({ id: d.id, ...d.data() } as Area));
  return ars.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}

export default function App() {
  const initialCacheRef = useRef(readLocalCache<Store, Category, Area>());
  const hasCachedData = !!(
    initialCacheRef.current &&
    (initialCacheRef.current.stores.length > 0 ||
      initialCacheRef.current.categories.length > 0 ||
      initialCacheRef.current.areas.length > 0)
  );

  const [user, setUser] = useState<User | null>(null);
  const [stores, setStores] = useState<Store[]>(() => initialCacheRef.current?.stores ?? []);
  const [categories, setCategories] = useState<Category[]>(
    () => initialCacheRef.current?.categories ?? []
  );
  const [areas, setAreas] = useState<Area[]>(() => initialCacheRef.current?.areas ?? []);

  const [isInitialLoading, setIsInitialLoading] = useState<boolean>(() => !hasCachedData);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retryTick, setRetryTick] = useState(0);

  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedAreas, setSelectedAreas] = useState<string[]>([]);
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);

  const [isStoreModalOpen, setStoreModalOpen] = useState(false);
  const [isAreaModalOpen, setAreaModalOpen] = useState(false);
  const [isCategoryModalOpen, setCategoryModalOpen] = useState(false);
  const [editingStore, setEditingStore] = useState<Store | null>(null);
  const [editingArea, setEditingArea] = useState<Area | null>(null);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);

  const showSuccessToast = useCallback((message: string) => {
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast({ id: Date.now(), message });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 3000);
  }, []);

  const dismissToast = useCallback(() => {
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToast(null);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  // Persist fresh snapshots locally for instant guest rendering on subsequent visits
  useEffect(() => {
    if (stores.length > 0 || categories.length > 0 || areas.length > 0) {
      writeLocalCache(stores, categories, areas);
    }
  }, [stores, categories, areas]);

  // Auth Listener
  useEffect(() => {
    return onAuthStateChanged(auth, (u) => {
      setUser(u);
    });
  }, []);

  // Background Connection Test (deferred so it never competes with initial guest data fetch)
  useEffect(() => {
    const timer = window.setTimeout(async () => {
      try {
        await getDocFromServer(doc(db, 'test', 'connection'));
      } catch (error: any) {
        if (error?.message?.includes('the client is offline')) {
          console.error('Please check your Firebase configuration.');
        } else {
          console.error('Firebase connection error:', error);
        }
      }
    }, 1500);
    return () => window.clearTimeout(timer);
  }, []);

  // Priority Data Fetch (parallel one-shot getDocs) + Real-time onSnapshot Listeners
  useEffect(() => {
    let active = true;

    const qStores = query(collection(db, 'stores'), orderBy('name', 'asc'), limit(500));
    const qCats = query(collection(db, 'categories'), limit(200));
    const qAreas = query(collection(db, 'areas'), limit(200));

    // 1. Immediate parallel one-shot fetch to prioritize fast guest display
    Promise.all([getDocs(qStores), getDocs(qCats), getDocs(qAreas)])
      .then(([storesSnap, catsSnap, areasSnap]) => {
        if (!active) return;
        const nextStores = storesSnap.docs.map(mapStoreDoc);
        const nextCats = sortCategories(catsSnap.docs);
        const nextAreas = sortAreas(areasSnap.docs);
        setStores(nextStores);
        setCategories(nextCats);
        setAreas(nextAreas);
        setLoadError(null);
        setIsInitialLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        console.error('Priority fetch failed:', err);
        setLoadError('Không thể tải dữ liệu từ máy chủ. Vui lòng kiểm tra kết nối mạng và thử lại.');
        setIsInitialLoading(false);
      });

    // 2. Live sync listeners (also immediately serve IndexedDB cache when available)
    const unsubscribeStores = onSnapshot(
      qStores,
      (snapshot) => {
        if (!active) return;
        setStores(snapshot.docs.map(mapStoreDoc));
        setLoadError(null);
        setIsInitialLoading(false);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'stores')
    );

    const unsubscribeCats = onSnapshot(
      qCats,
      (snapshot) => {
        if (!active) return;
        setCategories(sortCategories(snapshot.docs));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'categories')
    );

    const unsubscribeAreas = onSnapshot(
      qAreas,
      (snapshot) => {
        if (!active) return;
        setAreas(sortAreas(snapshot.docs));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'areas')
    );

    return () => {
      active = false;
      unsubscribeStores();
      unsubscribeCats();
      unsubscribeAreas();
    };
  }, [retryTick]);

  // Filtering Logic
  const filteredStores = useMemo(() => {
    const q = searchQuery.toLowerCase();
    return stores.filter((store) => {
      const matchesSearch =
        store.name.toLowerCase().includes(q) ||
        (store.address || '').toLowerCase().includes(q);

      const matchesArea = selectedAreas.length === 0 || selectedAreas.includes(store.areaId);
      const matchesCategory =
        selectedCategories.length === 0 ||
        store.categoryIds?.some((id) => selectedCategories.includes(id));

      return matchesSearch && matchesArea && matchesCategory;
    });
  }, [stores, searchQuery, selectedAreas, selectedCategories]);

  // Toggle Selection Helpers
  const toggleArea = (id: string | null) => {
    if (id === null) {
      setSelectedAreas([]);
    } else {
      setSelectedAreas((prev) =>
        prev.includes(id) ? prev.filter((a) => a !== id) : [...prev, id]
      );
    }
  };

  const toggleCategory = (id: string | null) => {
    if (id === null) {
      setSelectedCategories([]);
    } else {
      setSelectedCategories((prev) =>
        prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id]
      );
    }
  };

  // CRUD Actions
  const handleSaveStore = async (data: Partial<Store>): Promise<SaveResult> => {
    if (!user) {
      return { ok: false, error: 'Vui lòng đăng nhập để thực hiện thao tác này.' };
    }

    const trimmedName = (data.name || '').trim();
    const normalizedInputName = normalizeName(trimmedName);

    const duplicate = stores.find(
      (s) =>
        s.id !== editingStore?.id &&
        s.areaId === data.areaId &&
        normalizeName(s.name) === normalizedInputName
    );
    if (duplicate) {
      const areaName = areas.find((a) => a.id === data.areaId)?.name;
      return {
        ok: false,
        error: areaName
          ? `Cửa hàng "${trimmedName}" đã tồn tại trong khu vực "${areaName}".`
          : `Cửa hàng "${trimmedName}" đã tồn tại trong khu vực này.`,
      };
    }

    try {
      const { id, createdAt, creatorId, updatedAt, categoryId, ...cleanData } = data as any;
      const payload = {
        ...cleanData,
        name: trimmedName,
      };

      if (editingStore) {
        await updateDoc(doc(db, 'stores', editingStore.id), {
          ...payload,
          updatedAt: serverTimestamp(),
          categoryId: deleteField(),
        });
        setStoreModalOpen(false);
        setEditingStore(null);
        showSuccessToast(`Đã cập nhật "${trimmedName}" thành công!`);
      } else {
        await addDoc(collection(db, 'stores'), {
          ...payload,
          creatorId: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        showSuccessToast(`Đã thêm "${trimmedName}" thành công!`);
      }

      return { ok: true };
    } catch (err: any) {
      handleFirestoreError(err, OperationType.WRITE, 'stores');
      return { ok: false, error: 'Không thể lưu thông tin. Vui lòng thử lại.' };
    }
  };

  const handleDeleteStore = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'stores', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `stores/${id}`);
    }
  };

  const handleAddCategory = async (name: string): Promise<SaveResult> => {
    const trimmed = name.trim();
    const normalized = normalizeName(trimmed);
    const duplicate = categories.find(
      (c) => c.id !== editingCategory?.id && normalizeName(c.name) === normalized
    );
    if (duplicate) {
      return { ok: false, error: `Loại món "${trimmed}" đã tồn tại!` };
    }

    try {
      if (editingCategory) {
        await updateDoc(doc(db, 'categories', editingCategory.id), {
          name: trimmed,
        });
        setEditingCategory(null);
        showSuccessToast(`Đã cập nhật loại "${trimmed}" thành công!`);
      } else {
        const nextOrder =
          categories.length > 0 ? Math.max(...categories.map((c) => c.order ?? 0)) + 1 : 0;
        await addDoc(collection(db, 'categories'), {
          name: trimmed,
          order: nextOrder,
          createdAt: serverTimestamp(),
        });
        showSuccessToast(`Đã thêm loại "${trimmed}" thành công!`);
      }
      return { ok: true };
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'categories');
      return { ok: false, error: 'Không thể lưu loại món. Vui lòng thử lại.' };
    }
  };

  const handleAddArea = async (name: string): Promise<SaveResult> => {
    const trimmed = name.trim();
    const normalized = normalizeName(trimmed);
    const duplicate = areas.find(
      (a) => a.id !== editingArea?.id && normalizeName(a.name) === normalized
    );
    if (duplicate) {
      return { ok: false, error: `Khu vực "${trimmed}" đã tồn tại!` };
    }

    try {
      if (editingArea) {
        await updateDoc(doc(db, 'areas', editingArea.id), {
          name: trimmed,
        });
        setEditingArea(null);
        showSuccessToast(`Đã cập nhật khu vực "${trimmed}" thành công!`);
      } else {
        const nextOrder =
          areas.length > 0 ? Math.max(...areas.map((a) => a.order ?? 0)) + 1 : 0;
        await addDoc(collection(db, 'areas'), {
          name: trimmed,
          order: nextOrder,
          createdAt: serverTimestamp(),
        });
        showSuccessToast(`Đã thêm khu vực "${trimmed}" thành công!`);
      }
      return { ok: true };
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'areas');
      return { ok: false, error: 'Không thể lưu khu vực. Vui lòng thử lại.' };
    }
  };

  const handleReorderCategories = async (newOrderItems: Category[]) => {
    setCategories(newOrderItems);
    try {
      const batch = writeBatch(db);
      newOrderItems.forEach((item, index) => {
        const ref = doc(db, 'categories', item.id);
        batch.update(ref, { order: index });
      });
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'categories');
    }
  };

  const handleReorderAreas = async (newOrderItems: Area[]) => {
    setAreas(newOrderItems);
    try {
      const batch = writeBatch(db);
      newOrderItems.forEach((item, index) => {
        const ref = doc(db, 'areas', item.id);
        batch.update(ref, { order: index });
      });
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'areas');
    }
  };

  const handleDeleteCategory = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'categories', id));
      setSelectedCategories((prev) => prev.filter((c) => c !== id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `categories/${id}`);
    }
  };

  const handleDeleteArea = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'areas', id));
      setSelectedAreas((prev) => prev.filter((a) => a !== id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `areas/${id}`);
    }
  };

  return (
    <div className="min-h-screen bg-warm-bg">
      <SuccessToast toast={toast} onDismiss={dismissToast} />
      <Header user={user} onSearch={setSearchQuery} />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="flex flex-col gap-10">
          {/* Filters (Sidebar) */}
          <div className="w-full">
            <Sidebar
              user={user}
              areas={areas}
              categories={categories}
              selectedAreas={selectedAreas}
              selectedCategories={selectedCategories}
              isLoading={isInitialLoading}
              onSelectArea={toggleArea}
              onSelectCategory={toggleCategory}
              onAddArea={() => {
                setEditingArea(null);
                setAreaModalOpen(true);
              }}
              onAddCategory={() => {
                setEditingCategory(null);
                setCategoryModalOpen(true);
              }}
              onEditArea={(area) => {
                setEditingArea(area);
                setAreaModalOpen(true);
              }}
              onEditCategory={(cat) => {
                setEditingCategory(cat);
                setCategoryModalOpen(true);
              }}
              onDeleteArea={handleDeleteArea}
              onDeleteCategory={handleDeleteCategory}
            />
          </div>

          {/* Main Content */}
          <div className="space-y-6 w-full">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-3xl font-black text-gray-900 serif-display">
                  Khám phá món ngon
                </h2>
                <p className="text-gray-500 mt-1">Danh sách tinh hoa ẩm thực Việt Nam</p>
              </div>

              {user && (
                <button
                  onClick={() => {
                    setEditingStore(null);
                    setStoreModalOpen(true);
                  }}
                  className="inline-flex items-center px-6 py-3 border border-transparent text-base font-bold rounded-2xl shadow-lg text-white bg-brand-red hover:bg-red-700 transition-all transform hover:scale-105 active:scale-95"
                >
                  <Plus className="w-5 h-5 mr-2" />
                  Thêm món mới
                </button>
              )}
            </div>

            <div className="min-h-[400px]">
              <StoreList
                user={user}
                stores={filteredStores}
                categories={categories}
                areas={areas}
                isLoading={isInitialLoading}
                loadError={loadError}
                onRetry={() => {
                  setLoadError(null);
                  setIsInitialLoading(true);
                  setRetryTick((t) => t + 1);
                }}
                onEdit={(s) => {
                  setEditingStore(s);
                  setStoreModalOpen(true);
                }}
                onDelete={handleDeleteStore}
              />
            </div>
          </div>
        </div>
      </main>

      {/* Footer Decoration */}
      <footer className="py-12 text-center text-gray-400">
        <div className="flex justify-center mb-4">
          <ChefHat className="w-8 h-8 opacity-20" />
        </div>
        <p className="text-sm">
          © {new Date().getFullYear()} Món ngon ở Việt Nam. Ăn là mê, chê là không được!
        </p>
      </footer>

      {/* Modals */}
      <StoreModal
        isOpen={isStoreModalOpen}
        onClose={() => {
          setStoreModalOpen(false);
          setEditingStore(null);
        }}
        onSave={handleSaveStore}
        editData={editingStore}
        existingStores={stores}
        categories={categories}
        areas={areas}
        user={user}
      />

      <SimpleModal
        isOpen={isAreaModalOpen}
        onClose={() => {
          setAreaModalOpen(false);
          setEditingArea(null);
        }}
        onSave={handleAddArea}
        onDelete={handleDeleteArea}
        onEditItem={setEditingArea}
        onReorder={handleReorderAreas as any}
        items={areas}
        title={editingArea ? 'Sửa khu vực' : 'Quản lý khu vực'}
        label="Tên khu vực"
        placeholder="VD: Quận 1, Hà Nội..."
        maxLength={30}
        initialValue={editingArea?.name || ''}
        isEditing={!!editingArea}
        editingId={editingArea?.id ?? null}
      />

      <SimpleModal
        isOpen={isCategoryModalOpen}
        onClose={() => {
          setCategoryModalOpen(false);
          setEditingCategory(null);
        }}
        onSave={handleAddCategory}
        onDelete={handleDeleteCategory}
        onEditItem={setEditingCategory}
        onReorder={handleReorderCategories as any}
        items={categories}
        title={editingCategory ? 'Sửa loại món' : 'Quản lý loại món ăn'}
        label="Tên loại"
        placeholder="VD: Phở, Bún chả..."
        maxLength={30}
        initialValue={editingCategory?.name || ''}
        isEditing={!!editingCategory}
        editingId={editingCategory?.id ?? null}
      />
    </div>
  );
}
