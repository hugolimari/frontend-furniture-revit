import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  compileExpression,
  compileOrderedExpressions,
  compileTemplateString,
  detectExpressionCycle,
  evaluateBooleanExpression,
  evaluateExpression,
  evaluateNumericExpression,
  evaluateTemplateString,
  ExpressionError,
  parseExpression,
} from '../custom';

function expectExprError(fn: () => unknown, expectedCode: ExpressionError['code']): ExpressionError {
  try {
    fn();
  } catch (err) {
    expect(err).toBeInstanceOf(ExpressionError);
    const exprErr = err as ExpressionError;
    expect(exprErr.code).toBe(expectedCode);
    return exprErr;
  }
  throw new Error(`Expected ExpressionError("${expectedCode}") to be thrown`);
}

describe('Part 9A — Safe Expression Parser & Evaluator (zero eval/Function)', () => {
  it('evaluates arithmetic operators, precedence, unary ops, parentheses, and constants', () => {
    expect(evaluateExpression('2 + 3 * 4')).toBe(14);
    expect(evaluateExpression('(2 + 3) * 4')).toBe(20);
    expect(evaluateExpression('10 - 3 - 2')).toBe(5);
    expect(evaluateExpression('10 / 4')).toBeCloseTo(2.5, 10);
    expect(evaluateExpression('10 % 3')).toBe(1);
    expect(evaluateExpression('-5 + +3')).toBe(-2);
    expect(evaluateExpression('--4')).toBe(4);
    expect(evaluateExpression('1.5e-2 + .25')).toBeCloseTo(0.265, 10);
    expect(evaluateExpression('PI')).toBeCloseTo(Math.PI, 12);
    expect(evaluateExpression('TAU / 2')).toBeCloseTo(Math.PI, 12);
    expect(evaluateExpression('E')).toBeCloseTo(Math.E, 12);
  });

  it('evaluates comparisons, logical operators, short-circuiting, and string/enum equality', () => {
    const scope = { w: 1.6, h: 2.0, n: 0, activo: true, estilo: 'torneadas' };

    expect(evaluateExpression('w < h && activo', scope)).toBe(true);
    expect(evaluateExpression('w > h || activo', scope)).toBe(true);
    expect(evaluateExpression('!activo', scope)).toBe(false);
    expect(evaluateExpression('w <= 1.6 && h >= 2.0', scope)).toBe(true);
    expect(evaluateExpression("estilo == 'torneadas'", scope)).toBe(true);
    expect(evaluateExpression('estilo != "zocalo"', scope)).toBe(true);

    // Short-circuit prevents division by zero on inactive right-hand operand
    expect(evaluateExpression('n != 0 && (10 / n) > 2', scope)).toBe(false);
    expect(evaluateExpression('n == 0 || (10 / n) > 2', scope)).toBe(true);
  });

  it('evaluates all supported math and conditional functions with lazy if()', () => {
    const scope = { x: -3.7, a: 1.2, b: 0.4, c: 2.8, denom: 0 };

    expect(evaluateExpression('min(a, b, c)', scope)).toBeCloseTo(0.4, 10);
    expect(evaluateExpression('max(a, b, c)', scope)).toBeCloseTo(2.8, 10);
    expect(evaluateExpression('floor(3.9)', scope)).toBe(3);
    expect(evaluateExpression('ceil(3.1)', scope)).toBe(4);
    expect(evaluateExpression('round(3.5)', scope)).toBe(4);
    expect(evaluateExpression('abs(x)', scope)).toBeCloseTo(3.7, 10);
    expect(evaluateExpression('clamp(5.0, 1.0, 3.0)', scope)).toBe(3);
    expect(evaluateExpression('clamp(-2.0, 1.0, 3.0)', scope)).toBe(1);
    expect(evaluateExpression('clamp(2.2, 1.0, 3.0)', scope)).toBeCloseTo(2.2, 10);
    expect(evaluateExpression('sin(PI / 2)', scope)).toBeCloseTo(1, 10);
    expect(evaluateExpression('cos(PI)', scope)).toBeCloseTo(-1, 10);
    expect(evaluateExpression('tan(0)', scope)).toBeCloseTo(0, 10);
    expect(evaluateExpression('sqrt(9)', scope)).toBe(3);
    expect(evaluateExpression('deg2rad(180)', scope)).toBeCloseTo(Math.PI, 10);
    expect(evaluateExpression('rad2deg(PI / 2)', scope)).toBeCloseTo(90, 10);

    // Lazy if() does NOT evaluate inactive branch (no division by zero when denom == 0)
    expect(evaluateExpression('if(denom > 0, 10 / denom, 0.5)', scope)).toBe(0.5);
    expect(evaluateExpression('if(denom == 0, 1.25, 10 / denom)', scope)).toBe(1.25);
    expect(evaluateBooleanExpression('a > b', scope)).toBe(true);
    expect(evaluateNumericExpression(4.2, scope)).toBe(4.2);
  });

  it('rejects invalid syntax, unbalanced parentheses, unknown functions, bad arity, and JS injection attempts', () => {
    expectExprError(() => parseExpression(''), 'EMPTY_EXPRESSION');
    expectExprError(() => parseExpression('   '), 'EMPTY_EXPRESSION');
    expectExprError(() => parseExpression('1 + @'), 'INVALID_TOKEN');
    expectExprError(() => parseExpression('1.2.3'), 'INVALID_TOKEN');
    expectExprError(() => parseExpression('12abc'), 'INVALID_TOKEN');
    expectExprError(() => parseExpression('1e+'), 'INVALID_TOKEN');
    expectExprError(() => parseExpression("'unterminated"), 'INVALID_TOKEN');
    expectExprError(() => parseExpression('1 + * 2'), 'UNEXPECTED_TOKEN');
    expectExprError(() => parseExpression('1 + 2 3'), 'UNEXPECTED_TOKEN');
    expectExprError(() => parseExpression('1 +'), 'UNEXPECTED_END');
    expectExprError(() => parseExpression('(1 + 2'), 'UNBALANCED_PARENTHESES');
    expectExprError(() => parseExpression('1 + 2)'), 'UNBALANCED_PARENTHESES');
    expectExprError(() => parseExpression('min(1, 2'), 'UNBALANCED_PARENTHESES');

    // Arity checks
    expectExprError(() => parseExpression('min(1)'), 'INVALID_ARITY');
    expectExprError(() => parseExpression('max(1)'), 'INVALID_ARITY');
    expectExprError(() => parseExpression('clamp(1, 2)'), 'INVALID_ARITY');
    expectExprError(() => parseExpression('if(true, 1)'), 'INVALID_ARITY');
    expectExprError(() => parseExpression('sin(1, 2)'), 'INVALID_ARITY');

    // Injection, prototype properties & arbitrary function rejection
    expectExprError(() => parseExpression('eval("1+1")'), 'UNKNOWN_FUNCTION');
    expectExprError(() => parseExpression('Function("return 1")()'), 'UNKNOWN_FUNCTION');
    expectExprError(() => parseExpression('constructor("return process")()'), 'UNKNOWN_FUNCTION');
    expectExprError(() => parseExpression('toString()'), 'UNKNOWN_FUNCTION');
    expectExprError(() => parseExpression('__proto__()'), 'UNKNOWN_FUNCTION');
    expectExprError(() => parseExpression('hasOwnProperty("min")'), 'UNKNOWN_FUNCTION');
    expectExprError(() => parseExpression('Math.sin(1)'), 'INVALID_TOKEN');
  });

  it('rejects unknown identifiers, division by zero, type mismatches, non-finite results, and excessive depth', () => {
    expectExprError(
      () => compileExpression('ancho + desconocido', new Set(['ancho'])),
      'UNKNOWN_IDENTIFIER'
    );
    expectExprError(() => evaluateExpression('x + 1', {}), 'UNKNOWN_IDENTIFIER');

    expectExprError(() => evaluateExpression('10 / 0'), 'DIVISION_BY_ZERO');
    expectExprError(() => evaluateExpression('10 / (a - 2)', { a: 2 }), 'DIVISION_BY_ZERO');
    expectExprError(() => evaluateExpression('10 % 0'), 'DIVISION_BY_ZERO');

    expectExprError(() => evaluateExpression('sqrt(-4)'), 'NON_FINITE_RESULT');
    expectExprError(() => evaluateExpression('1e308 * 10'), 'NON_FINITE_RESULT');

    expectExprError(() => evaluateExpression('"texto" + 1'), 'TYPE_ERROR');
    expectExprError(() => evaluateExpression('"texto" < 5'), 'TYPE_ERROR');
    expectExprError(() => evaluateExpression('"texto" == 5'), 'TYPE_ERROR');

    const deep = '('.repeat(70) + '1' + ')'.repeat(70);
    expectExprError(() => parseExpression(deep), 'EXPRESSION_TOO_DEEP');
  });

  it('detects circular references and sorts acyclic expression graphs topologically', () => {
    // Self-cycle
    const selfErr = expectExprError(
      () => compileOrderedExpressions({ a: 'a + 1' }, new Set()),
      'CIRCULAR_REFERENCE'
    );
    expect(selfErr.cycle).toEqual(['a', 'a']);

    // Mutual 2-node cycle
    const twoErr = expectExprError(
      () => compileOrderedExpressions({ a: 'b + 1', b: 'a * 2' }, new Set()),
      'CIRCULAR_REFERENCE'
    );
    expect(twoErr.cycle).toEqual(['a', 'b', 'a']);

    // 3-node cycle
    const threeErr = expectExprError(
      () =>
        compileOrderedExpressions(
          { x: 'y + 1', y: 'z + 1', z: 'x + 1' },
          new Set(['base'])
        ),
      'CIRCULAR_REFERENCE'
    );
    expect(threeErr.cycle?.length).toBe(4);
    expect(threeErr.cycle?.[0]).toBe(threeErr.cycle?.[3]);

    // Acyclic topological ordering (declared out of order)
    const ordered = compileOrderedExpressions(
      {
        c: 'b + a',
        b: 'a * 2',
        a: 'base + 0.5',
      },
      new Set(['base'])
    );
    expect(ordered.map((e) => e.name)).toEqual(['a', 'b', 'c']);

    const directCycle = detectExpressionCycle(
      new Map([
        ['u', new Set(['v'])],
        ['v', new Set(['w'])],
        ['w', new Set()],
      ])
    );
    expect(directCycle).toBeNull();
  });

  it('compiles and evaluates template strings with safe ${expr} interpolation', () => {
    const tpl = compileTemplateString('repisa_${i + 1}_${ancho}', new Set(['i', 'ancho']));
    expect(tpl.hasInterpolation).toBe(true);
    expect(evaluateTemplateString(tpl, { i: 2, ancho: 1.6 })).toBe('repisa_3_1.6');

    expectExprError(
      () => compileTemplateString('bad_${missing}', new Set(['i'])),
      'UNKNOWN_IDENTIFIER'
    );
    expectExprError(
      () => compileTemplateString('unclosed_${i + 1', new Set(['i'])),
      'UNBALANCED_PARENTHESES'
    );
  });

  it('verifies zero eval() or Function() usage anywhere in src/core/custom/', () => {
    const customDir = path.resolve(__dirname, '..', 'custom');
    const files = fs
      .readdirSync(customDir)
      .filter((f) => f.endsWith('.ts'))
      .map((f) => path.join(customDir, f));

    expect(files.length).toBeGreaterThanOrEqual(5);
    const forbiddenDynamicExec = /\b(eval\s*\(|new\s+Function\b|Function\s*\()/;

    for (const file of files) {
      const raw = fs.readFileSync(file, 'utf-8');
      const codeOnly = raw.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
      expect(codeOnly, `Dynamic code execution found in ${file}`).not.toMatch(forbiddenDynamicExec);
    }
  });
});
