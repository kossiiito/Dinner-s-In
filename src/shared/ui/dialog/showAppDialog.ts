import type { ComponentProps } from 'react';
import type { Ionicons } from '@expo/vector-icons';

import { bg } from '@/shared/i18n/strings';

export type DialogTone = 'primary' | 'destructive' | 'cancel' | 'neutral';

export type DialogIconName = ComponentProps<typeof Ionicons>['name'];

export type DialogAction = {
  label: string;
  tone?: DialogTone;
  icon?: DialogIconName;
  onPress?: () => void;
};

export type DialogPresentation = 'sheet' | 'center';

export type ShowAppDialogOptions = {
  title: string;
  message?: string;
  presentation?: DialogPresentation;
  actions?: DialogAction[];
};

export type ActiveDialog = {
  id: number;
  title: string;
  message?: string;
  presentation: DialogPresentation;
  actions: DialogAction[];
};

export type DialogSnapshot = {
  current: ActiveDialog | null;
  pending: ActiveDialog[];
};

type Listener = () => void;

let nextId = 0;
let state: DialogSnapshot = { current: null, pending: [] };
const listeners = new Set<Listener>();

function emit() {
  for (const listener of listeners) listener();
}

function withDefaultAction(options: ShowAppDialogOptions): ActiveDialog {
  const actions =
    options.actions && options.actions.length > 0
      ? options.actions
      : [{ label: bg.common.ok, tone: 'primary' as const }];
  return {
    id: ++nextId,
    title: options.title,
    message: options.message,
    presentation: options.presentation ?? 'center',
    actions,
  };
}

export function getDialogSnapshot(): DialogSnapshot {
  return state;
}

export function subscribeDialog(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function showAppDialog(options: ShowAppDialogOptions): void {
  const dialog = withDefaultAction(options);
  if (state.current) {
    state = { ...state, pending: [...state.pending, dialog] };
  } else {
    state = { ...state, current: dialog };
  }
  emit();
}

/**
 * Drops the visible dialog, runs the action, then reveals the next queued
 * dialog. The action may itself call `showAppDialog`; that request is shown
 * before anything already waiting in the queue.
 */
export function completeDialogAction(onPress?: () => void): void {
  state = { current: null, pending: state.pending };
  try {
    onPress?.();
  } finally {
    if (!state.current && state.pending.length > 0) {
      const [next, ...rest] = state.pending;
      state = { current: next ?? null, pending: rest };
    }
    emit();
  }
}

export function dismissAppDialog(): void {
  completeDialogAction();
}

export function resetDialogStateForTests(): void {
  nextId = 0;
  state = { current: null, pending: [] };
  emit();
}
