import { BadRequestException, type PipeTransform } from '@nestjs/common';
import type { ZodError, ZodType } from 'zod';

function formatIssues(error: ZodError): string[] {
  return error.issues.slice(0, 50).map((issue) => {
    const path = issue.path.join('.');

    return path.length > 0 ? `${path}: ${issue.message}` : issue.message;
  });
}

export class ZodValidationPipe<T> implements PipeTransform<unknown, T> {
  public constructor(private readonly schema: ZodType<T>) {}

  public transform(value: unknown): T {
    const result = this.schema.safeParse(value);

    if (!result.success) {
      throw new BadRequestException({ message: formatIssues(result.error) });
    }

    return result.data;
  }
}
