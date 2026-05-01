import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

export class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null, errorInfo: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true };
  }

  componentDidCatch(error, errorInfo) {
    console.error("ErrorBoundary caught an error", error, errorInfo);
    this.setState({ error, errorInfo });
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-[calc(100vh-64px)] flex items-center justify-center px-4 bg-dark-900">
          <div className="max-w-md w-full text-center">
            <div className="w-16 h-16 bg-critical-bg rounded-2xl flex items-center justify-center mx-auto mb-5">
              <AlertTriangle className="w-8 h-8 text-critical" />
            </div>
            <h1 className="text-xl font-bold text-dark-100 mb-2">Something went wrong</h1>
            <p className="text-sm text-dark-400 mb-6">
              An unexpected error occurred. Try refreshing the page.
            </p>
            {this.state.error && (
              <div className="mb-6 p-4 bg-dark-800 border border-dark-700 rounded-xl text-left overflow-auto max-h-40">
                <p className="text-xs text-critical font-mono break-all">
                  {this.state.error.toString()}
                </p>
              </div>
            )}
            <button
              onClick={() => window.location.reload()}
              className="btn-primary inline-flex items-center gap-2"
            >
              <RefreshCw className="w-4 h-4" />
              Reload Page
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
