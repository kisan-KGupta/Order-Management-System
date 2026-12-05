# Frontend architecture

Role dashboards own their business workflows. AppShell owns shared navigation and page layout. Shared dialog, table, status and pagination components provide consistent behavior. The typed API client supplies cookies and CSRF headers. Cart state is scoped to the signed-in customer in memory. The backend determines order prices and permissions.
