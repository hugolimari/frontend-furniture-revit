import { Component, ErrorInfo, ReactNode } from 'react';
import { AlertTriangle, RefreshCw, RotateCcw } from 'lucide-react';
import { Language } from '../core';
import { translate } from '../i18n/strings';
import { WORKSPACE_STORAGE_KEY } from '../services/storage';

interface ErrorBoundaryProps {
  children: ReactNode;
  scope?: 'app' | 'viewport';
  language?: Language;
  onReset?: () => void;
  resetKeys?: unknown[];
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

function areResetKeysEqual(a?: unknown[], b?: unknown[]): boolean {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (!Object.is(a[i], b[i])) return false;
  }
  return true;
}

function detectLanguage(propLanguage?: Language): Language {
  if (propLanguage) return propLanguage;
  try {
    const raw = window.localStorage.getItem(WORKSPACE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { language?: unknown };
      if (parsed?.language === 'en') return 'en';
    }
  } catch {
    // Ignore storage read errors in error boundary fallback
  }
  return 'es';
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || String(error),
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error(`[ErrorBoundary:${this.props.scope ?? 'app'}]`, error, info.componentStack);
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps): void {
    if (
      this.state.hasError &&
      !areResetKeysEqual(prevProps.resetKeys, this.props.resetKeys)
    ) {
      this.setState({ hasError: false, errorMessage: '' });
    }
  }

  private handleResetAction = () => {
    const scope = this.props.scope ?? 'app';
    if (scope === 'viewport' && this.props.onReset) {
      this.props.onReset();
      this.setState({ hasError: false, errorMessage: '' });
      return;
    }

    try {
      window.localStorage.removeItem(WORKSPACE_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }

    if (this.props.onReset) {
      this.props.onReset();
      this.setState({ hasError: false, errorMessage: '' });
    } else {
      window.location.reload();
    }
  };

  render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const lang = detectLanguage(this.props.language);
    const scope = this.props.scope ?? 'app';
    const titleKey = scope === 'viewport' ? 'error.viewportTitle' : 'error.appTitle';
    const resetLabelKey = scope === 'viewport' ? 'error.resetTemplate' : 'error.resetWorkspace';

    return (
      <div
        role="alert"
        className={`flex items-center justify-center bg-[#0E1013] p-6 text-[#E5E7EB] ${
          scope === 'app' ? 'h-screen w-screen' : 'h-full w-full'
        }`}
      >
        <div className="w-full max-w-lg border border-[#EF4444]/60 bg-[#141619] p-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#FCA5A5]">
            <AlertTriangle className="h-4 w-4 shrink-0 text-[#EF4444]" />
            <span>{translate(lang, titleKey)}</span>
          </div>

          <p className="mt-2 text-xs leading-relaxed text-[#9CA3AF]">
            {translate(lang, 'error.subtitle')}
          </p>

          {this.state.errorMessage && (
            <pre className="font-mono-cad mt-3 max-h-32 overflow-auto border border-[#2A2F38] bg-[#0E1013] p-2.5 text-[11px] text-[#FCA5A5]">
              {this.state.errorMessage}
            </pre>
          )}

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={this.handleResetAction}
              className="flex items-center gap-1.5 border border-[#2563EB] bg-[#2563EB] px-3 py-1.5 font-mono-cad text-xs text-white hover:bg-[#1D4ED8]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {translate(lang, resetLabelKey)}
            </button>

            <button
              type="button"
              onClick={() => window.location.reload()}
              className="flex items-center gap-1.5 border border-[#2A2F38] bg-[#0E1013] px-3 py-1.5 font-mono-cad text-xs text-[#D1D5DB] hover:text-white"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              {translate(lang, 'error.reload')}
            </button>
          </div>
        </div>
      </div>
    );
  }
}
