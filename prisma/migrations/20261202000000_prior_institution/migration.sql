-- The institution where an applicant completed the previous programme (CIT and above, studied elsewhere).
ALTER TABLE `Applicant` ADD COLUMN `priorInstitution` VARCHAR(150) NULL;
