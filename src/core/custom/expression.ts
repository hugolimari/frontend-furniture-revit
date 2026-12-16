import { ExpressionError } from './errors';

export type ExprValue = number | boolean | string;
export type ExprScope = Readonly<Record<string, ExprValue>>;

export const BUILTIN_CONSTANTS: Readonly<Record<string, number>> = {
  PI: Math.PI,
  TAU: Math.PI * 2,
  E: Math.E,
};

export const RESERVED_IDENTIFIERS: ReadonlySet<string> = new Set([
  'PI',
  'TAU',
  'E',
  'true',
  'false',
]);

interface FunctionSignature {
  minArgs: number;
  maxArgs: number;
}

const FUNCTION_SIGNATURES: Readonly<Record<string, FunctionSignature>> = {
  min: { minArgs: 2, maxArgs: 32 },
  max: { minArgs: 2, maxArgs: 32 },
  floor: { minArgs: 1, maxArgs: 1 },
  ceil: { minArgs: 1, maxArgs: 1 },
  round: { minArgs: 1, maxArgs: 1 },
  clamp: { minArgs: 3, maxArgs: 3 },
  if: { minArgs: 3, maxArgs: 3 },
  abs: { minArgs: 1, maxArgs: 1 },
  sin: { minArgs: 1, maxArgs: 1 },
  cos: { minArgs: 1, maxArgs: 1 },
  tan: { minArgs: 1, maxArgs: 1 },
  sqrt: { minArgs: 1, maxArgs: 1 },
  deg2rad: { minArgs: 1, maxArgs: 1 },
  rad2deg: { minArgs: 1, maxArgs: 1 },
};

export const SUPPORTED_EXPRESSION_FUNCTIONS: readonly string[] = Object.keys(FUNCTION_SIGNATURES);

const MAX_EXPRESSION_LENGTH = 4096;
const MAX_AST_DEPTH = 64;

type TokenKind =
  | 'number'
  | 'string'
  | 'ident'
  | 'lparen'
  | 'rparen'
  | 'comma'
  | 'op'
  | 'eof';

interface Token {
  kind: TokenKind;
  value: string;
  position: number;
}

export type BinaryOp =
  | '+'
  | '-'
  | '*'
  | '/'
  | '%'
  | '<'
  | '<='
  | '>'
  | '>='
  | '=='
  | '!='
  | '&&'
  | '||';

export type UnaryOp = '+' | '-' | '!';

export type ExprNode =
  | { type: 'number'; value: number; position: number }
  | { type: 'boolean'; value: boolean; position: number }
  | { type: 'string'; value: string; position: number }
  | { type: 'identifier'; name: string; position: number }
  | { type: 'unary'; op: UnaryOp; operand: ExprNode; position: number }
  | { type: 'binary'; op: BinaryOp; left: ExprNode; right: ExprNode; position: number }
  | { type: 'call'; name: string; args: ExprNode[]; position: number };

export interface CompiledExpression {
  source: string;
  ast: ExprNode;
  identifiers: ReadonlySet<string>;
}

function isDigit(ch: string): boolean {
  return ch >= '0' && ch <= '9';
}

function isIdentStart(ch: string): boolean {
  return (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch === '_';
}

function isIdentPart(ch: string): boolean {
  return isIdentStart(ch) || isDigit(ch);
}

function tokenize(source: string): Token[] {
  if (source.length > MAX_EXPRESSION_LENGTH) {
    throw new ExpressionError(
      'EXPRESSION_TOO_DEEP',
      source.slice(0, 80),
      `Expression exceeds maximum allowed length (${MAX_EXPRESSION_LENGTH} characters)`
    );
  }

  const tokens: Token[] = [];
  let i = 0;
  const len = source.length;

  while (i < len) {
    const ch = source[i];
    if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r') {
      i += 1;
      continue;
    }

    const startPos = i;

    // Number literal (e.g., 42, 0.025, .5, 1e-3, 2.5E+2)
    if (isDigit(ch) || (ch === '.' && i + 1 < len && isDigit(source[i + 1]))) {
      let hasDot = false;
      while (i < len && (isDigit(source[i]) || (!hasDot && source[i] === '.'))) {
        if (source[i] === '.') hasDot = true;
        i += 1;
      }
      // Reject multiple dots like 1.2.3
      if (i < len && source[i] === '.') {
        throw new ExpressionError(
          'INVALID_TOKEN',
          source,
          `Invalid numeric literal at position ${startPos}`,
          { position: startPos }
        );
      }
      // Optional exponent
      if (i < len && (source[i] === 'e' || source[i] === 'E')) {
        const expStart = i;
        i += 1;
        if (i < len && (source[i] === '+' || source[i] === '-')) {
          i += 1;
        }
        if (i >= len || !isDigit(source[i])) {
          throw new ExpressionError(
            'INVALID_TOKEN',
            source,
            `Invalid scientific notation exponent at position ${expStart}`,
            { position: expStart }
          );
        }
        while (i < len && isDigit(source[i])) {
          i += 1;
        }
      }
      // Reject trailing identifier chars attached to number like 12abc
      if (i < len && isIdentStart(source[i])) {
        throw new ExpressionError(
          'INVALID_TOKEN',
          source,
          `Unexpected character "${source[i]}" immediately after number at position ${i}`,
          { position: i }
        );
      }
      tokens.push({ kind: 'number', value: source.slice(startPos, i), position: startPos });
      continue;
    }

    // String literal ('...' or "...")
    if (ch === "'" || ch === '"') {
      const quote = ch;
      i += 1;
      let str = '';
      let closed = false;
      while (i < len) {
        const c = source[i];
        if (c === '\\') {
          if (i + 1 >= len) {
            throw new ExpressionError(
              'INVALID_TOKEN',
              source,
              `Unterminated escape sequence in string at position ${startPos}`,
              { position: startPos }
            );
          }
          const next = source[i + 1];
          if (next === 'n') str += '\n';
          else if (next === 't') str += '\t';
          else if (next === '\\' || next === "'" || next === '"') str += next;
          else str += next;
          i += 2;
          continue;
        }
        if (c === quote) {
          i += 1;
          closed = true;
          break;
        }
        str += c;
        i += 1;
      }
      if (!closed) {
        throw new ExpressionError(
          'INVALID_TOKEN',
          source,
          `Unterminated string literal starting at position ${startPos}`,
          { position: startPos }
        );
      }
      tokens.push({ kind: 'string', value: str, position: startPos });
      continue;
    }

    // Identifier / keyword / function name
    if (isIdentStart(ch)) {
      while (i < len && isIdentPart(source[i])) {
        i += 1;
      }
      tokens.push({ kind: 'ident', value: source.slice(startPos, i), position: startPos });
      continue;
    }

    // Punctuation
    if (ch === '(') {
      tokens.push({ kind: 'lparen', value: '(', position: startPos });
      i += 1;
      continue;
    }
    if (ch === ')') {
      tokens.push({ kind: 'rparen', value: ')', position: startPos });
      i += 1;
      continue;
    }
    if (ch === ',') {
      tokens.push({ kind: 'comma', value: ',', position: startPos });
      i += 1;
      continue;
    }

    // Two-character operators
    const two = source.slice(i, i + 2);
    if (
      two === '<=' ||
      two === '>=' ||
      two === '==' ||
      two === '!=' ||
      two === '&&' ||
      two === '||'
    ) {
      tokens.push({ kind: 'op', value: two, position: startPos });
      i += 2;
      continue;
    }

    // Single-character operators
    if (
      ch === '+' ||
      ch === '-' ||
      ch === '*' ||
      ch === '/' ||
      ch === '%' ||
      ch === '<' ||
      ch === '>' ||
      ch === '!'
    ) {
      tokens.push({ kind: 'op', value: ch, position: startPos });
      i += 1;
      continue;
    }

    throw new ExpressionError(
      'INVALID_TOKEN',
      source,
      `Unexpected character "${ch}" at position ${startPos}`,
      { position: startPos }
    );
  }

  tokens.push({ kind: 'eof', value: '', position: len });
  return tokens;
}

class Parser {
  private readonly tokens: Token[];
  private readonly source: string;
  private index = 0;
  private depth = 0;

  constructor(tokens: Token[], source: string) {
    this.tokens = tokens;
    this.source = source;
  }

  private peek(): Token {
    return this.tokens[this.index];
  }

  private consume(): Token {
    const tok = this.tokens[this.index];
    if (tok.kind !== 'eof') {
      this.index += 1;
    }
    return tok;
  }

  private enterDepth(pos: number): void {
    this.depth += 1;
    if (this.depth > MAX_AST_DEPTH) {
      throw new ExpressionError(
        'EXPRESSION_TOO_DEEP',
        this.source,
        `Expression nesting exceeds maximum depth (${MAX_AST_DEPTH}) at position ${pos}`,
        { position: pos }
      );
    }
  }

  private exitDepth(): void {
    this.depth -= 1;
  }

  parse(): ExprNode {
    if (this.peek().kind === 'eof') {
      throw new ExpressionError('EMPTY_EXPRESSION', this.source, 'Expression cannot be empty', {
        position: 0,
      });
    }
    const expr = this.parseOr();
    const trailing = this.peek();
    if (trailing.kind !== 'eof') {
      if (trailing.kind === 'rparen') {
        throw new ExpressionError(
          'UNBALANCED_PARENTHESES',
          this.source,
          `Unexpected closing parenthesis ")" at position ${trailing.position}`,
          { position: trailing.position }
        );
      }
      throw new ExpressionError(
        'UNEXPECTED_TOKEN',
        this.source,
        `Unexpected token "${trailing.value}" at position ${trailing.position}`,
        { position: trailing.position }
      );
    }
    return expr;
  }

  private parseOr(): ExprNode {
    let left = this.parseAnd();
    while (this.peek().kind === 'op' && this.peek().value === '||') {
      const op = this.consume();
      const right = this.parseAnd();
      left = { type: 'binary', op: '||', left, right, position: op.position };
    }
    return left;
  }

  private parseAnd(): ExprNode {
    let left = this.parseEquality();
    while (this.peek().kind === 'op' && this.peek().value === '&&') {
      const op = this.consume();
      const right = this.parseEquality();
      left = { type: 'binary', op: '&&', left, right, position: op.position };
    }
    return left;
  }

  private parseEquality(): ExprNode {
    let left = this.parseComparison();
    while (
      this.peek().kind === 'op' &&
      (this.peek().value === '==' || this.peek().value === '!=')
    ) {
      const op = this.consume();
      const right = this.parseComparison();
      left = {
        type: 'binary',
        op: op.value as '==' | '!=',
        left,
        right,
        position: op.position,
      };
    }
    return left;
  }

  private parseComparison(): ExprNode {
    let left = this.parseAdditive();
    while (
      this.peek().kind === 'op' &&
      (this.peek().value === '<' ||
        this.peek().value === '<=' ||
        this.peek().value === '>' ||
        this.peek().value === '>=')
    ) {
      const op = this.consume();
      const right = this.parseAdditive();
      left = {
        type: 'binary',
        op: op.value as '<' | '<=' | '>' | '>=',
        left,
        right,
        position: op.position,
      };
    }
    return left;
  }

  private parseAdditive(): ExprNode {
    let left = this.parseMultiplicative();
    while (
      this.peek().kind === 'op' &&
      (this.peek().value === '+' || this.peek().value === '-')
    ) {
      const op = this.consume();
      const right = this.parseMultiplicative();
      left = {
        type: 'binary',
        op: op.value as '+' | '-',
        left,
        right,
        position: op.position,
      };
    }
    return left;
  }

  private parseMultiplicative(): ExprNode {
    let left = this.parseUnary();
    while (
      this.peek().kind === 'op' &&
      (this.peek().value === '*' || this.peek().value === '/' || this.peek().value === '%')
    ) {
      const op = this.consume();
      const right = this.parseUnary();
      left = {
        type: 'binary',
        op: op.value as '*' | '/' | '%',
        left,
        right,
        position: op.position,
      };
    }
    return left;
  }

  private parseUnary(): ExprNode {
    const tok = this.peek();
    if (tok.kind === 'op' && (tok.value === '+' || tok.value === '-' || tok.value === '!')) {
      this.consume();
      this.enterDepth(tok.position);
      const operand = this.parseUnary();
      this.exitDepth();
      return {
        type: 'unary',
        op: tok.value as UnaryOp,
        operand,
        position: tok.position,
      };
    }
    return this.parsePrimary();
  }

  private parsePrimary(): ExprNode {
    const tok = this.peek();

    if (tok.kind === 'number') {
      this.consume();
      const parsed = Number(tok.value);
      if (!Number.isFinite(parsed)) {
        throw new ExpressionError(
          'NON_FINITE_RESULT',
          this.source,
          `Numeric literal "${tok.value}" is not finite at position ${tok.position}`,
          { position: tok.position }
        );
      }
      return { type: 'number', value: parsed, position: tok.position };
    }

    if (tok.kind === 'string') {
      this.consume();
      return { type: 'string', value: tok.value, position: tok.position };
    }

    if (tok.kind === 'ident') {
      this.consume();
      if (tok.value === 'true') {
        return { type: 'boolean', value: true, position: tok.position };
      }
      if (tok.value === 'false') {
        return { type: 'boolean', value: false, position: tok.position };
      }

      // Function call
      if (this.peek().kind === 'lparen') {
        const fnName = tok.value;
        const sig = Object.prototype.hasOwnProperty.call(FUNCTION_SIGNATURES, fnName)
          ? FUNCTION_SIGNATURES[fnName]
          : undefined;
        if (!sig) {
          throw new ExpressionError(
            'UNKNOWN_FUNCTION',
            this.source,
            `Unknown function "${fnName}" at position ${tok.position}`,
            { position: tok.position, identifier: fnName }
          );
        }
        this.consume(); // '('
        this.enterDepth(tok.position);
        const args: ExprNode[] = [];
        if (this.peek().kind !== 'rparen') {
          while (true) {
            args.push(this.parseOr());
            if (this.peek().kind === 'comma') {
              this.consume();
              continue;
            }
            break;
          }
        }
        if (this.peek().kind !== 'rparen') {
          throw new ExpressionError(
            'UNBALANCED_PARENTHESES',
            this.source,
            `Expected closing parenthesis ")" for function "${fnName}" starting at position ${tok.position}`,
            { position: this.peek().position, identifier: fnName }
          );
        }
        this.consume(); // ')'
        this.exitDepth();

        if (args.length < sig.minArgs || args.length > sig.maxArgs) {
          const expected =
            sig.minArgs === sig.maxArgs
              ? `${sig.minArgs}`
              : `${sig.minArgs}..${sig.maxArgs}`;
          throw new ExpressionError(
            'INVALID_ARITY',
            this.source,
            `Function "${fnName}" expects ${expected} argument(s), received ${args.length}`,
            { position: tok.position, identifier: fnName }
          );
        }

        return { type: 'call', name: fnName, args, position: tok.position };
      }

      // Built-in constant
      if (Object.prototype.hasOwnProperty.call(BUILTIN_CONSTANTS, tok.value)) {
        return { type: 'number', value: BUILTIN_CONSTANTS[tok.value], position: tok.position };
      }

      return { type: 'identifier', name: tok.value, position: tok.position };
    }

    if (tok.kind === 'lparen') {
      this.consume();
      this.enterDepth(tok.position);
      const inner = this.parseOr();
      if (this.peek().kind !== 'rparen') {
        throw new ExpressionError(
          'UNBALANCED_PARENTHESES',
          this.source,
          `Missing closing parenthesis ")" for "(" at position ${tok.position}`,
          { position: this.peek().position }
        );
      }
      this.consume();
      this.exitDepth();
      return inner;
    }

    if (tok.kind === 'eof') {
      throw new ExpressionError(
        'UNEXPECTED_END',
        this.source,
        `Unexpected end of expression at position ${tok.position}`,
        { position: tok.position }
      );
    }

    throw new ExpressionError(
      'UNEXPECTED_TOKEN',
      this.source,
      `Unexpected token "${tok.value}" at position ${tok.position}`,
      { position: tok.position }
    );
  }
}

export function parseExpression(source: string): ExprNode {
  if (typeof source !== 'string') {
    throw new ExpressionError('TYPE_ERROR', String(source), 'Expression source must be a string');
  }
  const trimmed = source.trim();
  if (trimmed.length === 0) {
    throw new ExpressionError('EMPTY_EXPRESSION', source, 'Expression cannot be empty', {
      position: 0,
    });
  }
  const tokens = tokenize(trimmed);
  const parser = new Parser(tokens, trimmed);
  return parser.parse();
}

export function extractExpressionIdentifiers(node: ExprNode): Set<string> {
  const ids = new Set<string>();
  const visit = (n: ExprNode): void => {
    switch (n.type) {
      case 'identifier':
        ids.add(n.name);
        return;
      case 'unary':
        visit(n.operand);
        return;
      case 'binary':
        visit(n.left);
        visit(n.right);
        return;
      case 'call':
        for (const arg of n.args) {
          visit(arg);
        }
        return;
      case 'number':
      case 'boolean':
      case 'string':
        return;
    }
  };
  visit(node);
  return ids;
}

export function compileExpression(
  source: string,
  allowedIdentifiers?: ReadonlySet<string>
): CompiledExpression {
  const ast = parseExpression(source);
  const identifiers = extractExpressionIdentifiers(ast);

  if (allowedIdentifiers) {
    for (const id of identifiers) {
      if (!allowedIdentifiers.has(id)) {
        throw new ExpressionError(
          'UNKNOWN_IDENTIFIER',
          source,
          `Unknown identifier "${id}" in expression "${source}"`,
          { identifier: id }
        );
      }
    }
  }

  return { source, ast, identifiers };
}

function asNumber(value: ExprValue, source: string, position: number, context: string): number {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new ExpressionError(
        'NON_FINITE_RESULT',
        source,
        `Non-finite numeric value in ${context}`,
        { position }
      );
    }
    return value;
  }
  if (typeof value === 'boolean') {
    return value ? 1 : 0;
  }
  throw new ExpressionError(
    'TYPE_ERROR',
    source,
    `Expected number in ${context}, received string "${value}"`,
    { position }
  );
}

function asBoolean(value: ExprValue): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;
  return value.length > 0;
}

function assertFinite(value: number, source: string, position: number, context: string): number {
  if (!Number.isFinite(value)) {
    throw new ExpressionError(
      'NON_FINITE_RESULT',
      source,
      `Expression produced non-finite value (${String(value)}) in ${context}`,
      { position }
    );
  }
  return value === 0 ? 0 : value;
}

function evaluateNode(node: ExprNode, scope: ExprScope, source: string): ExprValue {
  switch (node.type) {
    case 'number':
      return node.value;
    case 'boolean':
      return node.value;
    case 'string':
      return node.value;
    case 'identifier': {
      if (!Object.prototype.hasOwnProperty.call(scope, node.name)) {
        throw new ExpressionError(
          'UNKNOWN_IDENTIFIER',
          source,
          `Unknown identifier "${node.name}" in expression "${source}"`,
          { position: node.position, identifier: node.name }
        );
      }
      const val = scope[node.name];
      if (typeof val === 'number' && !Number.isFinite(val)) {
        throw new ExpressionError(
          'NON_FINITE_RESULT',
          source,
          `Identifier "${node.name}" holds non-finite value`,
          { position: node.position, identifier: node.name }
        );
      }
      return val;
    }
    case 'unary': {
      const inner = evaluateNode(node.operand, scope, source);
      if (node.op === '!') {
        return !asBoolean(inner);
      }
      const n = asNumber(inner, source, node.position, `unary "${node.op}"`);
      return node.op === '-' ? assertFinite(-n, source, node.position, 'unary "-"') : n;
    }
    case 'binary': {
      // Short-circuit logical operators
      if (node.op === '&&') {
        const l = evaluateNode(node.left, scope, source);
        if (!asBoolean(l)) return false;
        const r = evaluateNode(node.right, scope, source);
        return asBoolean(r);
      }
      if (node.op === '||') {
        const l = evaluateNode(node.left, scope, source);
        if (asBoolean(l)) return true;
        const r = evaluateNode(node.right, scope, source);
        return asBoolean(r);
      }

      const leftVal = evaluateNode(node.left, scope, source);
      const rightVal = evaluateNode(node.right, scope, source);

      if (node.op === '==' || node.op === '!=') {
        if (typeof leftVal === 'string' || typeof rightVal === 'string') {
          if (typeof leftVal !== 'string' || typeof rightVal !== 'string') {
            throw new ExpressionError(
              'TYPE_ERROR',
              source,
              `Cannot compare ${typeof leftVal} with ${typeof rightVal} using "${node.op}"`,
              { position: node.position }
            );
          }
          const eq = leftVal === rightVal;
          return node.op === '==' ? eq : !eq;
        }
        if (typeof leftVal === 'boolean' && typeof rightVal === 'boolean') {
          const eq = leftVal === rightVal;
          return node.op === '==' ? eq : !eq;
        }
        const ln = asNumber(leftVal, source, node.position, `operator "${node.op}"`);
        const rn = asNumber(rightVal, source, node.position, `operator "${node.op}"`);
        const eq = Math.abs(ln - rn) <= 1e-12;
        return node.op === '==' ? eq : !eq;
      }

      const ln = asNumber(leftVal, source, node.position, `operator "${node.op}"`);
      const rn = asNumber(rightVal, source, node.position, `operator "${node.op}"`);

      switch (node.op) {
        case '<':
          return ln < rn;
        case '<=':
          return ln <= rn;
        case '>':
          return ln > rn;
        case '>=':
          return ln >= rn;
        case '+':
          return assertFinite(ln + rn, source, node.position, 'addition');
        case '-':
          return assertFinite(ln - rn, source, node.position, 'subtraction');
        case '*':
          return assertFinite(ln * rn, source, node.position, 'multiplication');
        case '/':
          if (rn === 0) {
            throw new ExpressionError(
              'DIVISION_BY_ZERO',
              source,
              `Division by zero in expression "${source}"`,
              { position: node.position }
            );
          }
          return assertFinite(ln / rn, source, node.position, 'division');
        case '%':
          if (rn === 0) {
            throw new ExpressionError(
              'DIVISION_BY_ZERO',
              source,
              `Modulo division by zero in expression "${source}"`,
              { position: node.position }
            );
          }
          return assertFinite(ln % rn, source, node.position, 'modulo');
      }
      break;
    }
    case 'call': {
      // Lazy evaluation for if(cond, thenExpr, elseExpr) so inactive branch never divides by zero
      if (node.name === 'if') {
        const cond = asBoolean(evaluateNode(node.args[0], scope, source));
        return evaluateNode(cond ? node.args[1] : node.args[2], scope, source);
      }

      const nums = node.args.map((arg, idx) =>
        asNumber(
          evaluateNode(arg, scope, source),
          source,
          arg.position,
          `argument ${idx + 1} of ${node.name}()`
        )
      );

      switch (node.name) {
        case 'min':
          return assertFinite(Math.min(...nums), source, node.position, 'min()');
        case 'max':
          return assertFinite(Math.max(...nums), source, node.position, 'max()');
        case 'floor':
          return assertFinite(Math.floor(nums[0]), source, node.position, 'floor()');
        case 'ceil':
          return assertFinite(Math.ceil(nums[0]), source, node.position, 'ceil()');
        case 'round':
          return assertFinite(Math.round(nums[0]), source, node.position, 'round()');
        case 'abs':
          return assertFinite(Math.abs(nums[0]), source, node.position, 'abs()');
        case 'sin':
          return assertFinite(Math.sin(nums[0]), source, node.position, 'sin()');
        case 'cos':
          return assertFinite(Math.cos(nums[0]), source, node.position, 'cos()');
        case 'tan':
          return assertFinite(Math.tan(nums[0]), source, node.position, 'tan()');
        case 'sqrt':
          if (nums[0] < 0) {
            throw new ExpressionError(
              'NON_FINITE_RESULT',
              source,
              `sqrt() received negative value ${nums[0]} in expression "${source}"`,
              { position: node.position }
            );
          }
          return assertFinite(Math.sqrt(nums[0]), source, node.position, 'sqrt()');
        case 'deg2rad':
          return assertFinite((nums[0] * Math.PI) / 180, source, node.position, 'deg2rad()');
        case 'rad2deg':
          return assertFinite((nums[0] * 180) / Math.PI, source, node.position, 'rad2deg()');
        case 'clamp': {
          const [x, lo, hi] = nums;
          const upper = Math.max(lo, hi);
          return assertFinite(Math.min(upper, Math.max(lo, x)), source, node.position, 'clamp()');
        }
        default:
          throw new ExpressionError(
            'UNKNOWN_FUNCTION',
            source,
            `Unknown function "${node.name}"`,
            { position: node.position, identifier: node.name }
          );
      }
    }
  }
}

export function evaluateCompiledExpression(
  compiled: CompiledExpression,
  scope: ExprScope
): ExprValue {
  return evaluateNode(compiled.ast, scope, compiled.source);
}

export function evaluateExpression(source: string, scope: ExprScope = {}): ExprValue {
  const compiled = compileExpression(source);
  return evaluateCompiledExpression(compiled, scope);
}

export function evaluateNumericExpression(
  expr: number | string | CompiledExpression,
  scope: ExprScope
): number {
  if (typeof expr === 'number') {
    if (!Number.isFinite(expr)) {
      throw new ExpressionError(
        'NON_FINITE_RESULT',
        String(expr),
        `Numeric literal "${String(expr)}" is not finite`
      );
    }
    return expr;
  }
  const compiled = typeof expr === 'string' ? compileExpression(expr) : expr;
  const val = evaluateCompiledExpression(compiled, scope);
  return asNumber(val, compiled.source, 0, `expression "${compiled.source}"`);
}

export function evaluateBooleanExpression(
  expr: boolean | string | CompiledExpression,
  scope: ExprScope
): boolean {
  if (typeof expr === 'boolean') {
    return expr;
  }
  const compiled = typeof expr === 'string' ? compileExpression(expr) : expr;
  const val = evaluateCompiledExpression(compiled, scope);
  return asBoolean(val);
}

/**
 * Detects a cycle in a directed dependency graph `node -> set of dependencies`.
 * Returns the cycle path `[A, B, ..., A]` if a cycle exists, or `null` if acyclic.
 */
export function detectExpressionCycle(
  dependencies: ReadonlyMap<string, ReadonlySet<string>>
): string[] | null {
  const WHITE = 0;
  const GRAY = 1;
  const BLACK = 2;

  const color = new Map<string, number>();
  const stack: string[] = [];

  for (const node of dependencies.keys()) {
    color.set(node, WHITE);
  }

  const dfs = (node: string): string[] | null => {
    color.set(node, GRAY);
    stack.push(node);

    const deps = dependencies.get(node);
    if (deps) {
      for (const dep of deps) {
        if (!dependencies.has(dep)) continue;
        const state = color.get(dep) ?? WHITE;
        if (state === GRAY) {
          const cycleStart = stack.indexOf(dep);
          return [...stack.slice(cycleStart), dep];
        }
        if (state === WHITE) {
          const found = dfs(dep);
          if (found) return found;
        }
      }
    }

    stack.pop();
    color.set(node, BLACK);
    return null;
  };

  for (const node of dependencies.keys()) {
    if ((color.get(node) ?? WHITE) === WHITE) {
      const cycle = dfs(node);
      if (cycle) return cycle;
    }
  }

  return null;
}

/**
 * Validates and topologically orders a map of named expressions so that every
 * expression is evaluated only after all named dependencies it references.
 * Throws `ExpressionError('CIRCULAR_REFERENCE', ...)` on self- or mutual cycles,
 * and `ExpressionError('UNKNOWN_IDENTIFIER', ...)` if an identifier is not in
 * `baseIdentifiers` or the named map.
 */
export function compileOrderedExpressions(
  entries: Readonly<Record<string, number | string>>,
  baseIdentifiers: ReadonlySet<string>
): Array<{ name: string; compiled: CompiledExpression | number }> {
  const names = Object.keys(entries);
  const allAllowed = new Set<string>(baseIdentifiers);
  for (const name of names) {
    allAllowed.add(name);
  }

  const compiledMap = new Map<string, CompiledExpression | number>();
  const deps = new Map<string, Set<string>>();

  for (const name of names) {
    const raw = entries[name];
    if (typeof raw === 'number') {
      if (!Number.isFinite(raw)) {
        throw new ExpressionError(
          'NON_FINITE_RESULT',
          String(raw),
          `Variable "${name}" has non-finite numeric value`
        );
      }
      compiledMap.set(name, raw);
      deps.set(name, new Set());
      continue;
    }
    const compiled = compileExpression(raw, allAllowed);
    compiledMap.set(name, compiled);
    const localDeps = new Set<string>();
    for (const id of compiled.identifiers) {
      if (Object.prototype.hasOwnProperty.call(entries, id)) {
        localDeps.add(id);
      }
    }
    deps.set(name, localDeps);
  }

  const cycle = detectExpressionCycle(deps);
  if (cycle) {
    throw new ExpressionError(
      'CIRCULAR_REFERENCE',
      cycle.join(' -> '),
      `Circular expression reference detected: ${cycle.join(' -> ')}`,
      { cycle }
    );
  }

  // Deterministic topological sort preserving declaration order where possible
  const visited = new Set<string>();
  const ordered: Array<{ name: string; compiled: CompiledExpression | number }> = [];

  const visit = (name: string): void => {
    if (visited.has(name)) return;
    visited.add(name);
    const localDeps = deps.get(name);
    if (localDeps) {
      for (const dep of localDeps) {
        visit(dep);
      }
    }
    ordered.push({ name, compiled: compiledMap.get(name)! });
  };

  for (const name of names) {
    visit(name);
  }

  return ordered;
}

export type CompiledTemplateStringPart =
  | { kind: 'literal'; text: string }
  | { kind: 'expr'; compiled: CompiledExpression };

export interface CompiledTemplateString {
  source: string;
  hasInterpolation: boolean;
  parts: CompiledTemplateStringPart[];
}

export function compileTemplateString(
  template: string,
  allowedIdentifiers?: ReadonlySet<string>
): CompiledTemplateString {
  const parts: CompiledTemplateStringPart[] = [];
  let hasInterpolation = false;
  let i = 0;
  let literalStart = 0;

  while (i < template.length) {
    if (template[i] === '$' && template[i + 1] === '{') {
      if (i > literalStart) {
        parts.push({ kind: 'literal', text: template.slice(literalStart, i) });
      }
      const exprStart = i + 2;
      let depth = 1;
      let j = exprStart;
      let inQuote: "'" | '"' | null = null;

      while (j < template.length && depth > 0) {
        const ch = template[j];
        if (inQuote) {
          if (ch === '\\') {
            j += 2;
            continue;
          }
          if (ch === inQuote) {
            inQuote = null;
          }
          j += 1;
          continue;
        }
        if (ch === "'" || ch === '"') {
          inQuote = ch;
        } else if (ch === '{') {
          depth += 1;
        } else if (ch === '}') {
          depth -= 1;
          if (depth === 0) break;
        }
        j += 1;
      }

      if (depth !== 0) {
        throw new ExpressionError(
          'UNBALANCED_PARENTHESES',
          template,
          `Unclosed "\${...}" interpolation in string "${template}"`,
          { position: i }
        );
      }

      const exprSrc = template.slice(exprStart, j);
      const compiled = compileExpression(exprSrc, allowedIdentifiers);
      parts.push({ kind: 'expr', compiled });
      hasInterpolation = true;
      i = j + 1;
      literalStart = i;
      continue;
    }
    i += 1;
  }

  if (literalStart < template.length) {
    parts.push({ kind: 'literal', text: template.slice(literalStart) });
  }

  return { source: template, hasInterpolation, parts };
}

function formatInterpolatedValue(val: ExprValue): string {
  if (typeof val === 'string') return val;
  if (typeof val === 'boolean') return val ? 'true' : 'false';
  if (Math.abs(val - Math.round(val)) < 1e-9) {
    return String(Math.round(val));
  }
  return String(Number(val.toFixed(4)));
}

export function evaluateTemplateString(
  compiled: CompiledTemplateString,
  scope: ExprScope
): string {
  if (!compiled.hasInterpolation) {
    return compiled.source;
  }
  let out = '';
  for (const part of compiled.parts) {
    if (part.kind === 'literal') {
      out += part.text;
    } else {
      out += formatInterpolatedValue(evaluateCompiledExpression(part.compiled, scope));
    }
  }
  return out;
}

function fallbackReplaceIdentifier(source: string, oldName: string, newName: string): string {
  let out = '';
  let i = 0;
  const len = source.length;
  while (i < len) {
    const ch = source[i];
    if (ch === "'" || ch === '"') {
      const quote = ch;
      const start = i;
      i += 1;
      while (i < len) {
        if (source[i] === '\\' && i + 1 < len) {
          i += 2;
          continue;
        }
        if (source[i] === quote) {
          i += 1;
          break;
        }
        i += 1;
      }
      out += source.slice(start, i);
      continue;
    }
    if (isIdentStart(ch)) {
      const start = i;
      while (i < len && isIdentPart(source[i])) {
        i += 1;
      }
      const ident = source.slice(start, i);
      let j = i;
      while (j < len && (source[j] === ' ' || source[j] === '\t')) j += 1;
      const isCall = j < len && source[j] === '(';
      out += ident === oldName && !isCall ? newName : ident;
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
}

/**
 * Replaces exact identifier tokens equal to `oldName` with `newName` inside an expression string,
 * using the expression tokenizer so string literals, partial matches, and function calls are never corrupted.
 */
export function replaceIdentifierInExpression(
  source: string,
  oldName: string,
  newName: string
): string {
  if (
    !source ||
    !oldName ||
    !newName ||
    oldName === newName ||
    RESERVED_IDENTIFIERS.has(oldName) ||
    Object.prototype.hasOwnProperty.call(FUNCTION_SIGNATURES, oldName)
  ) {
    return source;
  }

  try {
    const tokens = tokenize(source);
    let out = '';
    let cursor = 0;
    let changed = false;

    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      if (tok.kind === 'ident' && tok.value === oldName) {
        const nextTok = tokens[i + 1];
        if (nextTok && nextTok.kind === 'lparen') {
          continue;
        }
        out += source.slice(cursor, tok.position) + newName;
        cursor = tok.position + tok.value.length;
        changed = true;
      }
    }

    if (!changed) return source;
    return out + source.slice(cursor);
  } catch {
    return fallbackReplaceIdentifier(source, oldName, newName);
  }
}

/**
 * Replaces exact identifier tokens inside `${...}` interpolation blocks of a template string,
 * leaving surrounding literal text untouched.
 */
export function replaceIdentifierInTemplateString(
  template: string,
  oldName: string,
  newName: string
): string {
  if (!template || !oldName || !newName || oldName === newName || !template.includes('${')) {
    return template;
  }

  let out = '';
  let i = 0;
  let literalStart = 0;
  let changed = false;

  while (i < template.length) {
    if (template[i] === '$' && template[i + 1] === '{') {
      const exprStart = i + 2;
      let depth = 1;
      let j = exprStart;
      let inQuote: "'" | '"' | null = null;

      while (j < template.length && depth > 0) {
        const ch = template[j];
        if (inQuote) {
          if (ch === '\\') {
            j += 2;
            continue;
          }
          if (ch === inQuote) {
            inQuote = null;
          }
          j += 1;
          continue;
        }
        if (ch === "'" || ch === '"') {
          inQuote = ch;
        } else if (ch === '{') {
          depth += 1;
        } else if (ch === '}') {
          depth -= 1;
          if (depth === 0) break;
        }
        j += 1;
      }

      if (depth !== 0) {
        // Unclosed interpolation: leave the remainder intact
        break;
      }

      const exprSrc = template.slice(exprStart, j);
      const replaced = replaceIdentifierInExpression(exprSrc, oldName, newName);
      if (replaced !== exprSrc) {
        out += template.slice(literalStart, exprStart) + replaced + '}';
        changed = true;
      } else {
        out += template.slice(literalStart, j + 1);
      }
      i = j + 1;
      literalStart = i;
      continue;
    }
    i += 1;
  }

  if (!changed) return template;
  return out + template.slice(literalStart);
}
