/**
 * Test values for every required variable beyond DATABASE_URL. Unit tests build
 * their configuration from these; integration tests and the real server started
 * by test/integration/shutdown.test.ts use them where the environment sets
 * nothing. A capability that adds a required variable adds a test value at the
 * anchor. Nothing listens at these addresses, and no value is a real secret.
 */
export const REQUIRED_TEST_ENV: Readonly<Record<string, string>> = {
  // @praxis:config
};
