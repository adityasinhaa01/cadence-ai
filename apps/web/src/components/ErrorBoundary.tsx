import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
  onReset?: () => void;
}

interface State {
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Cadence UI error:', error, info);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="flex-1 flex items-center justify-center p-8 bg-[#FAF9F7] dark:bg-[#111113]">
          <div className="max-w-md w-full rounded-xl border border-rose-200 dark:border-rose-900/50 bg-rose-50/70 dark:bg-rose-950/30 p-6 space-y-3 text-center">
            <h2 className="text-sm font-semibold text-rose-800 dark:text-rose-200">
              Unable to render this view
            </h2>
            <p className="text-xs text-rose-700 dark:text-rose-300 font-mono break-all">
              {this.state.error.message}
            </p>
            <button
              type="button"
              onClick={() => {
                this.setState({ error: null });
                this.props.onReset?.();
              }}
              className="px-4 py-1.5 rounded-lg text-xs font-medium bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 cursor-pointer"
            >
              Return to Calendar
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
