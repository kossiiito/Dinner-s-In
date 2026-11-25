import { MAX_TIMER_SECONDS, parseStepDurations } from '../parseDurations';

const seconds = (step: string) => parseStepDurations(step).map((d) => d.seconds);

describe('parseStepDurations', () => {
  it('returns nothing for empty text or text without durations', () => {
    expect(parseStepDurations('')).toEqual([]);
    expect(parseStepDurations('   ')).toEqual([]);
    expect(seconds('Chop the onion and season to taste.')).toEqual([]);
  });

  it('reads minutes, hours and seconds in common spellings', () => {
    expect(seconds('Simmer for 10 minutes.')).toEqual([600]);
    expect(seconds('Bake 1 hour.')).toEqual([3600]);
    expect(seconds('Blend for 30 sec.')).toEqual([30]);
    expect(seconds('Rest 15 mins')).toEqual([900]);
    expect(seconds('Roast 2 hrs')).toEqual([7200]);
    expect(seconds('Whisk 45 seconds')).toEqual([45]);
    expect(seconds('Chill 1 h')).toEqual([3600]);
    expect(seconds('Boil 1 min')).toEqual([60]);
  });

  it('is case-insensitive and accepts hyphenated adjectives', () => {
    expect(seconds('SIMMER 10 MINUTES')).toEqual([600]);
    expect(seconds('Give it a 10-minute rest.')).toEqual([600]);
  });

  it('reads decimals and fractions', () => {
    expect(seconds('Braise 1.5 hours')).toEqual([5400]);
    expect(seconds('Simmer 1/2 hour')).toEqual([1800]);
    expect(seconds('Bake 1 1/2 hours')).toEqual([5400]);
    expect(seconds('Cook 3/4 hour, then rest 10 minutes')).toEqual([2700, 600]);
  });

  it('never reads only the tail of a number', () => {
    expect(seconds('Use a 9/0 hour mix')).toEqual([]);
    expect(seconds('Bake 2.5.5 hours')).toEqual([]);
  });

  it('uses the upper bound of a range', () => {
    expect(seconds('Cook 5-7 minutes')).toEqual([420]);
    expect(seconds('Cook 5 – 7 minutes')).toEqual([420]);
    expect(seconds('Cook 5 to 7 minutes')).toEqual([420]);
    expect(seconds('Cook 5 or 6 minutes')).toEqual([360]);
    expect(seconds('Cook between 5 and 7 minutes')).toEqual([420]);
  });

  it('finds several separate durations in one step', () => {
    expect(seconds('Bake 20 minutes, then rest 5 minutes before slicing.')).toEqual([1200, 300]);
  });

  it('merges a compound duration such as "1 hour 30 minutes"', () => {
    expect(seconds('Roast 1 hour 30 minutes')).toEqual([5400]);
    expect(seconds('Roast 1 hr and 15 mins')).toEqual([4500]);
    expect(seconds('Boil 10 minutes and 30 seconds')).toEqual([630]);
  });

  it('does not merge durations that are not compound', () => {
    expect(seconds('Rest 5 minutes and bake 1 hour')).toEqual([300, 3600]);
    expect(seconds('Cook 10 minutes 1 hour')).toEqual([600, 3600]);
  });

  it('skips zero and durations too long for a cook-mode timer', () => {
    expect(seconds('Wait 0 minutes')).toEqual([]);
    expect(seconds('Marinate 48 hours, then grill 10 minutes')).toEqual([600]);
    expect(seconds('Steep 99999999 minutes')).toEqual([]);
    expect(seconds('Proof 12 hours')).toEqual([MAX_TIMER_SECONDS]);
  });

  it('ignores numbers that are not durations', () => {
    expect(seconds('Heat oven to 200 C. Use 2 eggs and 300 g flour.')).toEqual([]);
    expect(seconds('Add 5 mint leaves')).toEqual([]);
    expect(seconds('Add 2 shallots')).toEqual([]);
    expect(seconds('Add 2 hot peppers')).toEqual([]);
  });

  it('reports the matched text and its position', () => {
    const [match] = parseStepDurations('Simmer for 5-7 minutes.');
    expect(match?.text).toBe('5-7 minutes');
    expect(match?.start).toBe(11);
    expect(match?.end).toBe(22);
  });
});
