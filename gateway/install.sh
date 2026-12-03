#!/bin/sh
# One-time setup of the Paseo streaming-video gateway on a relay VPS.
# Usage: sudo sh install.sh <ca.pub> [nginx-site-file]
# Each daemon then forwards /run/paseo-gw/<serverId>.sock over SSH with a
# certificate signed by the CA; adding a machine never touches the VPS.
set -eu
CA_PUB=${1:?usage: install.sh <ca.pub> [nginx-site-file]}
SITE=${2:-/etc/nginx/sites-enabled/paseo-relay}
USER_NAME=paseo-gw
SOCK_DIR=/run/paseo-gw

id "$USER_NAME" >/dev/null 2>&1 ||
  useradd --system --no-create-home --home-dir /nonexistent --shell /usr/sbin/nologin "$USER_NAME"

install -m 644 "$CA_PUB" /etc/ssh/paseo-gw-ca.pub
mkdir -p /etc/ssh/paseo-gw-principals
echo "$USER_NAME" >/etc/ssh/paseo-gw-principals/$USER_NAME
chmod 644 /etc/ssh/paseo-gw-principals/$USER_NAME

# Sockets are group www-data so Nginx can connect; setgid keeps the group.
cat >/etc/tmpfiles.d/paseo-gw.conf <<EOF
d $SOCK_DIR 2770 $USER_NAME www-data -
EOF
systemd-tmpfiles --create /etc/tmpfiles.d/paseo-gw.conf

# Certificates are only accepted for this user: other accounts have no
# principals file, so a CA-signed cert cannot log in as root.
cat >/etc/ssh/sshd_config.d/70-paseo-gw.conf <<EOF
TrustedUserCAKeys /etc/ssh/paseo-gw-ca.pub
AuthorizedPrincipalsFile /etc/ssh/paseo-gw-principals/%u
# Must be global: inside Match it is ignored, and a reconnecting daemon
# would be refused by the socket file its previous session left behind.
StreamLocalBindUnlink yes
Match User $USER_NAME
    AuthorizedKeysFile none
    PubkeyAuthentication yes
    PasswordAuthentication no
    KbdInteractiveAuthentication no
    # "no" would also refuse Unix-socket forwards; an unusable PermitListen
    # blocks TCP listeners instead.
    AllowTcpForwarding remote
    PermitListen 127.0.0.1:1
    PermitOpen none
    AllowStreamLocalForwarding remote
    StreamLocalBindMask 0117
    PermitTTY no
    X11Forwarding no
    AllowAgentForwarding no
    ForceCommand /bin/false
    ClientAliveInterval 20
    ClientAliveCountMax 3
Match all
EOF
sshd -t
systemctl reload ssh.service 2>/dev/null || systemctl reload sshd.service

cat >/etc/nginx/conf.d/paseo-gw-http.conf <<'EOF'
limit_conn_zone $binary_remote_addr zone=paseo_gw_conn:10m;
log_format paseo_gw escape=json '{"time":"$time_iso8601","ip":"$remote_addr","method":"$request_method","uri":"$uri","status":$status,"bytes":$body_bytes_sent,"seconds":$request_time,"upstreamSeconds":"$upstream_response_time","range":"$http_range","protocol":"$server_protocol"}';
EOF

mkdir -p /etc/nginx/snippets
cat >/etc/nginx/snippets/paseo-gw.conf <<EOF
location ~ "^/v/(srv_[A-Za-z0-9_-]{4,64})/(.*)\$" {
    proxy_pass http://unix:$SOCK_DIR/\$1.sock:/\$2\$is_args\$args;
    proxy_http_version 1.1;
    proxy_set_header Host \$host;
    proxy_set_header Connection "";
    proxy_buffering off;
    proxy_request_buffering off;
    proxy_read_timeout 300s;
    proxy_send_timeout 300s;
    limit_conn paseo_gw_conn 16;
    access_log /var/log/nginx/paseo-gw.jsonl paseo_gw;
}
EOF

if [ -f "$SITE" ]; then
  grep -q 'snippets/paseo-gw.conf' "$SITE" ||
    sed -i '/listen\s\+443/,/^\s*location /{/^\s*location /s//    include snippets\/paseo-gw.conf;\n&/}' "$SITE"
  # HTTP/2 for multiplexed Range requests from mobile browsers.
  sed -i -E 's/^(\s*listen\s+443\s+ssl)(\s+default_server)?;/\1 http2\2;/' "$SITE"
else
  echo "Add 'include snippets/paseo-gw.conf;' to your HTTPS server block." >&2
fi
nginx -t
systemctl reload nginx
echo "paseo gateway ready: https://<host>/v/<serverId>/ -> $SOCK_DIR/<serverId>.sock"
