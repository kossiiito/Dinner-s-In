import {
  asymptoticProgress,
  GENERATION_PROGRESS_CAP,
  GENERATION_RAMP_MS,
} from '@/features/suggestions/utils/generationProgress';

describe('asymptoticProgress', () => {
  it('starts at zero', () => {
    expect(asymptoticProgress(0)).toBe(0);
    expect(asymptoticProgress(-20)).toBe(0);
    expect(asymptoticProgress(Number.NaN)).toBe(0);
  });

  it('reaches the cap at the end of the ramp and holds there', () => {
    expect(asymptoticProgress(GENERATION_RAMP_MS)).toBeCloseTo(GENERATION_PROGRESS_CAP);
    expect(asymptoticProgress(GENERATION_RAMP_MS + 4000)).toBeCloseTo(GENERATION_PROGRESS_CAP);
  });

  it('eases out, so the first half covers more than the second', () => {
    const midpoint = asymptoticProgress(GENERATION_RAMP_MS / 2);
    const cap = asymptoticProgress(GENERATION_RAMP_MS);
    const secondHalf = cap - midpoint;
    expect(midpoint).toBeGreaterThan(secondHalf);
    expect(midpoint).toBeLessThan(cap);
  });
});
