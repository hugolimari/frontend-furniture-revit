import { useEffect, useState } from 'react';

interface DeferredIdentifierInputProps {
  value: string;
  onCommit: (nextName: string) => boolean;
  ariaLabel: string;
  placeholder?: string;
  testId?: string;
  className?: string;
  errorTitle?: string;
}

/**
 * Text input for renaming parameters or variables safely:
 * keeps a local draft string while typing (preventing React remounts/focus loss on every keystroke)
 * and commits atomically on `onBlur` or `Enter` (reverts on `Escape` or rejected rename).
 */
export function DeferredIdentifierInput({
  value,
  onCommit,
  ariaLabel,
  placeholder,
  testId,
  className = '',
  errorTitle,
}: DeferredIdentifierInputProps) {
  const [draft, setDraft] = useState(value);
  const [rejected, setRejected] = useState(false);

  useEffect(() => {
    setDraft(value);
    setRejected(false);
  }, [value]);

  const commit = () => {
    const trimmed = draft.trim();
    if (!trimmed || trimmed === value) {
      setDraft(value);
      setRejected(false);
      return;
    }
    const ok = onCommit(trimmed);
    if (!ok) {
      setDraft(value);
      setRejected(true);
    } else {
      setRejected(false);
    }
  };

  return (
    <input
      type="text"
      aria-label={ariaLabel}
      aria-invalid={rejected ? 'true' : 'false'}
      title={rejected ? errorTitle : undefined}
      data-testid={testId}
      value={draft}
      placeholder={placeholder}
      autoComplete="off"
      autoCorrect="off"
      autoCapitalize="none"
      spellCheck={false}
      onChange={(e) => {
        setDraft(e.target.value);
        if (rejected) setRejected(false);
      }}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          commit();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          setDraft(value);
          setRejected(false);
          e.currentTarget.blur();
        }
      }}
      className={`${className} ${rejected ? 'border-[#EF4444] text-[#FCA5A5]' : ''}`}
    />
  );
}
