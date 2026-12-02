import { Component, ErrorInfo, ReactNode } from 'react';

interface WebGLErrorBoundaryProps {
  children: ReactNode;
  fallbackTitle: string;
  fallbackDescription: string;
}

interface WebGLErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class WebGLErrorBoundary extends Component<
  WebGLErrorBoundaryProps,
  WebGLErrorBoundaryState
> {
  state: WebGLErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
  };

  static getDerivedStateFromError(error: Error): WebGLErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'WebGL initialization error',
    };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo): void {
    // Error captured cleanly in state so export remains available in VDI/RDP environments.
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-full w-full flex-col items-center justify-center bg-[#0E1013] p-6 text-center">
          <div className="max-w-md border border-[#2A2F38] bg-[#141619] p-5">
            <h2 className="font-mono-cad text-sm font-semibold text-[#E5E7EB]">
              {this.props.fallbackTitle}
            </h2>
            <p className="mt-2 text-xs text-[#9CA3AF]">{this.props.fallbackDescription}</p>
            <p className="mt-3 border-t border-[#2A2F38] pt-2 font-mono-cad text-[11px] text-[#6B7280]">
              {this.state.errorMessage}
            </p>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
