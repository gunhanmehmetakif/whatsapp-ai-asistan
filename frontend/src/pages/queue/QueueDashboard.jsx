import { ListOrdered, Construction } from 'lucide-react';
import MobileMenuButton from '../../components/MobileMenuButton';

/**
 * QueueDashboard — Sırapiş modülü placeholder
 * Faz 3'te gerçek içerik doldurulacak.
 */
const QueueDashboard = () => {
  return (
    <div className="h-full overflow-y-auto bg-gray-50 dark:bg-[#0b141a]">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
        <div className="mb-2 md:hidden"><MobileMenuButton /></div>
        <div className="flex items-center gap-3 mb-6">
          <div className="w-12 h-12 rounded-xl bg-[#19b319]/10 flex items-center justify-center">
            <ListOrdered className="w-6 h-6 text-[#19b319]" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-zinc-900 dark:text-zinc-100">Sırapiş</h1>
            <p className="text-sm text-zinc-500 dark:text-zinc-400">Randevu ve sıra takibi</p>
          </div>
        </div>

        <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-gray-200 dark:border-white/10 p-8 sm:p-12 text-center">
          <div className="w-16 h-16 rounded-full bg-amber-100 dark:bg-amber-900/20 flex items-center justify-center mx-auto mb-4">
            <Construction className="w-8 h-8 text-amber-600 dark:text-amber-400" />
          </div>
          <h2 className="text-xl font-semibold text-zinc-900 dark:text-zinc-100 mb-2">
            Bu modül yapım aşamasında
          </h2>
          <p className="text-sm text-zinc-500 dark:text-zinc-400 max-w-md mx-auto">
            Sırapiş modülü yakında kullanıma açılacak. Takipte kalın!
          </p>
        </div>
      </div>
    </div>
  );
};

export default QueueDashboard;
