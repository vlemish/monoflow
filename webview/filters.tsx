import type { TaskFilters } from '../src/presentation/taskFilters.js';
import { ConversationStatus, NO_REPOSITORY } from '../src/domain/session.constants.js';

export const defaultFilters: TaskFilters = {
  query: '',
  root: '',
  archive: 'active',
  status: '',
  provider: '',
};

interface FilterBarProps {
  filters: TaskFilters;
  roots: string[];
  onChange: (filters: TaskFilters) => void;
}

export function FilterBar({ filters, roots, onChange }: FilterBarProps) {
  return (
    <div class="filters">
      <input
        type="search"
        aria-label="Search tasks by name"
        placeholder="Search tasks by name"
        value={filters.query}
        onInput={(event) => onChange({ ...filters, query: event.currentTarget.value })}
      />
      <select
        aria-label="Repository"
        value={filters.root}
        onChange={(event) => onChange({ ...filters, root: event.currentTarget.value })}
      >
        <option value="">All repositories</option>
        <option value={NO_REPOSITORY}>No repository</option>
        {roots
          .filter((root) => root !== NO_REPOSITORY)
          .map((root) => (
            <option key={root} value={root}>
              {root}
            </option>
          ))}
      </select>
      <select
        aria-label="Archive state"
        value={filters.archive}
        onChange={(event) => onChange({ ...filters, archive: event.currentTarget.value })}
      >
        <option value="active">Active</option>
        <option value="archived">Archived</option>
        <option value="all">All tasks</option>
      </select>
      <select
        aria-label="Conversation status"
        value={filters.status}
        onChange={(event) => onChange({ ...filters, status: event.currentTarget.value })}
      >
        <option value="">All statuses</option>
        {Object.entries(ConversationStatus).map(([label, status]) => (
          <option value={status}>{label}</option>
        ))}
      </select>
      <select
        aria-label="Provider"
        value={filters.provider}
        onChange={(event) => onChange({ ...filters, provider: event.currentTarget.value })}
      >
        <option value="">All providers</option>
        <option value="codex">Codex</option>
        <option value="claude">Claude</option>
      </select>
      <button onClick={() => onChange(defaultFilters)}>Reset</button>
    </div>
  );
}
