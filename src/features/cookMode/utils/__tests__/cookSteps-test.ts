import { clampStepIndex, nextStepIndex, prevStepIndex, stepProgress } from '../cookSteps';

describe('clampStepIndex', () => {
  it('keeps the index inside the steps', () => {
    expect(clampStepIndex(-1, 3)).toBe(0);
    expect(clampStepIndex(1, 3)).toBe(1);
    expect(clampStepIndex(7, 3)).toBe(2);
  });

  it('returns 0 when there are no steps or the index is not a number', () => {
    expect(clampStepIndex(4, 0)).toBe(0);
    expect(clampStepIndex(Number.NaN, 3)).toBe(0);
    expect(clampStepIndex(1.6, 3)).toBe(1);
  });
});

describe('next and previous step', () => {
  it('moves one step and stops at both ends', () => {
    expect(nextStepIndex(0, 3)).toBe(1);
    expect(nextStepIndex(2, 3)).toBe(2);
    expect(prevStepIndex(2, 3)).toBe(1);
    expect(prevStepIndex(0, 3)).toBe(0);
  });

  it('stays at 0 with one step or none', () => {
    expect(nextStepIndex(0, 1)).toBe(0);
    expect(prevStepIndex(0, 1)).toBe(0);
    expect(nextStepIndex(0, 0)).toBe(0);
    expect(prevStepIndex(0, 0)).toBe(0);
  });
});

describe('stepProgress', () => {
  it('describes the first, middle and last step', () => {
    expect(stepProgress(0, 4)).toEqual({ current: 1, total: 4, isFirst: true, isLast: false });
    expect(stepProgress(1, 4)).toEqual({ current: 2, total: 4, isFirst: false, isLast: false });
    expect(stepProgress(3, 4)).toEqual({ current: 4, total: 4, isFirst: false, isLast: true });
  });

  it('treats a single step as both first and last', () => {
    expect(stepProgress(0, 1)).toEqual({ current: 1, total: 1, isFirst: true, isLast: true });
  });

  it('reports no current step when there are no steps', () => {
    expect(stepProgress(0, 0)).toEqual({ current: 0, total: 0, isFirst: true, isLast: true });
  });

  it('clamps an out-of-range index', () => {
    expect(stepProgress(9, 2)).toEqual({ current: 2, total: 2, isFirst: false, isLast: true });
  });
});
