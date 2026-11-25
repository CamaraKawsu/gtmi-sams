-- Payment the applicant declares on the public form (bank deposit or transfer).
ALTER TABLE `Applicant` ADD COLUMN `paymentBank` VARCHAR(191) NULL,
    ADD COLUMN `paymentRef` VARCHAR(191) NULL,
    ADD COLUMN `paymentAmount` DECIMAL(12, 2) NULL,
    ADD COLUMN `paymentDate` DATETIME(3) NULL;
