export type ExpressionErrorCode =
  | 'EMPTY_EXPRESSION'
  | 'INVALID_TOKEN'
  | 'UNEXPECTED_TOKEN'
  | 'UNEXPECTED_END'
  | 'UNBALANCED_PARENTHESES'
  | 'UNKNOWN_IDENTIFIER'
  | 'UNKNOWN_FUNCTION'
  | 'INVALID_ARITY'
  | 'DIVISION_BY_ZERO'
  | 'CIRCULAR_REFERENCE'
  | 'NON_FINITE_RESULT'
  | 'TYPE_ERROR'
  | 'EXPRESSION_TOO_DEEP';

export interface ExpressionErrorDetails {
  position?: number;
  identifier?: string;
  cycle?: string[];
}

export class ExpressionError extends Error {
  readonly code: ExpressionErrorCode;
  readonly expression: string;
  readonly position?: number;
  readonly identifier?: string;
  readonly cycle?: string[];

  constructor(
    code: ExpressionErrorCode,
    expression: string,
    message: string,
    details?: ExpressionErrorDetails
  ) {
    super(message);
    this.name = 'ExpressionError';
    this.code = code;
    this.expression = expression;
    this.position = details?.position;
    this.identifier = details?.identifier;
    this.cycle = details?.cycle;
  }
}

export type CustomTemplateValidationErrorCode =
  | 'INVALID_JSON'
  | 'INVALID_SCHEMA'
  | 'UNSUPPORTED_SCHEMA_VERSION'
  | 'INVALID_ID'
  | 'DUPLICATE_ID'
  | 'INVALID_PARAM'
  | 'INVALID_MATERIAL'
  | 'INVALID_CLAMP_RULE'
  | 'INVALID_VARIABLE'
  | 'INVALID_PART'
  | 'INVALID_SYMBOLIC_LINE'
  | 'INVALID_CONNECTOR'
  | 'INVALID_REPEAT'
  | 'EXPRESSION_ERROR'
  | 'CIRCULAR_DEPENDENCY'
  | 'UNKNOWN_REFERENCE'
  | 'REPEAT_LIMIT_EXCEEDED';

export class CustomTemplateValidationError extends Error {
  readonly code: CustomTemplateValidationErrorCode;
  readonly path: string;
  readonly causeError?: Error;

  constructor(
    code: CustomTemplateValidationErrorCode,
    path: string,
    message: string,
    causeError?: Error
  ) {
    super(message);
    this.name = 'CustomTemplateValidationError';
    this.code = code;
    this.path = path;
    this.causeError = causeError;
  }
}
