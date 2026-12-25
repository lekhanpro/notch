-- Runs once, when the local database volume is created.
-- The API signs in as notch_app, which row level security applies to. "notch" owns
-- the schema and is only used for migrations and the seed.
CREATE ROLE notch_app LOGIN PASSWORD 'notch_app' NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
CREATE DATABASE notch_test;
