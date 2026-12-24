const {
  calculateDiscountedTotal,
  canMarkOrderReady,
} = require('../src/utils/orderPricing');

describe('orderPricing unit tests (AAA)', () => {
  test('має правильно рахувати ціну зі знижкою (успіх)', () => {
    // Arrange
    const price = 100;
    const discountPercent = 20;

    // Act
    const result = calculateDiscountedTotal(price, discountPercent);

    // Assert
    expect(result).toBe(80);
  });

  test('має повертати 0 для некоректної або від’ємної ціни (помилка/граничний випадок)', () => {
    // Arrange
    const invalidPrice = -50;
    const discountPercent = 10;

    // Act
    const result = calculateDiscountedTotal(invalidPrice, discountPercent);

    // Assert
    expect(result).toBe(0);
  });

  test('має блокувати раннє завершення відкладеного замовлення раніше ніж за 3 хв', () => {
    // Arrange
    const scheduledFor = '2026-12-24T12:00:00.000Z';
    const nowMs = Date.parse('2026-12-24T11:55:00.000Z'); // за 5 хв до видачі

    // Act
    const allowed = canMarkOrderReady('scheduled', scheduledFor, nowMs, 3);

    // Assert
    expect(allowed).toBe(false);
  });
});
