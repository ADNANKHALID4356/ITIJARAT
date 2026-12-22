import React from 'react';
import { reportClientError } from '../utils/errorReporting';

/**
 * Last line of defence for a page that fails to render: shows a way back
 * instead of a blank screen, and reports the error. A new page (resetKey)
 * clears it, so the rest of the site keeps working.
 */
class AppErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { failed: false, resetKey: props.resetKey };
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  static getDerivedStateFromProps(props, state) {
    return props.resetKey !== state.resetKey ? { failed: false, resetKey: props.resetKey } : null;
  }

  componentDidCatch(error, info) {
    reportClientError(error, { source: 'render', componentStack: info?.componentStack });
    // a new deploy removed the old code chunks: a reload fetches the current ones
    if (/Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i.test(error?.message || '')
      && !sessionStorage.getItem('chunk-reload')) {
      sessionStorage.setItem('chunk-reload', '1');
      window.location.reload();
    }
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" className="mx-auto max-w-lg px-4 py-20 text-center font-body">
        <h1 className="font-display text-3xl font-bold text-[#241A1D]">This page could not be shown</h1>
        <p className="mt-3 text-[#4B4143]">Something went wrong on our side. Your cart and account are safe. Please try again.</p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <button type="button" onClick={() => window.location.reload()} className="min-h-12 rounded-lg bg-[#5B1830] px-6 font-semibold text-white hover:bg-[#350A1B]">Try again</button>
          <a href="/" className="inline-flex min-h-12 items-center rounded-lg border-2 border-[#5B1830] px-6 font-semibold text-[#5B1830] hover:bg-[#F4E9ED]">Go to the home page</a>
        </div>
      </div>
    );
  }
}

export default AppErrorBoundary;
