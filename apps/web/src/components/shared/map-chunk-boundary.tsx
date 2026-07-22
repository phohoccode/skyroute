'use client';

import { RefreshCw } from 'lucide-react';
import { Component, type ReactNode } from 'react';

type MapChunkBoundaryProps = Readonly<{
  children: ReactNode;
  fallbackClassName: string;
}>;

type MapChunkBoundaryState = Readonly<{ failed: boolean }>;

export class MapChunkBoundary extends Component<MapChunkBoundaryProps, MapChunkBoundaryState> {
  public override state: MapChunkBoundaryState = { failed: false };

  public static getDerivedStateFromError(): MapChunkBoundaryState {
    return { failed: true };
  }

  public override componentDidCatch(): void {
    // The visible state is intentionally generic; chunk URLs and internals are not exposed.
  }

  public override render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    return (
      <div className={this.props.fallbackClassName} role="alert">
        <div className="space-y-3 text-center">
          <p className="text-sm font-medium">The map component could not load.</p>
          <button
            className="inline-flex h-10 items-center justify-center gap-2 rounded-md border bg-background px-3 text-sm font-medium"
            onClick={() => window.location.reload()}
            type="button"
          >
            <RefreshCw aria-hidden="true" className="size-4" />
            Reload map
          </button>
        </div>
      </div>
    );
  }
}
