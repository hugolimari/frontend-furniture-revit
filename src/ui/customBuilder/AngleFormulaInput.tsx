import { useEffect, useRef, useState } from 'react';
import { ExprScope, NumericExpr } from '../../core';
import {
  degreeInputToRadianExpr,
  radianExprToDegreeInput,
  ScopeSuggestionItem,
} from './builderHelpers';
import { FormulaInput } from './FormulaInput';

interface AngleFormulaInputProps {
  label: string;
  value: NumericExpr | undefined;
  onChangeRadians: (nextRadians: NumericExpr | undefined) => void;
  scopeIds: ReadonlySet<string>;
  suggestions: readonly ScopeSuggestionItem[];
  scopeValues?: ExprScope;
  allowEmpty?: boolean;
  placeholder?: string;
  testId?: string;
  compact?: boolean;
}

/**
 * Degree-first (`°`) formula input for 3D rotations and arc/revolve angles.
 * Displays radians as intuitive degrees and stores converted radian numbers or clean `deg2rad(...)` formulas.
 */
export function AngleFormulaInput({
  label,
  value,
  onChangeRadians,
  scopeIds,
  suggestions,
  scopeValues,
  allowEmpty = false,
  placeholder = '0',
  testId,
  compact = true,
}: AngleFormulaInputProps) {
  const [degText, setDegText] = useState<string>(() => radianExprToDegreeInput(value));
  const lastEmittedRef = useRef<NumericExpr | undefined>(value);

  useEffect(() => {
    if (value !== lastEmittedRef.current) {
      lastEmittedRef.current = value;
      setDegText(radianExprToDegreeInput(value));
    }
  }, [value]);

  const handleChangeText = (nextDegRaw: string) => {
    setDegText(nextDegRaw);
    if (allowEmpty && nextDegRaw.trim() === '') {
      lastEmittedRef.current = undefined;
      onChangeRadians(undefined);
      return;
    }
    const storedRad = degreeInputToRadianExpr(nextDegRaw);
    lastEmittedRef.current = storedRad;
    onChangeRadians(storedRad);
  };

  return (
    <FormulaInput
      label={label}
      value={degText}
      mode="numeric"
      valueKind="angle"
      onChangeText={handleChangeText}
      scopeIds={scopeIds}
      suggestions={suggestions}
      scopeValues={scopeValues}
      allowEmpty={allowEmpty}
      placeholder={placeholder}
      testId={testId}
      compact={compact}
    />
  );
}
