/** The HTTP status of a failed call, whatever shape the error has. */
export const statusOf = (error: unknown): number | undefined => {
  const e = error as { status?: number; data?: { status?: number } };
  return e?.data?.status ?? e?.status;
};
