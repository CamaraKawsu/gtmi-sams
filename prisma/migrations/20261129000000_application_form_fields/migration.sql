-- Middle name/initials on students; fuller application form (occupation, qualification, sponsor, next of kin).
ALTER TABLE `Student` ADD COLUMN `middleName` VARCHAR(191) NULL;
ALTER TABLE `Applicant`
    ADD COLUMN `middleName` VARCHAR(191) NULL,
    ADD COLUMN `occupation` VARCHAR(191) NULL,
    ADD COLUMN `qualification` VARCHAR(191) NULL,
    ADD COLUMN `sponsor` VARCHAR(191) NULL,
    ADD COLUMN `nextOfKinName` VARCHAR(191) NULL,
    ADD COLUMN `nextOfKinPhone` VARCHAR(191) NULL;
