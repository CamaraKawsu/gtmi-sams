-- Academic placement interview scheduled for an applicant (with the Head of Academic Affairs).
ALTER TABLE `Applicant`
    ADD COLUMN `interviewAt` DATETIME(3) NULL,
    ADD COLUMN `interviewVenue` VARCHAR(191) NULL,
    ADD COLUMN `interviewNotifiedAt` DATETIME(3) NULL;
