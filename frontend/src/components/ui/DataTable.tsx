import type { ReactNode } from 'react';

export interface TableColumn<T> {
  key: string;
  header: string;
  render: (row: T) => ReactNode;
  align?: 'left' | 'right';
}

interface DataTableProps<T> {
  columns: TableColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  loading?: boolean;
  loadingMessage?: string;
  emptyMessage?: string;
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  loading = false,
  loadingMessage = 'Loading records...',
  emptyMessage = 'No records found.',
}: DataTableProps<T>) {
  if (loading) {
    return (
      <div className="state-box" role="status">
        <span className="loading-line" />
        {loadingMessage}
      </div>
    );
  }

  if (rows.length === 0) {
    return <div className="state-box muted">{emptyMessage}</div>;
  }

  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            {columns.map((col) => (
              <th
                key={col.key}
                style={{
                  textAlign:
                    col.align ??
                    (['total', 'price', 'qty', 'balance', 'delta'].includes(col.key)
                      ? 'right'
                      : 'left'),
                }}
              >
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={rowKey(row)}>
              {columns.map((col) => (
                <td
                  data-label={col.header}
                  key={col.key}
                  style={{
                    textAlign:
                      col.align ??
                      (['total', 'price', 'qty', 'balance', 'delta'].includes(col.key)
                        ? 'right'
                        : 'left'),
                  }}
                >
                  {col.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
