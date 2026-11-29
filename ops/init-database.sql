\getenv app_password TALERA_DB_PASSWORD
CREATE ROLE talera LOGIN PASSWORD :'app_password';
ALTER DATABASE talera OWNER TO talera;
