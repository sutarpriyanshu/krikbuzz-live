-- Loading matches used to send a new statement for each number of rows, and Postgres kept the text of
-- them all in a file of 56 MB. This empties that file. It holds nothing but statistics.
DO $$
BEGIN
  IF current_setting('shared_preload_libraries') LIKE '%pg_stat_statements%' AND NOT EXISTS (SELECT FROM pg_extension WHERE extname = 'pg_stat_statements') THEN
    CREATE EXTENSION pg_stat_statements;
    PERFORM pg_stat_statements_reset();
    DROP EXTENSION pg_stat_statements;
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'The query texts were not removed: %', SQLERRM;
END $$;
