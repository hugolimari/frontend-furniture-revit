import { KeyboardEvent, PointerEvent, useEffect, useRef, useState } from 'react';
import { GripHorizontal } from 'lucide-react';
import { Language, MIN_CURVE_METERS, UnitMode } from '../core';
import { translate } from '../i18n/strings';

interface DraggableNumberInputProps {
  id: string;
  label: string;
  value: number;
  appliedValue?: number;
  min: number;
  max: number;
  step: number;
  isCount?: boolean;
  unitMode: UnitMode;
  language?: Language;
  onChange: (nextMetersOrCount: number) => void;
}

function formatDisplay(val: number, isCount: boolean, unitMode: UnitMode): string {
  if (isCount) return String(Math.round(val));
  if (unitMode === 'mm') return String(Math.round(val * 1000));
  return val.toFixed(3).replace(/0+$/, '').replace(/\.$/, '');
}

export function DraggableNumberInput({
  id,
  label,
  value,
  appliedValue,
  min,
  max,
  step,
  isCount = false,
  unitMode,
  language = 'es',
  onChange,
}: DraggableNumberInputProps) {
  const [text, setText] = useState(() => formatDisplay(value, isCount, unitMode));
  const [isEditing, setIsEditing] = useState(false);
  const dragRef = useRef<{ startX: number; startVal: number } | null>(null);
  const cancelledRef = useRef(false);

  useEffect(() => {
    if (!isEditing) {
      setText(formatDisplay(value, isCount, unitMode));
    }
  }, [value, isCount, unitMode, isEditing]);

  const unitSuffix = isCount ? '' : unitMode;
  const isClamped = appliedValue !== undefined && Math.abs(appliedValue - value) > 1e-6;
  const isCustomOverride = !isClamped && (value < min - 1e-6 || value > max + 1e-6);

  const commitText = (rawStr: string) => {
    const normalized = rawStr.trim().replace(',', '.');
    const parsed = Number(normalized);
    if (!Number.isFinite(parsed)) {
      setText(formatDisplay(value, isCount, unitMode));
      return;
    }
    const inCoreUnits = !isCount && unitMode === 'mm' ? parsed / 1000 : parsed;
    const minCountFloor = min >= 1 ? 1 : Math.min(0, min);
    const minLengthFloor = Math.min(min, MIN_CURVE_METERS);
    const safeVal = isCount
      ? Math.max(minCountFloor, Math.round(inCoreUnits))
      : Math.max(minLengthFloor, Number(inCoreUnits.toFixed(4)));
    if (Math.abs(safeVal - value) > 1e-6) {
      onChange(safeVal);
    }
    setText(formatDisplay(safeVal, isCount, unitMode));
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      cancelledRef.current = false;
      e.currentTarget.blur();
    } else if (e.key === 'Escape') {
      cancelledRef.current = true;
      setIsEditing(false);
      setText(formatDisplay(value, isCount, unitMode));
      e.currentTarget.blur();
    }
  };

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { startX: e.clientX, startVal: value };
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    const dx = e.clientX - dragRef.current.startX;
    const pxPerStep = isCount ? 18 : 6;
    const fineFactor = e.shiftKey ? 0.1 : 1;
    const deltaSteps = Math.round(dx / pxPerStep) * step * fineFactor;
    const next = Math.min(
      max,
      Math.max(
        min,
        isCount
          ? Math.round(dragRef.current.startVal + deltaSteps)
          : dragRef.current.startVal + deltaSteps
      )
    );
    onChange(Number(next.toFixed(4)));
  };

  const handlePointerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (dragRef.current) {
      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      dragRef.current = null;
    }
  };

  return (
    <div className="border-b border-[#2A2F38] py-2 last:border-b-0">
      <div className="flex items-center justify-between gap-2">
        <div
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          title="Drag horizontally (Shift for fine precision)"
          className="flex cursor-ew-resize select-none items-center gap-1.5 text-xs text-[#D1D5DB]"
        >
          <GripHorizontal className="h-3.5 w-3.5 text-[#6B7280]" />
          <label htmlFor={id} className="cursor-ew-resize">
            {label}
          </label>
        </div>

        <div className="flex items-center gap-1">
          <input
            id={id}
            type="text"
            inputMode="decimal"
            value={text}
            onFocus={(e) => {
              cancelledRef.current = false;
              setIsEditing(true);
              e.currentTarget.select();
            }}
            onChange={(e) => setText(e.target.value)}
            onBlur={() => {
              setIsEditing(false);
              if (cancelledRef.current) {
                cancelledRef.current = false;
                return;
              }
              commitText(text);
            }}
            onKeyDown={handleKeyDown}
            className="font-mono-cad w-20 border border-[#2A2F38] bg-[#0E1013] px-2 py-0.5 text-right text-xs text-[#E5E7EB] focus:border-[#2563EB] focus:outline-none"
          />
          {unitSuffix && (
            <span className="font-mono-cad w-6 text-[11px] text-[#6B7280]">{unitSuffix}</span>
          )}
        </div>
      </div>

      <div className="mt-1.5 flex items-center gap-2">
        <input
          type="range"
          aria-label={`${label} slider`}
          min={min}
          max={max}
          step={step}
          value={Math.min(max, Math.max(min, value))}
          onChange={(e) => onChange(Number(e.target.value))}
          className="h-1 flex-1 cursor-pointer bg-[#2A2F38]"
        />
        {isClamped && appliedValue !== undefined && (
          <span className="font-mono-cad border border-[#2563EB] bg-[#2563EB]/15 px-1.5 py-0.5 text-[10px] text-[#93C5FD]">
            {formatDisplay(appliedValue, isCount, unitMode)}
            {unitSuffix}
          </span>
        )}
        {isCustomOverride && (
          <span
            data-testid="custom-override-badge"
            title={translate(language, 'inspector.customRangeTitle')}
            className="font-mono-cad border border-[#F59E0B]/50 bg-[#F59E0B]/10 px-1.5 py-0.5 text-[10px] text-[#FCD34D]"
          >
            {translate(language, 'inspector.customRange')}
          </span>
        )}
      </div>
    </div>
  );
}
