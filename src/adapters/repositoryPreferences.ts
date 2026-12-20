import type { Memento } from 'vscode';
import * as z from 'zod/mini';
import { provider, settings } from '../domain/session.js';

const defaults = z.strictObject({ provider, settings });

type Defaults = z.infer<typeof defaults>;

export class RepositoryPreferences {
  private readonly identities = new Map<string, string>();

  constructor(private readonly state: Pick<Memento, 'get' | 'update'>) {}

  setWorkspace(repositories: { root: string; repositoryRoot: string }[]) {
    this.identities.clear();
    for (const { root, repositoryRoot } of repositories) {
      this.identities.set(root, repositoryRoot);
    }
  }

  repositoryRoot(root: string) {
    return this.identities.get(root);
  }

  private key(root: string) {
    const identity = this.repositoryRoot(root);
    if (!identity) throw Error('Choose an available repository.');

    return 'repositoryDefaults:' + identity;
  }

  save(root: string, preferences: Defaults) {
    return this.state.update(this.key(root), preferences);
  }

  snapshot() {
    return [...this.identities.keys()].flatMap((root) => {
      const stored = defaults.safeParse(this.state.get(this.key(root)));

      return stored.success ? [{ root, ...stored.data }] : [];
    });
  }
}
