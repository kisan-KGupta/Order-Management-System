export type UserRole = 'ADMIN' | 'WHOLESALER' | 'CUSTOMER';

export interface PublicUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  isActive: boolean;
  createdAt?: string;
}

export interface InternalUser extends PublicUser {
  passwordHash: string;
}

export interface SessionData {
  sid: string;
  userId: string;
  csrfToken: string;
  expiresAt: Date;
}
