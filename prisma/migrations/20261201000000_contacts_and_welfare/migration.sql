-- WhatsApp number (for notices), employment status, emergency contact relationship and an optional welfare note.
ALTER TABLE `Applicant`
    ADD COLUMN `whatsapp` VARCHAR(191) NULL,
    ADD COLUMN `employmentStatus` VARCHAR(191) NULL,
    ADD COLUMN `nextOfKinRelationship` VARCHAR(191) NULL,
    ADD COLUMN `healthNote` VARCHAR(300) NULL;

ALTER TABLE `Student`
    ADD COLUMN `whatsapp` VARCHAR(191) NULL,
    ADD COLUMN `nextOfKinName` VARCHAR(191) NULL,
    ADD COLUMN `nextOfKinPhone` VARCHAR(191) NULL,
    ADD COLUMN `nextOfKinRelationship` VARCHAR(191) NULL,
    ADD COLUMN `healthNote` VARCHAR(300) NULL;
