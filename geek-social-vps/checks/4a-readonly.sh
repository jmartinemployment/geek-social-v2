#!/usr/bin/env bash
# Step 4a, read only: where Mongo's 27017 is published, whether the WireGuard tunnel is in use, and how the
# RAG api container reaches Mongo. It changes nothing on the VPS and prints no password.
# Run from the Mac:  ssh root@<vps> 'bash -s' < geek-social-vps/checks/4a-readonly.sh
set -u

section() { printf '\n== %s\n' "$1"; }

section "containers: name, image, published ports, networks"
docker ps --format '{{.Names}}\t{{.Image}}\t{{.Ports}}\t{{.Networks}}'

section "sockets listening on 27017"
ss -ltnp | grep ':27017' || echo "nothing listens on 27017"

section "WireGuard: latest handshake per peer (unix time), then the time now"
wg show wg0 latest-handshakes || echo "wg0 is not up"
date +%s

section "firewall"
ufw status numbered || echo "ufw is not available"

mongo_id=$(docker ps --format '{{.ID}} {{.Image}}' | awk '$2 ~ /(^|\/)mongo(:|$)/ {print $1; exit}')
section "Mongo container: compose folder, networks, port bindings"
if [ -n "$mongo_id" ]; then
  docker inspect "$mongo_id" --format 'compose folder: {{index .Config.Labels "com.docker.compose.project.working_dir"}}
networks: {{range $name, $net := .NetworkSettings.Networks}}{{$name}} {{end}}
bindings: {{json .HostConfig.PortBindings}}'
else
  echo "no running container from a mongo image"
fi

api_id=$(docker ps -q --filter label=com.docker.compose.project=geek-crawler-rag --filter label=com.docker.compose.service=api | head -1)
section "RAG api: the Mongo address it uses (user and password masked)"
if [ -n "$api_id" ]; then
  docker exec "$api_id" sh -c 'printf "%s\n" "$MONGO_CRAWLER_URL"' | sed -E 's#//[^@/]*@#//***:***@#'
else
  echo "no running api container in the geek-crawler-rag compose project"
fi

section "disk and memory"
df -h /
free -h
