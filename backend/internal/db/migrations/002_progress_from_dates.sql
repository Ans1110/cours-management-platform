-- Progress and status follow from the start and end date, so they are no longer stored.
ALTER TABLE courses DROP COLUMN progress, DROP COLUMN status;
