/**
 * A configuration Praxis refuses: a structural problem, a value outside the
 * allowed list (UnsupportedValueError), or a combination the compatibility
 * rules reject (Clerk beside social sign-in, a capability a platform manages
 * itself, a frontend a provider has no binding for, ...). Every refusal is a
 * usage error (spec 11.5, exit code 2): the user must change a choice and
 * nothing was written. --json reports it with code "invalid_config".
 */
export class ConfigError extends Error {
  readonly exitCode = 2;
  constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}
