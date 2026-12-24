function calculateDiscountedTotal(price, discountPercent = 0) {
  if (typeof price !== 'number' || Number.isNaN(price) || price <= 0) {
    return 0;
  }

  const safeDiscount = Math.min(Math.max(Number(discountPercent) || 0, 0), 100);
  const total = price * (1 - safeDiscount / 100);

  return Number(total.toFixed(2));
}

function canMarkOrderReady(orderType, scheduledForIso, nowMs = Date.now(), minLeadMinutes = 3) {
  if (orderType !== 'scheduled' || !scheduledForIso) {
    return true;
  }

  const targetMs = Date.parse(scheduledForIso);
  if (Number.isNaN(targetMs)) {
    return false;
  }

  const leadMs = minLeadMinutes * 60 * 1000;
  return nowMs >= targetMs - leadMs;
}

module.exports = {
  calculateDiscountedTotal,
  canMarkOrderReady,
};
