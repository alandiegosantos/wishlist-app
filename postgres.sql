-- Run as the database administrator in psql, from this repository.
BEGIN;
CREATE SCHEMA IF NOT EXISTS wishlist;
REVOKE ALL ON SCHEMA wishlist FROM PUBLIC;
SET LOCAL search_path=wishlist;
\ir migrations/001.sql
DO $$
BEGIN
 IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='wishlist_worker') THEN
 CREATE ROLE wishlist_worker LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
 END IF;
END $$;
ALTER ROLE wishlist_worker SET search_path=wishlist;
GRANT USAGE ON SCHEMA wishlist TO wishlist_worker;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA wishlist TO wishlist_worker;
COMMIT;
