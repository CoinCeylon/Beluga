#!/bin/sh
# Container entry point. On single-container hosts such as Render, set RUN_SIM=1 to run the
# simulator next to the app (compose.yaml runs it as its own service instead).
if [ "${RUN_SIM:-0}" = "1" ]; then
  export INGEST_URL="http://127.0.0.1:${PORT:-3000}/api/ingest"
  (
    sleep 10
    while true; do
      pnpm sim
      echo "simulator stopped, restarting in 5 s"
      sleep 5
    done
  ) &
fi
exec pnpm start
