import { Component, type ReactNode } from 'react';

/** Leaves out what can't be shown, so that the page around it stays. */
export class Boundary extends Component<{ children: ReactNode; onError: () => void }> {
  override state = { hasFailed: false };
  static getDerivedStateFromError = () => ({ hasFailed: true });
  override componentDidCatch() {
    this.props.onError();
  }
  override render() {
    return this.state.hasFailed ? null : this.props.children;
  }
}
