export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    try {
      const { tryRestoreDatabaseFromStorage } = await import("./lib/backup");
      await tryRestoreDatabaseFromStorage();
      // After the restore: opening the database first would create an empty one.
      const { startMaintenance } = await import("./lib/maintenance");
      startMaintenance();
    } catch (err) {
      console.error(
        "[Startup] Database restore failed. Startup stopped to protect existing backups:",
        err
      );
      process.exit(1);
    }
  }
}
