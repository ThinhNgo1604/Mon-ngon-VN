import { useState, useEffect, useRef } from 'react';
import { X, Save, AlertCircle, Loader2 } from 'lucide-react';
import { Store, Category, Area } from '../types';
import { normalizeName } from '../lib/utils';
import { motion } from 'motion/react';

export interface SaveResult {
  ok: boolean;
  error?: string;
}

interface StoreModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (data: Partial<Store>) => Promise<SaveResult>;
  editData?: Store | null;
  existingStores: Store[];
  categories: Category[];
  areas: Area[];
  user: any;
}

const EMPTY_FORM: Partial<Store> = {
  name: '',
  address: '',
  categoryIds: [],
  areaId: '',
  mapLink: '',
  isActive: true,
};

export default function StoreModal({
  isOpen,
  onClose,
  onSave,
  editData,
  existingStores,
  categories,
  areas,
  user,
}: StoreModalProps) {
  const isAdmin = user?.email === 'nlhthinh95@gmail.com';
  const nameInputRef = useRef<HTMLInputElement>(null);
  const [formData, setFormData] = useState<Partial<Store>>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setFormError(null);
    setIsSubmitting(false);

    if (editData) {
      setFormData({
        ...editData,
        categoryIds: editData.categoryIds || [],
        isActive: editData.isActive !== false,
      });
    } else {
      setFormData({ ...EMPTY_FORM });
      requestAnimationFrame(() => {
        nameInputRef.current?.focus();
      });
    }
  }, [editData, isOpen]);

  const toggleCategory = (id: string) => {
    setFormError(null);
    setFormData((prev) => {
      const current = prev.categoryIds || [];
      const updated = current.includes(id)
        ? current.filter((c) => c !== id)
        : [...current, id];
      return { ...prev, categoryIds: updated };
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    const trimmedName = (formData.name || '').trim();
    const trimmedAddress = (formData.address || '').trim();
    const trimmedMapLink = (formData.mapLink || '').trim();

    const isNameValid = !!trimmedName;
    const isAreaValid = !!formData.areaId;
    const isCategoryValid = isAdmin || !editData ? !!formData.categoryIds?.length : true;
    const isAddressValid = isAdmin || !editData ? !!trimmedAddress : true;

    if (!isNameValid) {
      setFormError('Vui lòng nhập tên cửa hàng!');
      nameInputRef.current?.focus();
      return;
    }
    if (!isAreaValid) {
      setFormError('Vui lòng chọn khu vực!');
      return;
    }
    if (!isCategoryValid) {
      setFormError('Vui lòng chọn ít nhất 1 loại món!');
      return;
    }
    if (!isAddressValid) {
      setFormError('Vui lòng nhập địa chỉ!');
      return;
    }

    // Duplicate check: same normalized store name within the same area
    const normalizedInputName = normalizeName(trimmedName);
    const duplicate = existingStores.find(
      (s) =>
        s.id !== editData?.id &&
        s.areaId === formData.areaId &&
        normalizeName(s.name) === normalizedInputName
    );

    if (duplicate) {
      const areaName = areas.find((a) => a.id === formData.areaId)?.name;
      setFormError(
        areaName
          ? `Cửa hàng "${trimmedName}" đã tồn tại trong khu vực "${areaName}". Vui lòng kiểm tra lại.`
          : `Cửa hàng "${trimmedName}" đã tồn tại trong khu vực này. Vui lòng kiểm tra lại.`
      );
      nameInputRef.current?.focus();
      return;
    }

    const finalData: Partial<Store> = {
      ...formData,
      name: trimmedName,
      address: trimmedAddress || 'Đang cập nhật...',
      mapLink: trimmedMapLink,
      categoryIds: formData.categoryIds || [],
      isActive: formData.isActive !== false,
    };

    setFormError(null);
    setIsSubmitting(true);
    try {
      const result = await onSave(finalData);
      if (!result.ok) {
        setFormError(result.error || 'Không thể lưu thông tin. Vui lòng thử lại.');
        return;
      }

      // Keep modal open and clear form when adding a new store
      if (!editData) {
        setFormData({ ...EMPTY_FORM });
        requestAnimationFrame(() => {
          nameInputRef.current?.focus();
        });
      }
    } catch (err: any) {
      const msg = err?.message || '';
      if (msg.includes('permissions')) {
        setFormError('Lỗi phân quyền: Bạn không có quyền thực hiện thao tác này.');
      } else {
        setFormError('Không thể lưu thông tin. Vui lòng thử lại hoặc liên hệ admin.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.95 }}
        className="bg-white rounded-3xl w-full max-w-lg overflow-hidden shadow-2xl flex flex-col max-h-[90vh]"
      >
        <div className="px-6 py-4 border-b border-gray-100 flex justify-between items-center bg-gray-50 flex-shrink-0">
          <h2 className="text-xl font-bold text-gray-900">
            {editData ? 'Chỉnh sửa món ngon' : 'Thêm món ngon mới'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-2 hover:bg-gray-200 rounded-full transition-colors"
          >
            <X className="w-5 h-5 text-gray-500" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto">
          <div>
            <label className="block text-sm font-bold text-gray-700 mb-1">
              Tên cửa hàng (Tối đa 50 ký tự) <span className="text-brand-red">*</span>
            </label>
            <input
              ref={nameInputRef}
              type="text"
              maxLength={50}
              required
              className="w-full px-4 py-2 border border-gray-300 rounded-xl focus:ring-2 focus:ring-brand-red focus:border-transparent outline-none transition-all"
              value={formData.name || ''}
              onChange={(e) => {
                setFormError(null);
                setFormData({ ...formData, name: e.target.value });
              }}
              placeholder="VD: Phở Thìn Lò Đúc"
            />
            <div className="flex justify-end mt-1">
              <span className={`text-xs ${formData.name?.length === 50 ? 'text-red-500' : 'text-gray-400'}`}>
                {formData.name?.length || 0}/50
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4">
            {(isAdmin || !editData) && (
              <div>
                <label className="block text-sm font-bold text-gray-700 mb-2">
                  Loại món (Có thể chọn nhiều) <span className="text-brand-red">*</span>
                </label>
                <div className="flex flex-wrap gap-2 p-3 border border-gray-200 rounded-2xl bg-gray-50/50">
                  {categories.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => toggleCategory(cat.id)}
                      className={`px-3 py-1.5 rounded-full text-xs font-bold transition-all border ${
                        formData.categoryIds?.includes(cat.id)
                          ? 'bg-brand-red text-white border-brand-red shadow-sm scale-105'
                          : 'bg-white text-gray-600 border-gray-200 hover:border-gray-300'
                      }`}
                    >
                      {cat.name}
                    </button>
                  ))}
                  {categories.length === 0 && (
                    <p className="text-xs text-gray-400 italic">Chưa có loại món nào...</p>
                  )}
                </div>
              </div>
            )}

            <div>
              <label className="block text-sm font-bold text-gray-700 mb-1">
                Khu vực <span className="text-brand-red">*</span>
              </label>
              <select
                required
                className="w-full px-4 py-2 border border-gray-300 rounded-xl focus:ring-2 focus:ring-brand-red focus:border-transparent outline-none transition-all appearance-none bg-white"
                value={formData.areaId || ''}
                onChange={(e) => {
                  setFormError(null);
                  setFormData({ ...formData, areaId: e.target.value });
                }}
              >
                <option value="">Chọn khu vực</option>
                {areas.map((area) => (
                  <option key={area.id} value={area.id}>
                    {area.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {(isAdmin || !editData) && (
            <div>
              <label className="block text-sm font-bold text-gray-700 mb-1">
                Địa chỉ (Tối đa 100 ký tự) <span className="text-brand-red">*</span>
              </label>
              <textarea
                maxLength={100}
                required
                rows={2}
                className="w-full px-4 py-2 border border-gray-300 rounded-xl focus:ring-2 focus:ring-brand-red focus:border-transparent outline-none transition-all"
                value={formData.address || ''}
                onChange={(e) => {
                  setFormError(null);
                  setFormData({ ...formData, address: e.target.value });
                }}
                placeholder="VD: 13 Lò Đúc, Phạm Đình Hổ, Hai Bà Trưng, Hà Nội"
              />
              <div className="flex justify-end mt-1">
                <span className={`text-xs ${formData.address?.length === 100 ? 'text-red-500' : 'text-gray-400'}`}>
                  {formData.address?.length || 0}/100
                </span>
              </div>
            </div>
          )}

          {(isAdmin || !editData) && (
            <div>
              <label className="block text-sm font-bold text-gray-700 mb-1">
                Link Google Maps (Chỉ hiện trong Admin)
              </label>
              <input
                type="url"
                className="w-full px-4 py-2 border border-gray-300 rounded-xl focus:ring-2 focus:ring-brand-red focus:border-transparent outline-none transition-all"
                value={formData.mapLink || ''}
                onChange={(e) => {
                  setFormError(null);
                  setFormData({ ...formData, mapLink: e.target.value });
                }}
                placeholder="https://goo.gl/maps/..."
              />
            </div>
          )}

          {(isAdmin || !editData) && (
            <div className="flex items-center space-x-3 p-3 bg-gray-50 rounded-xl border border-gray-100">
              <label className="text-sm font-bold text-gray-700">Tình trạng quán:</label>
              <div className="flex bg-white p-1 rounded-lg border border-gray-200">
                <button
                  type="button"
                  onClick={() => setFormData({ ...formData, isActive: true })}
                  className={`px-3 py-1 rounded-md text-xs font-bold transition-all ${
                    formData.isActive !== false
                      ? 'bg-green-100 text-green-700 shadow-sm'
                      : 'text-gray-400 hover:text-gray-600'
                  }`}
                >
                  Đang hoạt động
                </button>
                <button
                  type="button"
                  onClick={() => setFormData({ ...formData, isActive: false })}
                  className={`px-3 py-1 rounded-md text-xs font-bold transition-all ${
                    formData.isActive === false
                      ? 'bg-red-100 text-red-700 shadow-sm'
                      : 'text-gray-400 hover:text-gray-600'
                  }`}
                >
                  Ngừng kinh doanh
                </button>
              </div>
            </div>
          )}

          {formError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm font-medium"
            >
              <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5 text-red-600" />
              <span>{formError}</span>
            </div>
          )}

          <div className="pt-2 flex space-x-3">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="flex-1 px-4 py-2 border border-gray-300 text-gray-700 rounded-xl font-bold hover:bg-gray-100 transition-all disabled:opacity-50"
            >
              Đóng
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="flex-1 px-4 py-2 bg-brand-red text-white rounded-xl font-bold hover:bg-red-700 transition-all shadow-md flex items-center justify-center disabled:opacity-60"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Đang lưu...
                </>
              ) : (
                <>
                  <Save className="w-4 h-4 mr-2" />
                  {editData ? 'Cập nhật' : 'Lưu thông tin'}
                </>
              )}
            </button>
          </div>
        </form>
      </motion.div>
    </div>
  );
}
