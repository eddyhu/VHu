#!/usr/bin/env bash
# Keep a local SSH tunnel alive for plugin uploads.
#
# Example:
#   HERON_TUNNEL_HOST=root@your-server npm run tunnel
#
# The plugin then uploads to http://127.0.0.1:${HERON_TUNNEL_PORT:-15001}/
# while project links can still use the server's public viewer address.
set -euo pipefail

HOST="${HERON_TUNNEL_HOST:-${1:-}}"
LOCAL_PORT="${HERON_TUNNEL_PORT:-15001}"
REMOTE_TARGET="${HERON_TUNNEL_TARGET:-127.0.0.1:8787}"
SSH_PORT="${HERON_TUNNEL_SSH_PORT:-22}"

if [ -z "$HOST" ]; then
  echo "Usage: HERON_TUNNEL_HOST=user@server npm run tunnel" >&2
  exit 1
fi

echo "SSH tunnel: 127.0.0.1:${LOCAL_PORT} -> ${HOST}:${REMOTE_TARGET} (Ctrl+C to stop)"
exec ssh -N -T \
  -p "$SSH_PORT" \
  -o ExitOnForwardFailure=yes \
  -o ServerAliveInterval=30 \
  -o ServerAliveCountMax=3 \
  -o TCPKeepAlive=yes \
  -L "127.0.0.1:${LOCAL_PORT}:${REMOTE_TARGET}" \
  "$HOST"
