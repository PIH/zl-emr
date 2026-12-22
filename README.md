# Zanmi Lasante EMR Distribution

This repository defines the OpenMRS distribution for Zanmi Lasante (PIH Haiti). It packages together the [PIH EMR](https://github.com/PIH/pihemr) parent distribution,
Zanmi Lasante-specific content, and the PIH EMR frontend into a single deployable artifact.
For more background on OpenMRS distributions, see the [OpenMRS wiki](https://wiki.openmrs.org/display/docs/OpenMRS+Distributions).

## Repository Structure

| Directory | Description |
|---|---|
| [`content/`](content/README.md) | Zanmi Lasante-specific OpenMRS content package (Initializer and O3 configuration files) |
| [`distro/`](distro/README.md) | Distribution definition — resolves all component versions into `openmrs-distro.properties` |

## Components

| Component | Artifact |
|---|---|
| PIH EMR parent distro | `org.openmrs.distro:pihemr` |
| PIH EMR shared content | `org.pih.openmrs:pihemr-content` |
| Zanmi Lasante content | `org.pih.openmrs:zl-content` |
| PIH EMR frontend | `org.pih.openmrs:openmrs-frontend-pihemr` |

Component versions are defined in `distro/pom.xml` and resolved into `distro/openmrs-distro.properties` at build time.

## Supported Configuration Profiles

| Site | PIH Config on the CI server | PIH Config for a local copy |
|---|---|---|
| `ci` | `haiti,haiti-boucancarre,haiti-local-idgen` | `haiti,haiti-boucancarre,haiti-local-idgen` |
| `hiv-ci` | `haiti,haiti-hiv,haiti-hiv-ci` | `haiti,haiti-hiv,haiti-hiv-ci` |
| `zl-ci` | `haiti,haiti-central,haiti-zl-ci` | `haiti,haiti-central,haiti-local-idgen` |

These are the three sites with automated CI/CD. The local-copy column is what the `*.env` files, the
SDK prompt and the smoke and e2e tests use. For `zl-ci` it swaps `haiti-zl-ci` for `haiti-local-idgen`,
which turns on the local ZL identifier generator; a new local server has no other source of ZL
identifiers. Adding `haiti-zl-ci` as well (`haiti,haiti-central,haiti-zl-ci,haiti-local-idgen`) also works.

Site profiles are removed when a site moves to ZL Central (`haiti-hsn` and `haiti-sspe` are gone).
A server whose PIH Config names a removed profile fails at startup: change its PIH Config to one of
the profiles above (see [Changing the PIH Config of an existing server](#changing-the-pih-config-of-an-existing-server)).

Nightly seed images are built per base config
lineage rather than per site: `ci`, `hiv-ci`, and `zl-ci` all use the `haiti` lineage, published as
`partnersinhealth/zl-emr-seed-haiti`. See [CI and Publishing](#ci-and-publishing) below. Many
other `pih-config-*.json` profiles exist under `content/configuration/backend_configuration/pih/`
for Zanmi Lasante's production and field-site deployments — those are deployed through separate,
existing infrastructure outside this repository's GitHub Actions.

## Using the OpenMRS SDK

Developers can use the OpenMRS SDK to set up, update, and run local OpenMRS instances.
All normal [OpenMRS SDK](https://wiki.openmrs.org/display/docs/OpenMRS+SDK) commands are supported.

One can also use the `openmrs-sdk` command supplied by the [`openmrs-contrib-distro-tools`](https://github.com/PIH/openmrs-contrib-distro-tools) CLI if that is more convenient.
Follow the installation instructions in that repo first if you wish to use this command.
Consult the [`openmrs-contrib-distro-tools` README](https://github.com/PIH/openmrs-contrib-distro-tools/README.md)
for more information on each supported command and configuration option.

#### Setting up a new SDK server

Whenever one creates a new SDK server, there are several options one has to configure it.  One must specify the
distribution to install, the PIH Config to use, the Tomcat port, the Debug port, the Java version, and whether to
connect to an existing database or to create a new one, and whether to do so in the default SDK Docker container,
one's own Docker container, or in a native MySQL server.  The `openmrs-sdk` documentation provides a full list of
these options, which can be set via environment variables.

The least configuration required to get up and running is to specify the PIH Config only, which will use all
other defaults including the database, which will use the built-in SDK Docker container.:

```
PIH_CONFIG=haiti,haiti-central,haiti-local-idgen \
openmrs-sdk create <server-id>
```

Many developers maintain their own MySQL Docker container into which they maintain their various SDK servers.  For example,
one might have an existing MySQL Docker container named `mysq56` exposing port 3308, and with a root password of `password`.
To use this container instead, simply add the appropriate additional environment variables as documented in the README:

```
PIH_CONFIG=haiti,haiti-central,haiti-local-idgen \
DB_CONTAINER=mysql56 \
DB_PORT=3308 \
DB_PASSWORD=password \
openmrs-sdk create <server-id>
```

#### Changing the PIH Config of an existing server

The SDK saves the PIH Config in `~/openmrs/<server-id>/openmrs-server.properties` as
`property.pih.config=...`. The `property.` prefix is how the SDK stores a runtime property (here it is
prompted for by `property.pih.config.prompt` in `distro/openmrs-distro.properties`). When it runs the
server, the SDK passes it on as the `pih.config` property, which is what pihcore reads (from a system or
runtime property). A server set up without the SDK sets `pih.config=...` in `openmrs-runtime.properties`.
To change it, edit the `property.pih.config` line, then run `openmrs-sdk update-config <server-id>`
(or `openmrs-sdk update <server-id>`) and restart.

#### Running an SDK server

This is just a thin wrapper around the native OpenMRS SDK maven command:

```bash
openmrs-sdk run <server-id>
```

#### Updating a server with the latest distribution (war, modules, owas, config, frontend)

> [!NOTE]
> For those who are familiar with previously running `./pihemrDeploy.sh` from `pihemr`,
> this is the equivalent of that, with the addition that this will also update the configuration and frontend.

```bash
openmrs-sdk update <server-id>
```

#### Updating only the configuration of a server

Unlike a full update, this only updates the configuration files and is intended to be faster, suitable for
more rapid iteration of content changes for testing.

> [!NOTE]
> For those who are familiar with previously running `./install.sh` from `openmrs-config-zl`, this is the
> equivalent of that, with the exception that this will not automatically build in local changes to `pihemr`.
> One will first need to run a `mvn clean install` in `pihemr` to incorporate local changes from it.

```bash
openmrs-sdk update-config <server-id>
```

### Using Docker

For each supported configuration profile, an example environment file is provided in the repo root to get started quickly.
Because this file is found in the distribution repository, it is assumed that this is checked out on your machine, and
that `openmrs-docker` commands are running from the root of the distribution repository — it sets `OPENMRS_DISTRO_DIR`
to this location. If you're using it as an example for running elsewhere, you may need to change or remove that.

To use the example environment file for `zl-ci` to get up and running with a new instance:

```bash
source zl-ci.env
openmrs-docker zl-ci create
# Optional, but speeds up initial startup
openmrs-docker zl-ci initialize --from-image partnersinhealth/zl-emr-seed-haiti:latest
openmrs-docker zl-ci start
openmrs-docker zl-ci wait  # until every service is ready
```

New to these tools? [Getting to know the tools](https://github.com/PIH/openmrs-contrib-distro-tools/blob/main/docs/getting-to-know-the-tools.md) walks through what
`openmrs-docker` and `pihx` can do.

Once created, day-to-day commands only need the instance name:

```bash
openmrs-docker zl-ci stop
openmrs-docker zl-ci logs
openmrs-docker zl-ci destroy
```

The same pattern applies to `ci.env` and `hiv-ci.env` — substitute the instance name accordingly.

## CI and Publishing

CI is handled by GitHub Actions. On every push to `master`, the [Build and deploy](.github/workflows/build-and-deploy-to-openmrs-jfrog.yml) workflow:

1. Builds and publishes the Maven artifact to [Maven Central](https://central.sonatype.com/artifact/org.pih.openmrs/zl-distro) as `org.pih.openmrs:zl-distro`.
2. Builds and pushes a multi-platform Docker image (amd64 + arm64) to Docker Hub at [`partnersinhealth/zl-emr`](https://hub.docker.com/r/partnersinhealth/zl-emr), tagged with both `latest` and the Maven project version.
3. Deploys to `ci` and `hiv-ci` on the app cluster, and to `zl-ci`, through their GitHub Actions runners.

A separate [Build seeded images](.github/workflows/build-seeded-images.yml) workflow runs nightly and publishes a pre-initialized seed image to Docker Hub for the `haiti` base config lineage: `partnersinhealth/zl-emr-seed-haiti`.

A separate [Update Versions](.github/workflows/update-versions.yml) workflow runs hourly and automatically commits any available snapshot dependency updates to `master`.
