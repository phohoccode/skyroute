'use client';

import { RefreshCw } from 'lucide-react';
import { Component, type ReactNode } from 'react';

type MapChunkBoundaryProps = Readonly<{
  children: ReactNode;
  fallbackClassName: string;
  wrapperClassName?: string;
}>;

type MapChunkBoundaryState = Readonly<{ failed: boolean }>;

export class MapChunkBoundary extends Component<MapChunkBoundaryProps, MapChunkBoundaryState> {
  public override state: MapChunkBoundaryState = { failed: false };
  private retryKey = 0;

  public static getDerivedStateFromError(): MapChunkBoundaryState {
    return { failed: true };
  }

  public override componentDidCatch(): void {
    // The visible state is intentionally generic; chunk URLs and internals are not exposed.
  }

  public override render(): ReactNode {
    if (!this.state.failed)
      return (
        <div className={this.props.wrapperClassName} key={this.retryKey}>
          {this.props.children}
        </div>
      );
    return (
      <div className={this.props.fallbackClassName} role="alert">
        <div className="space-y-3 text-center">
          <p className="text-sm font-medium">Không thể tải thành phần bản đồ.</p>
          <p className="max-w-sm text-sm text-muted-foreground">
            Tiếp tục bằng trình chỉnh sửa tọa độ hoặc thử tải lại bản đồ mà không rời khỏi biểu mẫu.
          </p>
          <button
            className="inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-md border bg-background px-3 text-sm font-medium"
            onClick={() => {
              this.retryKey += 1;
              this.setState({ failed: false });
            }}
            type="button"
          >
            <RefreshCw aria-hidden="true" className="size-4" />
            Thử tải lại bản đồ
          </button>
        </div>
      </div>
    );
  }
}
