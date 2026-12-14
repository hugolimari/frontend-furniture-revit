import { useCallback, useRef, useState } from 'react';
import { isEditableKeyboardTarget } from '../viewport/viewportHelpers';

export const DEFAULT_HISTORY_LIMIT = 50;

export interface UndoHistoryState<T> {
  past: T[];
  present: T;
  future: T[];
}

export interface SetHistoryOptions {
  /** When false, replaces `present` without pushing to `past` (e.g. mid-drag frames). Default: true. */
  recordHistory?: boolean;
}

export interface UndoableStateController<T> {
  state: T;
  canUndo: boolean;
  canRedo: boolean;
  pastCount: number;
  futureCount: number;
  setState: (next: T | ((prev: T) => T), options?: SetHistoryOptions) => void;
  /** Manually pushes a prior snapshot onto `past` and clears `future` (for batched drag gestures). */
  pushSnapshot: (snapshot: T) => void;
  undo: () => T | null;
  redo: () => T | null;
  resetHistory: (nextPresent?: T) => void;
}

export function createUndoHistory<T>(initialPresent: T): UndoHistoryState<T> {
  return {
    past: [],
    present: initialPresent,
    future: [],
  };
}

export function pushUndoHistory<T>(
  history: UndoHistoryState<T>,
  nextPresent: T,
  maxEntries = DEFAULT_HISTORY_LIMIT
): UndoHistoryState<T> {
  if (Object.is(history.present, nextPresent)) {
    return history;
  }
  const nextPast = [...history.past, history.present];
  const trimmedPast =
    nextPast.length > maxEntries ? nextPast.slice(nextPast.length - maxEntries) : nextPast;
  return {
    past: trimmedPast,
    present: nextPresent,
    future: [],
  };
}

export function undoHistoryStep<T>(history: UndoHistoryState<T>): UndoHistoryState<T> {
  if (history.past.length === 0) return history;
  const previous = history.past[history.past.length - 1];
  return {
    past: history.past.slice(0, -1),
    present: previous,
    future: [history.present, ...history.future],
  };
}

export function redoHistoryStep<T>(history: UndoHistoryState<T>): UndoHistoryState<T> {
  if (history.future.length === 0) return history;
  const next = history.future[0];
  return {
    past: [...history.past, history.present],
    present: next,
    future: history.future.slice(1),
  };
}

export type UndoRedoShortcutAction = 'undo' | 'redo';

/**
 * Resolves global Undo/Redo keyboard shortcuts (`Ctrl+Z`, `Ctrl+Y`, `Ctrl+Shift+Z`, and `Cmd` equivalents).
 * Automatically ignores events when a modal is open or focus is inside an editable input/textarea/select.
 */
export function resolveUndoRedoShortcut(
  event: {
    key: string;
    ctrlKey?: boolean;
    metaKey?: boolean;
    shiftKey?: boolean;
    altKey?: boolean;
    target: EventTarget | null;
  },
  isModalOpen = false,
  activeElement: Element | null = typeof document !== 'undefined' ? document.activeElement : null
): UndoRedoShortcutAction | null {
  if (isModalOpen) return null;
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return null;
  if (isEditableKeyboardTarget(event.target) || isEditableKeyboardTarget(activeElement)) {
    return null;
  }

  const key = event.key.toLowerCase();
  if (key === 'z') {
    return event.shiftKey ? 'redo' : 'undo';
  }
  if (key === 'y' && !event.shiftKey) {
    return 'redo';
  }
  return null;
}

/**
 * React hook providing bounded Undo/Redo history with optional non-recorded live updates
 * (for smooth 60fps 3D pointer drags that commit as a single history step on pointer release).
 */
export function useUndoableState<T>(
  initialValue: T | (() => T),
  maxEntries = DEFAULT_HISTORY_LIMIT
): UndoableStateController<T> {
  const [history, setHistory] = useState<UndoHistoryState<T>>(() =>
    createUndoHistory(typeof initialValue === 'function' ? (initialValue as () => T)() : initialValue)
  );

  const historyRef = useRef(history);
  historyRef.current = history;

  const setState = useCallback(
    (next: T | ((prev: T) => T), options?: SetHistoryOptions) => {
      const recordHistory = options?.recordHistory ?? true;
      setHistory((prev) => {
        const resolvedNext =
          typeof next === 'function' ? (next as (p: T) => T)(prev.present) : next;
        if (Object.is(prev.present, resolvedNext)) {
          return prev;
        }
        if (!recordHistory) {
          return {
            ...prev,
            present: resolvedNext,
          };
        }
        return pushUndoHistory(prev, resolvedNext, maxEntries);
      });
    },
    [maxEntries]
  );

  const pushSnapshot = useCallback(
    (snapshot: T) => {
      setHistory((prev) => {
        if (Object.is(prev.present, snapshot)) {
          return prev;
        }
        const nextPast = [...prev.past, snapshot];
        const trimmedPast =
          nextPast.length > maxEntries ? nextPast.slice(nextPast.length - maxEntries) : nextPast;
        return {
          past: trimmedPast,
          present: prev.present,
          future: [],
        };
      });
    },
    [maxEntries]
  );

  const undo = useCallback((): T | null => {
    const current = historyRef.current;
    if (current.past.length === 0) return null;
    const nextPresent = current.past[current.past.length - 1];
    setHistory((prev) => undoHistoryStep(prev));
    return nextPresent;
  }, []);

  const redo = useCallback((): T | null => {
    const current = historyRef.current;
    if (current.future.length === 0) return null;
    const nextPresent = current.future[0];
    setHistory((prev) => redoHistoryStep(prev));
    return nextPresent;
  }, []);

  const resetHistory = useCallback((nextPresent?: T) => {
    setHistory((prev) => createUndoHistory(nextPresent !== undefined ? nextPresent : prev.present));
  }, []);

  return {
    state: history.present,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    pastCount: history.past.length,
    futureCount: history.future.length,
    setState,
    pushSnapshot,
    undo,
    redo,
    resetHistory,
  };
}
