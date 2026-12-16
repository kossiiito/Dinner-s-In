export type Amount = { quantity: number | null; unit: string | null };

// The pantry and recipes only work in g, kg, ml, l and pieces, while US and UK receipts print
// lb and oz. Pints and gallons are left alone: the US and UK sizes differ.
const TO_APP_UNIT: Record<string, { factor: number; unit: 'g' | 'ml' }> = {
  lb: { factor: 453.59237, unit: 'g' },
  lbs: { factor: 453.59237, unit: 'g' },
  oz: { factor: 28.349523, unit: 'g' },
  floz: { factor: 29.573529, unit: 'ml' },
};

export function toAppUnit(quantity: number | null, unit: string | null): Amount {
  // "fl oz", "fl_oz" and "fl. oz." are the same unit.
  const conversion = TO_APP_UNIT[unit?.toLowerCase().replace(/[\s._]/g, '') ?? ''];
  if (quantity == null || !conversion) return { quantity, unit };
  return { quantity: Math.round(quantity * conversion.factor), unit: conversion.unit };
}
