# AGM Production Docker storage guard

The Production host must keep at least 8 GiB available on the filesystem that
contains `/var/lib/docker` before a release can back up the database or pull a
new image.

`agm-docker-gc.timer` runs daily and removes only unused Docker images and
builder cache older than 72 hours. It does not remove containers, networks, or
volumes. Images referenced by active containers are retained by Docker.

On 2026-12-06, ten distinct API and Web images referenced by the five most
recent rollback directories were additionally protected by created, never
started containers labeled `agm.recovery=rollback-image-pin`. These containers
have no network or mounts. Docker image pruning retains referenced images;
container pruning or removing a pin can make its image eligible again.
This is a bounded preservation measure, not an automatic policy for future
releases or a database rollback. Check available disk space and establish a
reviewed rotation and pinning policy before additional releases; do not remove
the pins without verifying the affected recovery points.

The release workflow also starts the same service before the database backup
and fails closed if the 8 GiB reserve is not available after garbage
collection. A storage-guard failure must be investigated; it must not be
bypassed by restarting PostgreSQL or the API.

Validation:

```sh
systemctl is-enabled agm-docker-gc.timer
systemctl is-active agm-docker-gc.timer
systemctl status agm-docker-gc.service --no-pager --full
df -Pk /var/lib/docker
docker system df
```

