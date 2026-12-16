import { useId, useMemo, useRef, useState } from 'react';
import { AlertCircle, Check } from 'lucide-react';
import { ExprScope, NumericExpr, UnitMode } from '../../core';
import {
  extractAutocompleteContext,
  filterSuggestions,
  formatDimensionPreview,
  parseNumericExprInput,
  ScopeSuggestionItem,
  validateFormulaInput,
} from './builderHelpers';

interface FormulaInputProps {
  label: string;
  value: string | number | boolean | undefined;
  onChangeNumeric?: (value: NumericExpr) => void;
  onChangeText?: (value: string) => void;
  mode?: 'numeric' | 'condition' | 'template';
  unitMode?: UnitMode;
  valueKind?: 'dimension' | 'angle' | 'count' | 'raw';
  scopeIds: ReadonlySet<string>;
  suggestions: readonly ScopeSuggestionItem[];
  scopeValues?: ExprScope;
  allowEmpty?: boolean;
  placeholder?: string;
  testId?: string;
  compact?: boolean;
}

const CATEGORY_BADGE: Record<ScopeSuggestionItem['category'], string> = {
  param: 'border-[#3B82F6]/50 bg-[#3B82F6]/15 text-[#93C5FD]',
  variable: 'border-[#10B981]/50 bg-[#10B981]/15 text-[#6EE7B7]',
  loop: 'border-[#F59E0B]/50 bg-[#F59E0B]/15 text-[#FCD34D]',
  constant: 'border-[#A855F7]/50 bg-[#A855F7]/15 text-[#D8B4FE]',
  function: 'border-[#64748B]/50 bg-[#64748B]/15 text-[#CBD5E1]',
};

const CATEGORY_TAG: Record<ScopeSuggestionItem['category'], string> = {
  param: 'PAR',
  variable: 'VAR',
  loop: 'LOOP',
  constant: 'CST',
  function: 'FN',
};

export function FormulaInput({
  label,
  value,
  onChangeNumeric,
  onChangeText,
  mode = 'numeric',
  unitMode = 'm',
  valueKind = 'dimension',
  scopeIds,
  suggestions,
  scopeValues,
  allowEmpty = false,
  placeholder,
  testId,
  compact = false,
}: FormulaInputProps) {
  const inputId = useId();
  const errorId = useId();
  const listboxId = useId();
  const inputRef = useRef<HTMLInputElement | null>(null);

  const strValue = value === undefined || value === null ? '' : String(value);
  const [isOpen, setIsOpen] = useState(false);
  const [cursorPos, setCursorPos] = useState(strValue.length);
  const [activeIndex, setActiveIndex] = useState(0);

  const validation = useMemo(() => {
    if (allowEmpty && strValue.trim() === '') {
      return { valid: true as const };
    }
    return validateFormulaInput(strValue, scopeIds, mode, scopeValues);
  }, [allowEmpty, strValue, scopeIds, mode, scopeValues]);

  const acContext = useMemo(
    () => extractAutocompleteContext(strValue, cursorPos, mode),
    [strValue, cursorPos, mode]
  );

  const matchedSuggestions = useMemo(() => {
    if (!isOpen || !acContext) return [];
    return filterSuggestions(suggestions, acContext.prefix);
  }, [isOpen, acContext, suggestions]);

  const emitChange = (nextRaw: string) => {
    if (onChangeText) {
      onChangeText(nextRaw);
    }
    if (onChangeNumeric) {
      onChangeNumeric(parseNumericExprInput(nextRaw));
    }
  };

  const applySuggestion = (item: ScopeSuggestionItem) => {
    const ctx = extractAutocompleteContext(
      strValue,
      inputRef.current?.selectionStart ?? cursorPos,
      mode
    );
    if (!ctx) return;
    const nextStr =
      strValue.slice(0, ctx.replaceStart) + item.insertText + strValue.slice(ctx.replaceEnd);
    const nextCursor = ctx.replaceStart + item.insertText.length;
    emitChange(nextStr);
    setCursorPos(nextCursor);
    setIsOpen(false);
    setActiveIndex(0);
    window.requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.setSelectionRange(nextCursor, nextCursor);
    });
  };

  const showError = !validation.valid;

  const formattedPreview = useMemo(() => {
    if (!validation.valid || validation.previewValue === undefined) return undefined;
    if (mode === 'numeric' && validation.numericValue !== undefined) {
      if (valueKind === 'dimension' && unitMode === 'mm') {
        return formatDimensionPreview(validation.numericValue, 'mm');
      }
      if (valueKind === 'angle') {
        return `${validation.previewValue}°`;
      }
    }
    return validation.previewValue;
  }, [validation, mode, valueKind, unitMode]);

  return (
    <div className="relative flex flex-col gap-0.5">
      <div className="flex items-center justify-between gap-1.5">
        <label
          htmlFor={inputId}
          className={`truncate font-mono-cad ${
            compact ? 'text-[10px]' : 'text-[11px]'
          } text-[#9CA3AF]`}
        >
          {label}
        </label>
        {formattedPreview !== undefined && (
          <span
            data-testid={testId ? `${testId}-preview` : undefined}
            className="inline-flex shrink-0 items-center gap-0.5 font-mono-cad text-[10px] text-[#60A5FA]"
          >
            <Check aria-hidden="true" className="h-2.5 w-2.5 text-[#34D399]" />=
            {formattedPreview}
          </span>
        )}
      </div>

      <input
        ref={inputRef}
        id={inputId}
        data-testid={testId}
        type="text"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={matchedSuggestions.length > 0}
        aria-controls={matchedSuggestions.length > 0 ? listboxId : undefined}
        aria-invalid={showError ? 'true' : 'false'}
        aria-describedby={showError ? errorId : undefined}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="none"
        spellCheck={false}
        value={strValue}
        placeholder={placeholder}
        onFocus={(e) => {
          setCursorPos(e.currentTarget.selectionStart ?? strValue.length);
          setActiveIndex(0);
          setIsOpen(true);
        }}
        onBlur={() => {
          setIsOpen(false);
        }}
        onClick={(e) => {
          setCursorPos(e.currentTarget.selectionStart ?? strValue.length);
        }}
        onKeyUp={(e) => {
          setCursorPos(e.currentTarget.selectionStart ?? e.currentTarget.value.length);
        }}
        onChange={(e) => {
          const val = e.target.value;
          setCursorPos(e.target.selectionStart ?? val.length);
          setActiveIndex(0);
          setIsOpen(true);
          emitChange(val);
        }}
        onKeyDown={(e) => {
          if (matchedSuggestions.length === 0) return;
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setActiveIndex((prev) => (prev + 1) % matchedSuggestions.length);
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActiveIndex(
              (prev) => (prev - 1 + matchedSuggestions.length) % matchedSuggestions.length
            );
          } else if (e.key === 'Enter' || e.key === 'Tab') {
            if (isOpen && acContext && acContext.prefix.length > 0) {
              e.preventDefault();
              applySuggestion(matchedSuggestions[activeIndex] ?? matchedSuggestions[0]);
            }
          } else if (e.key === 'Escape') {
            e.preventDefault();
            setIsOpen(false);
          }
        }}
        className={`w-full border bg-[#0E1013] px-2 ${
          compact ? 'py-1 text-[11px]' : 'py-1.5 text-xs'
        } font-mono-cad text-[#E5E7EB] placeholder:text-[#4B5563] focus:outline-none ${
          showError
            ? 'border-[#EF4444] text-[#FECACA] focus:border-[#EF4444]'
            : 'border-[#2A2F38] focus:border-[#2563EB]'
        }`}
      />

      {matchedSuggestions.length > 0 && (
        <ul
          id={listboxId}
          role="listbox"
          data-testid={testId ? `${testId}-suggestions` : 'formula-suggestions'}
          className="absolute left-0 top-full z-50 mt-0.5 max-h-44 w-full min-w-[210px] overflow-y-auto border border-[#2563EB]/70 bg-[#141619] py-0.5 shadow-2xl"
        >
          {matchedSuggestions.map((item, idx) => {
            const active = idx === activeIndex;
            return (
              <li
                key={`${item.category}:${item.name}`}
                role="option"
                aria-selected={active}
                data-testid={
                  testId ? `${testId}-suggestion-${item.name}` : `formula-suggestion-${item.name}`
                }
                onMouseDown={(e) => {
                  e.preventDefault();
                  applySuggestion(item);
                }}
                onMouseEnter={() => setActiveIndex(idx)}
                className={`flex cursor-pointer items-center justify-between gap-2 px-2 py-1 font-mono-cad text-[11px] ${
                  active ? 'bg-[#2563EB]/30 text-white' : 'text-[#D1D5DB] hover:bg-[#1D222B]'
                }`}
              >
                <span className="flex min-w-0 items-center gap-1.5">
                  <span
                    className={`shrink-0 border px-1 py-0 text-[9px] font-semibold ${
                      CATEGORY_BADGE[item.category]
                    }`}
                  >
                    {CATEGORY_TAG[item.category]}
                  </span>
                  <span className="truncate font-medium">{item.name}</span>
                </span>
                {item.detail && (
                  <span className="truncate text-[10px] text-[#9CA3AF]">{item.detail}</span>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {showError && (
        <p
          id={errorId}
          data-testid={testId ? `${testId}-error` : undefined}
          className="flex items-start gap-1 text-[10px] leading-snug text-[#FCA5A5]"
        >
          <AlertCircle aria-hidden="true" className="mt-0.5 h-3 w-3 shrink-0 text-[#EF4444]" />
          <span>
            <strong className="font-mono-cad">{validation.code}:</strong> {validation.message}
          </span>
        </p>
      )}
    </div>
  );
}
