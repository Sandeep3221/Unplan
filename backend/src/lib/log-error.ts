/**
 * Describes an unexpected error for logs. Messages can contain submitted data or
 * connection details, so only the name, code and stack frames are recorded.
 */
export function describeError(error: unknown) {
  if (!(error instanceof Error)) return { errorName: typeof error };
  const code = "code" in error && typeof error.code === "string" ? error.code : undefined;
  const frames = (error.stack ?? "").split("\n").filter((line) => /^\s+at /.test(line));
  return {
    errorName: error.name,
    ...(code ? { errorCode: code } : {}),
    stack: frames.slice(0, 12).map((line) => line.trim()),
  };
}
