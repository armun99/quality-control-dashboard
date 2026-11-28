#!/usr/bin/env bash
# One-time: add 2GB swap on VPS (recommended for 4GB RAM + Docker frontend build).
# Run on server: sudo bash scripts/setup-swap.sh
set -euo pipefail

if [[ "${EUID:-$(id -u)}" -ne 0 ]]; then
  echo "Run with sudo: sudo bash scripts/setup-swap.sh"
  exit 1
fi

if swapon --show | grep -q .; then
  echo "Swap already active:"
  swapon --show
  exit 0
fi

SWAPFILE=/swapfile
SIZE_GB=2

echo "Creating ${SIZE_GB}GB swap at ${SWAPFILE}..."
fallocate -l "${SIZE_GB}G" "${SWAPFILE}" 2>/dev/null || dd if=/dev/zero of="${SWAPFILE}" bs=1M count=$((SIZE_GB * 1024)) status=progress
chmod 600 "${SWAPFILE}"
mkswap "${SWAPFILE}"
swapon "${SWAPFILE}"

if ! grep -q "${SWAPFILE}" /etc/fstab; then
  echo "${SWAPFILE} none swap sw 0 0" >> /etc/fstab
fi

echo "Done."
free -h
