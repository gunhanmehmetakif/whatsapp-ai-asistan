import { useState, useEffect, useCallback } from 'react';
import { ShoppingCart, Plus, ChevronRight, X, Edit3, Truck, CreditCard, CheckCircle, Clock, Ban, Search, RefreshCw } from 'lucide-react';
import MobileMenuButton from '../../components/MobileMenuButton';
import api from '../../config/api';

const STATUS_FLOW = ['beklemede', 'onaylandi', 'odeme_alindi', 'kargoya_verildi', 'teslim_edildi'];
const STATUS_CONFIG = {
  beklemede:        { label: 'Beklemede',        color: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-300', icon: Clock },
  onaylandi:        { label: 'Onaylandı',        color: 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300',       icon: CheckCircle },
  odeme_alindi:     { label: 'Ödeme Alındı',     color: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300', icon: CreditCard },
  kargoya_verildi:  { label: 'Kargoya Verildi',  color: 'bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-300', icon: Truck },
  teslim_edildi:    { label: 'Teslim Edildi',     color: 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300',     icon: CheckCircle },
  iptal:            { label: 'İptal Edildi',      color: 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300',             icon: Ban },
};
const PAYMENT_LABELS = { cash: 'Nakit', card: 'Kart', transfer: 'Havale/EFT', other: 'Diğer' };

function getNextStatus(current) {
  const idx = STATUS_FLOW.indexOf(current);
  if (idx === -1 || idx >= STATUS_FLOW.length - 1) return null;
  return STATUS_FLOW[idx + 1];
}

function StatusBadge({ status }) {
  const cfg = STATUS_CONFIG[status] || STATUS_CONFIG.beklemede;
  const Icon = cfg.icon;
  return (
    <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium ${cfg.color}`}>
      <Icon className="w-3.5 h-3.5" />
      {cfg.label}
    </span>
  );
}

const OrdersDashboard = () => {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filterStatus, setFilterStatus] = useState('');
  const [searchPhone, setSearchPhone] = useState('');
  const [showNewModal, setShowNewModal] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [editingNote, setEditingNote] = useState(null);
  const [noteText, setNoteText] = useState('');

  const loadOrders = useCallback(async () => {
    setLoading(true);
    try {
      const params = {};
      if (filterStatus) params.status = filterStatus;
      if (searchPhone.trim()) params.phone = searchPhone.trim();
      const res = await api.get('/orders', { params });
      setOrders(res.data);
    } catch (err) {
      console.error('Orders load error:', err);
    } finally {
      setLoading(false);
    }
  }, [filterStatus, searchPhone]);

  useEffect(() => { loadOrders(); }, [loadOrders]);

  const handleAdvanceStatus = async (orderId) => {
    try {
      const res = await api.put(`/orders/${orderId}/status`, { action: 'next' });
      setOrders(prev => prev.map(o => o.id === orderId ? res.data : o));
      if (selectedOrder?.id === orderId) setSelectedOrder(res.data);
    } catch (err) {
      alert(err.response?.data?.error || 'Durum güncellenemedi');
    }
  };

  const handleCancel = async (orderId) => {
    if (!confirm('Sipariş iptal edilecek. Devam?')) return;
    try {
      const res = await api.put(`/orders/${orderId}/status`, { action: 'cancel' });
      setOrders(prev => prev.map(o => o.id === orderId ? res.data : o));
      if (selectedOrder?.id === orderId) setSelectedOrder(res.data);
    } catch (err) {
      alert(err.response?.data?.error || 'İptal edilemedi');
    }
  };

  const handleSaveNote = async (orderId) => {
    try {
      const res = await api.put(`/orders/${orderId}/note`, { note: noteText });
      setOrders(prev => prev.map(o => o.id === orderId ? res.data : o));
      if (selectedOrder?.id === orderId) setSelectedOrder(res.data);
      setEditingNote(null);
    } catch (err) {
      alert(err.response?.data?.error || 'Not güncellenemedi');
    }
  };

  // Sipariş oluşturma
  const [newOrder, setNewOrder] = useState({
    customer_name: '', customer_phone: '', delivery_address: '',
    payment_type: 'other', note: '',
    products: [{ name: '', qty: 1, price: 0 }],
  });
  const [creating, setCreating] = useState(false);

  const handleCreate = async (e) => {
    e.preventDefault();
    if (newOrder.products.some(p => !p.name.trim())) {
      alert('Tüm ürünlerin adı doldurulmalı');
      return;
    }
    setCreating(true);
    try {
      const res = await api.post('/orders', newOrder);
      setOrders(prev => [res.data, ...prev]);
      setShowNewModal(false);
      setNewOrder({
        customer_name: '', customer_phone: '', delivery_address: '',
        payment_type: 'other', note: '',
        products: [{ name: '', qty: 1, price: 0 }],
      });
    } catch (err) {
      alert(err.response?.data?.errors?.[0]?.msg || err.response?.data?.error || 'Oluşturulamadı');
    } finally {
      setCreating(false);
    }
  };

  // Durum sayaçları
  const statusCounts = {};
  for (const s of [...STATUS_FLOW, 'iptal']) {
    statusCounts[s] = orders.filter(o => o.status === s).length;
  }

  return (
    <div className="h-full overflow-y-auto bg-gray-50 dark:bg-[#0b141a]">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {/* Header */}
        <div className="mb-2 md:hidden"><MobileMenuButton /></div>
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-xl bg-[#19b319]/10 flex items-center justify-center">
              <ShoppingCart className="w-6 h-6 text-[#19b319]" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-zinc-900 dark:text-zinc-100">Siparişler</h1>
              <p className="text-sm text-zinc-500 dark:text-zinc-400">Sipariş yönetimi ve takibi</p>
            </div>
          </div>
          <button
            onClick={() => setShowNewModal(true)}
            className="flex items-center gap-2 px-4 py-2.5 bg-[#19b319] hover:bg-[#148f14] text-white rounded-xl font-medium text-sm transition-colors"
          >
            <Plus className="w-4 h-4" /> Yeni Sipariş
          </button>
        </div>

        {/* Durum kartları */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 mb-6">
          <button
            onClick={() => setFilterStatus('')}
            className={`p-3 rounded-xl border text-left transition-colors ${!filterStatus ? 'border-[#19b319] bg-[#19b319]/5' : 'border-gray-200 dark:border-white/10 bg-white dark:bg-zinc-900'}`}
          >
            <div className="text-2xl font-bold text-zinc-900 dark:text-zinc-100">{orders.length}</div>
            <div className="text-xs text-zinc-500 dark:text-zinc-400">Tümü</div>
          </button>
          {STATUS_FLOW.map(s => (
            <button
              key={s}
              onClick={() => setFilterStatus(filterStatus === s ? '' : s)}
              className={`p-3 rounded-xl border text-left transition-colors ${filterStatus === s ? 'border-[#19b319] bg-[#19b319]/5' : 'border-gray-200 dark:border-white/10 bg-white dark:bg-zinc-900'}`}
            >
              <div className="text-2xl font-bold text-zinc-900 dark:text-zinc-100">{statusCounts[s] || 0}</div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400">{STATUS_CONFIG[s].label}</div>
            </button>
          ))}
        </div>

        {/* Arama + Filtre */}
        <div className="flex gap-3 mb-4">
          <div className="flex-1 relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-400" />
            <input
              type="text"
              placeholder="Telefon ile ara..."
              value={searchPhone}
              onChange={(e) => setSearchPhone(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-gray-200 dark:border-white/10 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 text-sm focus:outline-none focus:ring-2 focus:ring-[#19b319]/30"
            />
          </div>
          <button onClick={loadOrders} className="p-2.5 rounded-xl border border-gray-200 dark:border-white/10 bg-white dark:bg-zinc-900 hover:bg-gray-50 dark:hover:bg-zinc-800 transition-colors">
            <RefreshCw className={`w-4 h-4 text-zinc-500 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {/* Sipariş Listesi */}
        {loading ? (
          <div className="flex items-center justify-center py-16">
            <div className="w-8 h-8 border-4 border-emerald-500/30 border-t-emerald-500 rounded-full animate-spin" />
          </div>
        ) : orders.length === 0 ? (
          <div className="text-center py-16 bg-white dark:bg-zinc-900 rounded-2xl border border-gray-200 dark:border-white/10">
            <ShoppingCart className="w-12 h-12 text-zinc-300 dark:text-zinc-600 mx-auto mb-3" />
            <p className="text-zinc-500 dark:text-zinc-400">Henüz sipariş yok</p>
          </div>
        ) : (
          <div className="space-y-3">
            {orders.map(order => {
              const nextStatus = getNextStatus(order.status);
              const isFinal = order.status === 'teslim_edildi' || order.status === 'iptal';
              return (
                <div key={order.id} className="bg-white dark:bg-zinc-900 rounded-2xl border border-gray-200 dark:border-white/10 p-4 hover:shadow-sm transition-shadow">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex-1 min-w-0 cursor-pointer" onClick={() => setSelectedOrder(order)}>
                      <div className="flex items-center gap-2 mb-1">
                        <span className="font-semibold text-zinc-900 dark:text-zinc-100">#{order.id}</span>
                        <StatusBadge status={order.status} />
                      </div>
                      <div className="text-sm text-zinc-700 dark:text-zinc-300 font-medium">{order.customer_name}</div>
                      <div className="text-xs text-zinc-500 dark:text-zinc-400">{order.customer_phone}</div>
                      {order.products && Array.isArray(order.products) && (
                        <div className="text-xs text-zinc-400 dark:text-zinc-500 mt-1">
                          {order.products.length} ürün · {PAYMENT_LABELS[order.payment_type] || order.payment_type}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {!isFinal && nextStatus && (
                        <button
                          onClick={() => handleAdvanceStatus(order.id)}
                          className="flex items-center gap-1 px-3 py-1.5 bg-[#19b319] hover:bg-[#148f14] text-white rounded-lg text-xs font-medium transition-colors"
                          title={`→ ${STATUS_CONFIG[nextStatus].label}`}
                        >
                          <ChevronRight className="w-3.5 h-3.5" />
                          {STATUS_CONFIG[nextStatus].label}
                        </button>
                      )}
                      {!isFinal && (
                        <button
                          onClick={() => handleCancel(order.id)}
                          className="p-1.5 rounded-lg text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors"
                          title="İptal Et"
                        >
                          <Ban className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center justify-between mt-2 pt-2 border-t border-gray-100 dark:border-white/5">
                    <span className="text-xs text-zinc-400">{new Date(order.created_at).toLocaleString('tr-TR')}</span>
                    {order.updated_at !== order.created_at && (
                      <span className="text-xs text-zinc-400">Güncelleme: {new Date(order.updated_at).toLocaleString('tr-TR')}</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* === Sipariş Detay Modal === */}
      {selectedOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50" onClick={() => setSelectedOrder(null)}>
          <div className="bg-white dark:bg-zinc-900 rounded-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between p-5 border-b border-gray-100 dark:border-white/10">
              <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-100">Sipariş #{selectedOrder.id}</h2>
              <button onClick={() => setSelectedOrder(null)} className="p-1 rounded-lg hover:bg-gray-100 dark:hover:bg-white/10 transition-colors">
                <X className="w-5 h-5 text-zinc-500" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div className="flex items-center gap-2">
                <StatusBadge status={selectedOrder.status} />
                {selectedOrder.next_status && (
                  <span className="text-xs text-zinc-400">→ Sonraki: {STATUS_CONFIG[selectedOrder.next_status]?.label}</span>
                )}
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400 mb-1">Müşteri</div>
                  <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">{selectedOrder.customer_name}</div>
                </div>
                <div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400 mb-1">Telefon</div>
                  <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">{selectedOrder.customer_phone}</div>
                </div>
              </div>

              {selectedOrder.delivery_address && (
                <div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400 mb-1">Teslimat Adresi</div>
                  <div className="text-sm text-zinc-900 dark:text-zinc-100 bg-gray-50 dark:bg-zinc-800 rounded-lg p-3">{selectedOrder.delivery_address}</div>
                </div>
              )}

              <div>
                <div className="text-xs text-zinc-500 dark:text-zinc-400 mb-1">Ödeme Türü</div>
                <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">{PAYMENT_LABELS[selectedOrder.payment_type] || selectedOrder.payment_type}</div>
              </div>

              {/* Ürünler */}
              <div>
                <div className="text-xs text-zinc-500 dark:text-zinc-400 mb-2">Ürünler</div>
                <div className="border border-gray-200 dark:border-white/10 rounded-lg overflow-hidden">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="bg-gray-50 dark:bg-zinc-800 text-xs text-zinc-500 dark:text-zinc-400">
                        <th className="text-left px-3 py-2">Ürün</th>
                        <th className="text-center px-3 py-2">Adet</th>
                        <th className="text-right px-3 py-2">Fiyat</th>
                      </tr>
                    </thead>
                    <tbody>
                      {Array.isArray(selectedOrder.products) && selectedOrder.products.map((p, i) => (
                        <tr key={i} className="border-t border-gray-100 dark:border-white/5">
                          <td className="px-3 py-2 text-zinc-900 dark:text-zinc-100">{p.name}</td>
                          <td className="px-3 py-2 text-center text-zinc-700 dark:text-zinc-300">{p.qty}</td>
                          <td className="px-3 py-2 text-right text-zinc-700 dark:text-zinc-300">{p.price != null ? `₺${p.price}` : '-'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Not */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs text-zinc-500 dark:text-zinc-400">Not</span>
                  {editingNote !== selectedOrder.id && (
                    <button
                      onClick={() => { setEditingNote(selectedOrder.id); setNoteText(selectedOrder.note || ''); }}
                      className="text-xs text-[#19b319] hover:underline flex items-center gap-1"
                    >
                      <Edit3 className="w-3 h-3" /> Düzenle
                    </button>
                  )}
                </div>
                {editingNote === selectedOrder.id ? (
                  <div className="space-y-2">
                    <textarea
                      value={noteText}
                      onChange={(e) => setNoteText(e.target.value)}
                      rows={3}
                      className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-white/10 bg-white dark:bg-zinc-800 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#19b319]/30"
                    />
                    <div className="flex gap-2">
                      <button onClick={() => handleSaveNote(selectedOrder.id)} className="px-3 py-1 bg-[#19b319] text-white rounded-lg text-xs font-medium">Kaydet</button>
                      <button onClick={() => setEditingNote(null)} className="px-3 py-1 bg-gray-200 dark:bg-zinc-700 text-zinc-700 dark:text-zinc-300 rounded-lg text-xs">İptal</button>
                    </div>
                  </div>
                ) : (
                  <div className="text-sm text-zinc-700 dark:text-zinc-300 bg-gray-50 dark:bg-zinc-800 rounded-lg p-3 min-h-[2rem]">
                    {selectedOrder.note || <span className="text-zinc-400 italic">Not eklenmemiş</span>}
                  </div>
                )}
              </div>

              {/* Tarihler */}
              <div className="grid grid-cols-2 gap-4 pt-2 border-t border-gray-100 dark:border-white/5">
                <div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">Oluşturulma</div>
                  <div className="text-xs text-zinc-700 dark:text-zinc-300">{new Date(selectedOrder.created_at).toLocaleString('tr-TR')}</div>
                </div>
                <div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">Son Güncelleme</div>
                  <div className="text-xs text-zinc-700 dark:text-zinc-300">{new Date(selectedOrder.updated_at).toLocaleString('tr-TR')}</div>
                </div>
              </div>

              {/* Aksiyon butonları */}
              {selectedOrder.status !== 'teslim_edildi' && selectedOrder.status !== 'iptal' && (
                <div className="flex gap-2 pt-3 border-t border-gray-100 dark:border-white/5">
                  {selectedOrder.next_status && (
                    <button
                      onClick={() => handleAdvanceStatus(selectedOrder.id)}
                      className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 bg-[#19b319] hover:bg-[#148f14] text-white rounded-xl font-medium text-sm transition-colors"
                    >
                      <ChevronRight className="w-4 h-4" />
                      {STATUS_CONFIG[selectedOrder.next_status].label} Yap
                    </button>
                  )}
                  <button
                    onClick={() => handleCancel(selectedOrder.id)}
                    className="px-4 py-2.5 bg-red-50 hover:bg-red-100 dark:bg-red-900/20 dark:hover:bg-red-900/30 text-red-600 rounded-xl font-medium text-sm transition-colors"
                  >
                    İptal Et
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* === Yeni Sipariş Modal === */}
      {showNewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50" onClick={() => setShowNewModal(false)}>
          <div className="bg-white dark:bg-zinc-900 rounded-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between p-5 border-b border-gray-100 dark:border-white/10">
              <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-100">Yeni Sipariş</h2>
              <button onClick={() => setShowNewModal(false)} className="p-1 rounded-lg hover:bg-gray-100 dark:hover:bg-white/10 transition-colors">
                <X className="w-5 h-5 text-zinc-500" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-1">Müşteri Adı *</label>
                <input
                  type="text" required
                  value={newOrder.customer_name}
                  onChange={e => setNewOrder({ ...newOrder, customer_name: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-200 dark:border-white/10 bg-white dark:bg-zinc-800 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#19b319]/30"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-1">Müşteri Telefonu *</label>
                <input
                  type="tel" required
                  value={newOrder.customer_phone}
                  onChange={e => setNewOrder({ ...newOrder, customer_phone: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-200 dark:border-white/10 bg-white dark:bg-zinc-800 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#19b319]/30"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-1">Teslimat Adresi</label>
                <textarea
                  value={newOrder.delivery_address}
                  onChange={e => setNewOrder({ ...newOrder, delivery_address: e.target.value })}
                  rows={2}
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-200 dark:border-white/10 bg-white dark:bg-zinc-800 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#19b319]/30"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-1">Ödeme Türü</label>
                <select
                  value={newOrder.payment_type}
                  onChange={e => setNewOrder({ ...newOrder, payment_type: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-200 dark:border-white/10 bg-white dark:bg-zinc-800 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#19b319]/30"
                >
                  <option value="cash">Nakit</option>
                  <option value="card">Kart</option>
                  <option value="transfer">Havale/EFT</option>
                  <option value="other">Diğer</option>
                </select>
              </div>

              {/* Ürünler */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Ürünler *</label>
                  <button
                    type="button"
                    onClick={() => setNewOrder({ ...newOrder, products: [...newOrder.products, { name: '', qty: 1, price: 0 }] })}
                    className="text-xs text-[#19b319] hover:underline"
                  >
                    + Ürün Ekle
                  </button>
                </div>
                <div className="space-y-2">
                  {newOrder.products.map((p, i) => (
                    <div key={i} className="flex gap-2 items-center">
                      <input
                        type="text" placeholder="Ürün adı" required
                        value={p.name}
                        onChange={e => {
                          const products = [...newOrder.products];
                          products[i] = { ...products[i], name: e.target.value };
                          setNewOrder({ ...newOrder, products });
                        }}
                        className="flex-1 px-3 py-2 rounded-lg border border-gray-200 dark:border-white/10 bg-white dark:bg-zinc-800 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#19b319]/30"
                      />
                      <input
                        type="number" placeholder="Adet" min="1"
                        value={p.qty}
                        onChange={e => {
                          const products = [...newOrder.products];
                          products[i] = { ...products[i], qty: parseInt(e.target.value) || 1 };
                          setNewOrder({ ...newOrder, products });
                        }}
                        className="w-16 px-2 py-2 rounded-lg border border-gray-200 dark:border-white/10 bg-white dark:bg-zinc-800 text-sm text-center text-zinc-900 dark:text-zinc-100 focus:outline-none"
                      />
                      <input
                        type="number" placeholder="₺" min="0" step="0.01"
                        value={p.price || ''}
                        onChange={e => {
                          const products = [...newOrder.products];
                          products[i] = { ...products[i], price: parseFloat(e.target.value) || 0 };
                          setNewOrder({ ...newOrder, products });
                        }}
                        className="w-24 px-2 py-2 rounded-lg border border-gray-200 dark:border-white/10 bg-white dark:bg-zinc-800 text-sm text-right text-zinc-900 dark:text-zinc-100 focus:outline-none"
                      />
                      {newOrder.products.length > 1 && (
                        <button
                          type="button"
                          onClick={() => {
                            const products = newOrder.products.filter((_, idx) => idx !== i);
                            setNewOrder({ ...newOrder, products });
                          }}
                          className="p-1 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-1">Not</label>
                <textarea
                  value={newOrder.note}
                  onChange={e => setNewOrder({ ...newOrder, note: e.target.value })}
                  rows={2}
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-200 dark:border-white/10 bg-white dark:bg-zinc-800 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#19b319]/30"
                />
              </div>

              <button
                type="submit"
                disabled={creating}
                className="w-full py-2.5 bg-[#19b319] hover:bg-[#148f14] text-white rounded-xl font-medium text-sm transition-colors disabled:opacity-50"
              >
                {creating ? 'Oluşturuluyor...' : 'Sipariş Oluştur'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default OrdersDashboard;
