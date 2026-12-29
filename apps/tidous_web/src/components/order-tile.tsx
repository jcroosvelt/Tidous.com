import type { ComponentChildren } from 'preact';
import { dayLabel } from '../lib/format';
import { tr } from '../lib/i18n';
import { orderAmount, orderLabel, orderStatus, type Order } from './money';

export function OrderTile({ order, action }: { order: Order; action?: ComponentChildren }) {
  const parts = [action !== undefined && order.buyer && `@${order.buyer}`, dayLabel(order.createdAt), orderStatus(order.status), order.test && tr('Test')];
  return (
    <div class="card">
      <div class="tile">
        <span class="tile-text">
          <span class="tile-title">{orderLabel(order)}</span>
          <span class="tile-subtitle">{parts.filter(Boolean).join(' · ')}</span>
          {action !== undefined && order.toRefund && <span class="tile-subtitle pink">{tr('Payée en trop : à rembourser')}</span>}
        </span>
        <span class="tile-trailing">
          <strong>{orderAmount(order)}</strong>
          {action}
        </span>
      </div>
    </div>
  );
}
