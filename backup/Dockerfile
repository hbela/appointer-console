FROM alpine:3.20

# postgresql-client must match the server major version (17).
RUN apk add --no-cache \
      postgresql17-client \
      gnupg \
      openssh-client \
      wget \
      tzdata \
 && rm -rf /var/cache/apk/*

COPY backup.sh /usr/local/bin/backup.sh
COPY entrypoint.sh /usr/local/bin/entrypoint.sh
RUN chmod +x /usr/local/bin/backup.sh /usr/local/bin/entrypoint.sh

ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
