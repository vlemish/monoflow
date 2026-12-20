import type { Provider, Settings } from '../domain/session.js';
import { PermissionMode } from '../domain/session.constants.js';

export const automaticReview = 'workspace-write-auto';

export function permissionSelection(provider: Provider, settings: Settings) {
  if (provider === 'codex' && settings.approvalsReviewer === 'auto_review') {
    return automaticReview;
  }

  return settings.permission;
}

export function selectPermission(settings: Settings, selection: string): Settings {
  if (selection === automaticReview) {
    return {
      ...settings,
      permission: PermissionMode.WorkspaceWrite,
      approvalsReviewer: 'auto_review',
    };
  }

  const next = { ...settings };
  delete next.approvalsReviewer;

  switch (selection) {
    case PermissionMode.Default:
    case PermissionMode.ReadOnly:
    case PermissionMode.WorkspaceWrite:
      return { ...next, permission: selection };
    default:
      throw Error('Unknown permission mode');
  }
}

export function reviewDescription(provider: Provider, settings: Settings) {
  if (provider !== 'codex') return;
  if (settings.permission === PermissionMode.Default) {
    return 'Codex chooses the permissions. Resumed sessions can keep their previous reviewer.';
  }
  if (settings.permission !== PermissionMode.WorkspaceWrite) return;
  if (settings.approvalsReviewer === 'auto_review') {
    return 'Codex reviews requests and can approve or deny them. You’ll see requests that still need your input.';
  }

  return 'You review requests for additional permissions.';
}
