type Steps = {
  hasPulled: boolean;
  pull: () => Promise<void>;
  sync: () => Promise<void>;
};

export async function runPantryRefresh({ hasPulled, pull, sync }: Steps): Promise<void> {
  // A pull sums local-only rows into cloud rows of the same name, so push them
  // first. Before the first successful pull, sync cannot run at all.
  if (hasPulled) await sync();
  await pull();
  // Saves quantities the pull folded into cloud rows.
  await sync();
}
