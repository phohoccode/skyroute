import { forwardRef } from 'react';
import type { ComponentPropsWithoutRef } from 'react';

import { cn } from '@web/lib/utils';

export function cardStyles(className?: string): string {
  return cn('rounded-none border bg-card text-card-foreground', className);
}

export const Card = forwardRef<HTMLDivElement, ComponentPropsWithoutRef<'div'>>(
  ({ className, ...props }, ref) => <div className={cardStyles(className)} ref={ref} {...props} />,
);
Card.displayName = 'Card';

export function CardHeader({ className, ...props }: ComponentPropsWithoutRef<'header'>) {
  return <header className={cn('border-b p-5', className)} {...props} />;
}

export function CardBody({ className, ...props }: ComponentPropsWithoutRef<'div'>) {
  return <div className={cn('p-5', className)} {...props} />;
}

export function CardFooter({ className, ...props }: ComponentPropsWithoutRef<'footer'>) {
  return <footer className={cn('border-t p-5', className)} {...props} />;
}
