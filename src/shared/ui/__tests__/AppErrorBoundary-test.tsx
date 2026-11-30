import { fireEvent, render, screen } from '@testing-library/react-native';
import React from 'react';
import { Text } from 'react-native';

import { bg } from '@/shared/i18n/strings';
import { reportRenderError } from '@/shared/monitoring/sentry';
import { AppErrorBoundary } from '@/shared/ui/AppErrorBoundary';

jest.mock('@/shared/monitoring/sentry', () => ({
  reportRenderError: jest.fn(),
}));

const mockReportRenderError = jest.mocked(reportRenderError);

let shouldThrow = false;

function MaybeThrows() {
  if (shouldThrow) throw new Error('render failed');
  return <Text>Child content</Text>;
}

describe('AppErrorBoundary', () => {
  let consoleError: jest.SpyInstance;

  beforeEach(() => {
    shouldThrow = false;
    mockReportRenderError.mockClear();
    // React logs every caught render error; the boundary is the thing under test.
    consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    consoleError.mockRestore();
  });

  test('renders children when nothing throws', async () => {
    await render(
      <AppErrorBoundary>
        <MaybeThrows />
      </AppErrorBoundary>,
    );

    expect(screen.getByText('Child content')).toBeTruthy();
    expect(mockReportRenderError).not.toHaveBeenCalled();
  });

  // Rendered without ThemeProvider on purpose: the boundary sits above it, so
  // the fallback must not depend on the theme context.
  test('shows the fallback and reports the error once when a child throws', async () => {
    shouldThrow = true;

    await render(
      <AppErrorBoundary>
        <MaybeThrows />
      </AppErrorBoundary>,
    );

    expect(screen.getByText(bg.errorBoundary.title)).toBeTruthy();
    expect(screen.getByText(bg.errorBoundary.body)).toBeTruthy();
    expect(screen.queryByText('Child content')).toBeNull();
    expect(mockReportRenderError).toHaveBeenCalledTimes(1);
    expect(mockReportRenderError).toHaveBeenCalledWith(expect.objectContaining({ message: 'render failed' }));
  });

  test('"Try again" renders the children again', async () => {
    shouldThrow = true;

    await render(
      <AppErrorBoundary>
        <MaybeThrows />
      </AppErrorBoundary>,
    );

    shouldThrow = false;
    await fireEvent.press(screen.getByRole('button', { name: bg.errorBoundary.retry }));

    expect(screen.getByText('Child content')).toBeTruthy();
    expect(screen.queryByText(bg.errorBoundary.title)).toBeNull();
    expect(mockReportRenderError).toHaveBeenCalledTimes(1);
  });
});
