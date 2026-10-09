import {
  completeDialogAction,
  dismissAppDialog,
  getDialogSnapshot,
  resetDialogStateForTests,
  showAppDialog,
} from '@/shared/ui/dialog/showAppDialog';

beforeEach(() => {
  resetDialogStateForTests();
});

describe('showAppDialog', () => {
  test('shows a notice with a default OK action', () => {
    showAppDialog({ title: 'Saved', message: 'Done' });
    const current = getDialogSnapshot().current;
    expect(current?.title).toBe('Saved');
    expect(current?.message).toBe('Done');
    expect(current?.presentation).toBe('center');
    expect(current?.actions).toEqual([{ label: 'OK', tone: 'primary' }]);
  });

  test('keeps a second request queued until the first closes', () => {
    showAppDialog({ title: 'First' });
    showAppDialog({ title: 'Second' });
    expect(getDialogSnapshot().current?.title).toBe('First');
    expect(getDialogSnapshot().pending.map((dialog) => dialog.title)).toEqual(['Second']);

    dismissAppDialog();
    expect(getDialogSnapshot().current?.title).toBe('Second');
    expect(getDialogSnapshot().pending).toEqual([]);
  });

  test('shows a follow-up opened from an action before an older queued dialog', () => {
    showAppDialog({ title: 'Menu', presentation: 'sheet' });
    showAppDialog({ title: 'Waiting' });

    completeDialogAction(() => {
      showAppDialog({ title: 'Confirm delete' });
    });

    expect(getDialogSnapshot().current?.title).toBe('Confirm delete');
    expect(getDialogSnapshot().pending.map((dialog) => dialog.title)).toEqual(['Waiting']);
  });
});
