// Integration tests run against a real PostgreSQL. They fail loudly instead of
// skipping when it is missing, so CI can never pass them by accident.
if (!process.env.DATABASE_URL) {
  throw new Error(
    "Integration tests need DATABASE_URL pointing at a PostgreSQL database with the migrations applied " +
      "(run the migrate script first). For example: docker run -d -p 5432:5432 -e POSTGRES_PASSWORD=app " +
      "-e POSTGRES_USER=app -e POSTGRES_DB=app postgres:17.12-alpine",
  );
}
