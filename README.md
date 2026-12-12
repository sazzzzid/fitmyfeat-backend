<p align="center">
  <a href="http://nestjs.com/" target="blank"><img src="https://nestjs.com/img/logo-small.svg" width="120" alt="Nest Logo" /></a>
</p>

[circleci-image]: https://img.shields.io/circleci/build/github/nestjs/nest/master?token=abc123def456
[circleci-url]: https://circleci.com/gh/nestjs/nest

  <p align="center">A progressive <a href="http://nodejs.org" target="_blank">Node.js</a> framework for building efficient and scalable server-side applications.</p>
    <p align="center">
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/v/@nestjs/core.svg" alt="NPM Version" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/l/@nestjs/core.svg" alt="Package License" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/dm/@nestjs/common.svg" alt="NPM Downloads" /></a>
<a href="https://circleci.com/gh/nestjs/nest" target="_blank"><img src="https://img.shields.io/circleci/build/github/nestjs/nest/master" alt="CircleCI" /></a>
<a href="https://discord.gg/G7Qnnhy" target="_blank"><img src="https://img.shields.io/badge/discord-online-brightgreen.svg" alt="Discord"/></a>
<a href="https://opencollective.com/nest#backer" target="_blank"><img src="https://opencollective.com/nest/backers/badge.svg" alt="Backers on Open Collective" /></a>
<a href="https://opencollective.com/nest#sponsor" target="_blank"><img src="https://opencollective.com/nest/sponsors/badge.svg" alt="Sponsors on Open Collective" /></a>
  <a href="https://paypal.me/kamilmysliwiec" target="_blank"><img src="https://img.shields.io/badge/Donate-PayPal-ff3f59.svg" alt="Donate us"/></a>
    <a href="https://opencollective.com/nest#sponsor"  target="_blank"><img src="https://img.shields.io/badge/Support%20us-Open%20Collective-41B883.svg" alt="Support us"></a>
  <a href="https://twitter.com/nestframework" target="_blank"><img src="https://img.shields.io/twitter/follow/nestframework.svg?style=social&label=Follow" alt="Follow us on Twitter"></a>
</p>
  <!--[![Backers on Open Collective](https://opencollective.com/nest/backers/badge.svg)](https://opencollective.com/nest#backer)
  [![Sponsors on Open Collective](https://opencollective.com/nest/sponsors/badge.svg)](https://opencollective.com/nest#sponsor)-->

## Description

[Nest](https://github.com/nestjs/nest) framework TypeScript starter repository.

## Project setup

```bash
$ pnpm install
```

## Compile and run the project

```bash
# development
$ pnpm run start

# watch mode
$ pnpm run start:dev

# production mode
$ pnpm run start:prod
```

## Run tests

```bash
# unit tests
$ pnpm run test

# e2e tests
$ pnpm run test:e2e

# test coverage
$ pnpm run test:cov
```

## CI and deployment

`.github/workflows/deploy.yml` has one gate, the `verify` job. It runs on every pull request and on every push to `main` and `staging`, on a GitHub-hosted runner with a Postgres 17 service:

```text
pnpm install --frozen-lockfile
prisma generate, prisma validate
pnpm run arch:check
oxlint --type-aware --deny-warnings
prettier --check            (files changed by the PR or push: scripts/check-format.sh)
tsc --noEmit                (src and tests)
vitest run                  (unit, including test/deploy for the deploy scripts)
prisma migrate deploy + prisma migrate diff --exit-code   (schema.prisma must match the migrations)
vitest run -c vitest.config.e2e.ts
```

Nothing is bundled or deployed unless `verify` passes. Pull requests never reach the self-hosted runner.

### Repository settings (do these once, by hand)

- **Branch protection on `main`:** Settings → Branches → add a rule for `main` → *Require status checks to pass* → select **verify**. Also require a pull request before merging.
- **Staging first:** a push to `main` deploys only if the same commit already deployed to `staging` (the `staging-gate` job). Merge `staging` into `main` with a fast-forward so the SHA matches. To use a manual approval instead, set the repository variable `MAIN_DEPLOY_GATE=approval` and add required reviewers to the `production` environment (Settings → Environments).

### Server layout and rollback

`scripts/deploy-bundle.sh <main|staging> <bundle.tar.gz> <release-id>` installs each bundle as a release:

```text
/home/ssm-user/fitmyfeat-backend            symlink to the live release (systemd WorkingDirectory)
/home/ssm-user/fitmyfeat-backend-releases/
  releases/<sha>/                           last 5 releases
  shared/.env, shared/uploads/, shared/storage/   linked into every release
  backups/*.dump                            pg_dump before each main migration, kept 7 days
```

Order: unpack → back up the database (main only) → `prisma migrate deploy` → switch the symlink → restart → poll `GET /health/ready` for 60 s. If the migration fails, nothing is switched or restarted. If the health check fails, the symlink goes back to the previous release and the job fails.

The first run converts the old single-directory install: it moves `.env`, `uploads/`, and `storage/` into `shared/`, keeps the old code as `releases/legacy-<time>`, and replaces the directory with the symlink. The systemd unit's `WorkingDirectory` must be `/home/ssm-user/fitmyfeat-backend` (the symlink path), not a resolved path.

Server prerequisites: `curl`, Node 20.6+ (for `--env-file`), and `pg_dump` from `postgresql-client` at the server's major version or newer. Without `pg_dump`, a `main` deploy stops before migrating. `ALLOW_DEPLOY_WITHOUT_BACKUP=1` skips the backup for one run.

Manual rollback (code only, under a minute):

```bash
bash /home/ssm-user/fitmyfeat-backend/scripts/rollback.sh main            # previous release
bash /home/ssm-user/fitmyfeat-backend/scripts/rollback.sh main <release>  # a named release
```

Rollback never touches the database. Migrations must be expand-only so the previous release runs on the new schema (AI_RULES §108.3). Restore a `backups/*.dump` with `pg_restore` only when a migration itself was wrong.

## Observability

In production applications, observability is essential for understanding how your system behaves, detecting issues early, and maintaining reliable performance.

[NestJS Observe](https://observe.nestjs.com) automatically instruments your NestJS application, giving you deep visibility into your system with minimal setup:

- **Distributed tracing:** Follow requests across services and understand how they flow through your system.
- **Waterfall analysis:** Visualize request execution and identify slow operations, bottlenecks, and unexpected delays.
- **Performance analysis:** Analyze application performance in real time and quickly pinpoint areas that need optimization.
- **Metrics:** Track key application and infrastructure metrics to understand system health and performance trends.
- **Logging:** Centralize and correlate logs with traces and other telemetry to make debugging easier.
- **Error tracking:** Detect errors quickly and investigate their root causes with the surrounding context.
- **SLA monitoring:** Track service-level objectives and identify when your application is approaching or exceeding defined thresholds.
- **Alarms and alerts:** Set up alerts for critical errors, performance degradation, SLA violations, and other anomalies so your team can react quickly.

To add it to this project, run this and approve the code it prints at [observe.nestjs.com/link](https://observe.nestjs.com/link) - signing up for free if you have no account:

```bash
$ npx @nestjs/observe link
```

It installs `@nestjs/observe`, wires it into `AppModule` and `main.ts`, and writes the app key and secret into `.env`, which every `nest start` script (`start`, `start:dev`, `start:debug`) then loads. In production, set `OBSERVE_APP_KEY` and `OBSERVE_APP_SECRET` in the environment instead.

Or do it by hand:

```bash
$ pnpm install @nestjs/observe
```

Then follow the [setup guide](https://docs.nestjs.com/observability/sdk) - it takes a single import and an app key.

The free plan needs no payment details and covers 300,000 events a month. You can also browse the [live demo](https://www.observe-demo.nestjs.com/dashboard) first - the whole dashboard over a busy service's data, with nothing to install.

## Resources

Check out a few resources that may come in handy when working with NestJS:

- Visit the [NestJS Documentation](https://docs.nestjs.com) to learn more about the framework.
- For questions and support, please visit our [Discord channel](https://discord.gg/G7Qnnhy).
- To dive deeper and get more hands-on experience, check out our official video [courses](https://courses.nestjs.com/).
- Deploy your application to AWS with the help of [NestJS Mau](https://mau.nestjs.com) in just a few clicks.
- Auto-instrument your application with [NestJS Observe](https://observe.nestjs.com). Distributed tracing, metrics, and logging made easy. Error tracking and performance monitoring for your NestJS applications.
- Visualize your application graph and interact with the NestJS application in real-time using [NestJS Devtools](https://devtools.nestjs.com).
- Need help with your project (part-time to full-time)? Check out our official [enterprise support](https://enterprise.nestjs.com).
- To stay in the loop and get updates, follow us on [X](https://x.com/nestframework) and [LinkedIn](https://linkedin.com/company/nestjs).
- Looking for a job, or have a job to offer? Check out our official [Jobs board](https://jobs.nestjs.com).

## Support

Nest is an MIT-licensed open source project. It can grow thanks to the sponsors and support by the amazing backers. If you'd like to join them, please [read more here](https://docs.nestjs.com/support).

## Stay in touch

- Author - [Kamil Myśliwiec](https://twitter.com/kammysliwiec)
- Website - [https://nestjs.com](https://nestjs.com/)
- Twitter - [@nestframework](https://twitter.com/nestframework)

## License

Nest is [MIT licensed](https://github.com/nestjs/nest/blob/master/LICENSE).
