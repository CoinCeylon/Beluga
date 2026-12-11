#!/usr/bin/env bash
# One-time setup of a fresh Ubuntu VM (Azure for Students, Oracle Always Free, Google e2-micro...).
# Installs Docker, adds swap (1 GB VMs need it to build), opens ports 80/443, clones Beluga,
# writes .env (asks for the secrets, never stores them in git) and starts everything.
#
#   curl -fsSL https://raw.githubusercontent.com/CoinCeylon/beluga/main/deploy/setup-vm.sh -o setup-vm.sh
#   bash setup-vm.sh beluga-unihack.southeastasia.cloudapp.azure.com
#
# Run it again any time to update to the latest main: it keeps .env and the data.
set -euo pipefail

DOMAIN="${1:-}"
REPO="${REPO:-https://github.com/CoinCeylon/beluga.git}"
DIR="${DIR:-$HOME/beluga}"

say() { printf '\n\033[1;36m== %s\033[0m\n' "$*"; }

if ! command -v docker >/dev/null; then
  say "Installing Docker"
  curl -fsSL https://get.docker.com | sudo sh
  sudo usermod -aG docker "$USER"
fi
DOCKER="docker"
docker info >/dev/null 2>&1 || DOCKER="sudo docker"

if [ "$(swapon --show | wc -l)" -eq 0 ]; then
  say "Adding 2 GB swap (the Next.js build needs more than 1 GB of memory)"
  sudo fallocate -l 2G /swapfile
  sudo chmod 600 /swapfile
  sudo mkswap /swapfile >/dev/null
  sudo swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
fi

# Oracle's Ubuntu images block every port but 22 in iptables, on top of the cloud firewall.
if sudo iptables -S INPUT 2>/dev/null | grep -q -- '-j REJECT'; then
  say "Opening ports 80 and 443 in iptables"
  for p in 80 443; do
    sudo iptables -C INPUT -p tcp --dport "$p" -j ACCEPT 2>/dev/null ||
      sudo iptables -I INPUT 5 -p tcp --dport "$p" -j ACCEPT
  done
  command -v netfilter-persistent >/dev/null && sudo netfilter-persistent save >/dev/null || true
fi

if [ -d "$DIR/.git" ]; then
  say "Updating $DIR"
  git -C "$DIR" pull --ff-only
else
  say "Cloning $REPO"
  git clone "$REPO" "$DIR"
fi
cd "$DIR"

if [ ! -f .env ]; then
  say "Writing .env (secrets stay on this VM only)"
  [ -n "$DOMAIN" ] || read -rp "Public host name for HTTPS (e.g. beluga-unihack.southeastasia.cloudapp.azure.com): " DOMAIN
  cp .env.example .env
  set_env() { # key value: replace the KEY= line, or append it
    local k="$1" v="$2"
    if grep -q "^$k=" .env; then
      K="$k" V="$v" perl -0pi -e 's/^\Q$ENV{K}\E=.*$/$ENV{K}=$ENV{V}/m' .env
    else
      printf '%s=%s\n' "$k" "$v" >>.env
    fi
  }
  set_env DOMAIN "$DOMAIN"
  set_env BELUGA_OPERATOR_TOKEN "$(openssl rand -hex 24)"
  echo "Paste the three Preprod demo wallet phrases (24 words each). Leave empty to run without Cardano."
  for role in BUYER SELLER FORWARDER; do
    read -rsp "  ${role}_MNEMONIC: " m
    echo
    [ -n "$m" ] && set_env "${role}_MNEMONIC" "$m"
  done
  read -rp "Reefer integration key (Enter = make one; the sim then plays the reefer feed): " rk
  set_env BELUGA_REEFER_KEY "${rk:-$(openssl rand -hex 16)}"
  chmod 600 .env
fi

say "Building and starting (first build takes 5-15 minutes on a small VM)"
$DOCKER compose up -d --build
$DOCKER image prune -f >/dev/null

say "Waiting for the app to start"
for _ in $(seq 1 60); do
  $DOCKER compose exec -T web node -e "fetch('http://localhost:3000/signin').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))" 2>/dev/null && break
  sleep 2
done

say "Done"
host=$(grep '^DOMAIN=' .env | cut -d= -f2)
echo "Open https://$host (the certificate can take a minute on first start)."
code=$($DOCKER compose logs web 2>/dev/null | grep -o 'operator setup code: [A-Z0-9-]*' | tail -1 | cut -d' ' -f4)
if [ -n "$code" ]; then
  echo "Operator setup code: $code  (open https://$host/signin and enter it, once)"
else
  echo "An operator account already exists, so no setup code is needed."
fi
echo "Logs: cd $DIR && docker compose logs -f web sim"
