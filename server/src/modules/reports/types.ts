declare module '../../core/jobs.ts' {
  interface JobPayload {
    /** Tells us that somebody reported something. */
    'reports.mail': { reportId: string };
    /** Decided by whoever reads the reports, done by the running server. */
    'reports.suspend': { reportId: string };
    /** Suspending the account was a mistake. */
    'reports.restore': { reportId: string };
    /** The message, the recording or the photo goes. */
    'reports.remove': { reportId: string };
    'reports.closeAccount': { reportId: string };
  }
}
