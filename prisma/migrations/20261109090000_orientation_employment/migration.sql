-- Rule 1.4 orientation attendance, Rule 5.2 employment letter (uniform exemption), applicant employment declaration.
ALTER TABLE `Student` ADD COLUMN `orientationAt` DATETIME(3) NULL,
    ADD COLUMN `employmentLetterAt` DATETIME(3) NULL;
ALTER TABLE `Applicant` ADD COLUMN `isEmployed` BOOLEAN NOT NULL DEFAULT false;
