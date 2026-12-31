# Legacy token migration

The previous object-storage implementation stored encrypted refresh tokens at:

`research-tracker/google-drive/<sha256(normalized-email)>.enc`

Automated migration is not possible from this repository alone because legacy download URLs and credentials are not available to the PostgreSQL migration command. Existing users should reconnect Google Drive once after the database is configured. Reconnection replaces the old token with a new encrypted PostgreSQL token. Existing Google Drive backup files and folders are unchanged.
