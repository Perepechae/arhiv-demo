export type DemoSession = { assignmentId: string; studentId: string; login: string; code: string };
const SESSION_KEY = 'arhiv-demo:student';
// undefined delegates to sessionStorage; null records a local logout when storage is blocked.
let fallbackSession: DemoSession | null | undefined;

export function readStudentSession(assignmentId: string): DemoSession | null {
  if (fallbackSession !== undefined)
    return fallbackSession?.assignmentId === assignmentId ? fallbackSession : null;
  try {
    const saved: unknown = JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null');
    if (
      saved &&
      typeof saved === 'object' &&
      'assignmentId' in saved &&
      saved.assignmentId === assignmentId &&
      'studentId' in saved &&
      typeof saved.studentId === 'string' &&
      'login' in saved &&
      typeof saved.login === 'string' &&
      'code' in saved &&
      typeof saved.code === 'string'
    )
      return saved as DemoSession;
  } catch {
    // The local demonstration remains usable when the browser denies sessionStorage.
  }
  return null;
}

export function writeStudentSession(session: DemoSession): boolean {
  try {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
    fallbackSession = undefined;
    return true;
  } catch {
    fallbackSession = session;
    return false;
  }
}

export function clearStudentSession() {
  try {
    sessionStorage.removeItem(SESSION_KEY);
    fallbackSession = undefined;
  } catch {
    fallbackSession = null;
  }
}
