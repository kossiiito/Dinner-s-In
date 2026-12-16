import { screen } from '@testing-library/react-native';
import React from 'react';
import { Platform } from 'react-native';

import { DeleteAccountModal } from '@/features/settings/components/DeleteAccountModal';
import { bg } from '@/shared/i18n/strings';
import { renderWithTheme } from '@/test/renderWithTheme';

describe('DeleteAccountModal subscription warning', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  test.each([
    ['ios', /active App Store subscription/, /Settings → your name → Subscriptions → Dinner's In/, /Google|Play Store/],
    ['android', /active Google Play subscription/, /Play Store \(Payments & subscriptions → Subscriptions → Dinner's In\)/, /App Store|Apple/],
  ] as const)('names only the %s store and where to cancel', async (os, store, path, otherStore) => {
    jest.replaceProperty(Platform, 'OS', os);

    await renderWithTheme(<DeleteAccountModal visible onClose={jest.fn()} onConfirm={jest.fn()} />);

    expect(screen.getByText(store)).toBeTruthy();
    expect(screen.getByText(path)).toBeTruthy();
    expect(screen.getByText(/does NOT cancel.*otherwise you will keep being charged/)).toBeTruthy();
    expect(screen.queryByText(otherStore)).toBeNull();
  });
});

describe('DeleteAccountModal Sign in with Apple', () => {
  const render = (props: { appleAccount?: boolean; appleUnavailable?: boolean }) =>
    renderWithTheme(<DeleteAccountModal visible onClose={jest.fn()} onConfirm={jest.fn()} {...props} />);

  test('says nothing about Apple for other accounts', async () => {
    await render({});

    expect(screen.queryByText(/Apple once more|Sign in with Apple/)).toBeNull();
    expect(screen.getByText(bg.settings.deleteModalConfirm)).toBeTruthy();
  });

  test('warns an Apple account that it will sign in again', async () => {
    await render({ appleAccount: true });

    expect(screen.getByText(bg.settings.deleteAppleReauthNote)).toBeTruthy();
    expect(screen.getByText(bg.settings.deleteModalConfirm)).toBeTruthy();
  });

  test('offers "Delete anyway" with the manual steps when Apple was unavailable', async () => {
    await render({ appleAccount: true, appleUnavailable: true });

    expect(screen.getByText(bg.settings.deleteModalConfirmAnyway)).toBeTruthy();
    expect(screen.getByText(/could not disconnect.*Settings → your name → Sign in with Apple/s)).toBeTruthy();
    expect(screen.getByText(bg.settings.deleteModalCancel)).toBeTruthy();
    expect(screen.queryByText(bg.settings.deleteAppleReauthNote)).toBeNull();
  });
});
