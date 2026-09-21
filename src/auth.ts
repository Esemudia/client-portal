export type UserRole = "client" | "lawyer" | "front_desk" | "exec_secretary" | "super_admin";

export interface AuthSession {
    role: UserRole;
    name: string;
    email: string;
    token?: string;
    clientId?: string; // Important for clients to see their own matters
}

const SESSION_KEY = "slc_client_session";

export function getSession(): AuthSession | null {
    try {
        const raw = sessionStorage.getItem(SESSION_KEY);
        return raw ? (JSON.parse(raw) as AuthSession) : null;
    } catch {
        return null;
    }
}

export function saveSession(session: AuthSession): void {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

export function clearSession(): void {
    sessionStorage.removeItem(SESSION_KEY);
}
