# Project Engineering Rules

## Project Context
- **Project**: Inventory and Order Management System (3-day technical interview assignment)
- **User Roles**: Admin, Wholesaler, Customer
- **Tech Stack**:
  - Backend: Node.js, Express.js, TypeScript
  - Frontend: React.js, Vite, TypeScript (basic UI sufficient)
  - Database: PostgreSQL with `node-postgres` (`pg`)
  - Validation: Zod
  - Authentication: Argon2id password hashing + PostgreSQL-backed sessions
  - Testing: Vitest + Supertest
- **Primary Priorities**: Backend correctness, security, data integrity, maintainability, readable code, and automated testing.

## Mandatory Pre-Task Workflow
1. Read `PROJECT_RULES.md` and `PROGRESS.md` before every new implementation task.
2. Work only on the explicitly approved development phase.
3. Before writing implementation code, explain:
   - Objective
   - Proposed files
   - Architectural decisions
   - Security considerations

## Engineering Rules
1. Never implement the entire application in a single task.
2. Work only on the explicitly approved development phase.
3. Before implementing, explain the objective, proposed files, architectural decisions and security considerations.
4. Keep code simple, readable and consistent. Avoid unnecessary abstractions, dependencies, design patterns and enterprise architecture.
5. Use modular monolithic architecture with routes, controllers, services and repositories where appropriate.
6. Controllers must not contain SQL or complex business logic.
7. Always use parameterized SQL queries.
8. Never trust client-supplied roles, user IDs, prices, totals or ownership information.
9. Enforce authentication, role-based authorization and record ownership on the server.
10. Validate request bodies, parameters and query strings.
11. Protect stock operations using PostgreSQL transactions, row-level locking and database constraints.
12. All queries in a transaction must use the same database client.
13. Never expose passwords, password hashes, secrets, stack traces or unnecessary customer information.
14. Do not hardcode credentials or commit environment files.
15. Use consistent error handling and appropriate HTTP status codes.
16. Write meaningful tests for business logic, permission boundaries and concurrent ordering.
17. Never claim a test passed unless it was actually executed.
18. Do not disable tests, security controls or type checking to make the build pass.
19. Comments should explain why a non-obvious decision was made, rather than repeating what the code does.
20. Do not fabricate Git history or hide AI involvement.
21. Treat the developer as someone learning the system, not as a passive user. Explain important code and give small implementation tasks.
22. Do not modify unrelated files or perform destructive operations without approval.
23. Before installing packages, explain their purpose and prefer supported, stable versions.
24. At the end of each phase, report changed files, commands run, test results, limitations, security risks and what the developer should understand before proceeding.
