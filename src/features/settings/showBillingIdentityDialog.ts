import { bg } from '@/shared/i18n/strings';
import { showAppDialog } from '@/shared/ui/dialog/showAppDialog';

/** A dialog, not inline text: the buy and restore buttons sit far from any error line. */
export function showBillingIdentityDialog(retry: () => void): void {
  showAppDialog({
    title: bg.paywall.accountNotConfirmedTitle,
    message: bg.paywall.accountNotConfirmed,
    actions: [
      { label: bg.common.cancel, tone: 'cancel' },
      { label: bg.common.retry, tone: 'primary', onPress: retry },
    ],
  });
}
