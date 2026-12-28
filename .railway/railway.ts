import { defineRailway, github, postgres, project, service } from "railway/iac";

/** The same as in the Dockerfile. */
const PORT = 3000;

/**
 * The test server on Railway. This file does nothing by itself: a person runs `railway config plan`,
 * reads it, then `railway config apply`. Steps: docs/engineering/runbooks/hosting.md
 */
export default defineRailway((ctx) => {
  // The live server is not decided yet. A new project starts with an empty "production", which must stay empty.
  if (!ctx.isEnvironment("test")) throw new Error('This file is only for the environment named "test".');

  // The learner web app has its own address, app.<domain>. The official site, on <domain>, is a separate service.
  // The name is not in this file: set LINGOS_APP_DOMAIN in the shell for `plan` and `apply`, every time.
  const address = process.env.LINGOS_APP_DOMAIN?.trim();

  const db = postgres("postgres");

  const web = service("web", {
    // Every push to main deploys here, after the GitHub checks pass.
    source: { ...github("farjadp/lingos", { branch: "main" }), checkSuites: true },
    build: {
      builder: "DOCKERFILE",
      dockerfilePath: "Dockerfile",
      watchPatterns: ["Dockerfile", ".dockerignore", "package.json", "package-lock.json", "apps/web/**", "packages/core/**"],
    },
    // The new version applies its schema changes on the first check. If that fails, the old version stays.
    healthcheck: "/api/health",
    healthcheckTimeout: 120,
    domains: address ? [{ domain: address, port: PORT }] : [],
    deploy: {
      // The check also fails while the database is down. With a limit on restarts, the server would stay off after it.
      restartPolicyType: "ALWAYS",
      drainingSeconds: 20,
    },
    env: {
      DATABASE_URL: db.env.DATABASE_URL,
      HOSTNAME: "0.0.0.0",
      PORT: String(PORT),
    },
  });

  return project("lingos", {
    // Typed in Railway by hand, never here. This list only tells the tool to leave them alone.
    variables: {
      ignore: [
        "ADMIN_PASSWORD_HASH", "LINGOS_ACCESS_KEY", "LINGOS_CONTACT_EMAIL", "LINGOS_OPERATOR_NAME",
        "OPENAI_API_KEY", "GEMINI_API_KEY", "ANTHROPIC_API_KEY",
      ].map((name) => `web/${name}`),
    },
    resources: [db, web],
  });
});
