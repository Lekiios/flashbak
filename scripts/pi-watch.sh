#!/usr/bin/env bash
# Samples the app container on the Pi every 2 s while a load test runs (Q31):
# memory used / peak against its cap, CPU, system load and free memory.
# Reads cgroup files over ssh, no docker access needed. Ctrl-C to stop.
#
#   scripts/pi-watch.sh [ssh-alias]   (default: flashbak-pi)
set -euo pipefail
host="${1:-flashbak-pi}"

ssh "$host" 'bash -s' <<'EOF'
cg=$(ls -d /sys/fs/cgroup/system.slice/docker-*.scope | head -1)
max=$(( $(cat "$cg/memory.max") / 1048576 ))
prev=$(awk "/usage_usec/ {print \$2}" "$cg/cpu.stat")
echo "time      mem(MB)  peak(MB)  cap  cpu%  load1  avail(MB)"
while sleep 2; do
  cur=$(( $(cat "$cg/memory.current") / 1048576 ))
  peak=$(( $(cat "$cg/memory.peak") / 1048576 ))
  now=$(awk "/usage_usec/ {print \$2}" "$cg/cpu.stat")
  cpu=$(( (now - prev) / 20000 ))
  prev=$now
  load=$(cut -d" " -f1 /proc/loadavg)
  avail=$(awk "/MemAvailable/ {print int(\$2/1024)}" /proc/meminfo)
  printf "%s  %7s  %8s  %4s  %4s  %5s  %9s\n" "$(date +%T)" "$cur" "$peak" "$max" "$cpu" "$load" "$avail"
done
EOF
