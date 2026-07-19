import { BadRequestException, type PipeTransform } from '@nestjs/common';
import type { ZodError, ZodType } from 'zod';

export function formatZodIssues(error: ZodError): string[] {
  return error.issues.slice(0, 50).map((issue) => {
    const path = issue.path.join('.');

    return path.length > 0 ? `${path}: ${issue.message}` : issue.message;
  });
}

export function parseWithZodSchema<T>(schema: ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);

  if (!result.success) {
    throw new BadRequestException({ message: formatZodIssues(result.error) });
  }

  return result.data;
}

export class ZodValidationPipe<T> implements PipeTransform<unknown, T> {
  public constructor(private readonly schema: ZodType<T>) {}

  public transform(value: unknown): T {
    return parseWithZodSchema(this.schema, value);
  }
}
