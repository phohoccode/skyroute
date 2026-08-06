import type { UseMutationResult } from '@tanstack/react-query';

import { getDroneErrorMessage } from '../errors/drone-error-messages';
import type { ArchiveTarget } from '../hooks/use-drone-management-mutations';
import { FormLevelError } from '@web/components/shared/form-validation';
import { ConfirmationDialog } from '@web/components/ui/alert-dialog';

type ArchiveInventoryDialogProps = Readonly<{
  mutation: UseMutationResult<unknown, Error, ArchiveTarget>;
  onClose(): void;
  target: ArchiveTarget;
}>;

export function ArchiveInventoryDialog({ mutation, onClose, target }: ArchiveInventoryDialogProps) {
  return (
    <ConfirmationDialog
      actionLabel={`Lưu trữ ${target.kind === 'drone' ? 'drone' : 'pin'}`}
      description={`Mục “${target.name}” sẽ bị loại khỏi danh sách đang hoạt động nhưng không bị xóa vĩnh viễn.`}
      intent="caution"
      onConfirm={() => mutation.mutate(target)}
      onOpenChange={(open) => !open && onClose()}
      open
      pending={mutation.isPending}
      pendingLabel="Đang lưu trữ..."
      title={`Lưu trữ ${target.name}?`}
    >
      {mutation.isError ? (
        <FormLevelError>{getDroneErrorMessage(mutation.error, 'archive')}</FormLevelError>
      ) : null}
    </ConfirmationDialog>
  );
}
