-- Resit and repeat fees paid at the bank, kept apart from tuition.
CREATE TABLE `RemedialFee` (
    `id` VARCHAR(191) NOT NULL,
    `kind` VARCHAR(191) NOT NULL,
    `amount` DECIMAL(10, 2) NOT NULL,
    `receiptNo` VARCHAR(191) NULL,
    `branch` VARCHAR(191) NULL,
    `paidAt` DATETIME(3) NOT NULL,
    `bankRec` VARCHAR(191) NULL,
    `recordedBy` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `deletedAt` DATETIME(3) NULL,
    `studentId` VARCHAR(191) NOT NULL,
    `registrationId` VARCHAR(191) NULL,

    INDEX `RemedialFee_studentId_idx`(`studentId`),
    INDEX `RemedialFee_registrationId_idx`(`registrationId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `RemedialFee` ADD CONSTRAINT `RemedialFee_studentId_fkey` FOREIGN KEY (`studentId`) REFERENCES `Student`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `RemedialFee` ADD CONSTRAINT `RemedialFee_registrationId_fkey` FOREIGN KEY (`registrationId`) REFERENCES `Registration`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
