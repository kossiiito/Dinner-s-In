import { runPantryRefresh } from '@/features/pantry/utils/runPantryRefresh';

function steps(failAt?: 'pull' | 'sync') {
  const calls: string[] = [];
  const step = (name: 'pull' | 'sync') => async () => {
    calls.push(name);
    if (name === failAt) throw new Error(`${name} failed`);
  };
  return { calls, pull: step('pull'), sync: step('sync') };
}

describe('runPantryRefresh', () => {
  test('after a first pull, local adds are pushed before pulling again', async () => {
    // A pull sums a local-only row into the cloud row of the same name, so a
    // row that is not pushed yet could be counted twice.
    const { calls, pull, sync } = steps();
    await runPantryRefresh({ hasPulled: true, pull, sync });
    expect(calls).toEqual(['sync', 'pull', 'sync']);
  });

  test('when the first pull never succeeded, pulls first so the retry can recover', async () => {
    const { calls, pull, sync } = steps();
    await runPantryRefresh({ hasPulled: false, pull, sync });
    expect(calls).toEqual(['pull', 'sync']);
  });

  test('a failed push stops before pulling', async () => {
    const { calls, pull, sync } = steps('sync');
    await expect(runPantryRefresh({ hasPulled: true, pull, sync })).rejects.toThrow('sync failed');
    expect(calls).toEqual(['sync']);
  });

  test('a failed pull is reported and nothing is written after it', async () => {
    const { calls, pull, sync } = steps('pull');
    await expect(runPantryRefresh({ hasPulled: false, pull, sync })).rejects.toThrow('pull failed');
    expect(calls).toEqual(['pull']);
  });
});
