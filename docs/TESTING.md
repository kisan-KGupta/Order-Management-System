# Testing Strategy

## Tooling
- **Test Runner**: Vitest
- **HTTP Integration Testing**: Supertest

## Testing Priorities
1. **Business Logic Unit Tests**
   - Server-side price/total calculation, stock validation, and order state transitions.
2. **Permission Boundary & Auth Tests**
   - Unauthenticated access rejected (`401`).
   - Role escalation or cross-role access rejected (`403`).
   - Cross-user order access/modification rejected (`403`/`404`).
   - Client-supplied prices, totals, or roles ignored/rejected.
3. **Concurrent Ordering & Data Integrity Tests**
   - Simulate simultaneous order requests competing for limited stock (e.g., `Promise.all` with Supertest).
   - Verify total ordered quantity never exceeds available stock and stock never goes negative.
4. **Validation & Error Handling Tests**
   - Malformed payloads, negative quantities, invalid IDs return `400` with consistent error structure.

## Rules
- Never claim a test passed unless it was actually executed after the final edit.
- Never disable tests, security controls, or type checking to make the build pass.
