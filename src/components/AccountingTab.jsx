import React, { useState, useMemo, useEffect } from 'react';
import {
  Plus,
  Pencil,
  X,
  Calculator,
  Truck
} from 'lucide-react';
import { formatPrice } from '../utils/store';
import { haptic } from '../utils/telegram';

const LAST_RATE_KEY = 'scredtres_last_yuan_rate_v1';

function getSavedYuanRate() {
  try {
    const raw = localStorage.getItem(LAST_RATE_KEY);
    const num = Number(raw);
    if (Number.isFinite(num) && num > 0) return String(num);
  } catch {}
  return '13.5';
}

function saveLastYuanRate(rate) {
  try {
    const num = Number(rate);
    if (Number.isFinite(num) && num > 0) {
      localStorage.setItem(LAST_RATE_KEY, String(num));
    }
  } catch {}
}

function computeEntryNumbers(entry, includeDeliveryOverride = null) {
  const yuanPrice = Math.max(0, Number(entry?.yuanPrice) || 0);
  const yuanRate = Math.max(0, Number(entry?.yuanRate) || 0);
  const clientPaid = Math.max(0, Number(entry?.clientPaid) || 0);
  const deliveryCost = Math.max(0, Number(entry?.deliveryCost) || 0);
  const includeDelivery =
    includeDeliveryOverride !== null
      ? Boolean(includeDeliveryOverride)
      : entry?.includeDelivery !== false;

  const purchaseRub = Math.round(yuanPrice * yuanRate);
  const revenueWithOrWithoutDelivery = includeDelivery
    ? clientPaid + deliveryCost
    : clientPaid;
  const profit = revenueWithOrWithoutDelivery - purchaseRub;

  return {
    yuanPrice,
    yuanRate,
    purchaseRub,
    clientPaid,
    deliveryCost,
    includeDelivery,
    grossTotal: revenueWithOrWithoutDelivery,
    profit
  };
}

export default function AccountingTab({
  entries = [],
  orders = [],
  onSaveEntry,
  onDeleteEntry,
  requestConfirmDelete
}) {
  const [viewIncludeDelivery, setViewIncludeDelivery] = useState(true);
  const [editingEntry, setEditingEntry] = useState(null);
  const [selectedOrderId, setSelectedOrderId] = useState('');
  const [title, setTitle] = useState('');
  const [yuanPrice, setYuanPrice] = useState('');
  const [yuanRate, setYuanRate] = useState(() => getSavedYuanRate());
  const [clientPaid, setClientPaid] = useState('');
  const [deliveryCost, setDeliveryCost] = useState('0');
  const [formIncludeDelivery, setFormIncludeDelivery] = useState(true);
  const [note, setNote] = useState('');
  const [formError, setFormError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!editingEntry && entries.length > 0) {
      const latestRate = Number(entries[0]?.yuanRate);
      if (Number.isFinite(latestRate) && latestRate > 0) {
        saveLastYuanRate(latestRate);
      }
    }
  }, [entries, editingEntry]);

  const summary = useMemo(() => {
    let totalProfit = 0;
    let totalGross = 0;
    let totalPurchaseRub = 0;
    let totalYuan = 0;
    let totalDelivery = 0;

    for (const e of entries) {
      const calc = computeEntryNumbers(e, viewIncludeDelivery);
      totalProfit += calc.profit;
      totalGross += calc.grossTotal;
      totalPurchaseRub += calc.purchaseRub;
      totalYuan += calc.yuanPrice;
      totalDelivery += calc.deliveryCost;
    }

    return {
      count: entries.length,
      totalProfit,
      totalGross,
      totalPurchaseRub,
      totalYuan: Math.round(totalYuan * 100) / 100,
      totalDelivery
    };
  }, [entries, viewIncludeDelivery]);

  const liveFormCalc = useMemo(
    () =>
      computeEntryNumbers(
        {
          yuanPrice,
          yuanRate,
          clientPaid,
          deliveryCost,
          includeDelivery: formIncludeDelivery
        },
        formIncludeDelivery
      ),
    [yuanPrice, yuanRate, clientPaid, deliveryCost, formIncludeDelivery]
  );

  const openNewForm = () => {
    haptic.light();
    setEditingEntry({ id: null });
    setSelectedOrderId('');
    setTitle('');
    setYuanPrice('');
    setYuanRate(getSavedYuanRate());
    setClientPaid('');
    setDeliveryCost('0');
    setFormIncludeDelivery(viewIncludeDelivery);
    setNote('');
    setFormError('');
  };

  const openEditForm = (entry) => {
    haptic.light();
    setEditingEntry(entry);
    setSelectedOrderId(entry.orderId || '');
    setTitle(entry.title || '');
    setYuanPrice(String(entry.yuanPrice ?? ''));
    setYuanRate(String(entry.yuanRate || getSavedYuanRate()));
    setClientPaid(String(entry.clientPaid ?? ''));
    setDeliveryCost(String(entry.deliveryCost ?? '0'));
    setFormIncludeDelivery(entry.includeDelivery !== false);
    setNote(entry.note || '');
    setFormError('');
  };

  const handlePickOrder = (orderId) => {
    setSelectedOrderId(orderId);
    if (!orderId) return;
    const ord = orders.find((o) => o.orderId === orderId);
    if (!ord) return;

    const firstItems = (ord.items || [])
      .map((it) => `${it.name}${it.size ? ` (${it.size})` : ''}${it.quantity > 1 ? ` ×${it.quantity}` : ''}`)
      .join(', ');
    const customerTag = ord.customer?.telegramUsername || ord.customer?.fullName || '';
    const autoTitle = [firstItems || ord.orderId, customerTag].filter(Boolean).join(' · ').slice(0, 175);

    const itemsSubtotal = Math.max(
      0,
      (Number(ord.pricing?.subtotal) || 0) - (Number(ord.pricing?.discount) || 0)
    );
    const shipping = Math.max(0, Number(ord.pricing?.shipping) || 0);

    setTitle(autoTitle);
    setClientPaid(String(itemsSubtotal > 0 ? itemsSubtotal : Number(ord.pricing?.total) || 0));
    setDeliveryCost(String(shipping));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSaving) return;
    setFormError('');

    const cleanTitle = title.trim();
    const numYuan = Number(yuanPrice || 0);
    const numRate = Number(yuanRate);
    const numClientPaid = Number(clientPaid || 0);
    const numDelivery = Number(deliveryCost || 0);

    if (!cleanTitle) {
      setFormError('Введите название товара или сделки.');
      haptic.error();
      return;
    }
    if (!Number.isFinite(numYuan) || numYuan < 0) {
      setFormError('Укажите корректную цену в юанях.');
      haptic.error();
      return;
    }
    if (!Number.isFinite(numRate) || numRate <= 0) {
      setFormError('Укажите корректный курс юаня (> 0).');
      haptic.error();
      return;
    }
    if (!Number.isFinite(numClientPaid) || numClientPaid < 0) {
      setFormError('Укажите корректную сумму оплаты клиента.');
      haptic.error();
      return;
    }
    if (!Number.isFinite(numDelivery) || numDelivery < 0) {
      setFormError('Укажите корректную стоимость доставки (или 0).');
      haptic.error();
      return;
    }

    saveLastYuanRate(numRate);
    const now = new Date().toISOString();
    const payload = {
      id: editingEntry?.id || `acc-${Date.now()}`,
      orderId: selectedOrderId.trim(),
      title: cleanTitle,
      yuanPrice: Math.round(numYuan * 100) / 100,
      yuanRate: Math.round(numRate * 100) / 100,
      clientPaid: Math.round(numClientPaid),
      deliveryCost: Math.round(numDelivery),
      includeDelivery: formIncludeDelivery,
      note: note.trim(),
      createdAt: editingEntry?.createdAt || now,
      updatedAt: now
    };

    setIsSaving(true);
    const res = await onSaveEntry(payload);
    setIsSaving(false);

    if (res && res.ok === false) {
      setFormError(res.error || 'Не удалось сохранить запись учёта.');
      haptic.error();
      return;
    }

    haptic.success();
    setEditingEntry(null);
  };

  return (
    <div className="space-y-4 text-xs">
      {/* Delivery mode toggle + Summary cards */}
      <div className="p-3.5 rounded-2xl bg-[#08080a] border border-[#1c1c20] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-white font-semibold">
            <Calculator className="w-4 h-4" />
            <span>Финансовый учёт ({summary.count})</span>
          </div>

          <div className="inline-flex rounded-full bg-black border border-[#222226] p-0.5">
            <button
              type="button"
              onClick={() => {
                haptic.select();
                setViewIncludeDelivery(true);
              }}
              className={`px-3 py-1 rounded-full text-[10.5px] transition-colors cursor-pointer ${
                viewIncludeDelivery
                  ? 'bg-white text-black font-semibold'
                  : 'text-[#888888] hover:text-white'
              }`}
            >
              С учётом доставки
            </button>
            <button
              type="button"
              onClick={() => {
                haptic.select();
                setViewIncludeDelivery(false);
              }}
              className={`px-3 py-1 rounded-full text-[10.5px] transition-colors cursor-pointer ${
                !viewIncludeDelivery
                  ? 'bg-white text-black font-semibold'
                  : 'text-[#888888] hover:text-white'
              }`}
            >
              Без учёта доставки
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="p-3 rounded-xl bg-black border border-[#18181b] space-y-0.5">
            <div className="text-[10px] uppercase tracking-wider text-[#777777]">
              Выручка ({viewIncludeDelivery ? 'с дост.' : 'без дост.'})
            </div>
            <div
              className={`text-base font-bold ${
                summary.totalProfit >= 0 ? 'text-white' : 'text-red-400'
              }`}
            >
              {summary.totalProfit >= 0 ? `+${formatPrice(summary.totalProfit)}` : formatPrice(summary.totalProfit)}
            </div>
          </div>

          <div className="p-3 rounded-xl bg-black border border-[#18181b] space-y-0.5">
            <div className="text-[10px] uppercase tracking-wider text-[#777777]">
              Заплатили клиенты
            </div>
            <div className="text-base font-bold text-white">
              {formatPrice(summary.totalGross)}
            </div>
          </div>

          <div className="p-3 rounded-xl bg-black border border-[#18181b] space-y-0.5">
            <div className="text-[10px] uppercase tracking-wider text-[#777777]">
              Закупка в Китае
            </div>
            <div className="text-base font-bold text-white">
              {formatPrice(summary.totalPurchaseRub)}
            </div>
            <div className="text-[10px] text-[#666666]">{summary.totalYuan} ¥</div>
          </div>

          <div className="p-3 rounded-xl bg-black border border-[#18181b] space-y-0.5">
            <div className="text-[10px] uppercase tracking-wider text-[#777777]">
              Вышло за доставку
            </div>
            <div className="text-base font-bold text-white">
              {formatPrice(summary.totalDelivery)}
            </div>
          </div>
        </div>
      </div>

      {/* Add Entry Button / Form */}
      {!editingEntry ? (
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] text-[#777777]">
            Записи видны владельцу и поддержке
          </span>
          <button
            type="button"
            onClick={openNewForm}
            className="px-4 py-2.5 rounded-full bg-white text-black hover:bg-[#dddddd] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Добавить запись</span>
          </button>
        </div>
      ) : (
        <form
          onSubmit={handleSubmit}
          className="p-4 rounded-2xl bg-[#08080a] border border-[#222226] space-y-3.5"
        >
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-white">
              {editingEntry.id ? 'Редактировать запись' : 'Новая запись учёта'}
            </span>
            <button
              type="button"
              onClick={() => setEditingEntry(null)}
              className="text-[#888888] hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {formError && (
            <div className="p-2.5 rounded-xl border border-red-500/40 bg-red-500/10 text-red-300 text-[11px]">
              {formError}
            </div>
          )}

          {orders.length > 0 && (
            <div>
              <label className="block text-[11px] text-[#777777] mb-1">
                Подтянуть из заказа (необязательно)
              </label>
              <select
                value={selectedOrderId}
                onChange={(e) => handlePickOrder(e.target.value)}
                className="w-full bg-black border border-[#222226] focus:border-white text-white px-3.5 py-2.5 rounded-xl outline-none"
              >
                <option value="">— Ввести вручную —</option>
                {orders.slice(0, 80).map((o) => (
                  <option key={o.orderId} value={o.orderId}>
                    {o.orderId} · {o.customer?.fullName || 'Покупатель'} · {formatPrice(o.pricing?.total)}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-[11px] text-[#777777] mb-1">
              Название вещи / клиент *
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Напр. Rick Owens Hoodie · @username"
              className="w-full bg-black border border-[#222226] focus:border-white text-white px-3.5 py-2.5 rounded-xl outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] text-[#777777] mb-1">
                Цена в Китае (¥) *
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={yuanPrice}
                onChange={(e) => setYuanPrice(e.target.value)}
                placeholder="350"
                className="w-full bg-black border border-[#222226] focus:border-white text-white px-3.5 py-2.5 rounded-xl outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] text-[#777777] mb-1">
                Курс юаня (₽) *
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={yuanRate}
                onChange={(e) => setYuanRate(e.target.value)}
                placeholder="13.5"
                className="w-full bg-black border border-[#222226] focus:border-white text-white px-3.5 py-2.5 rounded-xl outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] text-[#777777] mb-1">
                Заплатил клиент (₽) *
              </label>
              <input
                type="number"
                min="0"
                required
                value={clientPaid}
                onChange={(e) => setClientPaid(e.target.value)}
                placeholder="6500"
                className="w-full bg-black border border-[#222226] focus:border-white text-white px-3.5 py-2.5 rounded-xl outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] text-[#777777] mb-1">
                Доставка (₽, или 0)
              </label>
              <input
                type="number"
                min="0"
                value={deliveryCost}
                onChange={(e) => setDeliveryCost(e.target.value)}
                placeholder="0"
                className="w-full bg-black border border-[#222226] focus:border-white text-white px-3.5 py-2.5 rounded-xl outline-none"
              />
            </div>
          </div>

          {/* Toggle: include delivery in revenue or not */}
          <div className="flex items-center justify-between gap-2 pt-1">
            <span className="text-[11px] text-[#aaaaaa] flex items-center gap-1.5">
              <Truck className="w-3.5 h-3.5" />
              <span>Расчёт выручки:</span>
            </span>
            <div className="inline-flex rounded-full bg-black border border-[#222226] p-0.5">
              <button
                type="button"
                onClick={() => {
                  haptic.select();
                  setFormIncludeDelivery(true);
                }}
                className={`px-3 py-1 rounded-full text-[10.5px] transition-colors cursor-pointer ${
                  formIncludeDelivery
                    ? 'bg-white text-black font-semibold'
                    : 'text-[#888888] hover:text-white'
                }`}
              >
                С учётом доставки
              </button>
              <button
                type="button"
                onClick={() => {
                  haptic.select();
                  setFormIncludeDelivery(false);
                }}
                className={`px-3 py-1 rounded-full text-[10.5px] transition-colors cursor-pointer ${
                  !formIncludeDelivery
                    ? 'bg-white text-black font-semibold'
                    : 'text-[#888888] hover:text-white'
                }`}
              >
                Без учёта доставки
              </button>
            </div>
          </div>

          {/* Live Calculation Preview */}
          <div className="p-3 rounded-xl bg-black border border-[#1a1a1f] space-y-1 text-[11px]">
            <div className="flex justify-between text-[#888888]">
              <span>Закупка ({liveFormCalc.yuanPrice} ¥ × {liveFormCalc.yuanRate} ₽):</span>
              <span className="text-white">{formatPrice(liveFormCalc.purchaseRub)}</span>
            </div>
            <div className="flex justify-between text-[#888888]">
              <span>Доставка:</span>
              <span className="text-white">{formatPrice(liveFormCalc.deliveryCost)}</span>
            </div>
            <div className="flex justify-between pt-1 border-t border-[#141418] text-xs font-semibold">
              <span className="text-[#aaaaaa]">
                Выручка ({formIncludeDelivery ? 'с доставкой' : 'без доставки'}):
              </span>
              <span className={liveFormCalc.profit >= 0 ? 'text-white' : 'text-red-400'}>
                {liveFormCalc.profit >= 0
                  ? `+${formatPrice(liveFormCalc.profit)}`
                  : formatPrice(liveFormCalc.profit)}
              </span>
            </div>
          </div>

          <div>
            <label className="block text-[11px] text-[#777777] mb-1">
              Заметка (необязательно)
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Напр. трек, маркет, комментарий"
              className="w-full bg-black border border-[#222226] focus:border-white text-white px-3.5 py-2 rounded-xl outline-none"
            />
          </div>

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={() => setEditingEntry(null)}
              className="px-4 py-2.5 rounded-full border border-[#222226] text-[#aaaaaa] hover:text-white cursor-pointer"
            >
              Отмена
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="flex-1 py-2.5 rounded-full bg-white text-black hover:bg-[#dddddd] font-semibold uppercase tracking-wider cursor-pointer disabled:opacity-50"
            >
              {isSaving ? 'Сохранение...' : 'Сохранить запись'}
            </button>
          </div>
        </form>
      )}

      {/* Entries List */}
      {entries.length === 0 ? (
        <div className="p-8 text-center border border-[#161616] rounded-2xl text-[#666666]">
          Записей учёта пока нет — нажмите «Добавить запись», чтобы внести первую сделку.
        </div>
      ) : (
        <div className="space-y-2.5">
          {entries.map((entry) => {
            const calc = computeEntryNumbers(entry, viewIncludeDelivery);
            const deleteKey = `accounting:${entry.id}`;
            return (
              <div
                key={entry.id}
                className="p-3.5 rounded-2xl bg-[#08080a] border border-[#1a1a1f] space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-white truncate">
                      {entry.title}
                    </div>
                    <div className="text-[10.5px] text-[#666666] flex flex-wrap items-center gap-1.5 mt-0.5">
                      {entry.orderId && <span className="text-[#aaaaaa]">{entry.orderId}</span>}
                      {entry.orderId && <span>·</span>}
                      <span>
                        {entry.createdAt
                          ? new Date(entry.createdAt).toLocaleDateString('ru-RU')
                          : ''}
                      </span>
                      {entry.createdBy && (
                        <>
                          <span>·</span>
                          <span>{entry.createdBy}</span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditForm(entry)}
                      aria-label="Редактировать"
                      className="w-7 h-7 rounded-full border border-[#222226] hover:border-white flex items-center justify-center text-[#aaaaaa] hover:text-white cursor-pointer"
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                    {requestConfirmDelete(deleteKey, () => onDeleteEntry(entry.id))}
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] pt-2 border-t border-[#141418]">
                  <div>
                    <div className="text-[#666666]">Закупка</div>
                    <div className="text-white font-medium">
                      {formatPrice(calc.purchaseRub)}
                    </div>
                    <div className="text-[10px] text-[#666666]">
                      {calc.yuanPrice} ¥ × {calc.yuanRate}
                    </div>
                  </div>

                  <div>
                    <div className="text-[#666666]">Доставка</div>
                    <div className="text-white font-medium">
                      {formatPrice(calc.deliveryCost)}
                    </div>
                  </div>

                  <div>
                    <div className="text-[#666666]">Оплата клиента</div>
                    <div className="text-white font-medium">
                      {formatPrice(calc.grossTotal)}
                    </div>
                  </div>

                  <div>
                    <div className="text-[#666666]">
                      Выручка ({viewIncludeDelivery ? 'с дост.' : 'без'})
                    </div>
                    <div
                      className={`font-bold ${
                        calc.profit >= 0 ? 'text-white' : 'text-red-400'
                      }`}
                    >
                      {calc.profit >= 0 ? `+${formatPrice(calc.profit)}` : formatPrice(calc.profit)}
                    </div>
                  </div>
                </div>

                {entry.note && (
                  <div className="text-[11px] text-[#888888] bg-black border border-[#161619] rounded-lg px-2.5 py-1.5">
                    {entry.note}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
