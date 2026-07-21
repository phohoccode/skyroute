import { Injectable } from '@nestjs/common';
import { AsyncLocalStorage } from 'node:async_hooks';

type CorrelationStore = Readonly<{
  correlationId: string;
  method?: string;
  path?: string;
}>;

@Injectable()
export class CorrelationContextService {
  private readonly storage = new AsyncLocalStorage<CorrelationStore>();

  public run<T>(correlationId: string, callback: () => T): T {
    return this.storage.run({ correlationId }, callback);
  }

  public runRequest<T>(
    request: Readonly<{ correlationId: string; method: string; path: string }>,
    callback: () => T,
  ): T {
    return this.storage.run(request, callback);
  }

  public getCorrelationId(): string | undefined {
    return this.storage.getStore()?.correlationId;
  }

  public getRequestDetails(): Readonly<{ method?: string; path?: string }> {
    const store = this.storage.getStore();

    return { method: store?.method, path: store?.path };
  }
}
