import { CheckCircle2, X } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

export interface ToastState {
  id: number;
  message: string;
}

interface SuccessToastProps {
  toast: ToastState | null;
  onDismiss: () => void;
}

export default function SuccessToast({ toast, onDismiss }: SuccessToastProps) {
  return (
    <div className="fixed top-5 right-4 sm:right-6 z-[70] pointer-events-none flex justify-end">
      <AnimatePresence mode="wait">
        {toast && (
          <motion.div
            key={toast.id}
            initial={{ opacity: 0, y: -12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.96 }}
            transition={{ duration: 0.18 }}
            role="status"
            aria-live="polite"
            className="pointer-events-auto flex items-center gap-2.5 bg-emerald-600 text-white px-4 py-2.5 rounded-xl shadow-lg shadow-emerald-900/15 border border-emerald-500/50 max-w-sm"
          >
            <CheckCircle2 className="w-4 h-4 flex-shrink-0 text-emerald-100" />
            <span className="text-sm font-semibold leading-snug">{toast.message}</span>
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Đóng thông báo"
              className="ml-1 p-0.5 rounded-md text-emerald-100 hover:text-white hover:bg-emerald-700/60 transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
