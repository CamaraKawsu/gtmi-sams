-- Two-step online admission: pay the application fee, GTMI verifies it and issues a code, then the full application.
-- Existing applications are already complete, so they default to SUBMITTED.
ALTER TABLE `Applicant`
    ADD COLUMN `stage` VARCHAR(191) NOT NULL DEFAULT 'SUBMITTED',
    ADD COLUMN `accessCode` VARCHAR(191) NULL,
    ADD COLUMN `feeBank` VARCHAR(191) NULL,
    ADD COLUMN `feeRef` VARCHAR(191) NULL,
    ADD COLUMN `feeVerifiedAt` DATETIME(3) NULL;
