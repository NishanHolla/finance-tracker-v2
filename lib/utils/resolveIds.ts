// These helpers are not wired to the current Prisma schema in this build.
// They are kept as stubs to satisfy TypeScript and will throw if invoked.

export async function resolveModeId(modeName: string): Promise<number> {
  throw new Error(
    `resolveModeId is not implemented in this build (modeName: ${modeName}).`,
  );
}

export async function resolveAppId(
  appName?: string | null,
): Promise<number | null> {
  if (!appName) return null;
  throw new Error(
    `resolveAppId is not implemented in this build (appName: ${appName}).`,
  );
}

