#!/usr/bin/env bash
# Restrict inbound HTTP/HTTPS (80/443) on the origin server ONLY to Cloudflare IPs
# so direct-IP traffic to 192.3.60.166 cannot bypass Cloudflare WAF / Shield.
# IMPORTANT: Ensure your SSH port is already allowed before enabling UFW!
set -euo pipefail

if ! command -v ufw >/dev/null 2>&1; then
  echo "[ERROR] ufw is not installed. Configure equivalent iptables/firewalld rules allowing 80/443 only from Cloudflare IPs." >&2
  exit 1
fi

CF_IPV4=(
  173.245.48.0/20 103.21.244.0/22 103.22.200.0/22 103.31.4.0/22
  141.101.64.0/18 108.162.192.0/18 190.93.240.0/20 188.114.96.0/20
  197.234.240.0/22 198.41.128.0/17 162.158.0.0/15 104.16.0.0/13
  104.24.0.0/14 172.64.0.0/13 131.0.72.0/22
)

CF_IPV6=(
  2400:cb00::/32 2606:4700::/32 2803:f800::/32 2405:b500::/32
  2405:8100::/32 2a06:98c0::/29 2c0f:f248::/32
)

echo "==> Allowing Cloudflare IPv4/IPv6 ranges on ports 80 and 443..."
for ip in "${CF_IPV4[@]}" "${CF_IPV6[@]}"; do
  ufw allow proto tcp from "${ip}" to any port 80,443 comment "Cloudflare edge"
done

echo "==> Done adding Cloudflare allow rules."
echo "    Verify your SSH port is allowed (ufw status numbered), then remove any generic 'ALLOW 80/443 Anywhere' rules."
ufw status numbered
