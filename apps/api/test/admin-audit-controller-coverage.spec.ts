import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

import { auditActionCatalog } from '@api/modules/audit/audit-action.catalog';
import { AuditAction } from '@api/modules/audit/entities/audit-log.enums';

const controllerFiles = [
  'src/modules/admin/admin.controller.ts',
  'src/modules/admin/admin-management.controller.ts',
  'src/modules/admin/admin-provider-status.controller.ts',
  'src/modules/admin/admin-restricted-zones.controller.ts',
  'src/modules/admin/admin-safety-rules.controller.ts',
  'src/modules/audit/audit-read.controller.ts',
];
const writeDecorators = new Set(['Delete', 'Patch', 'Post', 'Put']);

function decoratorName(decorator: ts.Decorator): string | undefined {
  const expression = decorator.expression;
  if (ts.isCallExpression(expression)) {
    return ts.isIdentifier(expression.expression) ? expression.expression.text : undefined;
  }
  return ts.isIdentifier(expression) ? expression.text : undefined;
}

function sensitiveAction(decorators: readonly ts.Decorator[]): string | undefined {
  const decorator = decorators.find((item) => decoratorName(item) === 'AdminSensitiveAction');
  if (!decorator || !ts.isCallExpression(decorator.expression)) return undefined;
  const argument = decorator.expression.arguments[0];
  return argument && ts.isPropertyAccessExpression(argument) ? argument.name.text : undefined;
}

describe('admin controller audit coverage', () => {
  it('requires every Admin write handler to declare a cataloged audit action or explicit read-only computation', () => {
    const violations: string[] = [];
    for (const relativePath of controllerFiles) {
      const source = ts.createSourceFile(
        relativePath,
        readFileSync(resolve(process.cwd(), relativePath), 'utf8'),
        ts.ScriptTarget.Latest,
        true,
      );
      source.forEachChild(function visit(node): void {
        if (ts.isClassDeclaration(node) && node.name) {
          const decorators = ts.canHaveDecorators(node) ? (ts.getDecorators(node) ?? []) : [];
          if (!decorators.map(decoratorName).includes('Roles')) {
            violations.push(`${relativePath}:${node.name.text} has no ADMIN role policy`);
          }
        }
        if (ts.isMethodDeclaration(node) && node.name && ts.isIdentifier(node.name)) {
          const decorators = ts.canHaveDecorators(node) ? (ts.getDecorators(node) ?? []) : [];
          const names = decorators.map(decoratorName);
          const writes = names.some((name) => name !== undefined && writeDecorators.has(name));
          const action = sensitiveAction(decorators);
          const readOnly = names.includes('AdminReadOnlyOperation');
          if (writes && action === undefined && !readOnly) {
            violations.push(`${relativePath}:${node.name.text} has no audit policy`);
          }
          if (action !== undefined) {
            if (!(action in AuditAction))
              violations.push(`${relativePath}:${node.name.text} uses unknown ${action}`);
            else if (!auditActionCatalog.has(AuditAction[action as keyof typeof AuditAction])) {
              violations.push(`${relativePath}:${node.name.text} uses uncataloged ${action}`);
            }
          }
          if (names.includes('Get') && action !== undefined) {
            violations.push(`${relativePath}:${node.name.text} marks a read as sensitive mutation`);
          }
        }
        node.forEachChild(visit);
      });
    }
    expect(violations).toEqual([]);
  });

  it('keeps all required mutation actions unique and mapped in the catalog', () => {
    const required = [
      'USER_LOCKED',
      'USER_UNLOCKED',
      'USER_ARCHIVED',
      'DRONE_MODEL_DRAFT_CREATED',
      'DRONE_MODEL_DRAFT_UPDATED',
      'DRONE_MODEL_VERSION_CREATED',
      'DRONE_MODEL_VERSION_PUBLISHED',
      'DRONE_MODEL_ARCHIVED',
      'RESTRICTED_ZONE_DRAFT_CREATED',
      'RESTRICTED_ZONE_DRAFT_UPDATED',
      'RESTRICTED_ZONE_VERSION_CREATED',
      'RESTRICTED_ZONE_PUBLISHED',
      'RESTRICTED_ZONE_ARCHIVED',
      'RESTRICTED_ZONE_IMPORTED',
      'SAFETY_RULE_DRAFT_CREATED',
      'SAFETY_RULE_DRAFT_UPDATED',
      'SAFETY_RULE_VERSION_CREATED',
      'SAFETY_RULE_PUBLISHED',
      'SAFETY_RULE_ARCHIVED',
    ] as const;
    expect(new Set(required).size).toBe(required.length);
    for (const action of required) {
      expect(auditActionCatalog.get(AuditAction[action])).toMatchObject({
        requiresSnapshots: true,
        requiresTransaction: true,
      });
    }
  });
});
