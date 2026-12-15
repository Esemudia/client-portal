export type UserRole = "client" | "lawyer" | "front_desk" | "exec_secretary" | "super_admin";

export interface AuthSession {
    role: UserRole;
    name: string;
    email: string;
    token?: string;
    clientId?: string; // Important for clients to see their own matters
}

const SESSION_KEY = "slc_client_session";
let memorySessionFallback: AuthSession | null = null;

export function getSession(): AuthSession | null {
    try {
        const raw = sessionStorage.getItem(SESSION_KEY);
        return raw ? (JSON.parse(raw) as AuthSession) : memorySessionFallback;
    } catch {
        return memorySessionFallback;
    }
}

export function saveSession(session: AuthSession): void {
    memorySessionFallback = session;
    try {
        sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
    } catch {
        // Fallback to in-memory session when storage is restricted (e.g. Safari Private Mode)
    }
}

export function clearSession(): void {
    memorySessionFallback = null;
    try {
        sessionStorage.removeItem(SESSION_KEY);
    } catch {
        // Ignore storage errors
    }
}
