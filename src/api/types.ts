/** Hono environment type — shared across all routes and middleware. */
export type AppEnv = {
  Variables: {
    tenantId: string;
    userId: string;
  };
};
