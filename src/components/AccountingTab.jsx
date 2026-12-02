import React, { useState, useMemo, useEffect } from 'react';
import {
  Plus,
  Pencil,
  X,
  Calculator,
  Truck,
  Bot,
  PenLine,
  CheckCircle2,
  Clock,
  ExternalLink,
  Search,
  User
} from 'lucide-react';
import { formatPrice } from '../utils/store';
import { haptic, openTelegramLink } from '../utils/telegram';
import { matchesTextTokens } from '../utils/search';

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

function parseCustomerDisplay(customerInfo = '', linkedOrder = null) {
  const raw = String(customerInfo || '').trim();
  const orderHandleRaw = String(linkedOrder?.customer?.telegramUsername || '').trim();
  const matchFromInfo = raw.match(/@([a-zA-Z0-9_]{3,32})/) || raw.match(/(?:https?:\/\/)?t\.me\/([a-zA-Z0-9_]{3,32})/i);

  let handle = '';
  if (orderHandleRaw) {
    handle = orderHandleRaw.replace(/^@+/, '');
  } else if (matchFromInfo?.[1]) {
    handle = matchFromInfo[1];
  }

  let restText = raw;
  if (handle) {
    const handleRe = new RegExp(`(?:@${handle}|(?:https?:\\/\\/)?t\\.me\\/${handle})`, 'ig');
    restText = restText
      .replace(handleRe, '')
      .replace(/\s*·\s*·\s*/g, ' · ')
      .replace(/^[\s·,|-]+|[\s·,|-]+$/g, '')
      .trim();
  }

  return {
    handle,
    restText
  };
}

export function calculateAccountingEntry(entry) {
  const source = entry?.source === 'from_bot' ? 'from_bot' : entry?.orderId ? 'from_bot' : 'manual';
  const buyoutType = entry?.buyoutType === 'without_delivery' ? 'without_delivery' : 'with_delivery';
  const yuanPrice = Math.max(0, Number(entry?.yuanPrice) || 0);
  const yuanRate = Math.max(0, Number(entry?.yuanRate) || 0);
  const clientPaid = Math.max(0, Number(entry?.clientPaid) || 0);
  const deliveryCost =
    buyoutType === 'with_delivery' ? Math.max(0, Number(entry?.deliveryCost) || 0) : 0;

  const costRub = Math.round(yuanPrice * yuanRate);
  const fullCost = buyoutType === 'with_delivery' ? costRub + deliveryCost : costRub;
  const profit = clientPaid - fullCost;
  const needsSetup = yuanPrice <= 0 || yuanRate <= 0;

  return {
    source,
    buyoutType,
    yuanPrice,
    yuanRate,
    clientPaid,
    deliveryCost,
    deliveryPaid: buyoutType === 'without_delivery' ? Boolean(entry?.deliveryPaid) : false,
    costRub,
    fullCost,
    profit,
    needsSetup
  };
}

export default function AccountingTab({
  entries = [],
  orders = [],
  onSaveEntry,
  onDeleteEntry,
  requestConfirmDelete
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [sourceFilter, setSourceFilter] = useState('all'); // 'all' | 'from_bot' | 'manual'
  const [buyoutFilter, setBuyoutFilter] = useState('all'); // 'all' | 'with_delivery' | 'without_delivery'
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'needs_setup' | 'delivery_unpaid'

  const [editingEntry, setEditingEntry] = useState(null);
  const [formSource, setFormSource] = useState('manual');
  const [formOrderId, setFormOrderId] = useState('');
  const [buyoutType, setBuyoutType] = useState('with_delivery');
  const [title, setTitle] = useState('');
  const [itemDetails, setItemDetails] = useState('');
  const [customerInfo, setCustomerInfo] = useState('');
  const [yuanPrice, setYuanPrice] = useState('');
  const [yuanRate, setYuanRate] = useState(() => getSavedYuanRate());
  const [clientPaid, setClientPaid] = useState('');
  const [deliveryCost, setDeliveryCost] = useState('0');
  const [deliveryPaid, setDeliveryPaid] = useState(false);
  const [note, setNote] = useState('');
  const [formError, setFormError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [togglingId, setTogglingId] = useState('');

  const orderById = useMemo(() => {
    const map = new Map();
    for (const o of orders) {
      if (o?.orderId) map.set(o.orderId, o);
    }
    return map;
  }, [orders]);

  useEffect(() => {
    if (!editingEntry && entries.length > 0) {
      const valid = entries.find((e) => Number(e?.yuanRate) > 0);
      if (valid) saveLastYuanRate(valid.yuanRate);
    }
  }, [entries, editingEntry]);

  const summary = useMemo(() => {
    const overall = {
      activeCount: 0,
      cancelledCount: 0,
      needsSetupCount: 0,
      pendingClientPaid: 0,
      clientPaid: 0,
      costRub: 0,
      yuan: 0,
      profit: 0
    };
    const withDelivery = {
      count: 0,
      clientPaid: 0,
      costRub: 0,
      deliveryCost: 0,
      fullCost: 0,
      profit: 0
    };
    const withoutDelivery = {
      count: 0,
      clientPaid: 0,
      costRub: 0,
      profit: 0,
      paidCount: 0,
      unpaidCount: 0
    };

    for (const entry of entries) {
      const calc = calculateAccountingEntry(entry);
      const linkedOrder =
        calc.source === 'from_bot' && entry.orderId ? orderById.get(entry.orderId) : null;
      if (linkedOrder?.status === 'cancelled') {
        overall.cancelledCount += 1;
        continue;
      }

      overall.activeCount += 1;
      if (calc.needsSetup) {
        overall.needsSetupCount += 1;
        overall.pendingClientPaid += calc.clientPaid;
      }

      if (calc.buyoutType === 'without_delivery') {
        if (calc.deliveryPaid) withoutDelivery.paidCount += 1;
        else withoutDelivery.unpaidCount += 1;
      }

      if (!calc.needsSetup) {
        overall.clientPaid += calc.clientPaid;
        overall.costRub += calc.costRub;
        overall.yuan += calc.yuanPrice;
        overall.profit += calc.profit;

        if (calc.buyoutType === 'with_delivery') {
          withDelivery.count += 1;
          withDelivery.clientPaid += calc.clientPaid;
          withDelivery.costRub += calc.costRub;
          withDelivery.deliveryCost += calc.deliveryCost;
          withDelivery.fullCost += calc.fullCost;
          withDelivery.profit += calc.profit;
        } else {
          withoutDelivery.count += 1;
          withoutDelivery.clientPaid += calc.clientPaid;
          withoutDelivery.costRub += calc.costRub;
          withoutDelivery.profit += calc.profit;
        }
      }
    }

    overall.yuan = Math.round(overall.yuan * 100) / 100;
    return { overall, withDelivery, withoutDelivery };
  }, [entries, orderById]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim();
    return entries.filter((entry) => {
      const calc = calculateAccountingEntry(entry);
      if (sourceFilter !== 'all' && calc.source !== sourceFilter) return false;
      if (buyoutFilter !== 'all' && calc.buyoutType !== buyoutFilter) return false;
      if (statusFilter === 'needs_setup' && !calc.needsSetup) return false;
      if (
        statusFilter === 'delivery_unpaid' &&
        (calc.buyoutType !== 'without_delivery' || calc.deliveryPaid)
      ) {
        return false;
      }
      if (q) {
        const linkedOrder =
          calc.source === 'from_bot' && entry.orderId ? orderById.get(entry.orderId) : null;
        const hay = [
          entry.title,
          entry.itemDetails,
          entry.customerInfo,
          entry.orderId,
          entry.note,
          entry.createdBy,
          linkedOrder?.customer?.fullName,
          linkedOrder?.customer?.telegramUsername
        ]
          .filter(Boolean)
          .join(' ');
        if (!matchesTextTokens(hay, q)) return false;
      }
      return true;
    });
  }, [entries, sourceFilter, buyoutFilter, statusFilter, searchQuery, orderById]);

  const liveFormCalc = useMemo(
    () =>
      calculateAccountingEntry({
        source: formSource,
        orderId: formOrderId,
        buyoutType,
        yuanPrice,
        yuanRate,
        clientPaid,
        deliveryCost,
        deliveryPaid
      }),
    [formSource, formOrderId, buyoutType, yuanPrice, yuanRate, clientPaid, deliveryCost, deliveryPaid]
  );

  const openNewManualForm = () => {
    haptic.light();
    setEditingEntry({ id: null });
    setFormSource('manual');
    setFormOrderId('');
    setBuyoutType('with_delivery');
    setTitle('');
    setItemDetails('');
    setCustomerInfo('');
    setYuanPrice('');
    setYuanRate(getSavedYuanRate());
    setClientPaid('');
    setDeliveryCost('0');
    setDeliveryPaid(false);
    setNote('');
    setFormError('');
  };

  const openEditForm = (entry) => {
    haptic.light();
    const calc = calculateAccountingEntry(entry);
    setEditingEntry(entry);
    setFormSource(calc.source);
    setFormOrderId(entry.orderId || '');
    setBuyoutType(calc.buyoutType);
    setTitle(entry.title || '');
    setItemDetails(entry.itemDetails || '');
    setCustomerInfo(entry.customerInfo || '');
    setYuanPrice(Number(entry.yuanPrice) > 0 ? String(entry.yuanPrice) : '');
    setYuanRate(Number(entry.yuanRate) > 0 ? String(entry.yuanRate) : getSavedYuanRate());
    setClientPaid(String(entry.clientPaid ?? ''));
    setDeliveryCost(String(calc.deliveryCost ?? 0));
    setDeliveryPaid(calc.deliveryPaid);
    setNote(entry.note || '');
    setFormError('');
  };

  const handleToggleDeliveryPaid = async (entry) => {
    if (togglingId === entry.id) return;
    haptic.light();
    setTogglingId(entry.id);
    await onSaveEntry({
      ...entry,
      buyoutType: 'without_delivery',
      deliveryCost: 0,
      deliveryPaid: !entry.deliveryPaid,
      updatedAt: new Date().toISOString()
    });
    setTogglingId('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSaving) return;
    setFormError('');

    const cleanTitle = title.trim();
    const numYuan = Number(yuanPrice || 0);
    const numRate = Number(yuanRate);
    const numClientPaid = Number(clientPaid || 0);
    const numDelivery = buyoutType === 'with_delivery' ? Number(deliveryCost || 0) : 0;

    if (!cleanTitle) {
      setFormError('Введите название товара.');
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
    if (buyoutType === 'with_delivery' && (!Number.isFinite(numDelivery) || numDelivery < 0)) {
      setFormError('Укажите корректную стоимость доставки из Китая (или 0).');
      haptic.error();
      return;
    }

    saveLastYuanRate(numRate);
    const now = new Date().toISOString();
    const payload = {
      id: editingEntry?.id || `acc-${Date.now()}`,
      orderId: formOrderId.trim(),
      source: formSource,
      buyoutType,
      title: cleanTitle,
      itemDetails: itemDetails.trim(),
      customerInfo: customerInfo.trim(),
      yuanPrice: Math.round(numYuan * 100) / 100,
      yuanRate: Math.round(numRate * 100) / 100,
      clientPaid: Math.round(numClientPaid),
      deliveryCost: buyoutType === 'with_delivery' ? Math.round(numDelivery) : 0,
      deliveryPaid: buyoutType === 'without_delivery' ? Boolean(deliveryPaid) : false,
      note: note.trim(),
      createdBy: editingEntry?.createdBy || '',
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
    <div className="space-y-4 text-xs animate-fade-up">
      {/* Financial Summary Dashboard */}
      <div className="p-4 rounded-2xl bg-[#0a0a0c] border border-[#1b1b21] card-specular space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-white text-black flex items-center justify-center shrink-0">
              <Calculator className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-semibold text-white truncate">
                Учёт выкупа и прибыли
              </div>
              <div className="text-[10.5px] text-[#77777e] truncate">
                Сделок: {summary.overall.activeCount}
                {summary.overall.cancelledCount > 0
                  ? ` · отменённых: ${summary.overall.cancelledCount}`
                  : ''}
              </div>
            </div>
          </div>

          {!editingEntry && (
            <button
              type="button"
              onClick={openNewManualForm}
              className="btn-sheen px-3.5 py-2 rounded-full bg-white text-black hover:bg-[#e5e5e5] active:scale-95 text-[11px] font-semibold inline-flex items-center gap-1.5 shrink-0 transition-all cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Ручной заказ</span>
            </button>
          )}
        </div>

        {/* Main KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div className="p-3.5 rounded-xl bg-black border border-[#1a1a20] flex sm:flex-col items-center sm:items-start justify-between gap-1">
            <div>
              <div className="text-[10px] uppercase tracking-wider text-[#77777e]">
                Чистая прибыль
              </div>
              <div className="text-[10px] text-[#5c5c64] hidden sm:block mt-0.5">
                После себест. и доставки КНР
              </div>
            </div>
            <div
              className={`text-base sm:text-lg font-bold tabular-nums ${
                summary.overall.profit > 0
                  ? 'text-emerald-400'
                  : summary.overall.profit < 0
                  ? 'text-red-400'
                  : 'text-white'
              }`}
            >
              {summary.overall.profit > 0
                ? `+${formatPrice(summary.overall.profit)}`
                : formatPrice(summary.overall.profit)}
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-black border border-[#1a1a20] flex sm:flex-col items-center sm:items-start justify-between gap-1">
            <div>
              <div className="text-[10px] uppercase tracking-wider text-[#77777e]">
                Оплата клиентов
              </div>
              {summary.overall.pendingClientPaid > 0 && (
                <div className="text-[10px] text-amber-300/90 mt-0.5 tabular-nums">
                  +{formatPrice(summary.overall.pendingClientPaid)} ждут ¥
                </div>
              )}
            </div>
            <div className="text-base sm:text-lg font-bold text-white tabular-nums">
              {formatPrice(summary.overall.clientPaid)}
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-black border border-[#1a1a20] flex sm:flex-col items-center sm:items-start justify-between gap-1">
            <div>
              <div className="text-[10px] uppercase tracking-wider text-[#77777e]">
                Себестоимость
              </div>
              <div className="text-[10px] text-[#66666e] mt-0.5 tabular-nums">
                {summary.overall.yuan} ¥ в заполненных
              </div>
            </div>
            <div className="text-base sm:text-lg font-bold text-white tabular-nums">
              {formatPrice(summary.overall.costRub)}
            </div>
          </div>
        </div>

        {/* Separated Buyout Modes */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="p-3 rounded-xl bg-black border border-[#19191f] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-white">
                С учётом доставки ({summary.withDelivery.count})
              </span>
              <span
                className={`font-bold text-xs tabular-nums ${
                  summary.withDelivery.profit > 0
                    ? 'text-emerald-400'
                    : summary.withDelivery.profit < 0
                    ? 'text-red-400'
                    : 'text-white'
                }`}
              >
                {summary.withDelivery.profit > 0
                  ? `+${formatPrice(summary.withDelivery.profit)}`
                  : formatPrice(summary.withDelivery.profit)}
              </span>
            </div>
            <div className="flex items-center justify-between text-[10.5px] text-[#808088] pt-1 border-t border-[#141418]">
              <span>
                Доставка КНР:{' '}
                <span className="text-white tabular-nums">
                  {formatPrice(summary.withDelivery.deliveryCost)}
                </span>
              </span>
              <span>
                Полная стоим.:{' '}
                <span className="text-white tabular-nums">
                  {formatPrice(summary.withDelivery.fullCost)}
                </span>
              </span>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-black border border-[#19191f] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-white">
                Без учёта доставки ({summary.withoutDelivery.count})
              </span>
              <span
                className={`font-bold text-xs tabular-nums ${
                  summary.withoutDelivery.profit > 0
                    ? 'text-emerald-400'
                    : summary.withoutDelivery.profit < 0
                    ? 'text-red-400'
                    : 'text-white'
                }`}
              >
                {summary.withoutDelivery.profit > 0
                  ? `+${formatPrice(summary.withoutDelivery.profit)}`
                  : formatPrice(summary.withoutDelivery.profit)}
              </span>
            </div>
            <div className="flex items-center justify-between text-[10.5px] text-[#808088] pt-1 border-t border-[#141418]">
              <span>Отдельная доставка:</span>
              <span className="tabular-nums">
                <span className="text-white">Опл.: {summary.withoutDelivery.paidCount}</span>
                {' · '}
                <span
                  className={
                    summary.withoutDelivery.unpaidCount > 0 ? 'text-amber-300' : 'text-[#888888]'
                  }
                >
                  Не опл.: {summary.withoutDelivery.unpaidCount}
                </span>
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Search + Filters OR Edit Form */}
      {!editingEntry ? (
        <div className="space-y-2.5">
          {/* Quick Search inside Accounting */}
          {entries.length > 0 && (
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#66666e] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Поиск по товару, @username, клиенту, номеру SCRED-..."
                className="w-full bg-[#0a0a0c] border border-[#1f1f25] focus:border-white text-white text-xs pl-9 pr-9 py-2.5 rounded-full outline-none placeholder-[#55555e] transition-colors [&::-webkit-search-cancel-button]:hidden"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Очистить поиск учёта"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#66666e] hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}

          {/* Scrollable Filter Chips */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {summary.overall.needsSetupCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  haptic.select();
                  setStatusFilter((prev) => (prev === 'needs_setup' ? 'all' : 'needs_setup'));
                }}
                className={`px-3 py-1.5 rounded-full text-[11px] border shrink-0 cursor-pointer transition-colors ${
                  statusFilter === 'needs_setup'
                    ? 'bg-amber-400 text-black font-semibold border-amber-400'
                    : 'bg-amber-500/10 text-amber-300 border-amber-500/35 hover:border-amber-400'
                }`}
              >
                Заполнить ¥ ({summary.overall.needsSetupCount})
              </button>
            )}

            {summary.withoutDelivery.unpaidCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  haptic.select();
                  setStatusFilter((prev) =>
                    prev === 'delivery_unpaid' ? 'all' : 'delivery_unpaid'
                  );
                }}
                className={`px-3 py-1.5 rounded-full text-[11px] border shrink-0 cursor-pointer transition-colors ${
                  statusFilter === 'delivery_unpaid'
                    ? 'bg-white text-black font-semibold border-white'
                    : 'bg-[#0a0a0c] text-[#cccccc] border-[#26262e] hover:border-white'
                }`}
              >
                Доставка не опл. ({summary.withoutDelivery.unpaidCount})
              </button>
            )}

            {[
              { id: 'all', label: 'Все источники' },
              { id: 'from_bot', label: 'Из бота' },
              { id: 'manual', label: 'Вручную' }
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => {
                  haptic.select();
                  setSourceFilter(f.id);
                }}
                className={`px-3 py-1.5 rounded-full text-[11px] border shrink-0 cursor-pointer transition-colors ${
                  sourceFilter === f.id
                    ? 'bg-white text-black font-semibold border-white'
                    : 'bg-[#0a0a0c] text-[#88888f] border-[#202026] hover:text-white'
                }`}
              >
                {f.label}
              </button>
            ))}

            {[
              { id: 'all', label: 'Любой выкуп' },
              { id: 'with_delivery', label: 'С доставкой' },
              { id: 'without_delivery', label: 'Без доставки' }
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => {
                  haptic.select();
                  setBuyoutFilter(f.id);
                }}
                className={`px-3 py-1.5 rounded-full text-[11px] border shrink-0 cursor-pointer transition-colors ${
                  buyoutFilter === f.id
                    ? 'bg-[#1a1a22] text-white font-semibold border-white/45'
                    : 'bg-[#0a0a0c] text-[#88888f] border-[#202026] hover:text-white'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <form
          onSubmit={handleSubmit}
          className="animate-fade-up p-4 rounded-2xl bg-[#0a0a0c] border border-[#222229] card-specular space-y-3.5"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-sm font-semibold text-white truncate">
                {editingEntry.id
                  ? formSource === 'from_bot'
                    ? `Заказ из бота ${formOrderId || ''}`
                    : 'Редактировать ручной заказ'
                  : 'Новый ручной заказ'}
              </span>
              <span className="px-2 py-0.5 rounded-full bg-[#141419] border border-[#26262e] text-[10px] text-[#aaaaaa] shrink-0">
                {formSource === 'from_bot' ? 'Из бота' : 'Вручную'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setEditingEntry(null)}
              className="w-8 h-8 rounded-full border border-[#222228] flex items-center justify-center text-[#888888] hover:text-white cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {formError && (
            <div className="p-2.5 rounded-xl border border-red-500/40 bg-red-500/10 text-red-300 text-[11px]">
              {formError}
            </div>
          )}

          <div>
            <label className="block text-[11px] text-[#77777e] mb-1">
              Название товара *
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Напр. Rick Owens Zip Hoodie"
              className="w-full bg-black border border-[#222228] focus:border-white text-white px-3.5 py-2.5 rounded-xl outline-none transition-colors"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] text-[#77777e] mb-1">
                Характеристики / ссылка
              </label>
              <input
                type="text"
                value={itemDetails}
                onChange={(e) => setItemDetails(e.target.value)}
                placeholder="Размер M, цвет чёрный, ссылка"
                className="w-full bg-black border border-[#222228] focus:border-white text-white px-3.5 py-2.5 rounded-xl outline-none transition-colors"
              />
            </div>

            <div>
              <label className="block text-[11px] text-[#77777e] mb-1">
                Данные клиента (добавь @username для ссылки)
              </label>
              <input
                type="text"
                value={customerInfo}
                onChange={(e) => setCustomerInfo(e.target.value)}
                placeholder="Имя, @username, телефон / город"
                className="w-full bg-black border border-[#222228] focus:border-white text-white px-3.5 py-2.5 rounded-xl outline-none transition-colors"
              />
            </div>
          </div>

          {/* Buyout Type Switcher */}
          <div className="space-y-1.5">
            <label className="block text-[11px] text-[#77777e]">Вид выкупа *</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  haptic.select();
                  setBuyoutType('with_delivery');
                }}
                className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                  buyoutType === 'with_delivery'
                    ? 'bg-white text-black border-white font-semibold'
                    : 'bg-black text-[#aaaaaa] border-[#222228] hover:border-[#44444d]'
                }`}
              >
                <div className="text-xs">С учётом доставки</div>
                <div
                  className={`text-[10px] mt-0.5 ${
                    buyoutType === 'with_delivery' ? 'text-black/70' : 'text-[#66666d]'
                  }`}
                >
                  Доставка КНР входит в себестоимость
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  haptic.select();
                  setBuyoutType('without_delivery');
                }}
                className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                  buyoutType === 'without_delivery'
                    ? 'bg-white text-black border-white font-semibold'
                    : 'bg-black text-[#aaaaaa] border-[#222228] hover:border-[#44444d]'
                }`}
              >
                <div className="text-xs">Без учёта доставки</div>
                <div
                  className={`text-[10px] mt-0.5 ${
                    buyoutType === 'without_delivery' ? 'text-black/70' : 'text-[#66666d]'
                  }`}
                >
                  Доставка отдельно (только статус)
                </div>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] text-[#77777e] mb-1">
                Цена в юанях (¥) *
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={yuanPrice}
                onChange={(e) => setYuanPrice(e.target.value)}
                placeholder="350"
                className="w-full bg-black border border-[#222228] focus:border-white text-white px-3.5 py-2.5 rounded-xl outline-none transition-colors"
              />
            </div>

            <div>
              <label className="block text-[11px] text-[#77777e] mb-1">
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
                className="w-full bg-black border border-[#222228] focus:border-white text-white px-3.5 py-2.5 rounded-xl outline-none transition-colors"
              />
            </div>

            <div className="col-span-2 sm:col-span-1">
              <label className="block text-[11px] text-[#77777e] mb-1">
                Оплата клиента (₽) *
              </label>
              <input
                type="number"
                min="0"
                required
                value={clientPaid}
                onChange={(e) => setClientPaid(e.target.value)}
                placeholder="6500"
                className="w-full bg-black border border-[#222228] focus:border-white text-white px-3.5 py-2.5 rounded-xl outline-none transition-colors"
              />
            </div>
          </div>

          {buyoutType === 'with_delivery' ? (
            <div>
              <label className="block text-[11px] text-[#77777e] mb-1">
                Доставка из Китая (₽)
              </label>
              <input
                type="number"
                min="0"
                value={deliveryCost}
                onChange={(e) => setDeliveryCost(e.target.value)}
                placeholder="0"
                className="w-full bg-black border border-[#222228] focus:border-white text-white px-3.5 py-2.5 rounded-xl outline-none transition-colors"
              />
            </div>
          ) : (
            <div className="p-3 rounded-xl bg-black border border-[#1a1a20] flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <div className="text-[11px] text-white font-medium flex items-center gap-1.5">
                  <Truck className="w-3.5 h-3.5" />
                  <span>Отдельная доставка (после прихода товара)</span>
                </div>
                <div className="text-[10px] text-[#66666d]">
                  Не влияет на суммы себестоимости и прибыли
                </div>
              </div>
              <div className="inline-flex rounded-full bg-[#0a0a0c] border border-[#26262e] p-0.5">
                <button
                  type="button"
                  onClick={() => {
                    haptic.select();
                    setDeliveryPaid(false);
                  }}
                  className={`px-3 py-1 rounded-full text-[10.5px] cursor-pointer transition-colors ${
                    !deliveryPaid
                      ? 'bg-white text-black font-semibold'
                      : 'text-[#888888] hover:text-white'
                  }`}
                >
                  Не оплачена
                </button>
                <button
                  type="button"
                  onClick={() => {
                    haptic.select();
                    setDeliveryPaid(true);
                  }}
                  className={`px-3 py-1 rounded-full text-[10.5px] cursor-pointer transition-colors ${
                    deliveryPaid
                      ? 'bg-white text-black font-semibold'
                      : 'text-[#888888] hover:text-white'
                  }`}
                >
                  Оплачена
                </button>
              </div>
            </div>
          )}

          {/* Live Financial Calculation Preview */}
          <div className="p-3 rounded-xl bg-black border border-[#1a1a20] space-y-1 text-[11px]">
            <div className="flex justify-between text-[#888888]">
              <span>Себестоимость ({liveFormCalc.yuanPrice} ¥ × {liveFormCalc.yuanRate} ₽):</span>
              <span className="text-white tabular-nums">{formatPrice(liveFormCalc.costRub)}</span>
            </div>
            {buyoutType === 'with_delivery' && (
              <>
                <div className="flex justify-between text-[#888888]">
                  <span>Доставка из Китая:</span>
                  <span className="text-white tabular-nums">{formatPrice(liveFormCalc.deliveryCost)}</span>
                </div>
                <div className="flex justify-between text-[#888888]">
                  <span>Полная стоимость:</span>
                  <span className="text-white font-medium tabular-nums">
                    {formatPrice(liveFormCalc.fullCost)}
                  </span>
                </div>
              </>
            )}
            <div className="flex justify-between pt-1.5 border-t border-[#141418] text-xs font-semibold">
              <span className="text-[#aaaaaa]">Чистая прибыль:</span>
              <span
                className={`tabular-nums ${
                  liveFormCalc.profit > 0
                    ? 'text-emerald-400'
                    : liveFormCalc.profit < 0
                    ? 'text-red-400'
                    : 'text-white'
                }`}
              >
                {liveFormCalc.profit > 0
                  ? `+${formatPrice(liveFormCalc.profit)}`
                  : formatPrice(liveFormCalc.profit)}
              </span>
            </div>
          </div>

          <div>
            <label className="block text-[11px] text-[#77777e] mb-1">
              Заметка (необязательно)
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Комментарий по выкупу или доставке"
              className="w-full bg-black border border-[#222228] focus:border-white text-white px-3.5 py-2 rounded-xl outline-none transition-colors"
            />
          </div>

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={() => setEditingEntry(null)}
              className="px-4 py-2.5 rounded-full border border-[#24242b] text-[#aaaaaa] hover:text-white cursor-pointer"
            >
              Отмена
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="btn-sheen flex-1 py-2.5 rounded-full bg-white text-black hover:bg-[#e5e5e5] font-semibold uppercase tracking-wider cursor-pointer disabled:opacity-50"
            >
              {isSaving ? 'Сохранение...' : 'Сохранить'}
            </button>
          </div>
        </form>
      )}

      {/* Entries List */}
      {filteredEntries.length === 0 ? (
        <div className="p-8 text-center border border-[#18181d] bg-[#070709] rounded-2xl text-[#66666e] space-y-2.5">
          <p>
            {entries.length === 0
              ? 'Записей учёта пока нет. Новые заказы из бота появятся здесь автоматически, либо добавьте ручной заказ.'
              : 'Нет записей по выбранным фильтрам.'}
          </p>
          {entries.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSourceFilter('all');
                setBuyoutFilter('all');
                setStatusFilter('all');
              }}
              className="px-4 py-1.5 rounded-full border border-[#2c2c34] hover:border-white text-white text-[11px] cursor-pointer"
            >
              Сбросить фильтры
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {filteredEntries.map((entry) => {
            const calc = calculateAccountingEntry(entry);
            const deleteKey = `accounting:${entry.id}`;
            const linkedOrder =
              calc.source === 'from_bot' && entry.orderId ? orderById.get(entry.orderId) : null;
            const isCancelled = linkedOrder?.status === 'cancelled';
            const customer = parseCustomerDisplay(entry.customerInfo, linkedOrder);

            return (
              <div
                key={entry.id}
                className={`p-3.5 rounded-2xl bg-[#0a0a0c] border card-specular space-y-3 transition-colors ${
                  isCancelled
                    ? 'border-[#18181d] opacity-60'
                    : calc.needsSetup
                    ? 'border-amber-500/40'
                    : 'border-[#1b1b21] hover:border-[#2a2a33]'
                }`}
              >
                {/* Card Header */}
                <div className="flex items-start justify-between gap-2.5">
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] border ${
                          calc.source === 'from_bot'
                            ? 'bg-white text-black border-white font-semibold'
                            : 'bg-[#141419] text-[#cccccc] border-[#282830]'
                        }`}
                      >
                        {calc.source === 'from_bot' ? (
                          <Bot className="w-2.5 h-2.5" />
                        ) : (
                          <PenLine className="w-2.5 h-2.5" />
                        )}
                        <span>{calc.source === 'from_bot' ? 'Через бота' : 'Вручную'}</span>
                      </span>

                      <span className="px-2.5 py-0.5 rounded-full bg-black border border-[#24242b] text-[10px] text-[#aaaaaa]">
                        {calc.buyoutType === 'with_delivery' ? 'С доставкой' : 'Без доставки'}
                      </span>

                      {calc.needsSetup && !isCancelled && (
                        <span className="px-2.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[10px] font-medium">
                          Ждёт ¥ и курс
                        </span>
                      )}

                      {isCancelled && (
                        <span className="px-2.5 py-0.5 rounded-full bg-red-500/15 border border-red-500/40 text-red-300 text-[10px]">
                          Отменён
                        </span>
                      )}
                    </div>

                    <div className="text-[13px] font-semibold text-white leading-snug">
                      {entry.title}
                    </div>

                    {entry.itemDetails && (
                      <div className="text-[11px] text-[#808088] leading-snug">
                        {entry.itemDetails}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditForm(entry)}
                      aria-label="Редактировать"
                      className="w-7 h-7 rounded-full border border-[#222228] bg-[#0e0e12] hover:border-white flex items-center justify-center text-[#aaaaaa] hover:text-white active:scale-90 transition-all cursor-pointer"
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                    {requestConfirmDelete(deleteKey, () => onDeleteEntry(entry.id))}
                  </div>
                </div>

                {/* Customer Row with Clickable @username */}
                {(customer.handle || customer.restText || entry.orderId) && (
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] pt-0.5">
                    {customer.handle && (
                      <button
                        type="button"
                        onClick={() => {
                          haptic.light();
                          openTelegramLink(`https://t.me/${customer.handle}`);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/[0.08] border border-white/25 hover:bg-white hover:text-black hover:border-white text-white font-medium active:scale-95 transition-all cursor-pointer"
                      >
                        <User className="w-3 h-3 shrink-0" />
                        <span>@{customer.handle}</span>
                        <ExternalLink className="w-2.5 h-2.5 shrink-0 opacity-75" />
                      </button>
                    )}

                    {customer.restText && (
                      <span className="text-[#a5a5ae] break-words">{customer.restText}</span>
                    )}

                    {entry.orderId && (
                      <span className="px-2 py-0.5 rounded-md bg-black border border-[#202026] text-[10px] font-mono text-[#888890]">
                        {entry.orderId}
                      </span>
                    )}

                    {entry.createdAt && (
                      <span className="text-[10.5px] text-[#66666e] ml-auto">
                        {new Date(entry.createdAt).toLocaleDateString('ru-RU')}
                      </span>
                    )}
                  </div>
                )}

                {/* Financial Footer */}
                {calc.needsSetup ? (
                  <div className="p-2.5 rounded-xl bg-black border border-[#1d1d24] flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className="text-[#888890]">
                      Оплата клиента:{' '}
                      <span className="text-white font-semibold tabular-nums">
                        {formatPrice(calc.clientPaid)}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => openEditForm(entry)}
                      className="px-3.5 py-1.5 rounded-full bg-white text-black font-semibold text-[11px] cursor-pointer hover:bg-[#e5e5e5] active:scale-95 transition-all"
                    >
                      Заполнить ¥ и курс
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 p-2.5 rounded-xl bg-black border border-[#17171d] text-[11px]">
                    <div>
                      <div className="text-[10px] text-[#66666e]">Себестоимость</div>
                      <div className="text-white font-semibold tabular-nums mt-0.5">
                        {formatPrice(calc.costRub)}
                      </div>
                      <div className="text-[10px] text-[#5e5e66] tabular-nums">
                        {calc.yuanPrice} ¥ × {calc.yuanRate}
                      </div>
                    </div>

                    {calc.buyoutType === 'with_delivery' ? (
                      <div>
                        <div className="text-[10px] text-[#66666e]">Полная стоимость</div>
                        <div className="text-white font-semibold tabular-nums mt-0.5">
                          {formatPrice(calc.fullCost)}
                        </div>
                        <div className="text-[10px] text-[#5e5e66] tabular-nums">
                          дост. {formatPrice(calc.deliveryCost)}
                        </div>
                      </div>
                    ) : (
                      <div>
                        <div className="text-[10px] text-[#66666e]">Отд. доставка</div>
                        <button
                          type="button"
                          disabled={togglingId === entry.id}
                          onClick={() => handleToggleDeliveryPaid(entry)}
                          className={`mt-1 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] border cursor-pointer transition-all active:scale-95 disabled:opacity-50 ${
                            calc.deliveryPaid
                              ? 'bg-white text-black border-white font-semibold'
                              : 'bg-[#121216] text-amber-300 border-amber-500/40 hover:border-amber-400'
                          }`}
                        >
                          {calc.deliveryPaid ? (
                            <>
                              <CheckCircle2 className="w-3 h-3" />
                              <span>Оплачена</span>
                            </>
                          ) : (
                            <>
                              <Clock className="w-3 h-3" />
                              <span>Не оплачена</span>
                            </>
                          )}
                        </button>
                      </div>
                    )}

                    <div>
                      <div className="text-[10px] text-[#66666e]">Оплата клиента</div>
                      <div className="text-white font-semibold tabular-nums mt-0.5">
                        {formatPrice(calc.clientPaid)}
                      </div>
                    </div>

                    <div>
                      <div className="text-[10px] text-[#66666e]">Чистая прибыль</div>
                      <div
                        className={`font-bold tabular-nums mt-0.5 ${
                          calc.profit > 0
                            ? 'text-emerald-400'
                            : calc.profit < 0
                            ? 'text-red-400'
                            : 'text-white'
                        }`}
                      >
                        {calc.profit > 0
                          ? `+${formatPrice(calc.profit)}`
                          : formatPrice(calc.profit)}
                      </div>
                    </div>
                  </div>
                )}

                {entry.note && (
                  <div className="text-[11px] text-[#909098] bg-black border border-[#17171d] rounded-xl px-3 py-2">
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
