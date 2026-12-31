#!/bin/bash
# Builds the image and runs it as Railway does: migrate, start, answer, stop. Then a dump of its database is put back.
# Needs Docker, which GitHub has.
set -euo pipefail
cd "$(dirname "$0")/.."
clean() {
  docker rm --force --volumes fb-server fb-db
  docker network rm fb
  docker volume rm fb-files
} >/dev/null 2>&1
trap clean EXIT

docker build --quiet --tag fambrella-server . >/dev/null
docker network create fb >/dev/null
# The download has failed once with nothing wrong on our side.
for _ in 1 2 3; do docker pull --quiet postgres:18 >/dev/null && break || sleep 10; done
docker run --detach --name fb-db --network fb --env POSTGRES_PASSWORD=image postgres:18 >/dev/null
# Over the network, because the server that prepares the database answers only on its socket.
until docker exec fb-db pg_isready --quiet --host localhost --username postgres; do sleep 1; done

settings=(
  --network fb
  --env APP_ENV=production
  --env HOST=::
  --env DATABASE_URL=postgres://postgres:image@fb-db/postgres
  --env SECRET=only-for-this-image-on-this-machine
  --env LICENCE_SECRET=only-for-this-image-on-this-machine
  --env API_URL=http://localhost:8787
  --env CLIENT_IP_HEADER=x-real-ip
  --env RESEND_API_KEY=none
  --env S3_ENDPOINT=http://localhost --env S3_BUCKET=none
  --env S3_ACCESS_KEY_ID=none --env S3_SECRET_ACCESS_KEY=none
)
for run in first second; do
  echo "migrate, $run time: $(docker run --rm "${settings[@]}" fambrella-server node scripts/migrate.ts)"
done

docker run --detach --name fb-server --publish 8787:8787 "${settings[@]}" fambrella-server >/dev/null
health() { curl --silent --fail --max-time 5 http://localhost:8787/health; }
for _ in $(seq 30); do health >/dev/null && break || sleep 1; done
health && echo " after $(docker inspect --format '{{.State.StartedAt}}' fb-server)" || {
  docker logs fb-server
  exit 1
}
echo "user $(docker exec fb-server id --user --name), $(docker image inspect --format '{{.Size}}' fambrella-server | numfmt --to=iec) image, $(docker stats --no-stream --format '{{.MemUsage}}' fb-server) in use"

docker stop --time 12 fb-server >/dev/null
log=$(docker logs fb-server 2>&1)
echo "$log"
code=$(docker inspect --format '{{.State.ExitCode}}' fb-server)
echo "stopped with exit code $code"
# Except that there is no bucket here: depending on the machine its name leads nowhere or to a closed door.
if grep '"level":"error"' <<<"$log" | grep --invert-match --quiet 'ECONNREFUSED 127.0.0.1:80\|ENOTFOUND none.localhost'; then
  echo 'but the server has logged an error'
  exit 1
fi
[ "$code" = 0 ]

# "When a backup is put back" in README.md, with files that can be reached.
start() {
  docker rm --force fb-server >/dev/null
  docker run --detach --name fb-server --publish 8787:8787 "${settings[@]}" --env APP_ENV=development \
    --env RESEND_API_KEY= --env S3_BUCKET= --env MEDIA_DIR=/files --volume fb-files:/files --user root \
    --env "DATABASE_URL=postgres://postgres:image@fb-db/$1" fambrella-server >/dev/null
  for _ in $(seq 30); do health >/dev/null && return || sleep 1; done
}
expect() {
  local status
  for _ in $(seq 30); do
    status=$(curl --silent --output /dev/null --write-out '%{http_code}' http://localhost:8787/v1/me)
    if [ "$status" = "$1" ]; then echo "$2: $status" && return; fi
    sleep 1
  done
  echo "$2: $status instead of $1" && docker logs fb-server && exit 1
}
people=$(mktemp)
family() { node ../tool/sim/restored.mjs "$1" http://localhost:8787 "$people"; }
start postgres
expect 401 'the server with its own database'
family before
docker exec fb-db sh -c 'createdb -U postgres old && pg_dump -U postgres postgres | psql --quiet -U postgres old' >/dev/null
docker exec fb-server node scripts/restored.ts --yes | tee /dev/stderr | grep --quiet 'not an old one'
family since
sleep 5 # until a file says so, which is a job of its own
start postgres
expect 401 'after a step that the dump does not know'
start old
expect 503 'the server with the dump'
docker exec fb-server node scripts/restored.ts --yes
expect 401 'after the script'
family after
